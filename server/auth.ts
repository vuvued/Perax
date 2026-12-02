import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { ethers } from 'ethers';

const RAW_SECRET = process.env.SESSION_SECRET?.trim();
const SESSION_SECRET: Buffer = RAW_SECRET
  ? crypto.createHash('sha256').update(RAW_SECRET).digest()
  : crypto.randomBytes(32);

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  authAddress?: string;
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

export function signSessionToken(address: string): string {
  const normalized = ethers.getAddress(address.trim().toLowerCase());
  const now = Date.now();
  const payload: SessionPayload = {
    sub: normalized,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest();
  return `${payloadB64}.${toBase64Url(sig)}`;
}

export function verifySessionToken(token: string): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest();
  let providedSig: Buffer;
  try {
    providedSig = fromBase64Url(sigB64);
  } catch {
    return null;
  }

  if (providedSig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(providedSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(fromBase64Url(payloadB64).toString('utf-8')) as SessionPayload;
    if (
      !parsed ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return ethers.getAddress(parsed.sub.toLowerCase());
  } catch {
    return null;
  }
}

export function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue || typeof headerValue !== 'string') return null;
  const match = headerValue.match(/^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/);
  return match ? match[1] : null;
}

export function requireWalletAuth(
  extractTarget?: (req: Request) => string | undefined
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req.headers.authorization);
    const authAddress = token ? verifySessionToken(token) : null;
    if (!authAddress) {
      res.status(401).json({ error: 'Authentication required. Please sign in with your wallet.' });
      return;
    }

    req.authAddress = authAddress;

    if (extractTarget) {
      const targetRaw = extractTarget(req);
      if (targetRaw !== undefined && targetRaw !== '') {
        let normalizedTarget: string;
        try {
          if (!/^0x[a-fA-F0-9]{40}$/.test(targetRaw.trim())) {
            res.status(400).json({ error: 'Invalid EVM wallet address format.' });
            return;
          }
          normalizedTarget = ethers.getAddress(targetRaw.trim().toLowerCase());
        } catch {
          res.status(400).json({ error: 'Invalid EVM wallet address format.' });
          return;
        }
        if (normalizedTarget.toLowerCase() !== authAddress.toLowerCase()) {
          res.status(403).json({ error: 'Forbidden: wallet address does not match signed session.' });
          return;
        }
      }
    }

    next();
  };
}
