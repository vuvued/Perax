import fs from 'node:fs';
import path from 'node:path';
import { ethers } from 'ethers';
import {
  LimitOrder,
  LiquidityPoolState,
  Position,
  StakingPoolState,
  TradeRecord,
  TxReceipt,
  WalletAccount,
} from '../src/types/syntra';

export interface PersistedState {
  blockNumber: number;
  ownerTreasuryAddress?: string;
  ownerVaultAddress?: string;
  internalTreasuryFeesUsd?: number;
  internalUnclaimedTreasuryFeesUsd?: number;
  internalCumulativeFeesUsd?: number;
  accounts: Record<string, WalletAccount>;
  positions: Position[];
  orders: LimitOrder[];
  trades: TradeRecord[];
  receipts: Record<string, TxReceipt>;
  usedDepositTxHashes: string[];
  pool: LiquidityPoolState;
  staking: StakingPoolState;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'syntra-state.json');

const FALLBACK_TREASURY = '0xDa6e4E8F8E278d1F44Aa5534Bb57cF753364e432';

function isValidEvmAddress(raw: string | undefined): raw is string {
  return Boolean(raw && /^0x[a-fA-F0-9]{40}$/.test(raw.trim()));
}

function resolveEnvAddress(raw: string | undefined, fallback: string): string {
  if (isValidEvmAddress(raw)) {
    return ethers.getAddress(raw.trim().toLowerCase());
  }
  return ethers.getAddress(fallback.toLowerCase());
}

export function getEnvTreasuryAddress(): string | null {
  const raw = process.env.PROTOCOL_TREASURY_ADDRESS || process.env.VAULT_DEPOSIT_ADDRESS;
  if (isValidEvmAddress(raw)) {
    return ethers.getAddress(raw.trim().toLowerCase());
  }
  return null;
}

export function getProtocolTreasuryAddress(persistedOwner?: string): string {
  if (isValidEvmAddress(persistedOwner)) {
    return ethers.getAddress(persistedOwner.trim().toLowerCase());
  }
  return resolveEnvAddress(
    process.env.PROTOCOL_TREASURY_ADDRESS || process.env.VAULT_DEPOSIT_ADDRESS,
    FALLBACK_TREASURY
  );
}

export function getVaultDepositAddress(persistedVault?: string, persistedOwner?: string): string {
  if (isValidEvmAddress(persistedVault)) {
    return ethers.getAddress(persistedVault.trim().toLowerCase());
  }
  if (isValidEvmAddress(persistedOwner)) {
    return ethers.getAddress(persistedOwner.trim().toLowerCase());
  }
  return resolveEnvAddress(
    process.env.VAULT_DEPOSIT_ADDRESS || process.env.PROTOCOL_TREASURY_ADDRESS,
    FALLBACK_TREASURY
  );
}

export function isOwnerWalletConfigured(persistedOwner?: string): boolean {
  return isValidEvmAddress(persistedOwner) || getEnvTreasuryAddress() !== null || isValidEvmAddress(FALLBACK_TREASURY);
}

function createDefaultPool(): LiquidityPoolState {
  return {
    tvlUsd: 0,
    availableLiquidityUsd: 0,
    reservedOiUsd: 0,
    utilizationRate: 0,
    slpTotalSupply: 0,
    slpPrice: 1.0,
    apr24h: 0,
    traderNetPnlOffsetUsd: 0,
    maxUtilizationRate: 0.8,
    insuranceFundUsd: 0,
  };
}

function createDefaultStaking(): StakingPoolState {
  return {
    totalStakedSynt: 0,
    totalSyntMintedFromLosses: 0,
    accUsdcPerSynt: 0,
    distributedUsdcRewards: 0,
    pendingUnallocatedUsdc: 0,
    feeShareRate: 0.5,
    baseSyntPerLossUsd: 10,
    stakersCount: 0,
    estimatedApr: 0,
  };
}

function createInitialState(): PersistedState {
  return {
    blockNumber: 51_443_400,
    ownerTreasuryAddress: FALLBACK_TREASURY,
    ownerVaultAddress: FALLBACK_TREASURY,
    internalTreasuryFeesUsd: 0,
    internalUnclaimedTreasuryFeesUsd: 0,
    internalCumulativeFeesUsd: 0,
    accounts: {},
    positions: [],
    orders: [],
    trades: [],
    receipts: {},
    usedDepositTxHashes: [],
    pool: createDefaultPool(),
    staking: createDefaultStaking(),
  };
}

class SyntraStore {
  private state: PersistedState;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): PersistedState {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      } else {
        fs.chmodSync(DATA_DIR, 0o700);
      }
      if (fs.existsSync(STATE_FILE)) {
        const raw = fs.readFileSync(STATE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as PersistedState & {
          pool?: Partial<LiquidityPoolState> & {
            treasuryFeesUsd?: number;
            unclaimedTreasuryFeesUsd?: number;
            cumulativeFeesUsd?: number;
          };
        };
        const cleanAccounts: Record<string, WalletAccount> = {};
        for (const [addr, acc] of Object.entries(parsed.accounts || {})) {
          // Strip any legacy simulated accounts
          if ((acc as { mode?: string }).mode === 'EIP1193') {
            cleanAccounts[addr] = {
              ...acc,
              nativeHypeBalance: acc.nativeHypeBalance ?? 0,
              syntBalance: acc.syntBalance ?? 0,
              stakedSyntBalance: acc.stakedSyntBalance ?? 0,
              syntRewardDebt: acc.syntRewardDebt ?? 0,
              pendingSyntUsdcReward: acc.pendingSyntUsdcReward ?? 0,
              claimableSyntUsdc: acc.claimableSyntUsdc ?? 0,
              totalSyntEarnedFromLosses: acc.totalSyntEarnedFromLosses ?? 0,
              totalLossOffsetUsd: acc.totalLossOffsetUsd ?? 0,
              lossMiningMultiplier: acc.lossMiningMultiplier ?? 1,
            };
          }
        }
        const ownerTreasuryAddress = isValidEvmAddress(parsed.ownerTreasuryAddress)
          ? ethers.getAddress(parsed.ownerTreasuryAddress.trim().toLowerCase())
          : FALLBACK_TREASURY;
        const ownerVaultAddress = isValidEvmAddress(parsed.ownerVaultAddress)
          ? ethers.getAddress(parsed.ownerVaultAddress.trim().toLowerCase())
          : FALLBACK_TREASURY;

        return {
          ...createInitialState(),
          ...parsed,
          ownerTreasuryAddress,
          ownerVaultAddress,
          internalTreasuryFeesUsd:
            parsed.internalTreasuryFeesUsd ?? parsed.pool?.treasuryFeesUsd ?? 0,
          internalUnclaimedTreasuryFeesUsd:
            parsed.internalUnclaimedTreasuryFeesUsd ??
            parsed.pool?.unclaimedTreasuryFeesUsd ??
            0,
          internalCumulativeFeesUsd:
            parsed.internalCumulativeFeesUsd ?? parsed.pool?.cumulativeFeesUsd ?? 0,
          accounts: cleanAccounts,
          usedDepositTxHashes: Array.isArray(parsed.usedDepositTxHashes)
            ? parsed.usedDepositTxHashes
            : [],
          pool: {
            ...createDefaultPool(),
            tvlUsd: parsed.pool?.tvlUsd ?? 0,
            availableLiquidityUsd: parsed.pool?.availableLiquidityUsd ?? 0,
            reservedOiUsd: parsed.pool?.reservedOiUsd ?? 0,
            utilizationRate: parsed.pool?.utilizationRate ?? 0,
            slpTotalSupply: parsed.pool?.slpTotalSupply ?? 0,
            slpPrice: parsed.pool?.slpPrice ?? 1.0,
            apr24h: parsed.pool?.apr24h ?? 0,
            traderNetPnlOffsetUsd: parsed.pool?.traderNetPnlOffsetUsd ?? 0,
            maxUtilizationRate: parsed.pool?.maxUtilizationRate ?? 0.8,
            insuranceFundUsd: parsed.pool?.insuranceFundUsd ?? 0,
          },
          staking: {
            ...createDefaultStaking(),
            ...(parsed.staking || {}),
            feeShareRate: 0.5,
            baseSyntPerLossUsd: 10,
          },
        };
      }
    } catch (err) {
      console.warn('[perax.trade Store] Failed to load state, initializing fresh:', err);
    }
    const fresh = createInitialState();
    this.writeNow(fresh);
    return fresh;
  }

  public getState(): PersistedState {
    return this.state;
  }

  public scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.writeNow(this.state);
    }, 250);
  }

  public saveNow(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.writeNow(this.state);
  }

  private writeNow(state: PersistedState): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      } else {
        fs.chmodSync(DATA_DIR, 0o700);
      }
      const tmp = `${STATE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { encoding: 'utf-8', mode: 0o600 });
      fs.renameSync(tmp, STATE_FILE);
      fs.chmodSync(STATE_FILE, 0o600);
    } catch (err) {
      console.error('[perax.trade Store] Persist error:', err);
    }
  }
}

export const store = new SyntraStore();
