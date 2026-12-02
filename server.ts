import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { AssetSymbol, Timeframe } from './src/types/syntra';
import { oracle } from './server/oracle';
import { engine } from './server/engine';
import {
  AuthenticatedRequest,
  requireWalletAuth,
  signSessionToken,
  verifySessionToken,
} from './server/auth';

const PORT = 3000;

interface RateBucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, RateBucket>();
  setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (now >= bucket.resetAt) {
        buckets.delete(key);
      }
    }
  }, windowMs).unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.socket.remoteAddress || req.ip || 'unknown';
    const now = Date.now();
    const existing = buckets.get(ip);
    if (!existing || now >= existing.resetAt) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
      return;
    }
    existing.count += 1;
    next();
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isSameOriginWebSocket(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const host = String(req.headers.host || '').trim().toLowerCase();
    return (
      (Boolean(host) && originHost === host) ||
      (Boolean(forwardedHost) && originHost === forwardedHost)
    );
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '64kb' }));
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Malformed JSON request body' });
      return;
    }
    next(err);
  });

  app.use('/api', (req, res, next) => {
    if (req.method === 'POST' && !isPlainObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object' });
      return;
    }
    next();
  });

  const connectRateLimit = createRateLimiter(20, 60_000);
  const mutationRateLimit = createRateLimiter(120, 60_000);

  // Sync initial market prices & HyperEVM chain height before accepting requests
  await Promise.all([oracle.syncExternalPrices(), engine.syncChainBlockNumber()]);

  // Periodic real market oracle sync (every 4s) and HyperEVM block height sync (every 12s)
  setInterval(() => {
    oracle.syncExternalPrices().catch(() => {});
  }, 4000);
  setInterval(() => {
    engine.syncChainBlockNumber().catch(() => {});
  }, 12000);

  // Public read-only market endpoints
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'perax.trade Trading Engine',
      risk: engine.getRiskSnapshot(),
    });
  });

  app.get('/api/markets', (_req, res) => {
    res.json({
      markets: engine.getMarketsSnapshot(),
      pool: engine.getPoolSnapshot(),
      staking: engine.getStakingSnapshot(),
      risk: engine.getRiskSnapshot(),
      recentLiquidations: engine.getRecentLiquidations(),
      leaderboard: engine.getLeaderboard(),
    });
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json({
      leaderboard: engine.getLeaderboard(),
    });
  });

  app.get('/api/candles', async (req, res) => {
    try {
      const symbol = String(req.query.symbol || 'BTC').toUpperCase() as AssetSymbol;
      const timeframe = String(req.query.timeframe || '15m') as Timeframe;
      let before: number | undefined;
      if (req.query.before !== undefined && req.query.before !== '') {
        before = Number(req.query.before);
        if (!Number.isFinite(before) || before <= 0) {
          res.status(400).json({ error: 'Invalid before timestamp' });
          return;
        }
      }
      if (!['BTC', 'ETH', 'SOL'].includes(symbol)) {
        res.status(400).json({ error: 'Invalid symbol' });
        return;
      }
      if (!['0.005s', '1s', '1m', '5m', '15m', '1h', '4h', '1d'].includes(timeframe)) {
        res.status(400).json({ error: 'Invalid timeframe' });
        return;
      }
      const candles = await oracle.getCandles(symbol, timeframe, before);
      res.json({ symbol, timeframe, candles });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // EIP-191 signed login -> issues short-lived HMAC Bearer session token
  app.post('/api/wallet/connect', connectRateLimit, async (req, res) => {
    try {
      const { address, signature, message, chainId } = req.body as {
        address?: unknown;
        signature?: unknown;
        message?: unknown;
        chainId?: unknown;
      };
      if (
        typeof address !== 'string' ||
        typeof signature !== 'string' ||
        typeof message !== 'string' ||
        message.length > 2048 ||
        signature.length > 512
      ) {
        res.status(400).json({ error: 'Invalid wallet authentication payload' });
        return;
      }
      const parsedChainId = chainId === undefined ? 999 : Number(chainId);
      if (!Number.isFinite(parsedChainId) || parsedChainId <= 0) {
        res.status(400).json({ error: 'Invalid chainId' });
        return;
      }
      const bundle = await engine.connectWallet(address, signature, message, parsedChainId);
      const token = signSessionToken(bundle.account.address);
      res.json({ token, ...bundle });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get(
    '/api/wallet/deposit-target',
    requireWalletAuth((req) =>
      typeof req.query.address === 'string' ? req.query.address : undefined
    ),
    (req: AuthenticatedRequest, res) => {
      try {
        const target = engine.getDepositTarget(req.authAddress!);
        res.json({ target });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.get(
    '/api/wallet/:address',
    requireWalletAuth((req) => req.params.address),
    async (req: AuthenticatedRequest, res) => {
      try {
        const bundle = await engine.refreshAccountBalances(req.authAddress!);
        res.json(bundle);
      } catch (err) {
        res.status(404).json({ error: (err as Error).message });
      }
    }
  );

  app.post(
    '/api/wallet/refresh',
    mutationRateLimit,
    requireWalletAuth((req) => (typeof req.body?.address === 'string' ? req.body.address : undefined)),
    async (req: AuthenticatedRequest, res) => {
      try {
        const bundle = await engine.refreshAccountBalances(req.authAddress!);
        res.json(bundle);
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.post(
    '/api/wallet/deposit',
    mutationRateLimit,
    requireWalletAuth((req) => (typeof req.body?.address === 'string' ? req.body.address : undefined)),
    async (req: AuthenticatedRequest, res) => {
      try {
        const { txHash } = req.body as { txHash?: unknown };
        if (typeof txHash !== 'string') {
          res.status(400).json({ error: 'Invalid transaction hash' });
          return;
        }
        const result = await engine.depositToVault(req.authAddress!, txHash);
        res.json({ ...result, ...engine.getAccountBundle(req.authAddress!) });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.post(
    '/api/wallet/withdraw',
    mutationRateLimit,
    requireWalletAuth((req) => (typeof req.body?.address === 'string' ? req.body.address : undefined)),
    (req: AuthenticatedRequest, res) => {
      try {
        const { amount } = req.body as { amount?: unknown };
        const parsedAmount = Number(amount);
        const result = engine.withdrawFromVault(req.authAddress!, parsedAmount);
        res.json({ ...result, ...engine.getAccountBundle(req.authAddress!) });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.post(
    '/api/trade/open',
    mutationRateLimit,
    requireWalletAuth((req) =>
      typeof req.body?.walletAddress === 'string' ? req.body.walletAddress : undefined
    ),
    (req: AuthenticatedRequest, res) => {
      try {
        const { symbol, side, collateralUsd, leverage, takeProfit, stopLoss } = req.body as {
          symbol?: unknown;
          side?: unknown;
          collateralUsd?: unknown;
          leverage?: unknown;
          takeProfit?: unknown;
          stopLoss?: unknown;
        };
        const result = engine.openPosition({
          walletAddress: req.authAddress!,
          symbol: symbol as AssetSymbol,
          side: side as 'LONG' | 'SHORT',
          collateralUsd: Number(collateralUsd),
          leverage: Number(leverage),
          takeProfit:
            takeProfit === undefined || takeProfit === null || takeProfit === ''
              ? null
              : Number(takeProfit),
          stopLoss:
            stopLoss === undefined || stopLoss === null || stopLoss === ''
              ? null
              : Number(stopLoss),
        });
        res.json({
          ...result,
          bundle: engine.getAccountBundle(req.authAddress!),
          pool: engine.getPoolSnapshot(),
          markets: engine.getMarketsSnapshot(),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.post(
    '/api/trade/close',
    mutationRateLimit,
    requireWalletAuth((req) =>
      typeof req.body?.walletAddress === 'string' ? req.body.walletAddress : undefined
    ),
    (req: AuthenticatedRequest, res) => {
      try {
        const { positionId, ratio } = req.body as {
          positionId?: unknown;
          ratio?: unknown;
        };
        if (typeof positionId !== 'string' || !positionId.trim()) {
          res.status(400).json({ error: 'Invalid positionId' });
          return;
        }
        const parsedRatio = ratio === undefined ? 1 : Number(ratio);
        const result = engine.closePosition(
          req.authAddress!,
          positionId,
          parsedRatio,
          parsedRatio < 1 ? 'PARTIAL_CLOSE' : 'CLOSE'
        );
        res.json({
          ...result,
          bundle: engine.getAccountBundle(req.authAddress!),
          pool: engine.getPoolSnapshot(),
          markets: engine.getMarketsSnapshot(),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.post(
    '/api/trade/tpsl',
    mutationRateLimit,
    requireWalletAuth((req) =>
      typeof req.body?.walletAddress === 'string' ? req.body.walletAddress : undefined
    ),
    (req: AuthenticatedRequest, res) => {
      try {
        const { positionId, takeProfit, stopLoss } = req.body as {
          positionId?: unknown;
          takeProfit?: unknown;
          stopLoss?: unknown;
        };
        if (typeof positionId !== 'string' || !positionId.trim()) {
          res.status(400).json({ error: 'Invalid positionId' });
          return;
        }
        const parsedTp =
          takeProfit === undefined || takeProfit === null || takeProfit === ''
            ? null
            : Number(takeProfit);
        const parsedSl =
          stopLoss === undefined || stopLoss === null || stopLoss === ''
            ? null
            : Number(stopLoss);
        const position = engine.updatePositionTpSl(
          req.authAddress!,
          positionId,
          parsedTp,
          parsedSl
        );
        res.json({
          position,
          bundle: engine.getAccountBundle(req.authAddress!),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.post(
    '/api/orders/limit',
    mutationRateLimit,
    requireWalletAuth((req) =>
      typeof req.body?.walletAddress === 'string' ? req.body.walletAddress : undefined
    ),
    (req: AuthenticatedRequest, res) => {
      try {
        const { symbol, side, collateralUsd, leverage, limitPrice, takeProfit, stopLoss } =
          req.body as {
            symbol?: unknown;
            side?: unknown;
            collateralUsd?: unknown;
            leverage?: unknown;
            limitPrice?: unknown;
            takeProfit?: unknown;
            stopLoss?: unknown;
          };
        const result = engine.placeLimitOrder({
          walletAddress: req.authAddress!,
          symbol: symbol as AssetSymbol,
          side: side as 'LONG' | 'SHORT',
          collateralUsd: Number(collateralUsd),
          leverage: Number(leverage),
          limitPrice: Number(limitPrice),
          takeProfit:
            takeProfit === undefined || takeProfit === null || takeProfit === ''
              ? null
              : Number(takeProfit),
          stopLoss:
            stopLoss === undefined || stopLoss === null || stopLoss === ''
              ? null
              : Number(stopLoss),
        });
        res.json({
          ...result,
          bundle: engine.getAccountBundle(req.authAddress!),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.delete(
    '/api/orders/:id',
    mutationRateLimit,
    requireWalletAuth((req) =>
      typeof req.query.walletAddress === 'string' ? req.query.walletAddress : undefined
    ),
    (req: AuthenticatedRequest, res) => {
      try {
        const orderId = req.params.id;
        if (!orderId || typeof orderId !== 'string') {
          res.status(400).json({ error: 'Invalid order id' });
          return;
        }
        engine.cancelLimitOrder(req.authAddress!, orderId);
        res.json({
          bundle: engine.getAccountBundle(req.authAddress!),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.get('/api/pool', (_req, res) => {
    res.json({
      pool: engine.getPoolSnapshot(),
      markets: engine.getMarketsSnapshot(),
      risk: engine.getRiskSnapshot(),
    });
  });

  app.post(
    '/api/pool/stake',
    mutationRateLimit,
    requireWalletAuth((req) =>
      typeof req.body?.walletAddress === 'string' ? req.body.walletAddress : undefined
    ),
    async (req: AuthenticatedRequest, res) => {
      try {
        const { txHash } = req.body as { txHash?: unknown };
        if (typeof txHash !== 'string') {
          res.status(400).json({ error: 'Invalid transaction hash' });
          return;
        }
        const result = await engine.stakeLiquidity(req.authAddress!, txHash);
        res.json({
          ...result,
          bundle: engine.getAccountBundle(req.authAddress!),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.post(
    '/api/pool/unstake',
    mutationRateLimit,
    requireWalletAuth((req) =>
      typeof req.body?.walletAddress === 'string' ? req.body.walletAddress : undefined
    ),
    (req: AuthenticatedRequest, res) => {
      try {
        const { slpAmount } = req.body as { slpAmount?: unknown };
        const result = engine.unstakeLiquidity(req.authAddress!, Number(slpAmount));
        res.json({
          ...result,
          bundle: engine.getAccountBundle(req.authAddress!),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.get('/api/staking', (_req, res) => {
    res.json({
      staking: engine.getStakingSnapshot(),
    });
  });

  app.post(
    '/api/staking/stake',
    mutationRateLimit,
    requireWalletAuth((req) =>
      typeof req.body?.walletAddress === 'string' ? req.body.walletAddress : undefined
    ),
    (req: AuthenticatedRequest, res) => {
      try {
        const { amount } = req.body as { amount?: unknown };
        const result = engine.stakeSynt(req.authAddress!, Number(amount));
        res.json({
          ...result,
          bundle: engine.getAccountBundle(req.authAddress!),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.post(
    '/api/staking/unstake',
    mutationRateLimit,
    requireWalletAuth((req) =>
      typeof req.body?.walletAddress === 'string' ? req.body.walletAddress : undefined
    ),
    (req: AuthenticatedRequest, res) => {
      try {
        const { amount } = req.body as { amount?: unknown };
        const result = engine.unstakeSynt(req.authAddress!, Number(amount));
        res.json({
          ...result,
          bundle: engine.getAccountBundle(req.authAddress!),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.post(
    '/api/staking/claim',
    mutationRateLimit,
    requireWalletAuth((req) =>
      typeof req.body?.walletAddress === 'string' ? req.body.walletAddress : undefined
    ),
    (req: AuthenticatedRequest, res) => {
      try {
        const result = engine.claimStakingYield(req.authAddress!);
        res.json({
          ...result,
          bundle: engine.getAccountBundle(req.authAddress!),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      }
    }
  );

  app.get('/api/tx/:txHash', (req, res) => {
    const txHash = req.params.txHash;
    if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
      res.status(400).json({ error: 'Invalid transaction hash format' });
      return;
    }
    const receipt = engine.getReceipt(txHash);
    if (!receipt) {
      res.status(404).json({ error: 'Transaction receipt not found' });
      return;
    }
    res.json({ receipt });
  });

  // Unknown API endpoints return JSON 404 rather than SPA fallback
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Setup Vite middleware (dev) or static dist serving (prod)
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  const authenticatedSockets = new Map<WebSocket, string>();

  const broadcast = (data: unknown) => {
    const payload = JSON.stringify(data);
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    });
  };

  engine.onEvent((evt) => {
    const payload = JSON.stringify(evt);
    const targetLower = evt.walletAddress.toLowerCase();
    wss.clients.forEach((client) => {
      if (client.readyState !== WebSocket.OPEN) return;
      const boundAddr = authenticatedSockets.get(client);
      if (boundAddr && boundAddr.toLowerCase() === targetLower) {
        client.send(payload);
      }
    });
  });

  wss.on('connection', (ws, req) => {
    if (!isSameOriginWebSocket(req)) {
      ws.close(1008, 'Origin mismatch');
      return;
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: unknown; token?: unknown };
        if (msg?.type === 'auth' && typeof msg.token === 'string') {
          const verifiedAddr = verifySessionToken(msg.token);
          if (verifiedAddr) {
            authenticatedSockets.set(ws, verifiedAddr);
          } else {
            authenticatedSockets.delete(ws);
          }
        } else if (msg?.type === 'auth:logout') {
          authenticatedSockets.delete(ws);
        }
      } catch {
        // Ignore malformed WS message
      }
    });

    ws.on('close', () => {
      authenticatedSockets.delete(ws);
    });

    ws.send(
      JSON.stringify({
        type: 'market:tick',
        markets: engine.getMarketsSnapshot(),
        pool: engine.getPoolSnapshot(),
        staking: engine.getStakingSnapshot(),
        risk: engine.getRiskSnapshot(),
        recentLiquidations: engine.getRecentLiquidations(),
        leaderboard: engine.getLeaderboard(),
        timestamp: Date.now(),
      })
    );
  });

  // 0.005-second (5ms / 200Hz) high-frequency price stream for live chart updates
  setInterval(() => {
    if (wss.clients.size === 0) return;
    oracle.tickSubSecond();
    const tickers = oracle.getTickers();
    broadcast({
      type: 'price:tick',
      prices: {
        BTC: tickers.BTC.markPrice,
        ETH: tickers.ETH.markPrice,
        SOL: tickers.SOL.markPrice,
      },
      timestamp: Date.now(),
    });
  }, 5);

  // 250ms full market snapshot + liquidation/TP-SL/limit keeper cycle
  setInterval(() => {
    if (wss.clients.size === 0) {
      oracle.tickSubSecond();
    }
    engine.runRiskAndLiquidationCycle();
    broadcast({
      type: 'market:tick',
      markets: engine.getMarketsSnapshot(),
      pool: engine.getPoolSnapshot(),
      staking: engine.getStakingSnapshot(),
      risk: engine.getRiskSnapshot(),
      recentLiquidations: engine.getRecentLiquidations(),
      leaderboard: engine.getLeaderboard(),
      timestamp: Date.now(),
    });
  }, 250);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[perax.trade] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[perax.trade] Fatal startup error:', err);
  process.exit(1);
});
