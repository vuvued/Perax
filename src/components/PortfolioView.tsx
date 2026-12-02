import React from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { Language, Position, TradeRecord, WalletAccount } from '../types/syntra';
import { TRANSLATIONS } from '../i18n/translations';
import {
  formatDateTime,
  formatPrice,
  formatShortHash,
  formatSignedUsd,
  formatUsd,
} from '../lib/format';

interface PortfolioViewProps {
  account: WalletAccount | null;
  positions: Position[];
  trades: TradeRecord[];
  lang: Language;
  onOpenWalletModal: () => void;
  onInspectTx: (txHash: string) => void;
}

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  account,
  positions,
  trades,
  lang,
  onOpenWalletModal,
  onInspectTx,
}) => {
  const t = TRANSLATIONS[lang].portfolio;
  const enums = TRANSLATIONS[lang].enums;

  if (!account) {
    return (
      <div className="max-w-[960px] mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-zinc-950">{t.title}</h1>
        <p className="text-sm text-zinc-500 max-w-md mx-auto">{t.subtitle}</p>
        <button
          type="button"
          onClick={onOpenWalletModal}
          className="px-5 py-2.5 rounded-md bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-semibold cursor-pointer"
        >
          {t.connectWallet}
        </button>
      </div>
    );
  }

  const closedTrades = trades.filter(
    (tr) => tr.action === 'CLOSE' || tr.action === 'PARTIAL_CLOSE' || tr.action === 'LIQUIDATION'
  );
  const wins = closedTrades.filter((tr) => tr.realizedPnl > 0).length;
  const winRate = closedTrades.length > 0 ? (wins / closedTrades.length) * 100 : 0;
  const unrealizedTotal = positions.reduce((sum, p) => sum + p.unrealizedPnl, 0);

  const exportCsv = () => {
    const header = [
      'Timestamp',
      'Action',
      'Asset',
      'Side',
      'Price',
      'SizeUSD',
      'CollateralUSD',
      'Leverage',
      'FeeUSD',
      'RealizedPnL',
      'TxHash',
    ].join(',');
    const rows = trades.map((tr) =>
      [
        new Date(tr.timestamp).toISOString(),
        tr.action === 'SYNT_STAKE'
          ? 'PER_STAKE'
          : tr.action === 'SYNT_UNSTAKE'
            ? 'PER_UNSTAKE'
            : tr.action,
        tr.symbol === 'SYNT' ? 'PER' : tr.symbol,
        tr.side,
        tr.price,
        tr.sizeUsd,
        tr.collateralUsd,
        tr.leverage,
        tr.feeUsd,
        tr.realizedPnl,
        tr.txHash,
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `perax-trade-ledger-${account.address.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-[1280px] mx-auto w-full px-4 lg:px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-zinc-950 tracking-tight">
            {t.title}
          </h1>
          <p className="text-sm text-zinc-500 mt-1">{t.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          disabled={trades.length === 0}
          className="h-9 px-4 rounded-md border border-zinc-200 bg-white hover:border-zinc-400 text-xs font-medium text-zinc-900 inline-flex items-center gap-2 cursor-pointer disabled:opacity-40"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t.exportCsv}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.realizedPnl}</div>
          <div
            className={`font-mono text-lg font-semibold mt-1.5 tabular-nums ${
              account.totalRealizedPnl >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
            }`}
          >
            {formatSignedUsd(account.totalRealizedPnl)}
          </div>
        </div>
        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.unrealizedPnl}</div>
          <div
            className={`font-mono text-lg font-semibold mt-1.5 tabular-nums ${
              unrealizedTotal >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
            }`}
          >
            {formatSignedUsd(unrealizedTotal)}
          </div>
        </div>
        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.totalVolume}</div>
          <div className="font-mono text-lg font-semibold text-zinc-950 mt-1.5 tabular-nums">
            {formatUsd(account.totalVolumeUsd)}
          </div>
        </div>
        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.feesPaid}</div>
          <div className="font-mono text-lg font-semibold text-zinc-700 mt-1.5 tabular-nums">
            {formatUsd(account.totalFeesPaid)}
          </div>
        </div>
        <div className="bg-[#F8F9FB] border border-zinc-200/80 rounded-lg p-5">
          <div className="text-xs text-zinc-500">{t.winRate}</div>
          <div className="font-mono text-lg font-semibold text-zinc-950 mt-1.5 tabular-nums">
            {winRate.toFixed(1)}% ({wins}/{closedTrades.length})
          </div>
        </div>
      </div>

      <div className="bg-white border border-zinc-200/80 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200/80 bg-[#F8F9FB] flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-zinc-950">
            {t.ledgerTitle}
          </h2>
          <span className="font-mono text-xs text-zinc-500">
            {trades.length} {t.records}
          </span>
        </div>
        <div className="overflow-x-auto">
          {trades.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">{t.emptyLedger}</div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-[11px] text-zinc-500">
                  <th className="py-3 px-5 font-medium">{t.timestamp}</th>
                  <th className="py-3 px-3 font-medium">{t.action}</th>
                  <th className="py-3 px-3 font-medium">{t.asset}</th>
                  <th className="py-3 px-3 font-medium">{t.side}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.price}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.notional}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.fee}</th>
                  <th className="py-3 px-3 font-medium text-right">{t.realizedPnlCol}</th>
                  <th className="py-3 px-5 font-medium text-right">{t.receiptCol}</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((tr) => {
                  const hasPnl =
                    tr.action === 'CLOSE' ||
                    tr.action === 'PARTIAL_CLOSE' ||
                    tr.action === 'LIQUIDATION';
                  return (
                    <tr key={tr.id} className="border-b border-zinc-100 hover:bg-zinc-50">
                      <td className="py-3 px-5 font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                        {formatDateTime(tr.timestamp)}
                      </td>
                      <td className="py-3 px-3 font-mono text-zinc-800">
                        {enums.action[tr.action] ?? tr.action}
                      </td>
                      <td className="py-3 px-3 font-medium text-zinc-950">
                        {tr.symbol === 'SYNT' ? 'PER' : tr.symbol}
                      </td>
                      <td className="py-3 px-3 font-mono">
                        <span
                          className={
                            tr.side === 'LONG'
                              ? 'text-[#16A34A]'
                              : tr.side === 'SHORT'
                                ? 'text-[#DC2626]'
                                : 'text-zinc-500'
                          }
                        >
                          {enums.side[tr.side]}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-800">
                        ${formatPrice(tr.price, 2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-800">
                        {formatUsd(tr.sizeUsd)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-500">
                        {formatUsd(tr.feeUsd)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums ${
                          !hasPnl
                            ? 'text-zinc-400'
                            : tr.realizedPnl >= 0
                              ? 'text-[#16A34A]'
                              : 'text-[#DC2626]'
                        }`}
                      >
                        <div>{hasPnl ? formatSignedUsd(tr.realizedPnl) : '—'}</div>
                        {(tr.syntReward ?? 0) > 0 && (
                          <div className="text-[10px] text-[#16A34A] font-semibold">
                            +{tr.syntReward!.toFixed(2)} PER
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-5 text-right">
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
  );
};
