import React, { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Language, StakingPoolState, TradeRecord, WalletAccount } from '../types/syntra';
import { TRANSLATIONS } from '../i18n/translations';
import { formatDateTime, formatShortHash, formatUsd } from '../lib/format';

interface StakingViewProps {
  staking: StakingPoolState;
  account: WalletAccount | null;
  trades: TradeRecord[];
  lang: Language;
  onOpenWalletModal: () => void;
  onStakeSynt: (amount: number) => Promise<void>;
  onUnstakeSynt: (amount: number) => Promise<void>;
  onClaimYield: () => Promise<void>;
  onInspectTx: (txHash: string) => void;
}

const BOOST_TIERS = [
  { minStake: 0, multiplier: 1.0, ratePerUsd: 10.0 },
  { minStake: 1_000, multiplier: 1.25, ratePerUsd: 12.5 },
  { minStake: 10_000, multiplier: 1.5, ratePerUsd: 15.0 },
  { minStake: 50_000, multiplier: 2.0, ratePerUsd: 20.0 },
];

function computeProjectedMultiplier(stakedSynt: number): number {
  if (stakedSynt >= 50_000) return 2.0;
  if (stakedSynt >= 10_000) return 1.5;
  if (stakedSynt >= 1_000) return 1.25;
  return 1.0;
}

export const StakingView: React.FC<StakingViewProps> = ({
  staking,
  account,
  trades,
  lang,
  onOpenWalletModal,
  onStakeSynt,
  onUnstakeSynt,
  onClaimYield,
  onInspectTx,
}) => {
  const t = TRANSLATIONS[lang].staking;
  const enums = TRANSLATIONS[lang].enums;
  const [mode, setMode] = useState<'stake' | 'unstake'>('stake');
  const [amountStr, setAmountStr] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const availableSynt = account?.syntBalance ?? 0;
  const stakedSynt = account?.stakedSyntBalance ?? 0;
  const claimableUsdc = account?.claimableSyntUsdc ?? 0;
  const activeMultiplier = account?.lossMiningMultiplier ?? 1.0;

  const amount = Math.max(0, parseFloat(amountStr) || 0);
  const projectedStaked =
    mode === 'stake' ? stakedSynt + amount : Math.max(0, stakedSynt - amount);
  const projectedMultiplier = computeProjectedMultiplier(projectedStaked);

  const rewardAndStakingEvents = trades.filter(
    (tr) =>
      (tr.syntReward && tr.syntReward > 0) ||
      tr.action === 'SYNT_STAKE' ||
      tr.action === 'SYNT_UNSTAKE' ||
      tr.action === 'STAKING_CLAIM'
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!account) {
      onOpenWalletModal();
      return;
    }
    if (amount <= 0) {
      setError(t.invalidAmountErr);
      return;
    }
    setBusy(true);
    try {
      if (mode === 'stake') {
        await onStakeSynt(amount);
        setSuccess(t.stakedSuccess.replace('{amount}', amount.toFixed(2)));
      } else {
        await onUnstakeSynt(amount);
        setSuccess(t.unstakedSuccess.replace('{amount}', amount.toFixed(2)));
      }
      setAmountStr('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async () => {
    setError(null);
    setSuccess(null);
    if (!account) {
      onOpenWalletModal();
      return;
    }
    setClaiming(true);
    try {
      await onClaimYield();
      setSuccess(t.claimedSuccess);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto w-full px-4 lg:px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-zinc-950 tracking-tight">
            {t.title}
          </h1>
          <p className="text-sm text-zinc-500 mt-1 max-w-2xl">{t.subtitle}</p>
        </div>
        <div className="text-right font-mono text-xs text-zinc-500">
          <div>{t.vaultLabel}</div>
          <div className="text-zinc-950 font-medium mt-0.5">0x4F2A78E1…0B88D410</div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.availSynt}</div>
          <div className="font-mono text-xl font-semibold text-zinc-950 mt-1.5 tabular-nums">
            {availableSynt.toFixed(2)} PER
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 font-mono tabular-nums">
            {t.earnedFromLosses}: {(account?.totalSyntEarnedFromLosses ?? 0).toFixed(2)} PER
          </div>
        </div>

        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.stakedSynt}</div>
          <div className="font-mono text-xl font-semibold text-zinc-950 mt-1.5 tabular-nums">
            {stakedSynt.toFixed(2)} PER
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 font-mono tabular-nums">
            {t.lossBoost}: {activeMultiplier.toFixed(2)}x ({(10 * activeMultiplier).toFixed(1)} PER/$1)
          </div>
        </div>

        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs text-zinc-500">{t.claimableYield}</div>
            <div className="font-mono text-xl font-semibold text-[#16A34A] mt-1.5 tabular-nums">
              {formatUsd(claimableUsdc)}
            </div>
          </div>
          <button
            type="button"
            disabled={!account || claimableUsdc < 0.01 || claiming}
            onClick={handleClaim}
            className="mt-2 w-full py-1.5 rounded bg-zinc-950 hover:bg-zinc-800 text-white text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40"
          >
            {claiming ? t.claiming : t.claimBtn}
          </button>
        </div>

        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.protocolPool}</div>
          <div className="font-mono text-xl font-semibold text-zinc-950 mt-1.5 tabular-nums">
            {staking.totalStakedSynt.toLocaleString(undefined, { maximumFractionDigits: 2 })} PER
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 font-mono tabular-nums">
            {t.apr}: {staking.estimatedApr.toFixed(2)}% · {t.paid}: {formatUsd(staking.distributedUsdcRewards)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-200/70 rounded-md mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('stake');
                setError(null);
                setSuccess(null);
              }}
              className={`py-2 rounded text-xs font-semibold transition-all cursor-pointer ${
                mode === 'stake'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              {t.stakeSynt}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('unstake');
                setError(null);
                setSuccess(null);
              }}
              className={`py-2 rounded text-xs font-semibold transition-all cursor-pointer ${
                mode === 'unstake'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              {t.unstakeSynt}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-zinc-600">
                  {mode === 'stake' ? t.amountToStake : t.amountToUnstake}
                </span>
                <span className="font-mono text-zinc-500 tabular-nums">
                  {t.bal}:{' '}
                  {account
                    ? mode === 'stake'
                      ? `${availableSynt.toFixed(2)} PER`
                      : `${stakedSynt.toFixed(2)} PER`
                    : '—'}
                </span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  placeholder="0.00"
                  className="w-full h-11 px-3 pr-16 rounded-md bg-white border border-zinc-200 font-mono text-sm text-zinc-950 focus:outline-none focus:border-zinc-950 tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!account) return;
                    const raw = mode === 'stake' ? availableSynt : stakedSynt;
                    const floored = Math.floor(raw * 10000) / 10000;
                    setAmountStr(floored > 0 ? String(floored) : '0');
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-zinc-950 font-semibold hover:underline cursor-pointer"
                >
                  {t.max}
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-200 space-y-2">
              <div className="flex justify-between">
                <span className="text-zinc-500">{t.projectedBoost}</span>
                <span className="font-mono text-zinc-950 font-semibold tabular-nums">
                  {projectedMultiplier.toFixed(2)}x ({(10 * projectedMultiplier).toFixed(1)} PER /
                  $1 {t.lossUnit})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">{t.baseRate}</span>
                <span className="font-mono text-zinc-900">
                  {staking.baseSyntPerLossUsd} {t.perLossUsd}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">{t.revenueShare}</span>
                <span className="font-mono text-zinc-900">
                  {(staking.feeShareRate * 100).toFixed(0)}% {t.ofLiqFees}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">{t.globalMinted}</span>
                <span className="font-mono text-zinc-700 tabular-nums">
                  {staking.totalSyntMintedFromLosses.toLocaleString(undefined, {
                    maximumFractionDigits: 2,
                  })}{' '}
                  PER
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">{t.activeStakers}</span>
                <span className="font-mono text-zinc-700 tabular-nums">
                  {staking.stakersCount}
                </span>
              </div>
            </div>

            {error && (
              <div className="p-2.5 rounded bg-red-50 border border-red-200 text-red-700">
                {error}
              </div>
            )}
            {success && (
              <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700">
                {success}
              </div>
            )}

            {!account ? (
              <button
                type="button"
                onClick={onOpenWalletModal}
                className="w-full h-11 rounded-md bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-semibold cursor-pointer"
              >
                {t.connectWallet}
              </button>
            ) : (
              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-md bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                {busy
                  ? t.confirmingLedger
                  : mode === 'stake'
                    ? t.stakeSynt
                    : t.unstakeSynt}
              </button>
            )}
          </form>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-zinc-200/80 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200/80 bg-[#F8F9FB] flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-zinc-950">
                {t.tiersTitle}
              </h2>
              <span className="text-xs font-mono text-zinc-500">{t.tiersSubtitle}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-[11px] text-zinc-500">
                    <th className="py-3 px-5 font-medium">{t.tierCol}</th>
                    <th className="py-3 px-3 font-medium text-right">{t.minStakeCol}</th>
                    <th className="py-3 px-3 font-medium text-right">{t.multiplierCol}</th>
                    <th className="py-3 px-5 font-medium text-right">{t.rebateCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {BOOST_TIERS.map((row, idx) => {
                    const isCurrent = Math.abs(activeMultiplier - row.multiplier) < 0.01;
                    return (
                      <tr
                        key={row.minStake}
                        className={`border-b border-zinc-100 ${
                          isCurrent ? 'bg-zinc-100/80' : 'hover:bg-zinc-50'
                        }`}
                      >
                        <td className="py-3 px-5 font-medium text-zinc-950">
                          {t.tiers[idx]}
                          {isCurrent && (
                            <span className="ml-2 text-[11px] font-mono text-[#16A34A]">
                              {t.activeTag}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-700">
                          {row.minStake.toLocaleString()} PER
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-950 font-semibold">
                          {row.multiplier.toFixed(2)}x
                        </td>
                        <td className="py-3 px-5 text-right font-mono tabular-nums text-[#16A34A] font-semibold">
                          {row.ratePerUsd.toFixed(1)} PER
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-zinc-200/80 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200/80 bg-[#F8F9FB] flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-zinc-950">
                {t.ledgerTitle}
              </h2>
              <span className="font-mono text-xs text-zinc-500">
                {rewardAndStakingEvents.length} {t.records}
              </span>
            </div>
            <div className="overflow-x-auto">
              {!account ? (
                <div className="py-10 text-center text-xs text-zinc-400">
                  {t.connectLedgerPrompt}
                </div>
              ) : rewardAndStakingEvents.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-400">{t.emptyLedger}</div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 text-[11px] text-zinc-500">
                      <th className="py-3 px-5 font-medium">{t.timeCol}</th>
                      <th className="py-3 px-3 font-medium">{t.eventCol}</th>
                      <th className="py-3 px-3 font-medium">{t.assetCol}</th>
                      <th className="py-3 px-3 font-medium text-right">{t.pnlAmtCol}</th>
                      <th className="py-3 px-3 font-medium text-right">{t.rewardCol}</th>
                      <th className="py-3 px-5 font-medium text-right">{t.receiptCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rewardAndStakingEvents.map((tr) => {
                      const hasReward = (tr.syntReward ?? 0) > 0;
                      return (
                        <tr key={tr.id} className="border-b border-zinc-100 hover:bg-zinc-50">
                          <td className="py-3 px-5 font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                            {formatDateTime(tr.timestamp)}
                          </td>
                          <td className="py-3 px-3 font-mono text-zinc-900 whitespace-nowrap">
                            {enums.action[tr.action] ?? tr.action}
                          </td>
                          <td className="py-3 px-3 font-medium text-zinc-950 whitespace-nowrap">
                            {tr.symbol === 'SYNT' ? 'PER' : tr.symbol}
                          </td>
                          <td
                            className={`py-3 px-3 text-right font-mono tabular-nums ${
                              hasReward
                                ? 'text-[#DC2626]'
                                : tr.action === 'STAKING_CLAIM'
                                  ? 'text-[#16A34A]'
                                  : 'text-zinc-700'
                            }`}
                          >
                            {hasReward
                              ? `-$${Math.abs(tr.realizedPnl).toFixed(2)}`
                              : tr.action === 'STAKING_CLAIM'
                                ? `+${formatUsd(tr.collateralUsd)}`
                                : `${tr.collateralUsd.toFixed(2)} PER`}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#16A34A]">
                            {hasReward ? `+${tr.syntReward!.toFixed(2)} PER` : '—'}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onInspectTx(tr.txHash)}
                              className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 hover:text-zinc-950 cursor-pointer"
                            >
                              <span>{formatShortHash(tr.txHash)}</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
