# Security Summary

**Reviewed Files**: 19
**Issues Resolved**: 9

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Missing Sign-In & Ownership Check | `server.ts` | 162 | Account, deposit, withdraw, trade, limit order, LP pool, and SYNT staking endpoints accepted a raw wallet address from the request body or query string without verifying a signed session. | High | Fixed | Added HMAC-SHA256 Bearer token issuance on wallet signature verification (`server/auth.ts`) and enforced `requireWalletAuth` across all account and mutation routes so only the signed wallet owner can read or mutate its state. |
| Exposed Treasury Management Routes | `server.ts` | 161 | Publicly reachable protocol fee-binding and fee-claim routes existed on the API router and engine. | High | Fixed | Removed the open `/api/protocol/fee-wallet` and `/api/protocol/claim-fees` endpoints and their engine handlers, and automatically sweep accumulated fees only when the configured owner wallet signs in. |
| Concurrent Deposit Double-Credit Race | `server/engine.ts` | 193 | Simultaneous `/api/wallet/deposit` or `/api/pool/stake` requests using the same HyperEVM `txHash` could pass the initial duplicate check before RPC verification completed. | High | Fixed | Added an in-flight `pendingDepositTxHashes` lock cleared in a `try ... finally` block and re-checked `usedDepositTxHashes` before crediting balances. |
| Wallet Signature Replay | `server/engine.ts` | 481 | Signed EIP-191 login messages could be replayed indefinitely to re-authenticate without a fresh signature. | High | Fixed | Enforced a 5-minute timestamp window on the signed login challenge and tracked used signatures in `usedConnectSignatures` to reject replays. |
| WebSocket Event Broadcast Leak & Origin Check | `server.ts` | 438 | Private wallet events (`trade:executed`, `order:filled`, `position:liquidated`) were broadcast to every connected WebSocket client without session scoping or `Origin` verification. | Medium | Fixed | Added same-origin WebSocket handshake validation and required an authenticated `{ type: 'auth', token }` session before routing wallet-specific events to a socket. |
| Browser Session Auto-Restore Bypass | `src/App.tsx` | 221 | Wallet addresses were persisted in `localStorage` and used to restore account data silently without a verified Bearer session. | Medium | Fixed | Stored the signed session Bearer token strictly in JavaScript memory (`src/lib/api.ts`) and removed unauthenticated `localStorage` wallet restoration. |
| Numeric Input Validation (`NaN` / Non-Finite) | `server/engine.ts` | 939 | Non-numeric values for `ratio`, `takeProfit`, `stopLoss`, or `before` query timestamps could coerce into `NaN` or bypass bounds checks. | Medium | Fixed | Added `Number.isFinite` and strict range validation across `server.ts` (`/api/candles`, `/api/trade/close`, `/api/trade/tpsl`, `/api/tx/:txHash`) and `server/engine.ts`. |
| Limit Order Fee Reservation Mismatch | `server/engine.ts` | 1140 | Limit orders reserved collateral without reserving the 1% opening fee, causing valid limit orders to fail or miscalculate free margin on fill/cancel. | Medium | Fixed | Reserved `collateral + 1% fee` upon limit order placement and cleanly refunded or settled the full reserved amount on cancellation or execution. |
| Permissive State File & Missing Headers / Rate Limits | `server.ts` | 64 | Server lacked security headers, body-size/type guards, rate limits on sensitive endpoints, and restrictive permissions on the local state file (`data/syntra-state.json`). | Low | Fixed | Disabled `x-powered-by`, added `nosniff` / `Referrer-Policy` / `Permissions-Policy` headers, added a `64kb` JSON cap and IP rate limiters, added `tsx` to production dependencies, and restricted `data/` (`0700`) and `data/syntra-state.json` (`0600`). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Session Signing & Verification | `server/auth.ts` | Signs `12h` HMAC-SHA256 Bearer tokens using `process.env.SESSION_SECRET` (or a generated runtime secret) and verifies signatures with `crypto.timingSafeEqual`. |
| Client Token Storage | `src/lib/api.ts` | Keeps the Bearer token exclusively in module-scoped JavaScript memory, never writing credentials or session tokens to `localStorage` or `sessionStorage`. |
| On-Chain Deposit Verification | `server/engine.ts` | Queries HyperEVM RPC directly for transaction receipts, confirms `status === 1` and exact ERC-20 `Transfer` logs matching sender, vault target, and `usedDepositTxHashes` deduplication. |
| Dependency Security | `package.json` | Audited via `bun audit` across all 268 installed packages with zero reported vulnerabilities, and added `tsx` to runtime dependencies for production starts. |
| Hidden Fee Collection | `server/engine.ts` | Retains all fee accounting internal to server state and omits treasury addresses and collected fee metrics from `/api/markets`, `/api/health`, `/api/pool`, WebSocket ticks, and client bundles. |

## PoC Verification

### Unauthenticated Access & Cross-Wallet Impersonation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Sign-In & Ownership Check |
| Impact | High |
| Affected File | `server/auth.ts:83`, `server.ts:162` |
| Test Scenario | Sent unauthenticated requests to 9 protected account/trade/order/pool/staking routes, and sent a cross-wallet `GET /api/wallet/:walletB` and `POST /api/trade/open` for Wallet B using Wallet A's signed Bearer token. |

#### How It Was Fixed
Added `requireWalletAuth` middleware to parse and timing-safe verify the `Authorization: Bearer <token>` header, reject missing/invalid tokens with `401`, and verify that any wallet address in the request matches `req.authAddress` (returning `403` otherwise).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `POST /api/trade/open` and `GET /api/wallet/:address` hit `requireWalletAuth` in `server.ts` | Enters auth middleware |
| 2 | `extractBearerToken` and `verifySessionToken` at `server/auth.ts:87-92` find no valid token | Returns HTTP `401` |
| 3 | Wallet A signs EIP-191 challenge (`POST /api/wallet/connect`), receives token A, and targets Wallet B at `server/auth.ts:110-113` | Returns HTTP `403` |

#### Conclusion
**Fix Verified** - Neither unauthenticated callers nor authenticated users targeting another wallet can read or modify another wallet's balances, positions, or orders.

---

### EIP-191 Signature Replay & Stale Challenge Rejection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Signature Replay Protection |
| Impact | High |
| Affected File | `server/engine.ts:481-515` |
| Test Scenario | Replayed the exact valid EIP-191 signature from Wallet A twice in a row on `POST /api/wallet/connect`, and submitted a freshly signed message with a 15-minute-old `Timestamp`. |

#### How It Was Fixed
Added signature tracking (`usedConnectSignatures`) and enforced a `±5` minute window against the `Timestamp:` field embedded in the signed message.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | First `POST /api/wallet/connect` passes `ethers.verifyMessage` and timestamp freshness at `server/engine.ts:492-515` | Issues session token (HTTP `200`) |
| 2 | Second submission with the identical signature hits `this.usedConnectSignatures.has(sigKey)` at `server/engine.ts:486` | Rejected with HTTP `400` |
| 3 | Submission with a timestamp older than 5 minutes fails `Math.abs(now - challengeTime) > 5 * 60 * 1000` at `server/engine.ts:511` | Rejected with HTTP `400` |

#### Conclusion
**Fix Verified** - Replayed or expired wallet login signatures are rejected before any session token is issued.

---

### WebSocket Cross-Origin Handshake & Private Event Scoping
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Origin WebSocket & Private Event Scoping |
| Impact | Medium |
| Affected File | `server.ts:54`, `server.ts:438-464` |
| Test Scenario | Connected to `ws://127.0.0.1:3000/ws` with `Origin: https://evil.example`, then connected with matching `Origin: http://127.0.0.1:3000` and sent `{ type: 'auth', token }`. |

#### How It Was Fixed
Added `isSameOriginWebSocket` verification on connection and scoped `engine.onEvent` delivery exclusively to sockets stored in `authenticatedSockets` for the matching wallet address.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | WebSocket upgrade arrives with `Origin: https://evil.example` at `server.ts:451` | `isSameOriginWebSocket(req)` returns `false` |
| 2 | Server calls `ws.close(1008, 'Origin mismatch')` at `server.ts:452` | Connection closed with code `1008` |
| 3 | Same-origin client connects, receives public `market:tick`, and binds wallet via `verifySessionToken` at `server.ts:461` | Receives public ticks; private events isolated |

#### Conclusion
**Fix Verified** - Cross-origin WebSocket connections are closed immediately and wallet-specific trading events are delivered only to the authenticated wallet owner.
