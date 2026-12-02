import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Language, TxReceipt } from '../types/syntra';

interface TxReceiptModalProps {
  txHash: string | null;
  lang: Language;
  onClose: () => void;
}

export const TxReceiptModal: React.FC<TxReceiptModalProps> = ({ txHash, lang, onClose }) => {
  const t = TRANSLATIONS[lang].receipt;
  const [receipt, setReceipt] = useState<TxReceipt | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!txHash) return;
    setReceipt(null);
    setLoading(true);
    setError(null);
    api
      .getReceipt(txHash)
      .then((res) => setReceipt(res.receipt))
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
  }, [txHash]);

  if (!txHash) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[2px] px-4">
      <div className="w-full max-w-lg rounded-lg bg-white border border-zinc-200 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 bg-[#F8F9FB] flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-zinc-950">{t.title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 text-xs space-y-3">
          {loading && <div className="text-zinc-500 font-mono">{t.fetching}</div>}
          {error && <div className="text-[#DC2626]">{error}</div>}
          {receipt && (
            <>
              <div className="flex justify-between py-1.5 border-b border-zinc-100 gap-4">
                <span className="text-zinc-500 shrink-0">{t.status}</span>
                <span className="font-mono text-[#16A34A] font-semibold">{receipt.status}</span>
              </div>
              {receipt.settlementType && (
                <div className="flex justify-between py-1.5 border-b border-zinc-100 gap-4">
                  <span className="text-zinc-500 shrink-0">{t.settlement}</span>
                  <span className="font-mono text-zinc-950">
                    {receipt.settlementType === 'ONCHAIN_HYPEREVM'
                      ? t.onchainLabel
                      : t.engineLabel}
                  </span>
                </div>
              )}
              <div className="flex justify-between py-1.5 border-b border-zinc-100 gap-4">
                <span className="text-zinc-500 shrink-0">{t.txHash}</span>
                <span className="font-mono text-zinc-900 break-all text-right">
                  {receipt.txHash}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-zinc-100 gap-4">
                <span className="text-zinc-500 shrink-0">{t.networkBlock}</span>
                <span className="font-mono text-zinc-950">
                  {receipt.network} (Chain {receipt.chainId}) · #{receipt.blockNumber.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-zinc-100 gap-4">
                <span className="text-zinc-500 shrink-0">{t.contract}</span>
                <span className="font-mono text-zinc-900 break-all text-right">
                  {receipt.contractAddress}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-zinc-100 gap-4">
                <span className="text-zinc-500 shrink-0">{t.method}</span>
                <span className="font-mono text-zinc-950">{receipt.method}()</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-zinc-100 gap-4">
                <span className="text-zinc-500 shrink-0">{t.from}</span>
                <span className="font-mono text-zinc-900 break-all text-right">{receipt.from}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-zinc-100 gap-4">
                <span className="text-zinc-500 shrink-0">{t.gasUsed}</span>
                <span className="font-mono text-zinc-900">{receipt.gasUsed}</span>
              </div>
              <div className="flex justify-between py-1.5 gap-4">
                <span className="text-zinc-500 shrink-0">{t.timestamp}</span>
                <span className="font-mono text-zinc-500">{formatDateTime(receipt.timestamp)}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
