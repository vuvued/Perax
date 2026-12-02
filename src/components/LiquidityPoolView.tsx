import React, { useState } from 'react';
import {
  AssetSymbol,
  Language,
  LiquidityPoolState,
  MarketTicker,
  WalletAccount,
} from '../types/syntra';
import { TRANSLATIONS } from '../i18n/translations';
import { api } from '../lib/api';
import { formatCompactUsd, formatUsd } from '../lib/format';
import { sendHyperEvmUsdcTransfer } from '../lib/web3';

interface LiquidityPoolViewProps {
  pool: LiquidityPoolState;
  markets: Record<AssetSymbol, MarketTicker>;
  account: WalletAccount | null;
  lang: Language;
  onOpenWalletModal: () => void;
  onStake: (txHash: string, amountUsdc: number) => Promise<void>;
  onUnstake: (slpAmount: number) => Promise<void>;
}

export const LiquidityPoolView: React.FC<LiquidityPoolViewProps> = ({
  pool,
  markets,
  account,
  lang,
  onOpenWalletModal,
  onStake,
  onUnstake,
}) => {
  const t = TRANSLATIONS[lang].pool;
  const [mode, setMode] = useState<'stake' | 'unstake'>('stake');
  const [amountStr, setAmountStr] = useState<string>('1000');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pendingTx, setPendingTx] = useState<{ hash: string; amount: number } | null>(null);

  const amount = Math.max(0, parseFloat(amountStr) || 0);
  const estSlpOut = pool.slpPrice > 0 ? amount / pool.slpPrice : amount;
  const estUsdcOut = amount * pool.slpPrice;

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
    if (mode === 'stake' && amount < 10) {
      setError(t.minStakeErr);
      return;
    }
    setBusy(true);
    try {
      if (mode === 'stake') {
        const stakeAmount = Number((Math.floor(amount * 100) / 100).toFixed(2));
        if (stakeAmount < 10) {
          setError(t.minStakeErr);
          return;
        }
        setSuccess(t.confirmWalletTransfer);
        const { target } = await api.getDepositTarget(account.address);
        const txHash = await sendHyperEvmUsdcTransfer(target, stakeAmount, account.address);
        setPendingTx({ hash: txHash, amount: stakeAmount });
        setSuccess(t.verifyingReceipt);
        await onStake(txHash, stakeAmount);
        setPendingTx(null);
        setAmountStr('');
        setSuccess(
          `${t.depositedMsg.replace('{amount}', formatUsd(stakeAmount))} (${txHash.slice(0, 10)}…).`
        );
      } else {
        await onUnstake(amount);
        setAmountStr('');
        setSuccess(
          t.redeemedMsg
            .replace('{slp}', amount.toFixed(2))
            .replace('{usdc}', formatUsd(estUsdcOut))
        );
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRetryVerify = async () => {
    if (!pendingTx || !account) return;
    setError(null);
    setSuccess(t.verifyingReceipt);
    setBusy(true);
    try {
      await onStake(pendingTx.hash, pendingTx.amount);
      const verified = pendingTx;
      setPendingTx(null);
      setAmountStr('');
      setSuccess(
        `${t.depositedMsg.replace('{amount}', formatUsd(verified.amount))} (${verified.hash.slice(0, 10)}…).`
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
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
          <div>{t.contractLabel}</div>
          <div className="text-zinc-950 font-medium mt-0.5">0x9C10D44E…8B90F5D2</div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.tvl}</div>
          <div className="font-mono text-xl font-semibold text-zinc-950 mt-1.5 tabular-nums">
            {formatUsd(pool.tvlUsd)}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 font-mono tabular-nums">
            {t.slpPrice}: ${pool.slpPrice.toFixed(4)}
          </div>
        </div>
        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.available}</div>
          <div className="font-mono text-xl font-semibold text-zinc-950 mt-1.5 tabular-nums">
            {formatUsd(pool.availableLiquidityUsd)}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 font-mono tabular-nums">
            {t.reservedOi}: {formatUsd(pool.reservedOiUsd)}
          </div>
        </div>
        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.utilization}</div>
          <div className="font-mono text-xl font-semibold text-zinc-950 mt-1.5 tabular-nums">
            {(pool.utilizationRate * 100).toFixed(2)}%
          </div>
          <div className="mt-2 h-1.5 w-full bg-zinc-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-zinc-950 transition-all duration-200"
              style={{ width: `${Math.min(100, pool.utilizationRate * 100)}%` }}
            />
          </div>
        </div>
        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.apr}</div>
          <div className="font-mono text-xl font-semibold text-[#16A34A] mt-1.5 tabular-nums">
            {pool.apr24h.toFixed(2)}%
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 font-mono tabular-nums">
            {t.insuranceFund}: {formatCompactUsd(pool.insuranceFundUsd)}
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
              {t.stakeUsdc}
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
              {t.unstakeSlp}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-zinc-600">
                  {mode === 'stake' ? t.depositAmountLabel : t.redeemAmountLabel}
                </span>
                <span className="font-mono text-zinc-500 tabular-nums">
                  {t.bal}:{' '}
                  {account
                    ? mode === 'stake'
                      ? formatUsd(account.walletUsdcBalance)
                      : `${account.slpBalance.toFixed(2)} SLP`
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
                  className="w-full h-11 px-3 pr-16 rounded-md bg-white border border-zinc-200 font-mono text-sm text-zinc-950 focus:outline-none focus:border-zinc-950 tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!account) return;
                    if (mode === 'stake') {
                      const floored = Math.floor(account.walletUsdcBalance * 100) / 100;
                      setAmountStr(floored > 0 ? floored.toFixed(2) : '0');
                    } else {
                      const floored = Math.floor(account.slpBalance * 10000) / 10000;
                      setAmountStr(floored > 0 ? String(floored) : '0');
                    }
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-zinc-950 font-semibold hover:underline cursor-pointer"
                >
                  {t.max}
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-200 space-y-2">
              <div className="flex justify-between">
                <span className="text-zinc-500">
                  {mode === 'stake' ? t.estSlpMinted : t.estUsdcReturned}
                </span>
                <span className="font-mono text-zinc-950 font-medium tabular-nums">
                  {mode === 'stake'
                    ? `${estSlpOut.toFixed(4)} SLP`
                    : formatUsd(estUsdcOut)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">{t.yieldSource}</span>
                <span className="font-mono text-zinc-900">{t.yieldSourceVal}</span>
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
                  ? t.confirmingHyperEvm
                  : mode === 'stake'
                    ? t.stakeBtn
                    : t.unstakeBtn}
              </button>
            )}
            {mode === 'stake' && pendingTx && (
              <button
                type="button"
                disabled={busy}
                onClick={handleRetryVerify}
                className="w-full h-9 rounded-md border border-zinc-300 bg-white hover:border-zinc-950 text-zinc-950 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                {t.retryVerifyBtn} ({pendingTx.hash.slice(0, 10)}…)
              </button>
            )}
          </form>
        </div>

        <div className="lg:col-span-7 bg-white border border-zinc-200/80 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200/80 bg-[#F8F9FB] flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-zinc-950">{t.oiSkew}</h2>
            <span className="text-xs font-mono text-zinc-500">
              {t.maxCap}: {(pool.maxUtilizationRate * 100).toFixed(0)}% TVL
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-[11px] text-zinc-500">
                  <th className="py-3 px-5 font-medium">{t.market}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.longOi}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.shortOi}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.netSkew}</th>
                  <th className="py-3 px-5 font-medium text-right">{t.oiCap}</th>
                </tr>
              </thead>
              <tbody>
                {(['BTC', 'ETH', 'SOL'] as AssetSymbol[]).map((sym) => {
                  const m = markets[sym];
                  const net = m.longOpenInterestUsd - m.shortOpenInterestUsd;
                  return (
                    <tr key={sym} className="border-b border-zinc-100 hover:bg-zinc-50">
                      <td className="py-3.5 px-5 font-medium text-zinc-950">{m.pair}</td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#16A34A]">
                        {formatUsd(m.longOpenInterestUsd)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#DC2626]">
                        {formatUsd(m.shortOpenInterestUsd)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-zinc-800">
                        {net >= 0 ? '+' : ''}
                        {formatUsd(net)}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-zinc-500">
                        {formatCompactUsd(m.maxOpenInterestUsd)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
