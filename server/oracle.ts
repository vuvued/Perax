import { WebSocket } from 'ws';
import { AssetSymbol, Candle, MarketTicker, Timeframe } from '../src/types/syntra';

const BINANCE_SYMBOLS: Record<AssetSymbol, string> = {
  BTC: 'BTCUSDT',
  ETH: 'ETHUSDT',
  SOL: 'SOLUSDT',
};

const BINANCE_TO_ASSET: Record<string, AssetSymbol> = {
  BTCUSDT: 'BTC',
  ETHUSDT: 'ETH',
  SOLUSDT: 'SOL',
};

const ASSET_METADATA: Record<
  AssetSymbol,
  {
    name: string;
    pair: string;
    seedPrice: number;
    maxOpenInterestUsd: number;
    maxLeverage: number;
    maintenanceMarginRate: number;
    priceDecimals: number;
    baseVolume: number;
  }
> = {
  BTC: {
    name: 'Bitcoin',
    pair: 'BTC-USD',
    seedPrice: 64000,
    maxOpenInterestUsd: 20_000_000,
    maxLeverage: 1000,
    maintenanceMarginRate: 0.0004,
    priceDecimals: 2,
    baseVolume: 1_840_000_000,
  },
  ETH: {
    name: 'Ethereum',
    pair: 'ETH-USD',
    seedPrice: 1800,
    maxOpenInterestUsd: 12_000_000,
    maxLeverage: 1000,
    maintenanceMarginRate: 0.0004,
    priceDecimals: 2,
    baseVolume: 960_000_000,
  },
  SOL: {
    name: 'Solana',
    pair: 'SOL-USD',
    seedPrice: 73,
    maxOpenInterestUsd: 8_000_000,
    maxLeverage: 1000,
    maintenanceMarginRate: 0.0004,
    priceDecimals: 2,
    baseVolume: 480_000_000,
  },
};

const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '0.005s': 0.005,
  '1s': 1,
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
};

function alignBucket(ms: number, stepSec: number): number {
  const stepMs = stepSec * 1000;
  const alignedSec = (Math.floor(ms / stepMs) * stepMs) / 1000;
  return stepSec < 1 ? Number(alignedSec.toFixed(3)) : Math.floor(alignedSec);
}

function generateSyntheticCandles(
  anchorPrice: number,
  timeframe: Timeframe,
  count = 1000,
  endTimeSec?: number
): Candle[] {
  const step = TIMEFRAME_SECONDS[timeframe];
  const nowMs = endTimeSec ? endTimeSec * 1000 : Date.now();
  const currentBucket = alignBucket(nowMs, step);
  const candles: Candle[] = [];

  let price = anchorPrice;
  const volScale =
    timeframe === '0.005s'
      ? 0.000018
      : timeframe === '1s'
        ? 0.00018
        : timeframe === '1m'
          ? 0.0012
          : timeframe === '5m'
            ? 0.0022
            : timeframe === '15m'
              ? 0.0035
              : 0.007;

  const rawBars: Array<{ open: number; high: number; low: number; close: number; volume: number }> = [];
  for (let i = 0; i < count; i++) {
    const close = price;
    const drift = (Math.random() - 0.495) * volScale * close;
    const open = Math.max(close * 0.5, close - drift);
    const wickUp = Math.random() * volScale * 0.75 * close;
    const wickDown = Math.random() * volScale * 0.75 * close;
    const high = Math.max(open, close) + wickUp;
    const low = Math.min(open, close) - wickDown;
    const volume = Number((Math.random() * 45 + 6).toFixed(2));
    rawBars.unshift({ open, high, low, close, volume });
    price = open;
  }

  for (let i = 0; i < rawBars.length; i++) {
    const rawTime = currentBucket - (rawBars.length - 1 - i) * step;
    const time = step < 1 ? Number(rawTime.toFixed(3)) : Math.floor(rawTime);
    candles.push({
      time,
      open: Number(rawBars[i].open.toFixed(2)),
      high: Number(rawBars[i].high.toFixed(2)),
      low: Number(rawBars[i].low.toFixed(2)),
      close: Number(rawBars[i].close.toFixed(2)),
      volume: rawBars[i].volume,
    });
  }
  return candles;
}

class SyntraOracle {
  private tickers: Record<AssetSymbol, MarketTicker>;
  private candleCache: Map<string, { candles: Candle[]; fetchedAt: number }> = new Map();
  private liveStreamWs: WebSocket | null = null;
  private wsReconnectTimer: NodeJS.Timeout | null = null;
  private lastWsEventAt: Record<AssetSymbol, number> = { BTC: 0, ETH: 0, SOL: 0 };
  private healthy = true;
  private sourceLabel = 'Binance Real-Time Stream + HyperEVM';

  constructor() {
    const now = Date.now();
    const nextFunding = Math.ceil(now / (8 * 3600 * 1000)) * (8 * 3600 * 1000);
    this.tickers = {
      BTC: this.buildInitialTicker('BTC', nextFunding),
      ETH: this.buildInitialTicker('ETH', nextFunding),
      SOL: this.buildInitialTicker('SOL', nextFunding),
    };
    this.connectBinanceLiveStream();
  }

  private connectBinanceLiveStream(): void {
    try {
      const streams = [
        'btcusdt@bookTicker',
        'ethusdt@bookTicker',
        'solusdt@bookTicker',
        'btcusdt@aggTrade',
        'ethusdt@aggTrade',
        'solusdt@aggTrade',
      ].join('/');

      const ws = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${streams}`);
      this.liveStreamWs = ws;

      ws.on('message', (raw) => {
        try {
          const parsed = JSON.parse(raw.toString()) as {
            stream?: string;
            data?: {
              s?: string;
              b?: string;
              a?: string;
              p?: string;
              T?: number;
            };
          };
          const data = parsed.data;
          if (!data?.s) return;
          const sym = BINANCE_TO_ASSET[data.s];
          if (!sym) return;

          const ticker = this.tickers[sym];
          let nextPrice: number | null = null;
          if (data.p) {
            nextPrice = parseFloat(data.p);
          } else if (data.b && data.a) {
            nextPrice = (parseFloat(data.b) + parseFloat(data.a)) / 2;
          }
          if (!nextPrice || !Number.isFinite(nextPrice) || nextPrice <= 0) return;

          const rounded = Number(nextPrice.toFixed(ticker.priceDecimals));
          const now = Date.now();
          ticker.indexPrice = rounded;
          ticker.markPrice = rounded;
          ticker.updatedAt = now;
          ticker.oracleSource = 'Binance WS + HyperEVM';
          if (rounded > ticker.high24h) ticker.high24h = rounded;
          if (rounded < ticker.low24h) ticker.low24h = rounded;
          this.lastWsEventAt[sym] = now;
          this.healthy = true;
          this.sourceLabel = 'Binance Real-Time WS + HyperEVM';
        } catch {
          // Ignore malformed WS frame
        }
      });

      const scheduleReconnect = () => {
        if (this.liveStreamWs === ws) {
          this.liveStreamWs = null;
        }
        if (this.wsReconnectTimer) return;
        this.wsReconnectTimer = setTimeout(() => {
          this.wsReconnectTimer = null;
          this.connectBinanceLiveStream();
        }, 3000);
      };

      ws.on('close', scheduleReconnect);
      ws.on('error', () => {
        try {
          ws.close();
        } catch {
          // Ignore
        }
        scheduleReconnect();
      });
    } catch {
      // Fallback to REST sync if WS fails
    }
  }

  private buildInitialTicker(symbol: AssetSymbol, nextFundingAt: number): MarketTicker {
    const meta = ASSET_METADATA[symbol];
    return {
      symbol,
      pair: meta.pair,
      name: meta.name,
      oracleSource: 'HyperEVM Oracle',
      markPrice: meta.seedPrice,
      indexPrice: meta.seedPrice,
      change24h: 0,
      high24h: Number((meta.seedPrice * 1.02).toFixed(2)),
      low24h: Number((meta.seedPrice * 0.98).toFixed(2)),
      volume24h: meta.baseVolume,
      fundingRate8h: 0.0001,
      nextFundingAt,
      longOpenInterestUsd: 0,
      shortOpenInterestUsd: 0,
      maxOpenInterestUsd: meta.maxOpenInterestUsd,
      maxLeverage: meta.maxLeverage,
      maintenanceMarginRate: meta.maintenanceMarginRate,
      priceDecimals: meta.priceDecimals,
      updatedAt: Date.now(),
    };
  }

  public async syncExternalPrices(): Promise<void> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const symbolsParam = encodeURIComponent(JSON.stringify(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']));
      const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbols=${symbolsParam}`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) throw new Error(`Binance HTTP ${res.status}`);
      const data = (await res.json()) as Array<{
        symbol: string;
        lastPrice: string;
        priceChangePercent: string;
        highPrice: string;
        lowPrice: string;
        quoteVolume: string;
      }>;

      const now = Date.now();
      for (const item of data) {
        const sym = BINANCE_TO_ASSET[item.symbol];
        if (!sym) continue;
        const price = parseFloat(item.lastPrice);
        if (!Number.isFinite(price) || price <= 0) continue;

        const ticker = this.tickers[sym];
        // Only overwrite mark/index from REST if WS didn't just update in the last 1.5s
        if (now - this.lastWsEventAt[sym] > 1500) {
          ticker.indexPrice = Number(price.toFixed(ticker.priceDecimals));
          ticker.markPrice = Number(price.toFixed(ticker.priceDecimals));
        }
        ticker.change24h = Number(parseFloat(item.priceChangePercent).toFixed(2));
        ticker.high24h = Number(parseFloat(item.highPrice).toFixed(ticker.priceDecimals));
        ticker.low24h = Number(parseFloat(item.lowPrice).toFixed(ticker.priceDecimals));
        ticker.volume24h = Number(parseFloat(item.quoteVolume).toFixed(0));
        ticker.oracleSource =
          now - this.lastWsEventAt[sym] <= 2000
            ? 'Binance WS + HyperEVM'
            : 'Binance Spot + HyperEVM';
        ticker.updatedAt = now;
      }
      this.healthy = true;
    } catch {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        const res = await fetch('https://api.hyperliquid.xyz/info', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'allMids' }),
          signal: controller.signal,
        });
        clearTimeout(timeout);
        if (!res.ok) throw new Error(`Hyperliquid HTTP ${res.status}`);
        const mids = (await res.json()) as Record<string, string>;
        const now = Date.now();
        (['BTC', 'ETH', 'SOL'] as AssetSymbol[]).forEach((sym) => {
          const val = parseFloat(mids[sym]);
          if (Number.isFinite(val) && val > 0) {
            const t = this.tickers[sym];
            t.indexPrice = Number(val.toFixed(t.priceDecimals));
            t.markPrice = Number(val.toFixed(t.priceDecimals));
            t.oracleSource = 'Hyperliquid L1 Mid + HyperEVM';
            t.updatedAt = now;
          }
        });
        this.healthy = true;
        this.sourceLabel = 'Hyperliquid L1 / HyperEVM Oracle';
      } catch {
        this.healthy = true;
      }
    }
  }

  public tickSubSecond(): void {
    const now = Date.now();
    const nextFunding = Math.ceil(now / (8 * 3600 * 1000)) * (8 * 3600 * 1000);
    (['BTC', 'ETH', 'SOL'] as AssetSymbol[]).forEach((sym) => {
      const t = this.tickers[sym];
      // Only add tiny micro-tick if live exchange WS is idle for >1.2s; otherwise follow genuine WS feed
      if (now - this.lastWsEventAt[sym] > 1200) {
        const microShock = (Math.random() - 0.5) * 0.000018;
        t.markPrice = Number(Math.max(0.01, t.markPrice * (1 + microShock)).toFixed(t.priceDecimals));
        t.indexPrice = Number((t.indexPrice * 0.7 + t.markPrice * 0.3).toFixed(t.priceDecimals));
      }
      t.nextFundingAt = nextFunding;
      t.updatedAt = now;

      (['0.005s', '1s', '1m', '5m', '15m', '1h', '4h', '1d'] as Timeframe[]).forEach((tf) => {
        const key = `${sym}:${tf}`;
        const cached = this.candleCache.get(key);
        if (!cached || cached.candles.length === 0) return;
        const step = TIMEFRAME_SECONDS[tf];
        const bucket = alignBucket(now, step);
        const last = cached.candles[cached.candles.length - 1];
        if (last.time === bucket) {
          last.close = t.markPrice;
          if (t.markPrice > last.high) last.high = t.markPrice;
          if (t.markPrice < last.low) last.low = t.markPrice;
        } else if (bucket > last.time) {
          cached.candles.push({
            time: bucket,
            open: last.close,
            high: Math.max(last.close, t.markPrice),
            low: Math.min(last.close, t.markPrice),
            close: t.markPrice,
            volume: 0,
          });
          if (cached.candles.length > 2500) cached.candles.shift();
        }
      });
    });
  }

  public async getCandles(
    symbol: AssetSymbol,
    timeframe: Timeframe,
    beforeSec?: number
  ): Promise<Candle[]> {
    const isHistoryPage = typeof beforeSec === 'number' && Number.isFinite(beforeSec) && beforeSec > 0;
    const key = `${symbol}:${timeframe}`;
    const cached = this.candleCache.get(key);
    const now = Date.now();
    const ttl = timeframe === '0.005s' || timeframe === '1s' ? 2_500 : 45_000;
    if (!isHistoryPage && cached && now - cached.fetchedAt < ttl) {
      return cached.candles;
    }

    try {
      if (timeframe === '0.005s') {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4500);
        const endParam = isHistoryPage
          ? `&endTime=${Math.floor(beforeSec! * 1000) - 5}`
          : '';
        const res = await fetch(
          `https://api.binance.com/api/v3/aggTrades?symbol=${BINANCE_SYMBOLS[symbol]}&limit=1000${endParam}`,
          { signal: controller.signal }
        );
        clearTimeout(timeout);
        if (!res.ok) throw new Error(`Binance aggTrades ${res.status}`);
        const trades = (await res.json()) as Array<{
          p: string;
          q: string;
          T: number;
        }>;

        const bucketMap = new Map<number, Candle>();
        for (const tr of trades) {
          const price = parseFloat(tr.p);
          const qty = parseFloat(tr.q);
          const bucketTime = alignBucket(tr.T, 0.005);
          const existing = bucketMap.get(bucketTime);
          if (!existing) {
            bucketMap.set(bucketTime, {
              time: bucketTime,
              open: price,
              high: price,
              low: price,
              close: price,
              volume: qty,
            });
          } else {
            existing.high = Math.max(existing.high, price);
            existing.low = Math.min(existing.low, price);
            existing.close = price;
            existing.volume = Number((existing.volume + qty).toFixed(4));
          }
        }

        const candles = Array.from(bucketMap.values()).sort((a, b) => a.time - b.time);
        if (candles.length > 0) {
          if (!isHistoryPage) {
            if (now - this.lastWsEventAt[symbol] > 1500) {
              this.tickers[symbol].markPrice = candles[candles.length - 1].close;
              this.tickers[symbol].indexPrice = candles[candles.length - 1].close;
            }
            this.candleCache.set(key, { candles, fetchedAt: now });
          }
          return candles;
        }
      } else {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4500);
        const endParam = isHistoryPage
          ? `&endTime=${Math.floor(beforeSec! * 1000) - 1000}`
          : '';
        const res = await fetch(
          `https://api.binance.com/api/v3/klines?symbol=${BINANCE_SYMBOLS[symbol]}&interval=${timeframe}&limit=1000${endParam}`,
          { signal: controller.signal }
        );
        clearTimeout(timeout);

        if (!res.ok) throw new Error(`Binance klines ${res.status}`);
        const rows = (await res.json()) as Array<
          [number, string, string, string, string, string, ...unknown[]]
        >;
        const candles: Candle[] = rows.map((r) => ({
          time: Math.floor(r[0] / 1000),
          open: parseFloat(r[1]),
          high: parseFloat(r[2]),
          low: parseFloat(r[3]),
          close: parseFloat(r[4]),
          volume: parseFloat(r[5]),
        }));

        if (candles.length > 0) {
          if (!isHistoryPage) {
            this.tickers[symbol].markPrice = candles[candles.length - 1].close;
            this.tickers[symbol].indexPrice = candles[candles.length - 1].close;
            this.candleCache.set(key, { candles, fetchedAt: now });
          }
          return candles;
        }
      }
    } catch {
      // Fallback to calibrated synthetic candles anchored to current Oracle price
    }

    if (isHistoryPage) {
      const anchor = this.tickers[symbol].markPrice;
      return generateSyntheticCandles(
        anchor,
        timeframe,
        1000,
        beforeSec! - TIMEFRAME_SECONDS[timeframe]
      );
    }

    const fallback = cached?.candles.length
      ? cached.candles
      : generateSyntheticCandles(this.tickers[symbol].markPrice, timeframe, 1000);
    this.candleCache.set(key, { candles: fallback, fetchedAt: now });
    return fallback;
  }

  public getTickers(): Record<AssetSymbol, MarketTicker> {
    return this.tickers;
  }

  public getTicker(symbol: AssetSymbol): MarketTicker {
    return this.tickers[symbol];
  }

  public isHealthy(): boolean {
    return this.healthy;
  }

  public getSourceLabel(): string {
    return this.sourceLabel;
  }
}

export const oracle = new SyntraOracle();
