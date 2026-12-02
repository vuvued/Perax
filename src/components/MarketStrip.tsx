import React, { useEffect, useState } from 'react';
import { AssetSymbol, Language, MarketTicker } from '../types/syntra';
import { TRANSLATIONS } from '../i18n/translations';
import { formatCompactUsd, formatCountdown, formatPrice } from '../lib/format';

interface MarketStripProps {
  markets: Record<AssetSymbol, MarketTicker>;
  selectedSymbol: AssetSymbol;
  onSelectSymbol: (sym: AssetSymbol) => void;
  lang: Language;
}

const ASSETS: AssetSymbol[] = ['BTC', 'ETH', 'SOL'];

export const MarketStrip: React.FC<MarketStripProps> = ({
  markets,
  selectedSymbol,
  onSelectSymbol,
  lang,
}) => {
  const t = TRANSLATIONS[lang].market;
  const active = markets[selectedSymbol];
  const [countdown, setCountdown] = useState(formatCountdown(active.nextFundingAt));

  useEffect(() => {
    setCountdown(formatCountdown(active.nextFundingAt));
    const timer = setInterval(() => {
      setCountdown(formatCountdown(active.nextFundingAt));
    }, 1000);
    return () => clearInterval(timer);
  }, [active.nextFundingAt]);

  const prevPricesRef = React.useRef<Record<AssetSymbol, number>>({
    BTC: markets.BTC.markPrice,
    ETH: markets.ETH.markPrice,
    SOL: markets.SOL.markPrice,
  });
  const [trends, setTrends] = useState<Record<AssetSymbol, 'up' | 'down' | 'flat'>>({
    BTC: 'flat',
    ETH: 'flat',
    SOL: 'flat',
  });

  useEffect(() => {
    setTrends((prev) => {
      let changed = false;
      const next = { ...prev };
      ASSETS.forEach((sym) => {
        const current = markets[sym].markPrice;
        const previous = prevPricesRef.current[sym];
        if (current > previous) {
          if (next[sym] !== 'up') {
            next[sym] = 'up';
            changed = true;
          }
          prevPricesRef.current[sym] = current;
        } else if (current < previous) {
          if (next[sym] !== 'down') {
            next[sym] = 'down';
            changed = true;
          }
          prevPricesRef.current[sym] = current;
        }
      });
      return changed ? next : prev;
    });
  }, [markets]);

  const totalOi = active.longOpenInterestUsd + active.shortOpenInterestUsd;
  const isUp = active.change24h >= 0;
  const activeTrend = trends[selectedSymbol];
  const activePriceColor =
    activeTrend === 'up'
      ? 'text-[#16A34A]'
      : activeTrend === 'down'
        ? 'text-[#DC2626]'
        : 'text-zinc-950';

  return (
    <div className="border-b border-zinc-200/80 bg-[#F8F9FB] px-4 lg:px-6 min-h-[54px] flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="flex items-center gap-5 flex-wrap">
        <div className="flex items-center gap-5">
          {ASSETS.map((sym) => {
            const m = markets[sym];
            const isSel = sym === selectedSymbol;
            const symTrend = trends[sym];
            const symPriceColor =
              symTrend === 'up'
                ? 'text-[#16A34A]'
                : symTrend === 'down'
                  ? 'text-[#DC2626]'
                  : '';
            return (
              <button
                key={sym}
                type="button"
                onClick={() => onSelectSymbol(sym)}
                className={`relative py-3.5 text-left transition-colors duration-150 flex items-baseline gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                  isSel ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-800'
                }`}
              >
                <span className="font-display text-xs font-semibold tracking-wide">
                  {sym}-USD
                </span>
                <span
                  className={`font-mono text-[11px] tabular-nums transition-colors duration-150 ${
                    symPriceColor || 'opacity-85'
                  }`}
                >
                  ${formatPrice(m.markPrice, m.priceDecimals)}
                </span>
                {isSel && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-zinc-950" />
                )}
              </button>
            );
          })}
        </div>

        <span className="hidden sm:block h-5 w-px bg-zinc-200" aria-hidden="true" />

        <div className="flex items-baseline gap-2.5 py-2">
          <span
            className={`font-mono text-xl font-semibold tracking-tight tabular-nums transition-colors duration-150 ${activePriceColor}`}
          >
            ${formatPrice(active.markPrice, active.priceDecimals)}
          </span>
          <span
            className={`font-mono text-xs font-semibold tabular-nums ${
              isUp ? 'text-[#16A34A]' : 'text-[#DC2626]'
            }`}
          >
            {isUp ? '+' : ''}
            {active.change24h.toFixed(2)}%
          </span>
        </div>
      </div>

      <div className="flex items-center gap-6 overflow-x-auto py-2 text-xs">
        <div className="shrink-0">
          <div className="text-[11px] text-zinc-500 leading-none">{t.indexPrice}</div>
          <div className="font-mono text-zinc-900 tabular-nums mt-1.5">
            ${formatPrice(active.indexPrice, active.priceDecimals)}
          </div>
        </div>

        <div className="shrink-0">
          <div className="text-[11px] text-zinc-500 leading-none">{t.highLow24h}</div>
          <div className="font-mono text-zinc-700 tabular-nums mt-1.5">
            ${formatPrice(active.high24h, active.priceDecimals)} / $
            {formatPrice(active.low24h, active.priceDecimals)}
          </div>
        </div>

        <div className="shrink-0">
          <div className="text-[11px] text-zinc-500 leading-none">{t.volume24h}</div>
          <div className="font-mono text-zinc-700 tabular-nums mt-1.5">
            {formatCompactUsd(active.volume24h)}
          </div>
        </div>

        <div className="shrink-0">
          <div className="text-[11px] text-zinc-500 leading-none">{t.funding8h}</div>
          <div className="font-mono text-zinc-900 tabular-nums mt-1.5">
            +{(active.fundingRate8h * 100).toFixed(4)}% · {countdown}
          </div>
        </div>

        <div className="shrink-0">
          <div className="text-[11px] text-zinc-500 leading-none">{t.openInterest}</div>
          <div className="font-mono text-zinc-700 tabular-nums mt-1.5">
            {formatCompactUsd(totalOi)} / {formatCompactUsd(active.maxOpenInterestUsd)}
          </div>
        </div>
      </div>
    </div>
  );
};
