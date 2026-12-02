import { ethers } from 'ethers';
import {
  AssetSymbol,
  LeaderboardEntry,
  LimitOrder,
  LiquidityPoolState,
  MarketTicker,
  Position,
  RiskSnapshot,
  ServerEventMessage,
  Side,
  StakingPoolState,
  TradeAction,
  TradeRecord,
  TxReceipt,
  WalletAccount,
} from '../src/types/syntra';
import {
  HYPEREVM_CONFIG,
  HYPEREVM_USDC_ADDRESS,
  HYPEREVM_USDC_DECIMALS,
  SYNTRA_CONTRACTS,
} from '../src/data/contracts';
import { oracle } from './oracle';
import {
  getProtocolTreasuryAddress,
  getVaultDepositAddress,
  isOwnerWalletConfigured,
  store,
} from './store';

const TRADING_FEE_RATE = 0.01; // 1% trading fee on margin collateral (supports up to 1000x leverage)
const LIQUIDATION_FEE_RATE = 0.005; // 0.5% of liquidated collateral split 50/50 Insurance & PER Stakers
const TREASURY_FEE_SHARE = 1.0; // 100% of trading fees -> Owner Wallet
const STAKING_LIQ_SHARE = 0.5; // 50% of liquidation penalties -> PER Stakers
const LOSS_MINING_SYNT_PER_USD = 10; // Base 10 PER minted per $1 realized trading loss

const ERC20_ABI = [
  'function balanceOf(address owner) view returns (uint256)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
];

const ERC20_IFACE = new ethers.Interface(ERC20_ABI);

const RPC_URL = process.env.HYPEREVM_RPC_URL || HYPEREVM_CONFIG.rpcUrl;
const rpcProvider = new ethers.JsonRpcProvider(RPC_URL, {
  chainId: HYPEREVM_CONFIG.chainId,
  name: HYPEREVM_CONFIG.chainName,
});
const usdcReadContract = new ethers.Contract(HYPEREVM_USDC_ADDRESS, ERC20_ABI, rpcProvider);

function normalizeAddress(addr: string): string {
  const trimmed = addr.trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(trimmed)) {
    throw new Error('Invalid EVM wallet address format');
  }
  return ethers.getAddress(trimmed.toLowerCase());
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function generateLedgerReceipt(
  method: string,
  from: string,
  contractId: 'vault' | 'pool' | 'oracle' | 'staking',
  payload: Record<string, unknown>
): { txHash: string; blockNumber: number; receipt: TxReceipt } {
  const state = store.getState();
  const blockNumber = state.blockNumber;
  const contract = SYNTRA_CONTRACTS.find((c) => c.id === contractId) || SYNTRA_CONTRACTS[0];
  const encoded = JSON.stringify({
    chainId: HYPEREVM_CONFIG.chainId,
    blockNumber,
    contract: contract.address,
    method,
    from,
    payload,
    nonce: Math.random(),
  });
  const payloadHash = ethers.keccak256(ethers.toUtf8Bytes(encoded));
  const txHash = ethers.keccak256(
    ethers.toUtf8Bytes(`${payloadHash}:${Date.now()}:${blockNumber}`)
  );

  const receipt: TxReceipt = {
    txHash,
    blockNumber,
    chainId: HYPEREVM_CONFIG.chainId,
    network: HYPEREVM_CONFIG.chainName,
    contractAddress: contract.address,
    method,
    from,
    status: 'CONFIRMED',
    settlementType: 'ENGINE_LEDGER',
    gasUsed: '0 (Off-chain Engine Settlement)',
    timestamp: Date.now(),
    payloadHash,
  };
  state.receipts[txHash] = receipt;
  return { txHash, blockNumber, receipt };
}

function computePositionMetrics(pos: Position, markPrice: number): Position {
  const priceDelta = pos.side === 'LONG' ? markPrice - pos.entryPrice : pos.entryPrice - markPrice;
  const unrealizedPnl = Number((priceDelta * pos.sizeAsset).toFixed(2));
  const unrealizedRoe =
    pos.collateralUsd > 0 ? Number(((unrealizedPnl / pos.collateralUsd) * 100).toFixed(2)) : 0;
  return {
    ...pos,
    markPrice,
    unrealizedPnl,
    unrealizedRoe,
  };
}

function computeLiquidationPrice(
  entryPrice: number,
  side: Side,
  leverage: number,
  maintenanceMarginRate: number
): number {
  const bufferRatio = Math.max(0.0004, 1 / leverage - maintenanceMarginRate);
  const raw = side === 'LONG' ? entryPrice * (1 - bufferRatio) : entryPrice * (1 + bufferRatio);
  return Number(Math.max(0.01, raw).toFixed(2));
}

export class SyntraTradingEngine {
  private eventListeners: Array<(evt: ServerEventMessage) => void> = [];
  private pendingDepositTxHashes: Set<string> = new Set();
  private usedConnectSignatures: Map<string, number> = new Map();

  public onEvent(listener: (evt: ServerEventMessage) => void): void {
    this.eventListeners.push(listener);
  }

  private emitEvent(evt: ServerEventMessage): void {
    for (const fn of this.eventListeners) {
      try {
        fn(evt);
      } catch (err) {
        console.error('[perax.trade Engine] Event listener error:', err);
      }
    }
  }

  public async syncChainBlockNumber(): Promise<void> {
    try {
      const latest = await rpcProvider.getBlockNumber();
      if (Number.isFinite(latest) && latest > 0) {
        store.getState().blockNumber = latest;
      }
    } catch {
      // Keep last known block number on transient RPC error
    }
  }

  private async fetchOnChainBalances(address: string): Promise<{
    usdcBalance: number;
    hypeBalance: number;
    blockNumber: number;
  }> {
    const [rawUsdc, rawHype, latestBlock] = await Promise.all([
      usdcReadContract.balanceOf(address) as Promise<bigint>,
      rpcProvider.getBalance(address),
      rpcProvider.getBlockNumber(),
    ]);
    if (Number.isFinite(latestBlock) && latestBlock > 0) {
      store.getState().blockNumber = latestBlock;
    }
    const usdcBalance = Number(Number(ethers.formatUnits(rawUsdc, HYPEREVM_USDC_DECIMALS)).toFixed(4));
    const hypeBalance = Number(Number(ethers.formatEther(rawHype)).toFixed(6));
    return {
      usdcBalance,
      hypeBalance,
      blockNumber: store.getState().blockNumber,
    };
  }

  private async verifyOnChainUsdcTransfer(
    txHash: string,
    expectedFrom: string,
    expectedTo: string,
    minAmountUsd = 0.01
  ): Promise<{ amountUsd: number; blockNumber: number; gasUsed: string }> {
    const normalizedHash = txHash.trim();
    if (!/^0x[a-fA-F0-9]{64}$/.test(normalizedHash)) {
      throw new Error('Invalid HyperEVM transaction hash format.');
    }

    const txKey = normalizedHash.toLowerCase();
    const state = store.getState();
    if (state.usedDepositTxHashes.includes(txKey) || this.pendingDepositTxHashes.has(txKey)) {
      throw new Error('This HyperEVM transaction has already been credited or is processing.');
    }

    this.pendingDepositTxHashes.add(txKey);
    try {
      let receipt = await rpcProvider.getTransactionReceipt(normalizedHash);
      for (let attempt = 0; !receipt && attempt < 4; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        receipt = await rpcProvider.getTransactionReceipt(normalizedHash);
      }
      if (!receipt) {
        throw new Error(
          'Transaction not found on HyperEVM Mainnet yet. Wait for block confirmation and retry.'
        );
      }
      if (receipt.status !== 1) {
        throw new Error('On-chain HyperEVM transaction reverted.');
      }

      let matchedRaw = 0n;
      const usdcAddrLower = HYPEREVM_USDC_ADDRESS.toLowerCase();
      const fromLower = expectedFrom.toLowerCase();
      const toLower = expectedTo.toLowerCase();

      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== usdcAddrLower) continue;
        try {
          const parsed = ERC20_IFACE.parseLog({
            topics: log.topics as string[],
            data: log.data,
          });
          if (parsed && parsed.name === 'Transfer') {
            const from = String(parsed.args[0]).toLowerCase();
            const to = String(parsed.args[1]).toLowerCase();
            const value = BigInt(parsed.args[2]);
            if (from === fromLower && to === toLower) {
              matchedRaw += value;
            }
          }
        } catch {
          // Ignore non-ERC20 Transfer logs
        }
      }

      if (matchedRaw <= 0n) {
        throw new Error(
          `No valid HyperEVM USDC transfer to the perax.trade Margin Vault found in tx ${normalizedHash}.`
        );
      }

      const centScale = 10n ** BigInt(Math.max(0, HYPEREVM_USDC_DECIMALS - 2));
      const amountUsd = Number(matchedRaw / centScale) / 100;
      if (amountUsd < minAmountUsd) {
        throw new Error(
          minAmountUsd >= 10
            ? `Minimum LP deposit is ${minAmountUsd} USDC.`
            : 'Transferred USDC amount is below 0.01 USDC minimum.'
        );
      }

      if (state.usedDepositTxHashes.includes(txKey)) {
        throw new Error('This HyperEVM transaction has already been credited.');
      }
      state.usedDepositTxHashes.push(txKey);
      if (Number.isFinite(receipt.blockNumber) && receipt.blockNumber > state.blockNumber) {
        state.blockNumber = receipt.blockNumber;
      }

      return {
        amountUsd,
        blockNumber: receipt.blockNumber,
        gasUsed: receipt.gasUsed.toString(),
      };
    } finally {
      this.pendingDepositTxHashes.delete(txKey);
    }
  }

  private recomputePoolAndOi(): void {
    const state = store.getState();
    const tickers = oracle.getTickers();
    const assets: AssetSymbol[] = ['BTC', 'ETH', 'SOL'];

    for (const sym of assets) {
      tickers[sym].longOpenInterestUsd = 0;
      tickers[sym].shortOpenInterestUsd = 0;
    }

    let totalOi = 0;
    for (const pos of state.positions) {
      totalOi += pos.sizeUsd;
      if (pos.side === 'LONG') {
        tickers[pos.symbol].longOpenInterestUsd += pos.sizeUsd;
      } else {
        tickers[pos.symbol].shortOpenInterestUsd += pos.sizeUsd;
      }
    }

    state.pool.reservedOiUsd = Number(totalOi.toFixed(2));
    state.pool.availableLiquidityUsd = Number(
      Math.max(0, state.pool.tvlUsd - state.pool.reservedOiUsd).toFixed(2)
    );
    state.pool.utilizationRate =
      state.pool.tvlUsd > 0 ? Number((state.pool.reservedOiUsd / state.pool.tvlUsd).toFixed(4)) : 0;
    state.pool.slpPrice =
      state.pool.slpTotalSupply > 0
        ? Number((state.pool.tvlUsd / state.pool.slpTotalSupply).toFixed(4))
        : 1.0;
    state.pool.apr24h =
      state.pool.tvlUsd > 0
        ? Number((((state.pool.insuranceFundUsd * 0.5) / state.pool.tvlUsd) * 365 * 100).toFixed(2))
        : 0;

    const staking = state.staking;
    const stakersCount = Object.values(state.accounts).filter((a) => a.stakedSyntBalance > 0).length;
    staking.stakersCount = stakersCount;
    staking.feeShareRate = STAKING_LIQ_SHARE;
    staking.baseSyntPerLossUsd = LOSS_MINING_SYNT_PER_USD;
    const notionalStakedUsd = staking.totalStakedSynt * 0.1;
    staking.estimatedApr =
      notionalStakedUsd > 0
        ? Math.min(
            999.99,
            Number(((staking.distributedUsdcRewards / notionalStakedUsd) * 365 * 100).toFixed(2))
          )
        : 0;
  }

  private collectTradingFeeToOwner(feeUsd: number): void {
    if (feeUsd <= 0) return;
    const state = store.getState();
    state.internalCumulativeFeesUsd = Number(
      ((state.internalCumulativeFeesUsd ?? 0) + feeUsd).toFixed(2)
    );
    state.internalTreasuryFeesUsd = Number(
      ((state.internalTreasuryFeesUsd ?? 0) + feeUsd).toFixed(2)
    );

    const ownerAddr = getProtocolTreasuryAddress(state.ownerTreasuryAddress);
    const ownerBound = isOwnerWalletConfigured(state.ownerTreasuryAddress);
    const ownerAccount = ownerBound ? state.accounts[ownerAddr] : undefined;

    if (ownerAccount) {
      // Credit 100% of trading fee directly to the bound owner's account balance
      ownerAccount.vaultUsdcBalance = Number((ownerAccount.vaultUsdcBalance + feeUsd).toFixed(2));
    } else {
      state.internalUnclaimedTreasuryFeesUsd = Number(
        ((state.internalUnclaimedTreasuryFeesUsd ?? 0) + feeUsd).toFixed(2)
      );
    }
  }

  private getLossBoostMultiplier(stakedSynt: number): number {
    if (stakedSynt >= 50_000) return 2.0;
    if (stakedSynt >= 10_000) return 1.5;
    if (stakedSynt >= 1_000) return 1.25;
    return 1.0;
  }

  private syncAccountStakingMetrics(account: WalletAccount): void {
    const staking = store.getState().staking;
    const accrued = Math.max(
      0,
      account.stakedSyntBalance * staking.accUsdcPerSynt - account.syntRewardDebt
    );
    account.claimableSyntUsdc = Number((account.pendingSyntUsdcReward + accrued).toFixed(4));
    account.lossMiningMultiplier = this.getLossBoostMultiplier(account.stakedSyntBalance);
  }

  private allocateStakingLiqFee(liqPenaltyUsd: number): void {
    const stakingCut = Number((liqPenaltyUsd * STAKING_LIQ_SHARE).toFixed(4));
    if (stakingCut <= 0) return;
    const staking = store.getState().staking;
    if (staking.totalStakedSynt > 0) {
      const toDistribute = stakingCut + staking.pendingUnallocatedUsdc;
      staking.pendingUnallocatedUsdc = 0;
      staking.accUsdcPerSynt += toDistribute / staking.totalStakedSynt;
      staking.distributedUsdcRewards = Number(
        (staking.distributedUsdcRewards + toDistribute).toFixed(4)
      );
    } else {
      staking.pendingUnallocatedUsdc = Number(
        (staking.pendingUnallocatedUsdc + stakingCut).toFixed(4)
      );
    }
  }

  public getMarketsSnapshot(): Record<AssetSymbol, MarketTicker> {
    this.recomputePoolAndOi();
    return oracle.getTickers();
  }

  public getPoolSnapshot(): LiquidityPoolState {
    this.recomputePoolAndOi();
    return store.getState().pool;
  }

  public getStakingSnapshot(): StakingPoolState {
    this.recomputePoolAndOi();
    return store.getState().staking;
  }

  public getRiskSnapshot(): RiskSnapshot {
    const state = store.getState();
    const tickers = this.getMarketsSnapshot();
    const globalLongOiUsd =
      tickers.BTC.longOpenInterestUsd +
      tickers.ETH.longOpenInterestUsd +
      tickers.SOL.longOpenInterestUsd;
    const globalShortOiUsd =
      tickers.BTC.shortOpenInterestUsd +
      tickers.ETH.shortOpenInterestUsd +
      tickers.SOL.shortOpenInterestUsd;

    const oneDayAgo = Date.now() - 86_400_000;
    const liquidations24hCount = state.trades.filter(
      (t) => t.action === 'LIQUIDATION' && t.timestamp >= oneDayAgo
    ).length;

    return {
      oracleHealthy: oracle.isHealthy(),
      oracleSource: oracle.getSourceLabel(),
      circuitBreakerActive: false,
      globalLongOiUsd: Number(globalLongOiUsd.toFixed(2)),
      globalShortOiUsd: Number(globalShortOiUsd.toFixed(2)),
      activePositionsCount: state.positions.length,
      liquidations24hCount,
      lastBlockNumber: state.blockNumber,
      chainId: HYPEREVM_CONFIG.chainId,
      rpcUrl: RPC_URL,
    };
  }

  public getRecentLiquidations(): TradeRecord[] {
    return store
      .getState()
      .trades.filter((t) => t.action === 'LIQUIDATION')
      .slice(0, 30);
  }

  public getLeaderboard(): LeaderboardEntry[] {
    const state = store.getState();
    const tickers = oracle.getTickers();
    const ownerTreasuryLower = getProtocolTreasuryAddress(state.ownerTreasuryAddress).toLowerCase();
    const ownerVaultLower = getVaultDepositAddress(
      state.ownerVaultAddress,
      state.ownerTreasuryAddress
    ).toLowerCase();
    const accountsList = Object.values(state.accounts).filter((acc) => {
      const addrLower = acc.address.toLowerCase();
      return addrLower !== ownerTreasuryLower && addrLower !== ownerVaultLower;
    });

    const rows: LeaderboardEntry[] = accountsList
      .map((acc) => {
        const userPositions = state.positions.filter((p) => p.walletAddress === acc.address);
        const unrealizedPnl = userPositions.reduce((sum, p) => {
          const mark = tickers[p.symbol]?.markPrice ?? p.markPrice;
          const delta = p.side === 'LONG' ? mark - p.entryPrice : p.entryPrice - mark;
          return sum + delta * p.sizeAsset;
        }, 0);

        const userClosed = state.trades.filter(
          (t) =>
            t.walletAddress === acc.address &&
            (t.action === 'CLOSE' || t.action === 'PARTIAL_CLOSE' || t.action === 'LIQUIDATION')
        );
        const wins = userClosed.filter((t) => t.realizedPnl > 0).length;
        const winRate = userClosed.length > 0 ? (wins / userClosed.length) * 100 : 0;

        return {
          rank: 0,
          walletAddress: acc.address,
          totalPnl: Number((acc.totalRealizedPnl + unrealizedPnl).toFixed(2)),
          realizedPnl: Number(acc.totalRealizedPnl.toFixed(2)),
          unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
          totalVolumeUsd: Number(acc.totalVolumeUsd.toFixed(2)),
          winRate: Number(winRate.toFixed(1)),
          tradesCount: userClosed.length,
          activePositions: userPositions.length,
        };
      })
      .filter((row) => row.totalVolumeUsd > 0 || row.tradesCount > 0 || row.activePositions > 0);

    rows.sort((a, b) => b.totalPnl - a.totalPnl);
    return rows.slice(0, 25).map((item, idx) => ({ ...item, rank: idx + 1 }));
  }

  public async connectWallet(
    rawAddress: string,
    signature: string,
    message: string,
    chainId = HYPEREVM_CONFIG.chainId
  ): Promise<{
    account: WalletAccount;
    positions: Position[];
    orders: LimitOrder[];
    trades: TradeRecord[];
  }> {
    const address = normalizeAddress(rawAddress);
    if (!signature || typeof signature !== 'string' || !message || typeof message !== 'string') {
      throw new Error('Wallet signature required to authenticate real Web3 address.');
    }

    const sigKey = signature.trim().toLowerCase();
    const now = Date.now();
    for (const [k, exp] of this.usedConnectSignatures.entries()) {
      if (now > exp) this.usedConnectSignatures.delete(k);
    }
    if (this.usedConnectSignatures.has(sigKey)) {
      throw new Error('Wallet signature already used. Please sign a fresh challenge.');
    }

    let recovered: string;
    try {
      recovered = ethers.verifyMessage(message, signature);
    } catch {
      throw new Error('Invalid EIP-191 wallet signature.');
    }
    if (recovered.toLowerCase() !== address.toLowerCase()) {
      throw new Error('Signature signer does not match connected wallet address.');
    }
    if (
      !message.includes('Sign in to perax.trade') ||
      !message.toLowerCase().includes(address.toLowerCase())
    ) {
      throw new Error('Authentication challenge mismatch.');
    }

    const tsMatch = message.match(/Timestamp:\s*([^\s\n]+)/);
    if (!tsMatch) {
      throw new Error('Authentication challenge missing timestamp.');
    }
    const challengeTime = Date.parse(tsMatch[1]);
    if (!Number.isFinite(challengeTime) || Math.abs(now - challengeTime) > 5 * 60 * 1000) {
      throw new Error('Authentication challenge expired. Please sign again.');
    }

    this.usedConnectSignatures.set(sigKey, now + 10 * 60 * 1000);

    const onChain = await this.fetchOnChainBalances(address);
    const state = store.getState();
    let account = state.accounts[address];
    if (!account) {
      account = {
        address,
        mode: 'EIP1193',
        chainId,
        walletUsdcBalance: onChain.usdcBalance,
        nativeHypeBalance: onChain.hypeBalance,
        vaultUsdcBalance: 0,
        slpBalance: 0,
        syntBalance: 0,
        stakedSyntBalance: 0,
        syntRewardDebt: 0,
        pendingSyntUsdcReward: 0,
        claimableSyntUsdc: 0,
        totalSyntEarnedFromLosses: 0,
        totalLossOffsetUsd: 0,
        lossMiningMultiplier: 1.0,
        totalRealizedPnl: 0,
        totalVolumeUsd: 0,
        totalFeesPaid: 0,
        createdAt: Date.now(),
        lastSyncedAt: Date.now(),
      };
      state.accounts[address] = account;
    } else {
      account.mode = 'EIP1193';
      account.chainId = chainId;
      account.walletUsdcBalance = onChain.usdcBalance;
      account.nativeHypeBalance = onChain.hypeBalance;
      account.lastSyncedAt = Date.now();
    }

    const ownerAddr = getProtocolTreasuryAddress(state.ownerTreasuryAddress);
    if (
      isOwnerWalletConfigured(state.ownerTreasuryAddress) &&
      address.toLowerCase() === ownerAddr.toLowerCase() &&
      (state.internalUnclaimedTreasuryFeesUsd ?? 0) >= 0.01
    ) {
      const pendingSweep = Number((state.internalUnclaimedTreasuryFeesUsd ?? 0).toFixed(2));
      state.internalUnclaimedTreasuryFeesUsd = 0;
      account.vaultUsdcBalance = Number((account.vaultUsdcBalance + pendingSweep).toFixed(2));
    }

    store.scheduleSave();
    return this.getAccountBundle(address);
  }

  public async refreshAccountBalances(rawAddress: string): Promise<{
    account: WalletAccount;
    positions: Position[];
    orders: LimitOrder[];
    trades: TradeRecord[];
  }> {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) {
      throw new Error('Wallet not connected. Please connect your Web3 wallet first.');
    }
    try {
      const onChain = await this.fetchOnChainBalances(address);
      account.walletUsdcBalance = onChain.usdcBalance;
      account.nativeHypeBalance = onChain.hypeBalance;
      account.lastSyncedAt = Date.now();
      store.scheduleSave();
    } catch {
      // Preserve last fetched balance if HyperEVM RPC temporarily rate-limits
    }
    return this.getAccountBundle(address);
  }

  public getAccountBundle(rawAddress: string): {
    account: WalletAccount;
    positions: Position[];
    orders: LimitOrder[];
    trades: TradeRecord[];
  } {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) {
      throw new Error('Wallet not connected. Please connect your Web3 wallet first.');
    }
    const tickers = oracle.getTickers();
    const positions = state.positions
      .filter((p) => p.walletAddress === address)
      .map((p) => computePositionMetrics(p, tickers[p.symbol]?.markPrice ?? p.markPrice));
    const orders = state.orders
      .filter((o) => o.walletAddress === address && o.status === 'OPEN')
      .sort((a, b) => b.createdAt - a.createdAt);
    const trades = state.trades
      .filter((t) => t.walletAddress === address)
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 100);

    this.syncAccountStakingMetrics(account);
    return { account, positions, orders, trades };
  }

  private recordAction(
    walletAddress: string,
    symbol: AssetSymbol | 'USDC' | 'SLP' | 'PER' | 'SYNT',
    side: Side | 'NEUTRAL',
    action: TradeAction,
    price: number,
    sizeUsd: number,
    collateralUsd: number,
    leverage: number,
    feeUsd: number,
    realizedPnl: number,
    txHash: string,
    blockNumber: number,
    receipt: TxReceipt,
    note?: string,
    syntReward?: number
  ): TradeRecord {
    const record: TradeRecord = {
      id: makeId('tr'),
      walletAddress,
      symbol,
      side,
      action,
      price,
      sizeUsd: Number(sizeUsd.toFixed(2)),
      collateralUsd: Number(collateralUsd.toFixed(2)),
      leverage,
      feeUsd: Number(feeUsd.toFixed(2)),
      realizedPnl: Number(realizedPnl.toFixed(2)),
      ...(syntReward && syntReward > 0 ? { syntReward: Number(syntReward.toFixed(4)) } : {}),
      txHash,
      blockNumber,
      timestamp: Date.now(),
      verified: true,
      note,
    };
    receipt.record = record;
    store.getState().trades.unshift(record);
    if (store.getState().trades.length > 1000) {
      store.getState().trades.length = 1000;
    }
    return record;
  }

  public async depositToVault(
    rawAddress: string,
    txHash: string
  ): Promise<{
    account: WalletAccount;
    record: TradeRecord;
  }> {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) throw new Error('Wallet not connected');

    const depositReceiver = getVaultDepositAddress(
      state.ownerVaultAddress,
      state.ownerTreasuryAddress
    );
    const verified = await this.verifyOnChainUsdcTransfer(txHash, address, depositReceiver);

    account.vaultUsdcBalance = Number((account.vaultUsdcBalance + verified.amountUsd).toFixed(2));
    try {
      const onChain = await this.fetchOnChainBalances(address);
      account.walletUsdcBalance = onChain.usdcBalance;
      account.nativeHypeBalance = onChain.hypeBalance;
      account.lastSyncedAt = Date.now();
    } catch {
      // Ignore transient balance refresh failure after deposit is verified
    }

    const receipt: TxReceipt = {
      txHash: txHash.trim(),
      blockNumber: verified.blockNumber,
      chainId: HYPEREVM_CONFIG.chainId,
      network: HYPEREVM_CONFIG.chainName,
      contractAddress: HYPEREVM_USDC_ADDRESS,
      method: 'transfer',
      from: address,
      status: 'CONFIRMED',
      settlementType: 'ONCHAIN_HYPEREVM',
      gasUsed: verified.gasUsed,
      timestamp: Date.now(),
      payloadHash: ethers.keccak256(
        ethers.toUtf8Bytes(`deposit:${address}:${depositReceiver}:${verified.amountUsd}`)
      ),
    };
    state.receipts[receipt.txHash] = receipt;

    const record = this.recordAction(
      address,
      'USDC',
      'NEUTRAL',
      'DEPOSIT',
      1,
      verified.amountUsd,
      verified.amountUsd,
      1,
      0,
      0,
      receipt.txHash,
      verified.blockNumber,
      receipt,
      'Verified HyperEVM USDC Margin Deposit'
    );
    store.saveNow();
    return { account, record };
  }

  public withdrawFromVault(
    rawAddress: string,
    amount: number
  ): {
    account: WalletAccount;
    record: TradeRecord;
  } {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) throw new Error('Wallet not connected');
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Invalid withdraw amount');
    const normalizedAmount = Number(amount.toFixed(2));
    if (normalizedAmount < 0.01) throw new Error('Minimum withdraw amount is 0.01 USDC');
    if (account.vaultUsdcBalance < normalizedAmount) {
      throw new Error('Insufficient Free Margin Vault USDC');
    }

    // Only deduct Vault margin; real Wallet USDC balance stays synced from HyperEVM RPC
    account.vaultUsdcBalance = Number((account.vaultUsdcBalance - normalizedAmount).toFixed(2));

    const { txHash, blockNumber, receipt } = generateLedgerReceipt('withdrawMargin', address, 'vault', {
      amount: normalizedAmount,
      destinationWallet: address,
    });
    const record = this.recordAction(
      address,
      'USDC',
      'NEUTRAL',
      'WITHDRAW',
      1,
      normalizedAmount,
      normalizedAmount,
      1,
      0,
      0,
      txHash,
      blockNumber,
      receipt,
      `Margin Vault -> ${address} (Treasury Settlement Queue)`
    );
    store.scheduleSave();
    return { account, record };
  }

  public openPosition(params: {
    walletAddress: string;
    symbol: AssetSymbol;
    side: Side;
    collateralUsd: number;
    leverage: number;
    takeProfit?: number | null;
    stopLoss?: number | null;
    executionPriceOverride?: number;
    actionOverride?: TradeAction;
  }): { position: Position; record: TradeRecord; account: WalletAccount } {
    const address = normalizeAddress(params.walletAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) throw new Error('Wallet not connected');

    const ticker = oracle.getTicker(params.symbol);
    if (!ticker) throw new Error(`Unsupported asset: ${params.symbol}`);
    if (params.side !== 'LONG' && params.side !== 'SHORT') {
      throw new Error(`Invalid trade side: ${String(params.side)}`);
    }

    const rawCollateral = Number(params.collateralUsd);
    const collateral = Number(rawCollateral.toFixed(2));
    const leverage = Number(params.leverage);
    if (!Number.isFinite(rawCollateral) || collateral < 10 || collateral > 10_000_000) {
      throw new Error('Margin collateral must be between 10 and 10,000,000 USDC');
    }
    if (!Number.isFinite(leverage) || leverage < 1 || leverage > ticker.maxLeverage) {
      throw new Error(`Leverage must be between 1x and ${ticker.maxLeverage}x`);
    }

    const sizeUsd = Number((collateral * leverage).toFixed(2));
    const openFee = Number((collateral * TRADING_FEE_RATE).toFixed(2));
    const totalRequired = Number((collateral + openFee).toFixed(2));

    if (account.vaultUsdcBalance < totalRequired) {
      throw new Error(
        `Insufficient Vault USDC. Required ${totalRequired.toFixed(2)} USDC (incl. ${openFee.toFixed(2)} 1% fee).`
      );
    }

    this.recomputePoolAndOi();
    const pool = state.pool;
    if (pool.tvlUsd <= 0) {
      throw new Error(
        'Liquidity Pool TVL is $0. Real USDC must be staked into the SLP Pool before opening leveraged positions.'
      );
    }
    const projectedOi = pool.reservedOiUsd + sizeUsd;
    if (projectedOi > pool.tvlUsd * pool.maxUtilizationRate) {
      throw new Error('Pool utilization cap (80%) exceeded. Reduce size or add LP liquidity.');
    }
    const assetTotalOi = ticker.longOpenInterestUsd + ticker.shortOpenInterestUsd + sizeUsd;
    if (assetTotalOi > ticker.maxOpenInterestUsd) {
      throw new Error(`${params.symbol} Max Open Interest cap reached.`);
    }

    const entryPrice = params.executionPriceOverride ?? ticker.markPrice;
    const liqPrice = computeLiquidationPrice(
      entryPrice,
      params.side,
      leverage,
      ticker.maintenanceMarginRate
    );

    if (
      params.takeProfit !== undefined &&
      params.takeProfit !== null &&
      (!Number.isFinite(Number(params.takeProfit)) || Number(params.takeProfit) <= 0)
    ) {
      throw new Error('Invalid Take Profit price');
    }
    if (
      params.stopLoss !== undefined &&
      params.stopLoss !== null &&
      (!Number.isFinite(Number(params.stopLoss)) || Number(params.stopLoss) <= 0)
    ) {
      throw new Error('Invalid Stop Loss price');
    }
    const tp = params.takeProfit ? Number(params.takeProfit) : null;
    const sl = params.stopLoss ? Number(params.stopLoss) : null;
    if (tp !== null) {
      if (params.side === 'LONG' && tp <= entryPrice) {
        throw new Error('Take Profit for LONG must be above entry price');
      }
      if (params.side === 'SHORT' && tp >= entryPrice) {
        throw new Error('Take Profit for SHORT must be below entry price');
      }
    }
    if (sl !== null) {
      if (params.side === 'LONG' && (sl >= entryPrice || sl <= liqPrice)) {
        throw new Error('Stop Loss for LONG must be between Liquidation Price and Entry Price');
      }
      if (params.side === 'SHORT' && (sl <= entryPrice || sl >= liqPrice)) {
        throw new Error('Stop Loss for SHORT must be between Entry Price and Liquidation Price');
      }
    }

    account.vaultUsdcBalance = Number((account.vaultUsdcBalance - totalRequired).toFixed(2));
    account.totalVolumeUsd = Number((account.totalVolumeUsd + sizeUsd).toFixed(2));
    account.totalFeesPaid = Number((account.totalFeesPaid + openFee).toFixed(2));

    // Route 100% of the 1% trading fee directly to the Owner Wallet
    this.collectTradingFeeToOwner(openFee);

    const { txHash, blockNumber, receipt } = generateLedgerReceipt('openPosition', address, 'vault', {
      symbol: params.symbol,
      side: params.side,
      collateral,
      leverage,
      entryPrice,
    });

    const position: Position = {
      id: makeId('pos'),
      walletAddress: address,
      symbol: params.symbol,
      side: params.side,
      sizeAsset: Number((sizeUsd / entryPrice).toFixed(8)),
      sizeUsd,
      collateralUsd: collateral,
      leverage,
      entryPrice,
      markPrice: entryPrice,
      liquidationPrice: liqPrice,
      takeProfit: tp,
      stopLoss: sl,
      unrealizedPnl: 0,
      unrealizedRoe: 0,
      fundingPaid: 0,
      openFee,
      txHash,
      blockNumber,
      openedAt: Date.now(),
    };

    state.positions.unshift(position);
    const record = this.recordAction(
      address,
      params.symbol,
      params.side,
      params.actionOverride || 'OPEN',
      entryPrice,
      sizeUsd,
      collateral,
      leverage,
      openFee,
      0,
      txHash,
      blockNumber,
      receipt
    );

    this.recomputePoolAndOi();
    store.scheduleSave();

    this.emitEvent({
      type: 'trade:executed',
      walletAddress: address,
      record,
      message: `${params.side} ${params.symbol} $${sizeUsd.toLocaleString()} @ $${entryPrice.toLocaleString()}`,
    });

    return { position, record, account };
  }

  public closePosition(
    rawAddress: string,
    positionId: string,
    closeRatio = 1,
    reason: 'CLOSE' | 'PARTIAL_CLOSE' | 'LIQUIDATION' | 'TP_SL' = 'CLOSE'
  ): { record: TradeRecord; account: WalletAccount } {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) throw new Error('Wallet not connected');

    const idx = state.positions.findIndex(
      (p) => p.id === positionId && p.walletAddress === address
    );
    if (idx === -1) throw new Error('Position not found');

    const pos = state.positions[idx];
    if (!Number.isFinite(closeRatio) || closeRatio <= 0) {
      throw new Error('Invalid close ratio');
    }
    let ratio = Math.min(1, Math.max(0.05, closeRatio));
    const ticker = oracle.getTicker(pos.symbol);
    const exitPrice = ticker.markPrice;

    let closedSizeAsset = pos.sizeAsset * ratio;
    let closedSizeUsd = Number((pos.sizeUsd * ratio).toFixed(2));
    let closedCollateral = Number((pos.collateralUsd * ratio).toFixed(2));
    if (
      ratio >= 0.999 ||
      pos.collateralUsd - closedCollateral < 0.01 ||
      pos.sizeUsd - closedSizeUsd < 0.01
    ) {
      ratio = 1;
      closedSizeAsset = pos.sizeAsset;
      closedSizeUsd = pos.sizeUsd;
      closedCollateral = pos.collateralUsd;
    }

    const priceDelta = pos.side === 'LONG' ? exitPrice - pos.entryPrice : pos.entryPrice - exitPrice;
    const grossPnl = Number((priceDelta * closedSizeAsset).toFixed(2));
    const closeFee =
      reason === 'LIQUIDATION' ? 0 : Number((closedCollateral * TRADING_FEE_RATE).toFixed(2));

    let netReturn = 0;
    let realizedPnl = 0;
    const pool = state.pool;

    if (reason === 'LIQUIDATION') {
      const liqPenalty = Number((closedCollateral * LIQUIDATION_FEE_RATE).toFixed(2));
      const insuranceCut = Number((liqPenalty * (1 - STAKING_LIQ_SHARE)).toFixed(2));
      realizedPnl = -closedCollateral;
      netReturn = 0;
      pool.insuranceFundUsd = Number((pool.insuranceFundUsd + insuranceCut).toFixed(2));
      pool.tvlUsd = Number((pool.tvlUsd + Math.max(0, closedCollateral - liqPenalty)).toFixed(2));
      this.allocateStakingLiqFee(liqPenalty);
    } else {
      const uncappedPnl = Number((grossPnl - closeFee).toFixed(2));
      realizedPnl = Math.max(-closedCollateral, uncappedPnl);
      netReturn = Math.max(0, Number((closedCollateral + realizedPnl).toFixed(2)));
      const cappedPoolDelta = Math.max(-(closedCollateral - closeFee), grossPnl);

      pool.tvlUsd = Math.max(0, Number((pool.tvlUsd - cappedPoolDelta).toFixed(2)));
      pool.traderNetPnlOffsetUsd = Number(
        (pool.traderNetPnlOffsetUsd + cappedPoolDelta).toFixed(2)
      );
      this.collectTradingFeeToOwner(closeFee);
    }

    account.vaultUsdcBalance = Number((account.vaultUsdcBalance + netReturn).toFixed(2));
    account.totalRealizedPnl = Number((account.totalRealizedPnl + realizedPnl).toFixed(2));
    account.totalVolumeUsd = Number((account.totalVolumeUsd + closedSizeUsd).toFixed(2));
    account.totalFeesPaid = Number((account.totalFeesPaid + closeFee).toFixed(2));

    // Loss-Mining Rebate: Mint PER project tokens automatically when trade closes/liquidates at a net loss
    let syntEarned = 0;
    if (realizedPnl < 0) {
      const lossUsd = Math.abs(realizedPnl);
      const multiplier = this.getLossBoostMultiplier(account.stakedSyntBalance);
      syntEarned = Number((lossUsd * LOSS_MINING_SYNT_PER_USD * multiplier).toFixed(4));
      account.syntBalance = Number((account.syntBalance + syntEarned).toFixed(4));
      account.totalSyntEarnedFromLosses = Number(
        (account.totalSyntEarnedFromLosses + syntEarned).toFixed(4)
      );
      account.totalLossOffsetUsd = Number((account.totalLossOffsetUsd + lossUsd).toFixed(2));
      state.staking.totalSyntMintedFromLosses = Number(
        (state.staking.totalSyntMintedFromLosses + syntEarned).toFixed(4)
      );
    }

    if (ratio >= 0.999) {
      state.positions.splice(idx, 1);
    } else {
      pos.sizeAsset = Number((pos.sizeAsset - closedSizeAsset).toFixed(8));
      pos.sizeUsd = Number((pos.sizeUsd - closedSizeUsd).toFixed(2));
      pos.collateralUsd = Number((pos.collateralUsd - closedCollateral).toFixed(2));
    }

    const action: TradeAction =
      reason === 'LIQUIDATION'
        ? 'LIQUIDATION'
        : ratio < 0.999
          ? 'PARTIAL_CLOSE'
          : 'CLOSE';

    const { txHash, blockNumber, receipt } = generateLedgerReceipt(
      reason === 'LIQUIDATION' ? 'liquidatePosition' : 'closePosition',
      address,
      'vault',
      {
        positionId,
        symbol: pos.symbol,
        exitPrice,
        realizedPnl,
        syntEarned,
        ratio,
      }
    );

    const noteParts: string[] = [];
    if (reason === 'TP_SL') noteParts.push('Triggered by TP/SL Keeper');
    if (syntEarned > 0) noteParts.push(`Loss Mining: +${syntEarned.toFixed(2)} PER`);

    const record = this.recordAction(
      address,
      pos.symbol,
      pos.side,
      action,
      exitPrice,
      closedSizeUsd,
      closedCollateral,
      pos.leverage,
      closeFee,
      realizedPnl,
      txHash,
      blockNumber,
      receipt,
      noteParts.length > 0 ? noteParts.join(' · ') : undefined,
      syntEarned > 0 ? syntEarned : undefined
    );

    this.recomputePoolAndOi();
    this.syncAccountStakingMetrics(account);
    store.scheduleSave();

    const syntSuffix = syntEarned > 0 ? ` · +${syntEarned.toFixed(2)} PER Rebate` : '';
    const eventType =
      reason === 'LIQUIDATION'
        ? 'position:liquidated'
        : reason === 'TP_SL'
          ? 'position:tpsl'
          : 'trade:executed';
    this.emitEvent({
      type: eventType,
      walletAddress: address,
      record,
      message:
        reason === 'LIQUIDATION'
          ? `LIQUIDATED ${pos.side} ${pos.symbol} @ $${exitPrice.toLocaleString()}${syntSuffix}`
          : reason === 'TP_SL'
            ? `TP/SL Triggered ${pos.side} ${pos.symbol} (${realizedPnl >= 0 ? '+' : ''}$${realizedPnl.toFixed(2)} USDC)${syntSuffix}`
            : `Closed ${pos.side} ${pos.symbol} (${realizedPnl >= 0 ? '+' : ''}$${realizedPnl.toFixed(2)} USDC)${syntSuffix}`,
    });

    return { record, account };
  }

  public updatePositionTpSl(
    rawAddress: string,
    positionId: string,
    takeProfit: number | null,
    stopLoss: number | null
  ): Position {
    const address = normalizeAddress(rawAddress);
    const pos = store
      .getState()
      .positions.find((p) => p.id === positionId && p.walletAddress === address);
    if (!pos) throw new Error('Position not found');

    const mark = oracle.getTicker(pos.symbol).markPrice;
    if (
      takeProfit !== undefined &&
      takeProfit !== null &&
      (!Number.isFinite(Number(takeProfit)) || Number(takeProfit) <= 0)
    ) {
      throw new Error('Invalid Take Profit price');
    }
    if (
      stopLoss !== undefined &&
      stopLoss !== null &&
      (!Number.isFinite(Number(stopLoss)) || Number(stopLoss) <= 0)
    ) {
      throw new Error('Invalid Stop Loss price');
    }
    const tp = takeProfit ? Number(takeProfit) : null;
    const sl = stopLoss ? Number(stopLoss) : null;

    if (tp !== null) {
      if (pos.side === 'LONG' && tp <= mark) {
        throw new Error('Take Profit for LONG must be above current Mark Price');
      }
      if (pos.side === 'SHORT' && tp >= mark) {
        throw new Error('Take Profit for SHORT must be below current Mark Price');
      }
    }
    if (sl !== null) {
      if (pos.side === 'LONG' && (sl >= mark || sl <= pos.liquidationPrice)) {
        throw new Error('Stop Loss for LONG must be between Liquidation Price and Mark Price');
      }
      if (pos.side === 'SHORT' && (sl <= mark || sl >= pos.liquidationPrice)) {
        throw new Error('Stop Loss for SHORT must be between Mark Price and Liquidation Price');
      }
    }

    pos.takeProfit = tp;
    pos.stopLoss = sl;
    store.scheduleSave();
    return computePositionMetrics(pos, mark);
  }

  public placeLimitOrder(params: {
    walletAddress: string;
    symbol: AssetSymbol;
    side: Side;
    collateralUsd: number;
    leverage: number;
    limitPrice: number;
    takeProfit?: number | null;
    stopLoss?: number | null;
  }): { order: LimitOrder; account: WalletAccount } {
    const address = normalizeAddress(params.walletAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) throw new Error('Wallet not connected');

    const ticker = oracle.getTicker(params.symbol);
    if (!ticker) throw new Error(`Unsupported asset: ${params.symbol}`);
    if (params.side !== 'LONG' && params.side !== 'SHORT') {
      throw new Error(`Invalid order side: ${String(params.side)}`);
    }

    const rawCollateral = Number(params.collateralUsd);
    const collateral = Number(rawCollateral.toFixed(2));
    const leverage = Number(params.leverage);
    const limitPrice = Number(params.limitPrice);
    if (!Number.isFinite(rawCollateral) || collateral < 10 || collateral > 10_000_000) {
      throw new Error('Minimum collateral is 10 USDC');
    }
    if (!Number.isFinite(leverage) || leverage < 1 || leverage > ticker.maxLeverage) {
      throw new Error(`Leverage must be between 1x and ${ticker.maxLeverage}x`);
    }
    if (!Number.isFinite(limitPrice) || limitPrice <= 0) {
      throw new Error('Invalid limit price');
    }

    if (
      params.takeProfit !== undefined &&
      params.takeProfit !== null &&
      (!Number.isFinite(Number(params.takeProfit)) || Number(params.takeProfit) <= 0)
    ) {
      throw new Error('Invalid Take Profit price');
    }
    if (
      params.stopLoss !== undefined &&
      params.stopLoss !== null &&
      (!Number.isFinite(Number(params.stopLoss)) || Number(params.stopLoss) <= 0)
    ) {
      throw new Error('Invalid Stop Loss price');
    }
    const tp = params.takeProfit ? Number(params.takeProfit) : null;
    const sl = params.stopLoss ? Number(params.stopLoss) : null;
    const estLiqPrice = computeLiquidationPrice(
      limitPrice,
      params.side,
      leverage,
      ticker.maintenanceMarginRate
    );
    if (tp !== null) {
      if (params.side === 'LONG' && tp <= limitPrice) {
        throw new Error('Take Profit for LONG must be above limit entry price');
      }
      if (params.side === 'SHORT' && tp >= limitPrice) {
        throw new Error('Take Profit for SHORT must be below limit entry price');
      }
    }
    if (sl !== null) {
      if (params.side === 'LONG' && (sl >= limitPrice || sl <= estLiqPrice)) {
        throw new Error('Stop Loss for LONG must be between Liquidation Price and Limit Price');
      }
      if (params.side === 'SHORT' && (sl <= limitPrice || sl >= estLiqPrice)) {
        throw new Error('Stop Loss for SHORT must be between Limit Price and Liquidation Price');
      }
    }

    const sizeUsd = Number((collateral * leverage).toFixed(2));
    const estFee = Number((collateral * TRADING_FEE_RATE).toFixed(2));
    const totalReserved = Number((collateral + estFee).toFixed(2));
    if (account.vaultUsdcBalance < totalReserved) {
      throw new Error('Insufficient Vault USDC to reserve limit order collateral + 1% fee');
    }

    account.vaultUsdcBalance = Number((account.vaultUsdcBalance - totalReserved).toFixed(2));

    const { txHash } = generateLedgerReceipt('placeLimitOrder', address, 'vault', {
      symbol: params.symbol,
      side: params.side,
      limitPrice,
      collateral,
      leverage,
    });

    const order: LimitOrder = {
      id: makeId('ord'),
      walletAddress: address,
      symbol: params.symbol,
      side: params.side,
      orderType: 'LIMIT',
      collateralUsd: collateral,
      leverage,
      limitPrice,
      takeProfit: tp,
      stopLoss: sl,
      sizeUsd,
      status: 'OPEN',
      txHash,
      createdAt: Date.now(),
    };

    state.orders.unshift(order);
    store.scheduleSave();
    return { order, account };
  }

  public cancelLimitOrder(rawAddress: string, orderId: string): { account: WalletAccount } {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) throw new Error('Wallet not connected');

    const order = state.orders.find(
      (o) => o.id === orderId && o.walletAddress === address && o.status === 'OPEN'
    );
    if (!order) throw new Error('Open limit order not found');

    const reservedFee = Number((order.collateralUsd * TRADING_FEE_RATE).toFixed(2));
    order.status = 'CANCELLED';
    account.vaultUsdcBalance = Number(
      (account.vaultUsdcBalance + order.collateralUsd + reservedFee).toFixed(2)
    );
    store.scheduleSave();
    return { account };
  }

  public async stakeLiquidity(
    rawAddress: string,
    txHash: string
  ): Promise<{
    account: WalletAccount;
    pool: LiquidityPoolState;
    record: TradeRecord;
  }> {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) throw new Error('Wallet not connected');

    const depositReceiver = getVaultDepositAddress(
      state.ownerVaultAddress,
      state.ownerTreasuryAddress
    );
    const verified = await this.verifyOnChainUsdcTransfer(txHash, address, depositReceiver, 10);

    this.recomputePoolAndOi();
    const pool = state.pool;
    const mintedSlp = Number((verified.amountUsd / pool.slpPrice).toFixed(4));

    account.slpBalance = Number((account.slpBalance + mintedSlp).toFixed(4));
    pool.tvlUsd = Number((pool.tvlUsd + verified.amountUsd).toFixed(2));
    pool.slpTotalSupply = Number((pool.slpTotalSupply + mintedSlp).toFixed(4));

    try {
      const onChain = await this.fetchOnChainBalances(address);
      account.walletUsdcBalance = onChain.usdcBalance;
      account.nativeHypeBalance = onChain.hypeBalance;
      account.lastSyncedAt = Date.now();
    } catch {
      // Ignore transient RPC refresh failure
    }

    const receipt: TxReceipt = {
      txHash: txHash.trim(),
      blockNumber: verified.blockNumber,
      chainId: HYPEREVM_CONFIG.chainId,
      network: HYPEREVM_CONFIG.chainName,
      contractAddress: HYPEREVM_USDC_ADDRESS,
      method: 'transfer',
      from: address,
      status: 'CONFIRMED',
      settlementType: 'ONCHAIN_HYPEREVM',
      gasUsed: verified.gasUsed,
      timestamp: Date.now(),
      payloadHash: ethers.keccak256(
        ethers.toUtf8Bytes(`stake:${address}:${depositReceiver}:${verified.amountUsd}`)
      ),
    };
    state.receipts[receipt.txHash] = receipt;

    const record = this.recordAction(
      address,
      'SLP',
      'NEUTRAL',
      'LP_STAKE',
      pool.slpPrice,
      verified.amountUsd,
      verified.amountUsd,
      1,
      0,
      0,
      receipt.txHash,
      verified.blockNumber,
      receipt,
      `Verified HyperEVM USDC stake · Minted ${mintedSlp.toFixed(2)} SLP`
    );

    this.recomputePoolAndOi();
    store.saveNow();
    return { account, pool: state.pool, record };
  }

  public unstakeLiquidity(
    rawAddress: string,
    slpAmount: number
  ): {
    account: WalletAccount;
    pool: LiquidityPoolState;
    record: TradeRecord;
  } {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) throw new Error('Wallet not connected');
    if (!Number.isFinite(slpAmount) || slpAmount <= 0) {
      throw new Error('Invalid SLP amount');
    }
    const normalizedSlp = Number(slpAmount.toFixed(4));
    if (normalizedSlp < 0.0001) {
      throw new Error('Invalid SLP amount');
    }
    if (account.slpBalance < normalizedSlp) {
      throw new Error('Insufficient SLP balance');
    }

    this.recomputePoolAndOi();
    const pool = state.pool;
    const isFullRedemption =
      pool.slpTotalSupply > 0 && normalizedSlp >= pool.slpTotalSupply - 0.0001;
    const usdcOut = isFullRedemption
      ? Number(pool.tvlUsd.toFixed(2))
      : Math.min(pool.tvlUsd, Number((normalizedSlp * pool.slpPrice).toFixed(2)));
    if (usdcOut < 0.01) {
      throw new Error('Minimum redeemable LP value is 0.01 USDC');
    }
    const minRequiredTvl = pool.reservedOiUsd / pool.maxUtilizationRate;
    if (pool.tvlUsd - usdcOut < minRequiredTvl - 0.001) {
      throw new Error('Cannot withdraw: liquidity currently reserved by active Open Interest.');
    }

    account.slpBalance = Number((account.slpBalance - normalizedSlp).toFixed(4));
    // Credit redeemed USDC to verified Vault Margin balance; never alter live on-chain walletUsdcBalance
    account.vaultUsdcBalance = Number((account.vaultUsdcBalance + usdcOut).toFixed(2));

    pool.tvlUsd = isFullRedemption
      ? 0
      : Math.max(0, Number((pool.tvlUsd - usdcOut).toFixed(2)));
    pool.slpTotalSupply = isFullRedemption
      ? 0
      : Math.max(0, Number((pool.slpTotalSupply - normalizedSlp).toFixed(4)));

    const { txHash, blockNumber, receipt } = generateLedgerReceipt(
      'unstakeLiquidity',
      address,
      'pool',
      {
        slpAmount: normalizedSlp,
        usdcOut,
      }
    );
    const record = this.recordAction(
      address,
      'SLP',
      'NEUTRAL',
      'LP_UNSTAKE',
      pool.slpPrice,
      usdcOut,
      usdcOut,
      1,
      0,
      0,
      txHash,
      blockNumber,
      receipt,
      `Burned ${normalizedSlp.toFixed(2)} SLP -> Vault Margin`
    );

    this.recomputePoolAndOi();
    store.scheduleSave();
    return { account, pool: state.pool, record };
  }

  public stakeSynt(
    rawAddress: string,
    amount: number
  ): {
    account: WalletAccount;
    staking: StakingPoolState;
    record: TradeRecord;
  } {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) throw new Error('Wallet not connected');
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Invalid PER stake amount');
    }
    const normalizedAmount = Number(amount.toFixed(4));
    if (normalizedAmount < 0.0001) {
      throw new Error('Minimum PER stake amount is 0.0001 PER');
    }
    if (account.syntBalance < normalizedAmount) {
      throw new Error('Insufficient PER balance. Earn PER from trading loss rebates first.');
    }

    const staking = state.staking;
    if (staking.totalStakedSynt === 0 && staking.pendingUnallocatedUsdc > 0) {
      account.pendingSyntUsdcReward = Number(
        (account.pendingSyntUsdcReward + staking.pendingUnallocatedUsdc).toFixed(4)
      );
      staking.distributedUsdcRewards = Number(
        (staking.distributedUsdcRewards + staking.pendingUnallocatedUsdc).toFixed(4)
      );
      staking.pendingUnallocatedUsdc = 0;
    } else if (account.stakedSyntBalance > 0) {
      const accrued = Math.max(
        0,
        account.stakedSyntBalance * staking.accUsdcPerSynt - account.syntRewardDebt
      );
      account.pendingSyntUsdcReward = Number((account.pendingSyntUsdcReward + accrued).toFixed(4));
    }

    account.syntBalance = Number((account.syntBalance - normalizedAmount).toFixed(4));
    account.stakedSyntBalance = Number((account.stakedSyntBalance + normalizedAmount).toFixed(4));
    staking.totalStakedSynt = Number((staking.totalStakedSynt + normalizedAmount).toFixed(4));
    account.syntRewardDebt = account.stakedSyntBalance * staking.accUsdcPerSynt;

    const { txHash, blockNumber, receipt } = generateLedgerReceipt(
      'stakeSynt',
      address,
      'staking',
      { amount: normalizedAmount, totalStaked: account.stakedSyntBalance }
    );
    const record = this.recordAction(
      address,
      'PER',
      'NEUTRAL',
      'SYNT_STAKE',
      0.1,
      normalizedAmount * 0.1,
      normalizedAmount,
      1,
      0,
      0,
      txHash,
      blockNumber,
      receipt,
      `Staked ${normalizedAmount.toFixed(2)} PER (${this.getLossBoostMultiplier(account.stakedSyntBalance).toFixed(2)}x Loss Boost)`
    );

    this.recomputePoolAndOi();
    this.syncAccountStakingMetrics(account);
    store.scheduleSave();
    return { account, staking: state.staking, record };
  }

  public unstakeSynt(
    rawAddress: string,
    amount: number
  ): {
    account: WalletAccount;
    staking: StakingPoolState;
    record: TradeRecord;
  } {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) throw new Error('Wallet not connected');
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Invalid PER unstake amount');
    }
    const normalizedAmount = Number(amount.toFixed(4));
    if (normalizedAmount < 0.0001) {
      throw new Error('Minimum PER unstake amount is 0.0001 PER');
    }
    if (account.stakedSyntBalance < normalizedAmount) {
      throw new Error('Insufficient staked PER balance');
    }

    const staking = state.staking;
    const accrued = Math.max(
      0,
      account.stakedSyntBalance * staking.accUsdcPerSynt - account.syntRewardDebt
    );
    account.pendingSyntUsdcReward = Number((account.pendingSyntUsdcReward + accrued).toFixed(4));

    account.stakedSyntBalance = Number((account.stakedSyntBalance - normalizedAmount).toFixed(4));
    account.syntBalance = Number((account.syntBalance + normalizedAmount).toFixed(4));
    staking.totalStakedSynt = Math.max(
      0,
      Number((staking.totalStakedSynt - normalizedAmount).toFixed(4))
    );
    account.syntRewardDebt = account.stakedSyntBalance * staking.accUsdcPerSynt;

    const { txHash, blockNumber, receipt } = generateLedgerReceipt(
      'unstakeSynt',
      address,
      'staking',
      { amount: normalizedAmount, remainingStaked: account.stakedSyntBalance }
    );
    const record = this.recordAction(
      address,
      'PER',
      'NEUTRAL',
      'SYNT_UNSTAKE',
      0.1,
      normalizedAmount * 0.1,
      normalizedAmount,
      1,
      0,
      0,
      txHash,
      blockNumber,
      receipt,
      `Unstaked ${normalizedAmount.toFixed(2)} PER -> Available Balance`
    );

    this.recomputePoolAndOi();
    this.syncAccountStakingMetrics(account);
    store.scheduleSave();
    return { account, staking: state.staking, record };
  }

  public claimStakingYield(rawAddress: string): {
    account: WalletAccount;
    staking: StakingPoolState;
    record: TradeRecord;
    claimedUsd: number;
  } {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    const account = state.accounts[address];
    if (!account) throw new Error('Wallet not connected');

    const staking = state.staking;
    const accrued = Math.max(
      0,
      account.stakedSyntBalance * staking.accUsdcPerSynt - account.syntRewardDebt
    );
    const totalPending = account.pendingSyntUsdcReward + accrued;
    const claimedUsd = Number(totalPending.toFixed(2));
    if (claimedUsd < 0.01) {
      throw new Error('Minimum claimable staking yield is 0.01 USDC');
    }

    account.pendingSyntUsdcReward = Math.max(0, Number((totalPending - claimedUsd).toFixed(4)));
    account.syntRewardDebt = account.stakedSyntBalance * staking.accUsdcPerSynt;
    account.vaultUsdcBalance = Number((account.vaultUsdcBalance + claimedUsd).toFixed(2));

    const { txHash, blockNumber, receipt } = generateLedgerReceipt(
      'claimStakingYield',
      address,
      'staking',
      { claimedUsd }
    );
    const record = this.recordAction(
      address,
      'USDC',
      'NEUTRAL',
      'STAKING_CLAIM',
      1,
      claimedUsd,
      claimedUsd,
      1,
      0,
      0,
      txHash,
      blockNumber,
      receipt,
      `Claimed ${claimedUsd.toFixed(2)} USDC Staking Yield -> Margin Vault`
    );

    this.recomputePoolAndOi();
    this.syncAccountStakingMetrics(account);
    store.scheduleSave();
    return { account, staking: state.staking, record, claimedUsd };
  }

  public getDepositTarget(rawAddress: string): string {
    const address = normalizeAddress(rawAddress);
    const state = store.getState();
    if (!state.accounts[address]) {
      throw new Error('Wallet not connected. Please connect your Web3 wallet first.');
    }
    return getVaultDepositAddress(state.ownerVaultAddress, state.ownerTreasuryAddress);
  }

  public getReceipt(txHash: string): TxReceipt | null {
    if (!txHash || !/^0x[a-fA-F0-9]{64}$/.test(txHash.trim())) {
      return null;
    }
    const trimmed = txHash.trim();
    const receipts = store.getState().receipts;
    if (receipts[trimmed]) return receipts[trimmed];
    const lower = trimmed.toLowerCase();
    for (const [k, v] of Object.entries(receipts)) {
      if (k.toLowerCase() === lower) return v;
    }
    return null;
  }

  public runRiskAndLiquidationCycle(): void {
    const state = store.getState();
    const tickers = oracle.getTickers();

    const activeCopy = [...state.positions];
    for (const pos of activeCopy) {
      const ticker = tickers[pos.symbol];
      if (!ticker) continue;
      const mark = ticker.markPrice;
      const isLiquidated =
        (pos.side === 'LONG' && mark <= pos.liquidationPrice) ||
        (pos.side === 'SHORT' && mark >= pos.liquidationPrice);

      if (isLiquidated) {
        try {
          this.closePosition(pos.walletAddress, pos.id, 1, 'LIQUIDATION');
        } catch (err) {
          console.error('[perax.trade Keeper] Liquidation error:', err);
        }
        continue;
      }

      const hitTp =
        pos.takeProfit !== null &&
        ((pos.side === 'LONG' && mark >= pos.takeProfit) ||
          (pos.side === 'SHORT' && mark <= pos.takeProfit));
      const hitSl =
        pos.stopLoss !== null &&
        ((pos.side === 'LONG' && mark <= pos.stopLoss) ||
          (pos.side === 'SHORT' && mark >= pos.stopLoss));

      if (hitTp || hitSl) {
        try {
          this.closePosition(pos.walletAddress, pos.id, 1, 'TP_SL');
        } catch (err) {
          console.error('[perax.trade Keeper] TP/SL close error:', err);
        }
      }
    }

    for (const order of state.orders) {
      if (order.status !== 'OPEN') continue;
      const ticker = tickers[order.symbol];
      if (!ticker) continue;
      const mark = ticker.markPrice;
      const shouldFill =
        (order.side === 'LONG' && mark <= order.limitPrice) ||
        (order.side === 'SHORT' && mark >= order.limitPrice);
      if (shouldFill) {
        const account = state.accounts[order.walletAddress];
        if (!account) continue;
        const reservedFee = Number((order.collateralUsd * TRADING_FEE_RATE).toFixed(2));
        order.status = 'FILLED';
        account.vaultUsdcBalance = Number(
          (account.vaultUsdcBalance + order.collateralUsd + reservedFee).toFixed(2)
        );
        try {
          const res = this.openPosition({
            walletAddress: order.walletAddress,
            symbol: order.symbol,
            side: order.side,
            collateralUsd: order.collateralUsd,
            leverage: order.leverage,
            takeProfit: order.takeProfit,
            stopLoss: order.stopLoss,
            executionPriceOverride: order.limitPrice,
            actionOverride: 'LIMIT_FILL',
          });
          this.emitEvent({
            type: 'order:filled',
            walletAddress: order.walletAddress,
            record: res.record,
            message: `Limit ${order.side} ${order.symbol} filled @ $${order.limitPrice.toLocaleString()}`,
          });
        } catch {
          order.status = 'CANCELLED';
          store.scheduleSave();
        }
      }
    }
  }
}

export const engine = new SyntraTradingEngine();
