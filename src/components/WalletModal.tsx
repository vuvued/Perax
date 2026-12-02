import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, LogOut, RefreshCw, Wallet, X } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { api } from '../lib/api';
import { formatShortAddress, formatUsd } from '../lib/format';
import {
  connectAndSignEvmWallet,
  sendHyperEvmUsdcTransfer,
  switchToHyperEvm,
} from '../lib/web3';
import { Language, WalletAccount } from '../types/syntra';

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  account: WalletAccount | null;
  lang: Language;
  onConnect: (
    address: string,
    signature: string,
    message: string,
    chainId?: number
  ) => Promise<void>;
  onRefresh: () => Promise<void>;
  onDisconnect: () => void;
  onDeposit: (txHash: string) => Promise<void>;
  onWithdraw: (amount: number) => Promise<void>;
}

export const WalletModal: React.FC<WalletModalProps> = ({
  isOpen,
  onClose,
  account,
  lang,
  onConnect,
  onRefresh,
  onDisconnect,
  onDeposit,
  onWithdraw,
}) => {
  const t = TRANSLATIONS[lang].wallet;
  const [tab, setTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [amountStr, setAmountStr] = useState('100');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pendingTxHash, setPendingTxHash] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setStatusMsg(null);
  }, [isOpen]);

  useEffect(() => {
    if (!account) {
      setError(null);
      setStatusMsg(null);
      setPendingTxHash(null);
    }
  }, [account]);

  if (!isOpen) return null;

  const handleConnectBrowserWallet = async () => {
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const { address, signature, message, chainId } = await connectAndSignEvmWallet();
      await onConnect(address, signature, message, chainId);
      setStatusMsg(t.verifiedSignMsg);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchHyperEvm = async () => {
    setError(null);
    try {
      await switchToHyperEvm();
      setStatusMsg(t.switchedHyperEvmMsg);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleRefresh = async () => {
    setError(null);
    setBusy(true);
    try {
      await onRefresh();
      setStatusMsg(t.syncedBalancesMsg);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAssetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    const rawVal = parseFloat(amountStr) || 0;
    const val = Number((Math.floor(rawVal * 100) / 100).toFixed(2));
    if (!Number.isFinite(val) || val < 0.01) {
      setError(t.invalidAmountErr);
      return;
    }
    setBusy(true);
    try {
      if (tab === 'deposit') {
        if (!account) return;
        setStatusMsg(t.confirmWalletTransfer);
        const { target } = await api.getDepositTarget(account.address);
        const txHash = await sendHyperEvmUsdcTransfer(target, val, account.address);
        setPendingTxHash(txHash);
        setStatusMsg(t.verifyingReceipt);
        await onDeposit(txHash);
        setPendingTxHash(null);
        setStatusMsg(`${t.verifiedDepositMsg} (${txHash.slice(0, 10)}…).`);
      } else {
        await onWithdraw(val);
        setStatusMsg(t.withdrewMsg.replace('{amount}', formatUsd(val)));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRetryVerify = async () => {
    if (!pendingTxHash || !account) return;
    setError(null);
    setStatusMsg(t.verifyingReceipt);
    setBusy(true);
    try {
      await onDeposit(pendingTxHash);
      const verifiedHash = pendingTxHash;
      setPendingTxHash(null);
      setStatusMsg(`${t.verifiedDepositMsg} (${verifiedHash.slice(0, 10)}…).`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copyAddr = async () => {
    if (!account) return;
    await navigator.clipboard.writeText(account.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[2px] px-4">
      <div
        className={`w-full ${
          account ? 'max-w-md' : 'max-w-sm'
        } rounded-lg bg-white border border-zinc-200 shadow-2xl overflow-hidden`}
      >
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between bg-[#F8F9FB]">
          <div>
            <h2 className="font-display text-base font-semibold text-zinc-950">
              {account ? t.connectedTitle : t.title}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">{t.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-950 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {!account ? (
            <div className="space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleConnectBrowserWallet}
                className="w-full h-12 px-4 rounded-md bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-semibold flex items-center justify-between transition-colors cursor-pointer disabled:opacity-50"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Wallet className="w-4 h-4 text-zinc-300" />
                  <span>{busy ? t.waitingSignature : t.connectMetaMask}</span>
                </span>
                <ArrowRight className="w-4 h-4 text-zinc-400" />
              </button>
              <p className="text-center text-[11px] text-zinc-400">{t.gaslessHint}</p>
            </div>
          ) : (
            <>
              <div className="p-3.5 rounded-md bg-[#F8F9FB] border border-zinc-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-zinc-950">
                      {formatShortAddress(account.address)}
                    </span>
                    <button
                      type="button"
                      onClick={copyAddr}
                      className="text-zinc-400 hover:text-zinc-950 cursor-pointer"
                      aria-label={t.copyAddress}
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleRefresh}
                      disabled={busy}
                      title={t.syncBalancesTitle}
                      className="text-zinc-400 hover:text-zinc-950 cursor-pointer disabled:opacity-40"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={handleSwitchHyperEvm}
                      className="text-zinc-950 hover:underline cursor-pointer"
                    >
                      {t.switchHyperEvm}
                    </button>
                    <button
                      type="button"
                      onClick={onDisconnect}
                      className="text-zinc-500 hover:text-[#DC2626] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{t.disconnect}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-zinc-200 text-xs">
                  <div>
                    <div className="text-[11px] text-zinc-500">{t.walletBalance}</div>
                    <div className="font-mono text-zinc-950 font-medium mt-0.5 tabular-nums">
                      {formatUsd(account.walletUsdcBalance)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-500">{t.hypeGas}</div>
                    <div className="font-mono text-zinc-950 font-medium mt-0.5 tabular-nums">
                      {(account.nativeHypeBalance ?? 0).toFixed(4)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-500">{t.vaultMargin}</div>
                    <div className="font-mono text-zinc-950 font-medium mt-0.5 tabular-nums">
                      {formatUsd(account.vaultUsdcBalance)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-500">{t.slpBalance}</div>
                    <div className="font-mono text-zinc-950 font-medium mt-0.5 tabular-nums">
                      {account.slpBalance.toFixed(2)} SLP
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-500">{t.availSynt}</div>
                    <div className="font-mono text-[#16A34A] font-medium mt-0.5 tabular-nums">
                      {(account.syntBalance ?? 0).toFixed(2)} PER
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-500">{t.stakedSynt}</div>
                    <div className="font-mono text-zinc-950 font-medium mt-0.5 tabular-nums">
                      {(account.stakedSyntBalance ?? 0).toFixed(2)} PER
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-200/70 rounded-md mb-4 text-xs">
                  {(
                    [
                      { id: 'deposit', label: t.depositTab },
                      { id: 'withdraw', label: t.withdrawTab },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTab(item.id);
                        setError(null);
                        setStatusMsg(null);
                      }}
                      className={`py-1.5 rounded font-medium transition-all cursor-pointer ${
                        tab === item.id
                          ? 'bg-white text-zinc-950 font-semibold shadow-xs'
                          : 'text-zinc-500 hover:text-zinc-950'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleAssetSubmit} className="space-y-3 text-xs">
                  <div>
                    <div className="flex justify-between mb-1.5 text-zinc-600">
                      <span>{t.amountUsdc}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const raw =
                            tab === 'deposit'
                              ? account.walletUsdcBalance
                              : account.vaultUsdcBalance;
                          const floored = Math.floor(raw * 100) / 100;
                          setAmountStr(floored > 0 ? floored.toFixed(2) : '0');
                        }}
                        className="font-mono text-zinc-950 font-semibold hover:underline cursor-pointer"
                      >
                        {t.max}
                      </button>
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={amountStr}
                      onChange={(e) => setAmountStr(e.target.value)}
                      className="w-full h-10 px-3 rounded-md bg-[#F8F9FB] border border-zinc-200 focus:border-zinc-950 font-mono text-sm text-zinc-950 focus:outline-none tabular-nums"
                    />
                  </div>

                  <div className="p-2.5 rounded bg-[#F8F9FB] border border-zinc-200 text-[11px] text-zinc-500">
                    {tab === 'deposit' ? t.depositNote : t.withdrawNote}
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-10 rounded-md bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {busy ? t.processing : tab === 'deposit' ? t.depositBtn : t.withdrawBtn}
                  </button>

                  {tab === 'deposit' && pendingTxHash && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRetryVerify}
                      className="w-full h-9 rounded-md border border-zinc-300 bg-white hover:border-zinc-950 text-zinc-950 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {t.retryVerifyBtn} ({pendingTxHash.slice(0, 10)}…)
                    </button>
                  )}
                </form>
              </div>
            </>
          )}

          {error && (
            <div className="p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}
          {statusMsg && (
            <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
              {statusMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
