export type AssetSymbol = 'BTC' | 'ETH' | 'SOL';
export type Side = 'LONG' | 'SHORT';
export type OrderType = 'MARKET' | 'LIMIT';
export type Timeframe = '0.005s' | '1s' | '1m' | '5m' | '15m' | '1h' | '4h' | '1d';
export type Language = 'en' | 'zh';

export interface MarketTicker {
  symbol: AssetSymbol;
  pair: string;
  name: string;
  oracleSource: string;
  markPrice: number;
  indexPrice: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  fundingRate8h: number;
  nextFundingAt: number;
  longOpenInterestUsd: number;
  shortOpenInterestUsd: number;
  maxOpenInterestUsd: number;
  maxLeverage: number;
  maintenanceMarginRate: number;
  priceDecimals: number;
  updatedAt: number;
}

export interface Candle {
  time: number; // unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Position {
  id: string;
  walletAddress: string;
  symbol: AssetSymbol;
  side: Side;
  sizeAsset: number;
  sizeUsd: number;
  collateralUsd: number;
  leverage: number;
  entryPrice: number;
  markPrice: number;
  liquidationPrice: number;
  takeProfit: number | null;
  stopLoss: number | null;
  unrealizedPnl: number;
  unrealizedRoe: number;
  fundingPaid: number;
  openFee: number;
  txHash: string;
  blockNumber: number;
  openedAt: number;
}

export interface LimitOrder {
  id: string;
  walletAddress: string;
  symbol: AssetSymbol;
  side: Side;
  orderType: 'LIMIT';
  collateralUsd: number;
  leverage: number;
  limitPrice: number;
  takeProfit: number | null;
  stopLoss: number | null;
  sizeUsd: number;
  status: 'OPEN' | 'FILLED' | 'CANCELLED';
  txHash: string;
  createdAt: number;
}

export type TradeAction =
  | 'OPEN'
  | 'CLOSE'
  | 'PARTIAL_CLOSE'
  | 'LIQUIDATION'
  | 'LIMIT_FILL'
  | 'DEPOSIT'
  | 'WITHDRAW'
  | 'LP_STAKE'
  | 'LP_UNSTAKE'
  | 'SYNT_STAKE'
  | 'SYNT_UNSTAKE'
  | 'STAKING_CLAIM'
  | 'TREASURY_CLAIM';

export interface TradeRecord {
  id: string;
  walletAddress: string;
  symbol: AssetSymbol | 'USDC' | 'SLP' | 'PER' | 'SYNT';
  side: Side | 'NEUTRAL';
  action: TradeAction;
  price: number;
  sizeUsd: number;
  collateralUsd: number;
  leverage: number;
  feeUsd: number;
  realizedPnl: number;
  syntReward?: number;
  txHash: string;
  blockNumber: number;
  timestamp: number;
  verified: boolean;
  note?: string;
}

export interface WalletAccount {
  address: string;
  mode: 'EIP1193';
  chainId: number;
  walletUsdcBalance: number;
  nativeHypeBalance: number;
  vaultUsdcBalance: number;
  slpBalance: number;
  syntBalance: number;
  stakedSyntBalance: number;
  syntRewardDebt: number;
  pendingSyntUsdcReward: number;
  claimableSyntUsdc: number;
  totalSyntEarnedFromLosses: number;
  totalLossOffsetUsd: number;
  lossMiningMultiplier: number;
  totalRealizedPnl: number;
  totalVolumeUsd: number;
  totalFeesPaid: number;
  createdAt: number;
  lastSyncedAt?: number;
}

export interface StakingPoolState {
  totalStakedSynt: number;
  totalSyntMintedFromLosses: number;
  accUsdcPerSynt: number;
  distributedUsdcRewards: number;
  pendingUnallocatedUsdc: number;
  feeShareRate: number;
  baseSyntPerLossUsd: number;
  stakersCount: number;
  estimatedApr: number;
}

export interface LiquidityPoolState {
  tvlUsd: number;
  availableLiquidityUsd: number;
  reservedOiUsd: number;
  utilizationRate: number;
  slpTotalSupply: number;
  slpPrice: number;
  apr24h: number;
  traderNetPnlOffsetUsd: number;
  maxUtilizationRate: number;
  insuranceFundUsd: number;
}

export interface RiskSnapshot {
  oracleHealthy: boolean;
  oracleSource: string;
  circuitBreakerActive: boolean;
  globalLongOiUsd: number;
  globalShortOiUsd: number;
  activePositionsCount: number;
  liquidations24hCount: number;
  lastBlockNumber: number;
  chainId: number;
  rpcUrl: string;
}

export interface TxReceipt {
  txHash: string;
  blockNumber: number;
  chainId: number;
  network: string;
  contractAddress: string;
  method: string;
  from: string;
  status: 'CONFIRMED';
  settlementType?: 'ONCHAIN_HYPEREVM' | 'ENGINE_LEDGER';
  gasUsed: string;
  timestamp: number;
  payloadHash: string;
  record?: TradeRecord;
}

export interface LeaderboardEntry {
  rank: number;
  walletAddress: string;
  totalPnl: number;
  realizedPnl: number;
  unrealizedPnl: number;
  totalVolumeUsd: number;
  winRate: number;
  tradesCount: number;
  activePositions: number;
}

export interface ServerTickMessage {
  type: 'market:tick';
  markets: Record<AssetSymbol, MarketTicker>;
  pool: LiquidityPoolState;
  staking: StakingPoolState;
  risk: RiskSnapshot;
  recentLiquidations: TradeRecord[];
  leaderboard: LeaderboardEntry[];
  timestamp: number;
}

export interface ServerEventMessage {
  type: 'position:liquidated' | 'order:filled' | 'position:tpsl' | 'trade:executed';
  walletAddress: string;
  record: TradeRecord;
  message: string;
}

export interface ServerPriceTickMessage {
  type: 'price:tick';
  prices: Record<AssetSymbol, number>;
  timestamp: number;
}
