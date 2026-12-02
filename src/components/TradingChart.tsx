import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LastPriceAnimationMode,
  LineStyle,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { AssetSymbol, Candle, Language, MarketTicker, Position, Timeframe } from '../types/syntra';
import { TRANSLATIONS } from '../i18n/translations';
import { api } from '../lib/api';
import { formatPrice } from '../lib/format';
import { LiveTickCanvas, LiveTickCanvasHandle } from './LiveTickCanvas';

interface TradingChartProps {
  symbol: AssetSymbol;
  ticker: MarketTicker;
  positions: Position[];
  lang: Language;
  subscribePriceTick: (
    cb: (prices: Record<AssetSymbol, number>, timestamp: number) => void
  ) => () => void;
}

type ChartStyle = 'line' | 'candles';

const TIMEFRAMES: Array<{ id: Timeframe; label: string }> = [
  { id: '0.005s', label: 'Live' },
  { id: '1m', label: '1m' },
  { id: '5m', label: '5m' },
  { id: '15m', label: '15m' },
  { id: '1h', label: '1h' },
  { id: '4h', label: '4h' },
  { id: '1d', label: '1d' },
];

const TIMEFRAME_SEC: Record<Timeframe, number> = {
  '0.005s': 0.005,
  '1s': 1,
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
};

function normalizeBars(raw: Candle[]): Candle[] {
  const map = new Map<number, Candle>();
  for (const c of raw) {
    if (
      Number.isFinite(c.time) &&
      Number.isFinite(c.open) &&
      Number.isFinite(c.high) &&
      Number.isFinite(c.low) &&
      Number.isFinite(c.close)
    ) {
      map.set(c.time, {
        ...c,
        high: Math.max(c.open, c.high, c.low, c.close),
        low: Math.min(c.open, c.high, c.low, c.close),
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

export const TradingChart: React.FC<TradingChartProps> = ({
  symbol,
  ticker,
  positions,
  lang,
  subscribePriceTick,
}) => {
  const t = TRANSLATIONS[lang].chart;
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<'Area'> | ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const livePriceTextRef = useRef<HTMLSpanElement | null>(null);

  const allBarsRef = useRef<Candle[]>([]);
  const lastCandleRef = useRef<Candle | null>(null);
  const isHoveringRef = useRef<boolean>(false);
  const fetchingOlderRef = useRef<boolean>(false);
  const hasMoreHistoryRef = useRef<boolean>(true);
  const activeKeyRef = useRef<string>('');
  const seriesReadyRef = useRef<boolean>(false);
  const prevToolbarPriceRef = useRef<number>(0);
  const toolbarColorRef = useRef<string>('#09090B');

  const [chartStyle, setChartStyle] = useState<ChartStyle>('line');
  const [timeframe, setTimeframe] = useState<Timeframe>('0.005s');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hoverPrice, setHoverPrice] = useState<Candle | null>(null);
  const [liveInitialBars, setLiveInitialBars] = useState<Candle[]>([]);

  const liveCanvasRef = useRef<LiveTickCanvasHandle | null>(null);
  const isLiveCanvasMode = timeframe === '0.005s' && chartStyle === 'line';
  const effectiveTimeframe: Timeframe =
    timeframe === '0.005s' && chartStyle === 'candles' ? '1s' : timeframe;

  const applySeriesData = (
    bars: Candle[],
    style: ChartStyle,
    mainSeries: ISeriesApi<'Area'> | ISeriesApi<'Candlestick'>,
    volumeSeries: ISeriesApi<'Histogram'> | null
  ) => {
    if (style === 'line') {
      (mainSeries as ISeriesApi<'Area'>).setData(
        bars.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.close,
        }))
      );
    } else {
      (mainSeries as ISeriesApi<'Candlestick'>).setData(
        bars.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
      if (volumeSeries) {
        volumeSeries.setData(
          bars.map((c) => ({
            time: c.time as UTCTimestamp,
            value: c.volume,
            color:
              c.close >= c.open
                ? 'rgba(9, 9, 11, 0.22)'
                : 'rgba(9, 9, 11, 0.07)',
          }))
        );
      }
    }
  };

  useEffect(() => {
    if (isLiveCanvasMode) return;
    const wrapper = wrapperRef.current;
    const el = containerRef.current;
    if (!wrapper || !el) return;

    seriesReadyRef.current = false;
    el.innerHTML = '';

    const rect = wrapper.getBoundingClientRect();
    const chart = createChart(el, {
      width: Math.max(300, Math.floor(rect.width || wrapper.clientWidth || 600)),
      height: Math.max(420, Math.floor(rect.height || wrapper.clientHeight || 480)),
      layout: {
        background: { type: ColorType.Solid, color: '#FFFFFF' },
        textColor: '#52525B',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: 'rgba(9, 9, 11, 0.04)' },
        horzLines: { color: 'rgba(9, 9, 11, 0.06)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(9, 9, 11, 0.32)',
          style: LineStyle.Dashed,
          labelBackgroundColor: '#09090B',
        },
        horzLine: {
          color: 'rgba(9, 9, 11, 0.32)',
          style: LineStyle.Dashed,
          labelBackgroundColor: '#09090B',
        },
      },
      rightPriceScale: {
        borderColor: 'rgba(9, 9, 11, 0.08)',
        scaleMargins: { top: 0.12, bottom: chartStyle === 'candles' ? 0.2 : 0.1 },
      },
      timeScale: {
        borderColor: 'rgba(9, 9, 11, 0.08)',
        timeVisible: true,
        secondsVisible: effectiveTimeframe === '1s',
        rightOffset: 6,
        barSpacing: 6,
        minBarSpacing: 0.12,
        fixLeftEdge: true,
        fixRightEdge: false,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    let mainSeries: ISeriesApi<'Area'> | ISeriesApi<'Candlestick'>;
    let volumeSeries: ISeriesApi<'Histogram'> | null = null;

    if (chartStyle === 'line') {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: '#09090B',
        topColor: 'rgba(9, 9, 11, 0.12)',
        bottomColor: 'rgba(9, 9, 11, 0.0)',
        lineWidth: 2,
        crosshairMarkerVisible: true,
        crosshairMarkerRadius: 4,
        crosshairMarkerBorderColor: '#FFFFFF',
        crosshairMarkerBackgroundColor: '#09090B',
        lastPriceAnimation: LastPriceAnimationMode.Continuous,
        priceLineColor: 'rgba(9, 9, 11, 0.45)',
        priceLineStyle: LineStyle.Dashed,
        priceLineWidth: 1,
      });
    } else {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: '#FFFFFF',
        downColor: '#09090B',
        borderUpColor: '#09090B',
        borderDownColor: '#09090B',
        wickUpColor: '#09090B',
        wickDownColor: '#09090B',
        priceLineColor: 'rgba(9, 9, 11, 0.45)',
      });
      volumeSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });
      volumeSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.84, bottom: 0 },
      });
    }

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        isHoveringRef.current = false;
        setHoverPrice(lastCandleRef.current);
        return;
      }
      isHoveringRef.current = true;
      if (chartStyle === 'line') {
        const aData = param.seriesData.get(mainSeries) as { value: number } | undefined;
        if (aData) {
          setHoverPrice({
            time: Number(param.time),
            open: aData.value,
            high: aData.value,
            low: aData.value,
            close: aData.value,
            volume: 0,
          });
        }
      } else {
        const cData = param.seriesData.get(mainSeries) as
          | { open: number; high: number; low: number; close: number }
          | undefined;
        if (cData) {
          setHoverPrice({
            time: Number(param.time),
            open: cData.open,
            high: cData.high,
            low: cData.low,
            close: cData.close,
            volume: 0,
          });
        }
      }
    });

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.floor(entry.contentRect.width);
      const h = Math.floor(entry.contentRect.height);
      if (w > 0 && h > 0) {
        chart.resize(w, h);
      }
    });
    ro.observe(wrapper);

    chartRef.current = chart;
    mainSeriesRef.current = mainSeries;
    volumeSeriesRef.current = volumeSeries;

    return () => {
      seriesReadyRef.current = false;
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      volumeSeriesRef.current = null;
      priceLinesRef.current = [];
    };
  }, [isLiveCanvasMode, chartStyle, effectiveTimeframe === '1s']);

  useEffect(() => {
    let cancelled = false;
    const key = `${symbol}:${effectiveTimeframe}:${chartStyle}:${isLiveCanvasMode}`;
    activeKeyRef.current = key;
    fetchingOlderRef.current = false;
    hasMoreHistoryRef.current = true;
    seriesReadyRef.current = false;
    lastCandleRef.current = null;
    allBarsRef.current = [];
    prevToolbarPriceRef.current = 0;
    toolbarColorRef.current = '#09090B';
    setLoading(true);

    if (isLiveCanvasMode) {
      setLiveInitialBars([]);
      api
        .getCandles(symbol, '0.005s')
        .then(({ candles }) => {
          if (cancelled || activeKeyRef.current !== key) return;
          const bars = normalizeBars(candles);
          setLiveInitialBars(bars);
          const last = bars[bars.length - 1] || null;
          lastCandleRef.current = last;
          setHoverPrice(last);
          setLoading(false);
        })
        .catch(() => {
          if (!cancelled) setLoading(false);
        });

      return () => {
        cancelled = true;
      };
    }

    const chart = chartRef.current;
    const mainSeries = mainSeriesRef.current;
    if (!chart || !mainSeries) return;

    api
      .getCandles(symbol, effectiveTimeframe)
      .then(({ candles }) => {
        if (cancelled || activeKeyRef.current !== key || !mainSeriesRef.current) return;

        const bars = normalizeBars(candles).map((b) => ({
          ...b,
          time: Math.floor(b.time),
        }));
        allBarsRef.current = bars;
        applySeriesData(bars, chartStyle, mainSeriesRef.current, volumeSeriesRef.current);
        seriesReadyRef.current = true;

        const last = bars[bars.length - 1] || null;
        lastCandleRef.current = last;
        setHoverPrice(last);

        const visibleCount = effectiveTimeframe === '1s' ? 120 : 140;
        if (bars.length > visibleCount) {
          chart.timeScale().setVisibleLogicalRange({
            from: bars.length - visibleCount,
            to: bars.length + 5,
          });
        } else {
          chart.timeScale().fitContent();
        }
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    const handleLogicalRangeChange = (logicalRange: { from: number; to: number } | null) => {
      if (!logicalRange || cancelled) return;
      if (
        logicalRange.from < 30 &&
        !fetchingOlderRef.current &&
        hasMoreHistoryRef.current &&
        allBarsRef.current.length > 0 &&
        allBarsRef.current.length < 4000
      ) {
        const oldestTime = allBarsRef.current[0].time;
        fetchingOlderRef.current = true;
        setLoadingMore(true);

        api
          .getCandles(symbol, effectiveTimeframe, oldestTime)
          .then(({ candles: olderRaw }) => {
            if (cancelled || activeKeyRef.current !== key || !mainSeriesRef.current || !chartRef.current) {
              return;
            }
            const existingTimes = new Set(allBarsRef.current.map((b) => b.time));
            const olderUnique = normalizeBars(olderRaw)
              .map((b) => ({ ...b, time: Math.floor(b.time) }))
              .filter((b) => b.time < oldestTime && !existingTimes.has(b.time));
            if (olderUnique.length === 0) {
              hasMoreHistoryRef.current = false;
              return;
            }

            const prevLen = allBarsRef.current.length;
            const prevRange = chartRef.current.timeScale().getVisibleLogicalRange();
            const merged = [...olderUnique, ...allBarsRef.current];
            allBarsRef.current = merged;

            applySeriesData(merged, chartStyle, mainSeriesRef.current, volumeSeriesRef.current);

            if (prevRange) {
              const wasZoomedOut = prevRange.to - prevRange.from >= prevLen * 0.85;
              if (wasZoomedOut) {
                chartRef.current.timeScale().setVisibleLogicalRange({
                  from: 0,
                  to: merged.length + 5,
                });
              } else {
                chartRef.current.timeScale().setVisibleLogicalRange({
                  from: prevRange.from + olderUnique.length,
                  to: prevRange.to + olderUnique.length,
                });
              }
            }
          })
          .catch(() => {})
          .finally(() => {
            fetchingOlderRef.current = false;
            if (!cancelled) setLoadingMore(false);
          });
      }
    };

    chart.timeScale().subscribeVisibleLogicalRangeChange(handleLogicalRangeChange);

    return () => {
      cancelled = true;
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleLogicalRangeChange);
    };
  }, [symbol, effectiveTimeframe, chartStyle, isLiveCanvasMode]);

  useEffect(() => {
    if (isLiveCanvasMode) return;
    const pushTick = (price: number, nowMs: number) => {
      const series = mainSeriesRef.current;
      const last = lastCandleRef.current;
      if (!seriesReadyRef.current || !series || !last || !price) return;

      const tfSec = TIMEFRAME_SEC[effectiveTimeframe];
      const rawBucket = Math.floor(nowMs / 1000 / tfSec) * tfSec;
      const bucket = Math.max(last.time, rawBucket);

      let nextBar: Candle;
      if (bucket > last.time) {
        nextBar = {
          time: bucket,
          open: last.close,
          high: Math.max(last.close, price),
          low: Math.min(last.close, price),
          close: price,
          volume: last.volume,
        };
        allBarsRef.current.push(nextBar);
        if (allBarsRef.current.length > 4500) {
          allBarsRef.current.shift();
        }
      } else {
        nextBar = {
          ...last,
          high: Math.max(last.high, price),
          low: Math.min(last.low, price),
          close: price,
        };
        if (allBarsRef.current.length > 0) {
          allBarsRef.current[allBarsRef.current.length - 1] = nextBar;
        }
      }

      lastCandleRef.current = nextBar;
      if (prevToolbarPriceRef.current > 0) {
        if (price > prevToolbarPriceRef.current) toolbarColorRef.current = '#16A34A';
        else if (price < prevToolbarPriceRef.current) toolbarColorRef.current = '#DC2626';
      }
      prevToolbarPriceRef.current = price;
      if (!isHoveringRef.current && livePriceTextRef.current) {
        livePriceTextRef.current.textContent = `$${formatPrice(nextBar.close, 2)}`;
        livePriceTextRef.current.style.color = toolbarColorRef.current;
      }

      if (chartStyle === 'line') {
        (series as ISeriesApi<'Area'>).update({
          time: nextBar.time as UTCTimestamp,
          value: nextBar.close,
        });
      } else {
        (series as ISeriesApi<'Candlestick'>).update({
          time: nextBar.time as UTCTimestamp,
          open: nextBar.open,
          high: nextBar.high,
          low: nextBar.low,
          close: nextBar.close,
        });
      }
    };

    const unsub = subscribePriceTick((prices, ts) => {
      const p = prices[symbol];
      if (p) pushTick(p, ts);
    });
    return unsub;
  }, [symbol, effectiveTimeframe, chartStyle, isLiveCanvasMode, subscribePriceTick]);

  useEffect(() => {
    if (isLiveCanvasMode) return;
    const series = mainSeriesRef.current;
    if (!series) return;

    for (const pl of priceLinesRef.current) {
      series.removePriceLine(pl);
    }
    priceLinesRef.current = [];

    const activePositions = positions.filter((p) => p.symbol === symbol);
    for (const pos of activePositions) {
      priceLinesRef.current.push(
        series.createPriceLine({
          price: pos.entryPrice,
          color: '#09090B',
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `${pos.side} ${pos.leverage}x`,
        })
      );
      priceLinesRef.current.push(
        series.createPriceLine({
          price: pos.liquidationPrice,
          color: '#DC2626',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'LIQ',
        })
      );
      if (pos.takeProfit) {
        priceLinesRef.current.push(
          series.createPriceLine({
            price: pos.takeProfit,
            color: '#16A34A',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: 'TP',
          })
        );
      }
      if (pos.stopLoss) {
        priceLinesRef.current.push(
          series.createPriceLine({
            price: pos.stopLoss,
            color: '#DC2626',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: 'SL',
          })
        );
      }
    }
  }, [positions, symbol, chartStyle, isLiveCanvasMode, effectiveTimeframe === '1s']);

  const handleLivePriceDisplay = useCallback((price: number, isHover: boolean) => {
    if (!isHover) {
      if (prevToolbarPriceRef.current > 0) {
        if (price > prevToolbarPriceRef.current) toolbarColorRef.current = '#16A34A';
        else if (price < prevToolbarPriceRef.current) toolbarColorRef.current = '#DC2626';
      }
      prevToolbarPriceRef.current = price;
    }
    if (livePriceTextRef.current) {
      livePriceTextRef.current.textContent = `$${formatPrice(price, 2)}`;
      livePriceTextRef.current.style.color = isHover ? '#09090B' : toolbarColorRef.current;
    }
  }, []);

  const handleRequestOlderLiveHistory = useCallback(
    (oldestTimeSec: number) => {
      if (fetchingOlderRef.current || !hasMoreHistoryRef.current) return;
      const key = activeKeyRef.current;
      fetchingOlderRef.current = true;
      setLoadingMore(true);

      api
        .getCandles(symbol, '0.005s', oldestTimeSec)
        .then(({ candles: olderRaw }) => {
          if (activeKeyRef.current !== key) return;
          const olderUnique = normalizeBars(olderRaw).filter((b) => b.time < oldestTimeSec);
          if (olderUnique.length === 0) {
            hasMoreHistoryRef.current = false;
            return;
          }
          setLiveInitialBars((prev) => normalizeBars([...olderUnique, ...prev]));
        })
        .catch(() => {})
        .finally(() => {
          fetchingOlderRef.current = false;
          setLoadingMore(false);
        });
    },
    [symbol]
  );

  const handleZoom = (factor: number) => {
    if (isLiveCanvasMode) {
      if (factor > 1) {
        liveCanvasRef.current?.zoomOut();
      } else {
        liveCanvasRef.current?.zoomIn();
      }
      return;
    }
    const chart = chartRef.current;
    if (!chart) return;
    const range = chart.timeScale().getVisibleLogicalRange();
    if (!range) return;
    const span = Math.max(15, range.to - range.from);
    const nextSpan = Math.min(allBarsRef.current.length + 20, Math.max(15, span * factor));
    const rightAnchor = range.to;
    chart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, rightAnchor - nextSpan),
      to: rightAnchor,
    });
  };

  const handleFitAll = () => {
    if (isLiveCanvasMode) {
      liveCanvasRef.current?.fitLive();
      return;
    }
    const chart = chartRef.current;
    if (!chart) return;
    chart.timeScale().fitContent();
  };

  const bar = hoverPrice;

  return (
    <div className="flex flex-col h-full bg-white border-b border-zinc-200/80">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-b border-zinc-200/80 bg-white">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1">
            {TIMEFRAMES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTimeframe(item.id)}
                className={`px-2.5 py-1 rounded text-xs font-mono transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  timeframe === item.id
                    ? 'bg-zinc-950 text-white font-semibold'
                    : 'text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100'
                }`}
              >
                {item.id === '0.005s' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse" />
                )}
                <span>{item.id === '0.005s' ? t.live : item.label}</span>
              </button>
            ))}
          </div>

          <span className="h-4 w-px bg-zinc-200" aria-hidden="true" />

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setChartStyle('line')}
              className={`px-2 py-1 rounded text-xs font-mono transition-colors cursor-pointer ${
                chartStyle === 'line'
                  ? 'text-zinc-950 font-semibold underline underline-offset-4'
                  : 'text-zinc-400 hover:text-zinc-950'
              }`}
            >
              {t.line}
            </button>
            <button
              type="button"
              onClick={() => setChartStyle('candles')}
              className={`px-2 py-1 rounded text-xs font-mono transition-colors cursor-pointer ${
                chartStyle === 'candles'
                  ? 'text-zinc-950 font-semibold underline underline-offset-4'
                  : 'text-zinc-400 hover:text-zinc-950'
              }`}
            >
              {t.candles}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {(bar || isLiveCanvasMode) && (
            <div className="hidden sm:flex items-center gap-3 text-[11px] font-mono tabular-nums text-zinc-500">
              {chartStyle === 'line' ? (
                <span>
                  {timeframe === '0.005s' ? t.live : t.price}{' '}
                  <span
                    ref={livePriceTextRef}
                    className="text-zinc-950 font-semibold"
                  >
                    ${formatPrice(bar?.close ?? ticker.markPrice, 2)}
                  </span>
                </span>
              ) : (
                bar && (
                  <>
                    <span>
                      O <span className="text-zinc-950">{formatPrice(bar.open, 2)}</span>
                    </span>
                    <span>
                      H <span className="text-zinc-950">{formatPrice(bar.high, 2)}</span>
                    </span>
                    <span>
                      L <span className="text-zinc-600">{formatPrice(bar.low, 2)}</span>
                    </span>
                    <span>
                      C{' '}
                      <span ref={livePriceTextRef} className="text-zinc-950 font-semibold">
                        ${formatPrice(bar.close, 2)}
                      </span>
                    </span>
                  </>
                )
              )}
              {loadingMore && <span className="text-zinc-400">{t.loadingHistory}</span>}
            </div>
          )}

          <div className="flex items-center gap-1 text-zinc-500">
            <button
              type="button"
              onClick={() => handleZoom(1.6)}
              title={t.zoomOut}
              aria-label={t.zoomOut}
              className="p-1.5 rounded hover:bg-zinc-100 hover:text-zinc-950 transition-colors cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(0.62)}
              title={t.zoomIn}
              aria-label={t.zoomIn}
              className="p-1.5 rounded hover:bg-zinc-100 hover:text-zinc-950 transition-colors cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitAll}
              title={t.fitFullChart}
              aria-label={t.fitFullChart}
              className="px-2 py-1 rounded text-[11px] font-mono hover:bg-zinc-100 hover:text-zinc-950 transition-colors cursor-pointer inline-flex items-center gap-1"
            >
              <Maximize2 className="w-3 h-3" />
              <span>{t.fit}</span>
            </button>
          </div>
        </div>
      </div>

      <div
        ref={wrapperRef}
        className="relative flex-1 min-h-[440px] lg:min-h-[500px] bg-white overflow-hidden"
      >
        {isLiveCanvasMode ? (
          <LiveTickCanvas
            forwardedRef={liveCanvasRef}
            symbol={symbol}
            initialBars={liveInitialBars}
            latestMarkPrice={ticker.markPrice}
            priceDecimals={ticker.markPrice < 10 ? 4 : 2}
            positions={positions}
            subscribePriceTick={subscribePriceTick}
            onUpdatePriceDisplay={handleLivePriceDisplay}
            onRequestOlderHistory={handleRequestOlderLiveHistory}
          />
        ) : (
          <div ref={containerRef} className="absolute inset-0" />
        )}
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/85 text-xs font-mono text-zinc-500">
            {t.syncingPrefix} {symbol}-USD {timeframe === '0.005s' ? t.live : timeframe}{' '}
            {t.syncingSuffix}
          </div>
        )}
      </div>
    </div>
  );
};
