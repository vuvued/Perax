import React, { useEffect, useState } from 'react';
import { ExternalLink, SlidersHorizontal, X } from 'lucide-react';
import {
  Language,
  LeaderboardEntry,
  LimitOrder,
  MarketTicker,
  Position,
  TradeRecord,
} from '../types/syntra';
import { TRANSLATIONS } from '../i18n/translations';
import {
  formatCompactUsd,
  formatDateTime,
  formatPrice,
  formatShortAddress,
  formatShortHash,
  formatSignedUsd,
  formatUsd,
} from '../lib/format';

interface PositionsLedgerProps {
  positions: Position[];
  orders: LimitOrder[];
  trades: TradeRecord[];
  recentLiquidations: TradeRecord[];
  leaderboard: LeaderboardEntry[];
  connectedAddress: string | null;
  markets: Record<string, MarketTicker>;
  lang: Language;
  onClosePosition: (positionId: string, ratio: number) => Promise<void>;
  onCancelOrder: (orderId: string) => Promise<void>;
  onUpdateTpSl: (
    positionId: string,
    tp: number | null,
    sl: number | null
  ) => Promise<void>;
  onInspectTx: (txHash: string) => void;
}

type LedgerTab = 'positions' | 'orders' | 'history' | 'liquidations' | 'leaderboard';

function getInitialTab(): LedgerTab {
  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get('tab');
  if (
    tabParam === 'positions' ||
    tabParam === 'orders' ||
    tabParam === 'history' ||
    tabParam === 'liquidations' ||
    tabParam === 'leaderboard'
  ) {
    return tabParam;
  }
  return 'positions';
}

export const PositionsLedger: React.FC<PositionsLedgerProps> = ({
  positions,
  orders,
  trades,
  recentLiquidations,
  leaderboard,
  connectedAddress,
  markets,
  lang,
  onClosePosition,
  onCancelOrder,
  onUpdateTpSl,
  onInspectTx,
}) => {
  const t = TRANSLATIONS[lang].ledger;
  const enums = TRANSLATIONS[lang].enums;
  const [tab, setTab] = useState<LedgerTab>(getInitialTab);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editingPos, setEditingPos] = useState<Position | null>(null);
  const [tpInput, setTpInput] = useState('');
  const [slInput, setSlInput] = useState('');
  const [tpSlError, setTpSlError] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.replaceState({}, '', url.toString());
  }, [tab]);

  const openTpSlEditor = (pos: Position) => {
    setEditingPos(pos);
    setTpInput(pos.takeProfit ? String(pos.takeProfit) : '');
    setSlInput(pos.stopLoss ? String(pos.stopLoss) : '');
    setTpSlError(null);
  };

  const handleSaveTpSl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPos) return;
    setTpSlError(null);
    try {
      await onUpdateTpSl(
        editingPos.id,
        tpInput ? parseFloat(tpInput) : null,
        slInput ? parseFloat(slInput) : null
      );
      setEditingPos(null);
    } catch (err) {
      setTpSlError((err as Error).message);
    }
  };

  return (
    <div className="bg-white flex flex-col min-h-[260px]">
      <div className="flex items-center gap-6 px-4 border-b border-zinc-200/80 bg-[#F8F9FB] overflow-x-auto">
        {(
          [
            { id: 'positions', label: `${t.positions} (${positions.length})` },
            { id: 'orders', label: `${t.openOrders} (${orders.length})` },
            { id: 'history', label: `${t.tradeHistory} (${trades.length})` },
            { id: 'liquidations', label: `${t.liquidationsRisk} (${recentLiquidations.length})` },
            { id: 'leaderboard', label: `${t.leaderboard} (${leaderboard.length})` },
          ] as Array<{ id: LedgerTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setActionError(null);
            }}
            className={`py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === item.id
                ? 'border-zinc-950 text-zinc-950 font-semibold'
                : 'border-transparent text-zinc-500 hover:text-zinc-950'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {actionError && (
        <div className="mx-4 mt-3 px-3 py-2 rounded bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-red-500 hover:text-red-800 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {tab === 'positions' && (
        <div className="overflow-x-auto flex-1">
          {positions.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">{t.noPositions}</div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-[11px] text-zinc-500">
                  <th className="py-2.5 px-4 font-medium">{t.asset}</th>
                  <th className="py-2.5 px-3 font-medium">{t.side}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.size}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.collateral}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.entryMark}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.liqPrice}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.pnlRoe}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.tpSl}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((pos) => {
                  const mark = markets[pos.symbol]?.markPrice ?? pos.markPrice;
                  const priceDelta =
                    pos.side === 'LONG' ? mark - pos.entryPrice : pos.entryPrice - mark;
                  const livePnl = priceDelta * pos.sizeAsset;
                  const liveRoe = pos.collateralUsd > 0 ? (livePnl / pos.collateralUsd) * 100 : 0;
                  const isProfit = livePnl >= 0;

                  return (
                    <tr
                      key={pos.id}
                      className="border-b border-zinc-100 hover:bg-zinc-50 transition-colors"
                    >
                      <td className="py-2.5 px-4 font-medium text-zinc-950 whitespace-nowrap">
                        {pos.symbol}-USD · <span className="font-mono text-zinc-500">{pos.leverage}x</span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-mono font-semibold ${
                            pos.side === 'LONG' ? 'text-[#16A34A]' : 'text-[#DC2626]'
                          }`}
                        >
                          {enums.side[pos.side]}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-800">
                        {formatUsd(pos.sizeUsd)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-500">
                        {formatUsd(pos.collateralUsd)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-800">
                        ${formatPrice(pos.entryPrice, 2)} / ${formatPrice(mark, 2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#DC2626]">
                        ${formatPrice(pos.liquidationPrice, 2)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums ${
                          isProfit ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {formatSignedUsd(livePnl)} ({isProfit ? '+' : ''}
                        {liveRoe.toFixed(2)}%)
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={() => openTpSlEditor(pos)}
                          className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 hover:text-zinc-950 cursor-pointer"
                        >
                          <span>
                            {pos.takeProfit ? `$${formatPrice(pos.takeProfit, 0)}` : '—'} /{' '}
                            {pos.stopLoss ? `$${formatPrice(pos.stopLoss, 0)}` : '—'}
                          </span>
                          <SlidersHorizontal className="w-3 h-3" />
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === pos.id}
                            onClick={async () => {
                              setActionError(null);
                              setBusyId(pos.id);
                              try {
                                await onClosePosition(pos.id, 0.5);
                              } catch (err) {
                                setActionError((err as Error).message);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded bg-white border border-zinc-200 hover:border-zinc-400 text-[11px] text-zinc-700 cursor-pointer disabled:opacity-40"
                          >
                            {t.close50}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === pos.id}
                            onClick={async () => {
                              setActionError(null);
                              setBusyId(pos.id);
                              try {
                                await onClosePosition(pos.id, 1);
                              } catch (err) {
                                setActionError((err as Error).message);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded bg-zinc-950 hover:bg-zinc-800 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-40"
                          >
                            {t.close}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'orders' && (
        <div className="overflow-x-auto flex-1">
          {orders.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">{t.noOrders}</div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-[11px] text-zinc-500">
                  <th className="py-2.5 px-4 font-medium">{t.asset}</th>
                  <th className="py-2.5 px-3 font-medium">{t.side}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.size}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.collateral}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.limitPrice}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.time}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((ord) => (
                  <tr key={ord.id} className="border-b border-zinc-100 hover:bg-zinc-50">
                    <td className="py-2.5 px-4 font-medium text-zinc-950">
                      {ord.symbol}-USD · <span className="font-mono text-zinc-500">{ord.leverage}x</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`font-mono font-semibold ${
                          ord.side === 'LONG' ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {enums.side[ord.side]}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-800">
                      {formatUsd(ord.sizeUsd)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-500">
                      {formatUsd(ord.collateralUsd)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-950">
                      ${formatPrice(ord.limitPrice, 2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-500">
                      {formatDateTime(ord.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={async () => {
                          setActionError(null);
                          setBusyId(ord.id);
                          try {
                            await onCancelOrder(ord.id);
                          } catch (err) {
                            setActionError((err as Error).message);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="px-2.5 py-1 rounded bg-white border border-zinc-200 hover:border-red-300 text-[11px] text-[#DC2626] cursor-pointer disabled:opacity-40"
                      >
                        {t.cancel}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="overflow-x-auto flex-1">
          {trades.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">{t.noHistory}</div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-[11px] text-zinc-500">
                  <th className="py-2.5 px-4 font-medium">{t.time}</th>
                  <th className="py-2.5 px-3 font-medium">{t.type}</th>
                  <th className="py-2.5 px-3 font-medium">{t.asset}</th>
                  <th className="py-2.5 px-3 font-medium">{t.side}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.price}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.size}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.fee}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.realizedPnl}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t.txHash}</th>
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
                      <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                        {formatDateTime(tr.timestamp)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-zinc-800 whitespace-nowrap">
                        {enums.action[tr.action] ?? tr.action}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-zinc-950 whitespace-nowrap">
                        {tr.symbol === 'SYNT' ? 'PER' : tr.symbol}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-mono ${
                            tr.side === 'LONG'
                              ? 'text-[#16A34A]'
                              : tr.side === 'SHORT'
                                ? 'text-[#DC2626]'
                                : 'text-zinc-500'
                          }`}
                        >
                          {enums.side[tr.side]}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-800">
                        ${formatPrice(tr.price, 2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-800">
                        {formatUsd(tr.sizeUsd)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-500">
                        {formatUsd(tr.feeUsd)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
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
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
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
      )}

      {tab === 'liquidations' && (
        <div className="overflow-x-auto flex-1">
          {recentLiquidations.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">{t.noLiquidations}</div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-[11px] text-zinc-500">
                  <th className="py-2.5 px-4 font-medium">{t.time}</th>
                  <th className="py-2.5 px-3 font-medium">{t.asset}</th>
                  <th className="py-2.5 px-3 font-medium">{t.side}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.price}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.size}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t.txHash}</th>
                </tr>
              </thead>
              <tbody>
                {recentLiquidations.map((liq) => (
                  <tr key={liq.id} className="border-b border-zinc-100 hover:bg-zinc-50">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-500">
                      {formatDateTime(liq.timestamp)}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-zinc-950">{liq.symbol}-USD</td>
                    <td className="py-2.5 px-3 font-mono text-[#DC2626]">
                      {enums.side[liq.side]}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-800">
                      ${formatPrice(liq.price, 2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-800">
                      {formatUsd(liq.sizeUsd)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectTx(liq.txHash)}
                        className="font-mono text-[11px] text-zinc-500 hover:text-zinc-950 cursor-pointer"
                      >
                        {formatShortHash(liq.txHash)}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'leaderboard' && (
        <div className="overflow-x-auto flex-1">
          {leaderboard.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">{t.noTraders}</div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-[11px] text-zinc-500">
                  <th className="py-2.5 px-4 font-medium">{t.rank}</th>
                  <th className="py-2.5 px-3 font-medium">{t.trader}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.volume}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.winRate}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.trades}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.openPos}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t.netPnl}</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((row) => {
                  const isMe =
                    connectedAddress &&
                    row.walletAddress.toLowerCase() === connectedAddress.toLowerCase();
                  const isProfit = row.totalPnl >= 0;
                  return (
                    <tr
                      key={row.walletAddress}
                      className={`border-b border-zinc-100 ${
                        isMe ? 'bg-zinc-100/80' : 'hover:bg-zinc-50'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-950 font-semibold">
                        #{row.rank}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-zinc-800 whitespace-nowrap">
                        {formatShortAddress(row.walletAddress)}
                        {isMe && (
                          <span className="ml-2 text-[11px] text-zinc-950 font-semibold">
                            {t.youTag}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-500">
                        {formatCompactUsd(row.totalVolumeUsd)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-700">
                        {row.winRate.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-500">
                        {row.tradesCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-700">
                        {row.activePositions}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                          isProfit ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {formatSignedUsd(row.totalPnl)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {editingPos && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[2px] px-4">
          <div className="w-full max-w-sm rounded-lg bg-white border border-zinc-200 shadow-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-sm font-semibold text-zinc-950">
                {t.editTpSlTitle} · {editingPos.symbol}-USD {enums.side[editingPos.side]}
              </h3>
              <button
                type="button"
                onClick={() => setEditingPos(null)}
                className="text-zinc-400 hover:text-zinc-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTpSl} className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-600 mb-1">{t.takeProfitUsd}</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={tpInput}
                  onChange={(e) => setTpInput(e.target.value)}
                  placeholder={t.optional}
                  className="w-full h-9 px-3 rounded bg-[#F8F9FB] border border-zinc-200 focus:border-zinc-950 font-mono text-zinc-950 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-zinc-600 mb-1">{t.stopLossUsd}</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={slInput}
                  onChange={(e) => setSlInput(e.target.value)}
                  placeholder={t.optional}
                  className="w-full h-9 px-3 rounded bg-[#F8F9FB] border border-zinc-200 focus:border-zinc-950 font-mono text-zinc-950 focus:outline-none"
                />
              </div>
              {tpSlError && (
                <div className="p-2 rounded bg-red-50 border border-red-200 text-red-700">
                  {tpSlError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPos(null)}
                  className="px-3.5 py-2 rounded border border-zinc-200 text-zinc-600 hover:text-zinc-950 cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-zinc-950 text-white font-semibold cursor-pointer"
                >
                  {t.saveTriggers}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
