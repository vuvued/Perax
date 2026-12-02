import {
  AssetSymbol,
  Candle,
  LeaderboardEntry,
  LimitOrder,
  LiquidityPoolState,
  MarketTicker,
  Position,
  RiskSnapshot,
  Side,
  StakingPoolState,
  Timeframe,
  TradeRecord,
  TxReceipt,
  WalletAccount,
} from '../types/syntra';

let authToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...(options?.headers as Record<string, string> | undefined),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401) {
      authToken = null;
      if (!url.startsWith('/api/wallet/connect')) {
        onUnauthorizedHandler?.();
      }
    }
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface AccountBundle {
  account: WalletAccount;
  positions: Position[];
  orders: LimitOrder[];
  trades: TradeRecord[];
}

export const api = {
  setAuthToken: (token: string | null) => {
    authToken = token;
  },

  getAuthToken: () => authToken,

  setUnauthorizedHandler: (handler: (() => void) | null) => {
    onUnauthorizedHandler = handler;
  },

  getMarkets: () =>
    request<{
      markets: Record<AssetSymbol, MarketTicker>;
      pool: LiquidityPoolState;
      staking: StakingPoolState;
      risk: RiskSnapshot;
      recentLiquidations: TradeRecord[];
      leaderboard: LeaderboardEntry[];
    }>('/api/markets'),

  getCandles: (symbol: AssetSymbol, timeframe: Timeframe, before?: number) =>
    request<{ symbol: AssetSymbol; timeframe: Timeframe; candles: Candle[] }>(
      `/api/candles?symbol=${symbol}&timeframe=${timeframe}${before ? `&before=${before}` : ''}`
    ),

  connectWallet: (address: string, signature: string, message: string, chainId?: number) =>
    request<AccountBundle & { token: string }>('/api/wallet/connect', {
      method: 'POST',
      body: JSON.stringify({ address, signature, message, chainId }),
    }),

  getAccount: (address: string) => request<AccountBundle>(`/api/wallet/${address}`),

  refreshBalances: (address: string) =>
    request<AccountBundle>('/api/wallet/refresh', {
      method: 'POST',
      body: JSON.stringify({ address }),
    }),

  getDepositTarget: (address: string) =>
    request<{ target: string }>(`/api/wallet/deposit-target?address=${encodeURIComponent(address)}`),

  depositToVault: (address: string, txHash: string) =>
    request<AccountBundle & { record: TradeRecord }>('/api/wallet/deposit', {
      method: 'POST',
      body: JSON.stringify({ address, txHash }),
    }),

  withdrawFromVault: (address: string, amount: number) =>
    request<AccountBundle & { record: TradeRecord }>('/api/wallet/withdraw', {
      method: 'POST',
      body: JSON.stringify({ address, amount }),
    }),

  openPosition: (payload: {
    walletAddress: string;
    symbol: AssetSymbol;
    side: Side;
    collateralUsd: number;
    leverage: number;
    takeProfit?: number | null;
    stopLoss?: number | null;
  }) =>
    request<{
      position: Position;
      record: TradeRecord;
      bundle: AccountBundle;
      pool: LiquidityPoolState;
      markets: Record<AssetSymbol, MarketTicker>;
    }>('/api/trade/open', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  closePosition: (walletAddress: string, positionId: string, ratio = 1) =>
    request<{
      record: TradeRecord;
      bundle: AccountBundle;
      pool: LiquidityPoolState;
      markets: Record<AssetSymbol, MarketTicker>;
    }>('/api/trade/close', {
      method: 'POST',
      body: JSON.stringify({ walletAddress, positionId, ratio }),
    }),

  updateTpSl: (
    walletAddress: string,
    positionId: string,
    takeProfit: number | null,
    stopLoss: number | null
  ) =>
    request<{ position: Position; bundle: AccountBundle }>('/api/trade/tpsl', {
      method: 'POST',
      body: JSON.stringify({ walletAddress, positionId, takeProfit, stopLoss }),
    }),

  placeLimitOrder: (payload: {
    walletAddress: string;
    symbol: AssetSymbol;
    side: Side;
    collateralUsd: number;
    leverage: number;
    limitPrice: number;
    takeProfit?: number | null;
    stopLoss?: number | null;
  }) =>
    request<{ order: LimitOrder; bundle: AccountBundle }>('/api/orders/limit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelLimitOrder: (walletAddress: string, orderId: string) =>
    request<{ bundle: AccountBundle }>(
      `/api/orders/${orderId}?walletAddress=${encodeURIComponent(walletAddress)}`,
      { method: 'DELETE' }
    ),

  stakeLiquidity: (walletAddress: string, txHash: string) =>
    request<{ account: WalletAccount; pool: LiquidityPoolState; bundle: AccountBundle }>(
      '/api/pool/stake',
      {
        method: 'POST',
        body: JSON.stringify({ walletAddress, txHash }),
      }
    ),

  unstakeLiquidity: (walletAddress: string, slpAmount: number) =>
    request<{ account: WalletAccount; pool: LiquidityPoolState; bundle: AccountBundle }>(
      '/api/pool/unstake',
      {
        method: 'POST',
        body: JSON.stringify({ walletAddress, slpAmount }),
      }
    ),

  stakeSynt: (walletAddress: string, amount: number) =>
    request<{
      account: WalletAccount;
      staking: StakingPoolState;
      record: TradeRecord;
      bundle: AccountBundle;
    }>('/api/staking/stake', {
      method: 'POST',
      body: JSON.stringify({ walletAddress, amount }),
    }),

  unstakeSynt: (walletAddress: string, amount: number) =>
    request<{
      account: WalletAccount;
      staking: StakingPoolState;
      record: TradeRecord;
      bundle: AccountBundle;
    }>('/api/staking/unstake', {
      method: 'POST',
      body: JSON.stringify({ walletAddress, amount }),
    }),

  claimStakingYield: (walletAddress: string) =>
    request<{
      account: WalletAccount;
      staking: StakingPoolState;
      record: TradeRecord;
      claimedUsd: number;
      bundle: AccountBundle;
    }>('/api/staking/claim', {
      method: 'POST',
      body: JSON.stringify({ walletAddress }),
    }),

  getReceipt: (txHash: string) => request<{ receipt: TxReceipt }>(`/api/tx/${txHash}`),
};
