import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Language, LiquidityPoolState, RiskSnapshot } from '../types/syntra';
import { SYNTRA_CONTRACTS } from '../data/contracts';
import { TRANSLATIONS } from '../i18n/translations';
import { formatUsd } from '../lib/format';

interface ProtocolViewProps {
  risk: RiskSnapshot;
  pool: LiquidityPoolState;
  lang: Language;
}

export const ProtocolView: React.FC<ProtocolViewProps> = ({ risk, pool, lang }) => {
  const t = TRANSLATIONS[lang].protocol;
  const [selectedContractId, setSelectedContractId] = useState(SYNTRA_CONTRACTS[0].id);
  const [copied, setCopied] = useState(false);

  const activeContract =
    SYNTRA_CONTRACTS.find((c) => c.id === selectedContractId) || SYNTRA_CONTRACTS[0];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeContract.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="max-w-[1280px] mx-auto w-full px-4 lg:px-6 py-8 space-y-8">
      <div className="border-b border-zinc-200 pb-6">
        <h1 className="font-display text-2xl font-semibold text-zinc-950 tracking-tight">
          {t.title}
        </h1>
        <p className="text-sm text-zinc-500 mt-1">{t.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5 space-y-3 text-xs">
          <h2 className="font-display text-sm font-semibold text-zinc-950 mb-3">
            {t.oracleHealth}
          </h2>
          <div className="flex justify-between py-1.5 border-b border-zinc-200/70">
            <span className="text-zinc-500">{t.oracleFeedSource}</span>
            <span className="font-mono text-zinc-950">{risk.oracleSource}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-zinc-200/70">
            <span className="text-zinc-500">{t.settlementChain}</span>
            <span className="font-mono text-zinc-950">HyperEVM (Chain ID {risk.chainId})</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-zinc-200/70">
            <span className="text-zinc-500">{t.latestBlock}</span>
            <span className="font-mono text-zinc-950 tabular-nums">
              #{risk.lastBlockNumber.toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-zinc-500">{t.activePositions}</span>
            <span className="font-mono text-zinc-950 tabular-nums">
              {risk.activePositionsCount}
            </span>
          </div>
        </div>

        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5 space-y-3 text-xs">
          <h2 className="font-display text-sm font-semibold text-zinc-950 mb-3">
            {t.riskGuardrails}
          </h2>
          <div className="flex justify-between py-1.5 border-b border-zinc-200/70">
            <span className="text-zinc-500">{t.maxLeverage}</span>
            <span className="font-mono text-zinc-950">1000x</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-zinc-200/70">
            <span className="text-zinc-500">{t.tradingFee}</span>
            <span className="font-mono text-zinc-950">{t.tradingFeeVal}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-zinc-200/70">
            <span className="text-zinc-500">{t.utilCap}</span>
            <span className="font-mono text-zinc-950">
              {(pool.utilizationRate * 100).toFixed(2)}% / {(pool.maxUtilizationRate * 100).toFixed(0)}%
            </span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-zinc-500">{t.insuranceReserve}</span>
            <span className="font-mono text-zinc-950 tabular-nums">
              {formatUsd(pool.insuranceFundUsd)}
            </span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-zinc-200/80 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-200/80 bg-[#F8F9FB] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto">
            {SYNTRA_CONTRACTS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedContractId(c.id)}
                className={`px-3 py-1.5 rounded text-xs font-mono transition-colors whitespace-nowrap cursor-pointer ${
                  selectedContractId === c.id
                    ? 'bg-zinc-950 text-white font-semibold'
                    : 'text-zinc-500 hover:text-zinc-950'
                }`}
              >
                {c.name}.sol
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 rounded bg-white border border-zinc-200 hover:border-zinc-400 text-xs text-zinc-900 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? t.copied : t.copyCode}</span>
          </button>
        </div>

        <div className="px-5 py-3 border-b border-zinc-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-zinc-600">
            {t.contractSummaries[activeContract.id] ?? activeContract.summary}
          </span>
          <span className="font-mono text-zinc-950">{activeContract.address}</span>
        </div>

        <pre className="p-5 overflow-x-auto text-[12px] leading-relaxed font-mono text-zinc-800 bg-[#F8F9FB]">
          <code>{activeContract.code}</code>
        </pre>
      </div>
    </div>
  );
};
