import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import {
  AssetSymbol,
  Language,
  LiquidityPoolState,
  MarketTicker,
  OrderType,
  Position,
  Side,
  WalletAccount,
} from '../types/syntra';
import { TRANSLATIONS } from '../i18n/translations';
import { formatPrice, formatSignedUsd, formatUsd } from '../lib/format';

interface OrderTicketProps {
  symbol: AssetSymbol;
  ticker: MarketTicker;
  pool: LiquidityPoolState;
  account: WalletAccount | null;
  positions: Position[];
  lang: Language;
  submitting: boolean;
  onOpenWalletModal: () => void;
  onSubmitOrder: (payload: {
    orderType: OrderType;
    side: Side;
    collateralUsd: number;
    leverage: number;
    limitPrice?: number;
    takeProfit?: number | null;
    stopLoss?: number | null;
  }) => Promise<void>;
}

const LEVERAGE_PRESETS = [10, 50, 100, 500, 1000];
const TRADING_FEE_RATE = 0.01; // 1% trading fee on margin collateral

export const OrderTicket: React.FC<OrderTicketProps> = ({
  symbol,
  ticker,
  pool,
  account,
  positions,
  lang,
  submitting,
  onOpenWalletModal,
  onSubmitOrder,
}) => {
  const t = TRANSLATIONS[lang].order;

  const [side, setSide] = useState<Side>('LONG');
  const [orderType, setOrderType] = useState<OrderType>('MARKET');
  const [collateralStr, setCollateralStr] = useState<string>('500');
  const [leverage, setLeverage] = useState<number>(100);
  const [limitPriceStr, setLimitPriceStr] = useState<string>('');
  const [showTpSl, setShowTpSl] = useState<boolean>(false);
  const [tpStr, setTpStr] = useState<string>('');
  const [slStr, setSlStr] = useState<string>('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setLimitPriceStr('');
    setTpStr('');
    setSlStr('');
    setLocalError(null);
  }, [symbol]);

  const collateral = Math.max(0, parseFloat(collateralStr) || 0);
  const execPrice =
    orderType === 'LIMIT' && parseFloat(limitPriceStr) > 0
      ? parseFloat(limitPriceStr)
      : ticker.markPrice;

  const sizeUsd = collateral * leverage;
  const sizeAsset = execPrice > 0 ? sizeUsd / execPrice : 0;
  const feeUsd = collateral * TRADING_FEE_RATE;
  const totalCost = collateral + feeUsd;

  const estLiqPrice = useMemo(() => {
    const bufferRatio = Math.max(0.0004, 1 / leverage - ticker.maintenanceMarginRate);
    return side === 'LONG' ? execPrice * (1 - bufferRatio) : execPrice * (1 + bufferRatio);
  }, [execPrice, leverage, side, ticker.maintenanceMarginRate]);

  const projectedUtilPct =
    pool.tvlUsd > 0 ? ((pool.reservedOiUsd + sizeUsd) / pool.tvlUsd) * 100 : 0;

  const availableVault = account?.vaultUsdcBalance ?? 0;
  const insufficient = account !== null && totalCost > availableVault;

  const marginUsed = positions.reduce((acc, p) => acc + p.collateralUsd, 0);
  const unrealizedPnlTotal = positions.reduce((acc, p) => acc + p.unrealizedPnl, 0);
  const totalNotional = positions.reduce((acc, p) => acc + p.sizeUsd, 0);
  const accountEquity = availableVault + marginUsed + unrealizedPnlTotal;
  const accountLeverage = accountEquity > 0 ? totalNotional / accountEquity : 0;

  const handlePercentClick = (pct: number) => {
    if (!account) return;
    const maxSafeCollateral = account.vaultUsdcBalance / (1 + TRADING_FEE_RATE);
    const val = Math.floor(maxSafeCollateral * pct * 100) / 100;
    setCollateralStr(val > 0 ? String(val) : '0');
    setLocalError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!account) {
      onOpenWalletModal();
      return;
    }
    if (collateral < 10) {
      setLocalError(t.minCollateralErr);
      return;
    }
    if (orderType === 'LIMIT' && (!parseFloat(limitPriceStr) || parseFloat(limitPriceStr) <= 0)) {
      setLocalError(t.invalidLimitErr);
      return;
    }
    if (insufficient) {
      setLocalError(t.insufficientMargin);
      return;
    }
    try {
      const normalizedCollateral = Number(collateral.toFixed(2));
      await onSubmitOrder({
        orderType,
        side,
        collateralUsd: normalizedCollateral,
        leverage,
        limitPrice: orderType === 'LIMIT' ? parseFloat(limitPriceStr) : undefined,
        takeProfit: showTpSl && parseFloat(tpStr) > 0 ? parseFloat(tpStr) : null,
        stopLoss: showTpSl && parseFloat(slStr) > 0 ? parseFloat(slStr) : null,
      });
    } catch (err) {
      setLocalError((err as Error).message);
    }
  };

  return (
    <aside className="flex flex-col bg-[#F8F9FB] border-l border-zinc-200/80 h-full">
      <form onSubmit={handleSubmit} className="p-4 flex flex-col gap-4 border-b border-zinc-200/80">
        <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-200/70 rounded-md">
          <button
            type="button"
            onClick={() => {
              setSide('LONG');
              setLocalError(null);
            }}
            className={`py-2 rounded text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              side === 'LONG'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            <ArrowUpRight className={`w-3.5 h-3.5 ${side === 'LONG' ? 'text-[#16A34A]' : ''}`} />
            <span>{t.long}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSide('SHORT');
              setLocalError(null);
            }}
            className={`py-2 rounded text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              side === 'SHORT'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            <ArrowDownRight className={`w-3.5 h-3.5 ${side === 'SHORT' ? 'text-[#DC2626]' : ''}`} />
            <span>{t.short}</span>
          </button>
        </div>

        <div className="flex items-center border-b border-zinc-200 text-xs">
          <button
            type="button"
            onClick={() => setOrderType('MARKET')}
            className={`pb-2 px-3 font-medium transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
              orderType === 'MARKET'
                ? 'border-zinc-950 text-zinc-950 font-semibold'
                : 'border-transparent text-zinc-400 hover:text-zinc-900'
            }`}
          >
            {t.market}
          </button>
          <button
            type="button"
            onClick={() => {
              setOrderType('LIMIT');
              if (!limitPriceStr) setLimitPriceStr(String(ticker.markPrice));
            }}
            className={`pb-2 px-3 font-medium transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
              orderType === 'LIMIT'
                ? 'border-zinc-950 text-zinc-950 font-semibold'
                : 'border-transparent text-zinc-400 hover:text-zinc-900'
            }`}
          >
            {t.limit}
          </button>
        </div>

        {orderType === 'LIMIT' && (
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="limit-price" className="text-zinc-600">
                {t.limitPrice}
              </label>
              <button
                type="button"
                onClick={() => setLimitPriceStr(String(ticker.markPrice))}
                className="text-[11px] font-mono text-zinc-950 hover:underline cursor-pointer"
              >
                {t.mid}: ${formatPrice(ticker.markPrice, ticker.priceDecimals)}
              </button>
            </div>
            <div className="relative">
              <input
                id="limit-price"
                type="number"
                min="0"
                step="any"
                value={limitPriceStr}
                onChange={(e) => setLimitPriceStr(e.target.value)}
                placeholder={String(ticker.markPrice)}
                className="w-full h-10 px-3 pr-14 rounded-md bg-white border border-zinc-200 focus:border-zinc-950 focus:outline-none font-mono text-sm text-zinc-950 tabular-nums"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-zinc-400">
                USD
              </span>
            </div>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="margin-input" className="text-zinc-600">
              {t.collateral}
            </label>
            <div className="flex items-center gap-2 text-[11px]">
              <span className="font-mono text-zinc-500 tabular-nums">
                {t.available}: {formatUsd(availableVault)}
              </span>
              <button
                type="button"
                onClick={onOpenWalletModal}
                className="text-zinc-950 hover:underline font-medium cursor-pointer whitespace-nowrap"
              >
                {t.addUsdc}
              </button>
            </div>
          </div>
          <div className="relative">
            <input
              id="margin-input"
              type="number"
              min="0"
              step="0.01"
              value={collateralStr}
              onChange={(e) => {
                setCollateralStr(e.target.value);
                setLocalError(null);
              }}
              className="w-full h-10 px-3 pr-16 rounded-md bg-white border border-zinc-200 focus:border-zinc-950 focus:outline-none font-mono text-sm text-zinc-950 tabular-nums"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-zinc-500">
              USDC
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5 mt-2">
            {[0.25, 0.5, 0.75, 1].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => handlePercentClick(pct)}
                className="py-1 rounded bg-white border border-zinc-200 hover:border-zinc-400 text-[11px] font-mono text-zinc-600 hover:text-zinc-950 transition-colors cursor-pointer"
              >
                {pct * 100}%
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-zinc-600">{t.leverage}</span>
            <span className="font-mono text-sm font-semibold text-zinc-950 tabular-nums">
              {leverage}x
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={ticker.maxLeverage}
            step={1}
            value={leverage}
            onChange={(e) => setLeverage(Number(e.target.value))}
            aria-label="Leverage"
            className="w-full syntra-slider"
          />
          <div className="grid grid-cols-5 gap-1.5 mt-2">
            {LEVERAGE_PRESETS.map((lev) => (
              <button
                key={lev}
                type="button"
                onClick={() => setLeverage(lev)}
                className={`py-1 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                  leverage === lev
                    ? 'bg-zinc-950 border-zinc-950 text-white font-semibold'
                    : 'bg-white border-zinc-200 text-zinc-600 hover:text-zinc-950 hover:border-zinc-400'
                }`}
              >
                {lev}x
              </button>
            ))}
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowTpSl((v) => !v)}
            className="flex items-center justify-between w-full text-xs text-zinc-600 hover:text-zinc-950 py-1 cursor-pointer"
          >
            <span>{t.tpSl}</span>
            <span className="font-mono text-[11px]">{showTpSl ? '−' : '+'}</span>
          </button>

          {showTpSl && (
            <div className="grid grid-cols-2 gap-2 mt-2">
              <div>
                <label className="block text-[11px] text-zinc-500 mb-1">{t.takeProfit}</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={tpStr}
                  onChange={(e) => setTpStr(e.target.value)}
                  placeholder="USD"
                  className="w-full h-9 px-2.5 rounded bg-white border border-zinc-200 focus:border-zinc-950 font-mono text-xs text-zinc-950 placeholder:text-zinc-400 focus:outline-none tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-500 mb-1">{t.stopLoss}</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={slStr}
                  onChange={(e) => setSlStr(e.target.value)}
                  placeholder="USD"
                  className="w-full h-9 px-2.5 rounded bg-white border border-zinc-200 focus:border-zinc-950 font-mono text-xs text-zinc-950 placeholder:text-zinc-400 focus:outline-none tabular-nums"
                />
              </div>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-zinc-200/80 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">{t.positionSize}</span>
            <span className="font-mono text-zinc-950 font-medium tabular-nums">
              {formatUsd(sizeUsd)} · {sizeAsset.toFixed(4)} {symbol}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">{t.entryPrice}</span>
            <span className="font-mono text-zinc-800 tabular-nums">
              ${formatPrice(execPrice, ticker.priceDecimals)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">{t.estLiqPrice}</span>
            <span className="font-mono text-[#DC2626] tabular-nums">
              ${formatPrice(estLiqPrice, ticker.priceDecimals)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">{t.tradingFee}</span>
            <span className="font-mono text-zinc-600 tabular-nums">{formatUsd(feeUsd)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">{t.poolCapacity}</span>
            <span className="font-mono text-zinc-600 tabular-nums">
              {pool.tvlUsd > 0 ? `${projectedUtilPct.toFixed(2)}% / 80%` : t.noLpTvl}
            </span>
          </div>
        </div>

        {localError && (
          <div className="px-3 py-2 rounded bg-red-50 border border-red-200 text-xs text-red-700">
            {localError}
          </div>
        )}

        {!account ? (
          <button
            type="button"
            onClick={onOpenWalletModal}
            className="w-full h-11 rounded-md bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {t.connectToTrade}
          </button>
        ) : (
          <button
            type="submit"
            disabled={submitting || insufficient}
            className="w-full h-11 rounded-md bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting
              ? t.signingTx
              : insufficient
                ? t.insufficientMargin
                : orderType === 'MARKET'
                  ? `${side === 'LONG' ? t.openLong : t.openShort} ${symbol}`
                  : `${side === 'LONG' ? t.placeLimitLong : t.placeLimitShort} ${symbol}`}
          </button>
        )}
      </form>

      <div className="p-4 space-y-2.5 text-xs">
        <div className="text-[11px] font-medium text-zinc-500">{t.accountMargin}</div>
        <div className="flex items-center justify-between">
          <span className="text-zinc-500">{t.accountEquity}</span>
          <span className="font-mono text-zinc-950 font-semibold tabular-nums">
            {formatUsd(accountEquity)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-zinc-500">{t.marginUsed}</span>
          <span className="font-mono text-zinc-800 tabular-nums">{formatUsd(marginUsed)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-zinc-500">{t.freeCollateral}</span>
          <span className="font-mono text-zinc-800 tabular-nums">
            {formatUsd(availableVault)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-zinc-500">{t.unrealizedPnl}</span>
          <span
            className={`font-mono font-medium tabular-nums ${
              unrealizedPnlTotal >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
            }`}
          >
            {formatSignedUsd(unrealizedPnlTotal)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-zinc-500">{t.accountLeverage}</span>
          <span className="font-mono text-zinc-800 tabular-nums">
            {accountLeverage.toFixed(2)}x
          </span>
        </div>
      </div>
    </aside>
  );
};
