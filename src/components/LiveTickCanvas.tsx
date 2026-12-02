import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { AssetSymbol, Candle, Position } from '../types/syntra';
import { formatPrice } from '../lib/format';

export interface LiveTickCanvasHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fitLive: () => void;
}

interface LiveTickCanvasProps {
  symbol: AssetSymbol;
  initialBars: Candle[];
  latestMarkPrice: number;
  priceDecimals: number;
  positions: Position[];
  subscribePriceTick: (
    cb: (prices: Record<AssetSymbol, number>, timestamp: number) => void
  ) => () => void;
  onUpdatePriceDisplay: (price: number, isHover: boolean) => void;
  onRequestOlderHistory: (oldestTimeSec: number) => void;
  forwardedRef?: React.Ref<LiveTickCanvasHandle>;
}

interface TickPoint {
  t: number; // ms epoch
  p: number;
}

function formatAxisTime(ms: number, showMillis: boolean): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  if (!showMillis) return `${hh}:${mm}:${ss}`;
  const mmm = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${mmm}`;
}

export const LiveTickCanvas: React.FC<LiveTickCanvasProps> = ({
  symbol,
  initialBars,
  latestMarkPrice,
  priceDecimals,
  positions,
  subscribePriceTick,
  onUpdatePriceDisplay,
  onRequestOlderHistory,
  forwardedRef,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const pointsRef = useRef<TickPoint[]>([]);
  const targetPriceRef = useRef<number>(latestMarkPrice);
  const smoothPriceRef = useRef<number>(latestMarkPrice);
  const priceTrendRef = useRef<'up' | 'down' | 'flat'>('flat');
  const smoothMinYRef = useRef<number>(0);
  const smoothMaxYRef = useRef<number>(0);

  const windowMsRef = useRef<number>(30_000); // 30s default smooth Papertrade-style viewport
  const panOffsetMsRef = useRef<number>(0);
  const isDraggingRef = useRef<boolean>(false);
  const dragLastXRef = useRef<number>(0);
  const hoverPosRef = useRef<{ x: number; y: number } | null>(null);
  const requestedOlderBeforeRef = useRef<number>(0);

  const positionsRef = useRef<Position[]>(positions);
  positionsRef.current = positions;

  const latestMarkPriceRef = useRef<number>(latestMarkPrice);
  latestMarkPriceRef.current = latestMarkPrice;

  const decimalsRef = useRef<number>(priceDecimals);
  decimalsRef.current = priceDecimals;

  const onPriceDisplayRef = useRef(onUpdatePriceDisplay);
  onPriceDisplayRef.current = onUpdatePriceDisplay;

  const onOlderRef = useRef(onRequestOlderHistory);
  onOlderRef.current = onRequestOlderHistory;

  useImperativeHandle(forwardedRef, () => ({
    zoomIn: () => {
      windowMsRef.current = Math.max(3_000, windowMsRef.current * 0.65);
    },
    zoomOut: () => {
      windowMsRef.current = Math.min(300_000, windowMsRef.current * 1.5);
    },
    fitLive: () => {
      panOffsetMsRef.current = 0;
      windowMsRef.current = 30_000;
    },
  }));

  // Seed/merge historical aggTrade points from REST
  useEffect(() => {
    if (!initialBars || initialBars.length === 0) return;
    const incoming: TickPoint[] = initialBars.map((b) => ({
      t: Math.round(b.time * 1000),
      p: b.close,
    }));

    const existing = pointsRef.current;
    if (existing.length === 0) {
      pointsRef.current = incoming;
      const last = incoming[incoming.length - 1];
      targetPriceRef.current = last.p;
      smoothPriceRef.current = last.p;
      smoothMinYRef.current = 0;
      smoothMaxYRef.current = 0;
      return;
    }

    // Merge older history prepended or newer points appended without wiping live stream
    const map = new Map<number, number>();
    for (const pt of incoming) map.set(pt.t, pt.p);
    for (const pt of existing) map.set(pt.t, pt.p);
    const merged = Array.from(map.entries())
      .map(([t, p]) => ({ t, p }))
      .sort((a, b) => a.t - b.t);
    pointsRef.current = merged.slice(-15_000);
  }, [initialBars]);

  // Reset buffer cleanly on asset switch
  useEffect(() => {
    pointsRef.current = [];
    smoothMinYRef.current = 0;
    smoothMaxYRef.current = 0;
    panOffsetMsRef.current = 0;
    requestedOlderBeforeRef.current = 0;
    targetPriceRef.current = latestMarkPriceRef.current;
    smoothPriceRef.current = latestMarkPriceRef.current;
    priceTrendRef.current = 'flat';
  }, [symbol]);

  // Subscribe to 5ms WebSocket price ticks directly (no React re-render)
  useEffect(() => {
    const unsub = subscribePriceTick((prices, ts) => {
      const p = prices[symbol];
      if (!p || !Number.isFinite(p)) return;
      if (targetPriceRef.current > 0) {
        if (p > targetPriceRef.current) priceTrendRef.current = 'up';
        else if (p < targetPriceRef.current) priceTrendRef.current = 'down';
      }
      targetPriceRef.current = p;

      const arr = pointsRef.current;
      const last = arr[arr.length - 1];
      if (!last) {
        arr.push({ t: ts, p });
      } else if (ts > last.t) {
        arr.push({ t: ts, p });
        if (arr.length > 15_000) {
          arr.shift();
        }
      } else {
        last.p = p;
      }
    });
    return unsub;
  }, [symbol, subscribePriceTick]);

  // High-DPI 60/120fps Canvas render loop
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return;

    let width = wrapper.clientWidth || 800;
    let height = wrapper.clientHeight || 480;

    const resize = () => {
      const rect = wrapper.getBoundingClientRect();
      width = Math.max(300, Math.floor(rect.width));
      height = Math.max(360, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(wrapper);

    let rafId = 0;

    const draw = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Clear background (#FFFFFF)
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);

      const rightAxisW = 84;
      const bottomAxisH = 28;
      const topPad = 14;
      const plotW = Math.max(120, width - rightAxisW);
      const plotH = Math.max(120, height - bottomAxisH - topPad);

      const nowMs = Date.now();
      const windowMs = windowMsRef.current;
      const panMs = panOffsetMsRef.current;

      // Keep live tip positioned at ~78% of plot width (Papertrade signature breathing space)
      const tipFraction = 0.78;
      const liveRightTime = nowMs - panMs;
      const viewEndMs = liveRightTime + windowMs * (1 - tipFraction);
      const viewStartMs = viewEndMs - windowMs;

      // Ease smooth live price toward target price
      const targetP = targetPriceRef.current || latestMarkPriceRef.current;
      if (smoothPriceRef.current <= 0) {
        smoothPriceRef.current = targetP;
      } else {
        smoothPriceRef.current += (targetP - smoothPriceRef.current) * 0.35;
      }
      const liveP = smoothPriceRef.current;

      const pts = pointsRef.current;
      // Check if user panned left past earliest loaded point
      if (pts.length > 0 && viewStartMs < pts[0].t + 1500) {
        const oldestSec = pts[0].t / 1000;
        if (Math.abs(requestedOlderBeforeRef.current - oldestSec) > 0.5) {
          requestedOlderBeforeRef.current = oldestSec;
          onOlderRef.current(oldestSec);
        }
      }

      // Collect points inside viewport (+1 anchor point before viewStartMs for continuous left edge)
      const visible: TickPoint[] = [];
      let prevOutside: TickPoint | null = null;
      const maxVisibleMs = panMs === 0 ? liveRightTime : viewEndMs;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        if (pt.t < viewStartMs) {
          prevOutside = pt;
          continue;
        }
        if (pt.t > maxVisibleMs) break;
        visible.push(pt);
      }
      if (prevOutside) {
        visible.unshift(prevOutside);
      }
      // Always append live tip at current timestamp when following live (panMs === 0)
      if (panMs === 0 && liveP > 0) {
        visible.push({ t: nowMs, p: liveP });
      }

      // Compute Y bounds from visible curve + active position lines near range
      let rawMin = liveP || 1;
      let rawMax = liveP || 1;
      if (visible.length > 0) {
        rawMin = visible[0].p;
        rawMax = visible[0].p;
        for (let i = 1; i < visible.length; i++) {
          const p = visible[i].p;
          if (p < rawMin) rawMin = p;
          if (p > rawMax) rawMax = p;
        }
      }

      const rawSpan = Math.max(rawMax - rawMin, (liveP || 1) * 0.00018);
      const padY = rawSpan * 0.28;
      const desiredMin = rawMin - padY;
      const desiredMax = rawMax + padY;

      if (smoothMinYRef.current === 0 && smoothMaxYRef.current === 0) {
        smoothMinYRef.current = desiredMin;
        smoothMaxYRef.current = desiredMax;
      } else {
        smoothMinYRef.current += (desiredMin - smoothMinYRef.current) * 0.14;
        smoothMaxYRef.current += (desiredMax - smoothMaxYRef.current) * 0.14;
      }

      const minY = smoothMinYRef.current;
      const maxY = Math.max(minY + 1e-6, smoothMaxYRef.current);

      const xOf = (t: number) => ((t - viewStartMs) / windowMs) * plotW;
      const yOf = (p: number) => topPad + plotH - ((p - minY) / (maxY - minY)) * plotH;

      // Draw subtle horizontal price grid + right-axis labels
      const yTicks = 6;
      ctx.font = "11px 'JetBrains Mono', monospace";
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      for (let i = 0; i <= yTicks; i++) {
        const ratio = i / yTicks;
        const price = maxY - ratio * (maxY - minY);
        const y = Math.round(topPad + ratio * plotH) + 0.5;

        ctx.strokeStyle = 'rgba(9, 9, 11, 0.05)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(plotW, y);
        ctx.stroke();

        ctx.fillStyle = '#71717A';
        ctx.fillText(formatPrice(price, decimalsRef.current), plotW + 10, y);
      }

      // Draw vertical time gridlines + bottom time labels
      const xTicks = Math.max(4, Math.floor(plotW / 150));
      const showMillis = windowMs <= 12_000;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 1; i < xTicks; i++) {
        const frac = i / xTicks;
        const x = Math.round(frac * plotW) + 0.5;
        const tMs = viewStartMs + frac * windowMs;

        ctx.strokeStyle = 'rgba(9, 9, 11, 0.04)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, topPad);
        ctx.lineTo(x, topPad + plotH);
        ctx.stroke();

        ctx.fillStyle = '#71717A';
        ctx.fillText(formatAxisTime(tMs, showMillis), x, topPad + plotH + bottomAxisH / 2 + 1);
      }

      // Axis border hairlines
      ctx.strokeStyle = 'rgba(9, 9, 11, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotW + 0.5, 0);
      ctx.lineTo(plotW + 0.5, topPad + plotH);
      ctx.moveTo(0, topPad + plotH + 0.5);
      ctx.lineTo(width, topPad + plotH + 0.5);
      ctx.stroke();

      // Clip plotting area
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, topPad, plotW, plotH);
      ctx.clip();

      // Draw smooth live line & gradient fill
      if (visible.length >= 2) {
        const coords = visible.map((pt) => ({ x: xOf(pt.t), y: yOf(pt.p), p: pt.p, t: pt.t }));

        // Gradient fill under smooth curve
        const grad = ctx.createLinearGradient(0, topPad, 0, topPad + plotH);
        grad.addColorStop(0, 'rgba(9, 9, 11, 0.10)');
        grad.addColorStop(1, 'rgba(9, 9, 11, 0.00)');

        ctx.beginPath();
        ctx.moveTo(coords[0].x, coords[0].y);
        for (let i = 1; i < coords.length - 1; i++) {
          const xc = (coords[i].x + coords[i + 1].x) / 2;
          const yc = (coords[i].y + coords[i + 1].y) / 2;
          ctx.quadraticCurveTo(coords[i].x, coords[i].y, xc, yc);
        }
        const lastCoord = coords[coords.length - 1];
        ctx.lineTo(lastCoord.x, lastCoord.y);

        // Stroke smooth line
        ctx.strokeStyle = '#09090B';
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();

        // Fill underneath
        ctx.lineTo(lastCoord.x, topPad + plotH);
        ctx.lineTo(coords[0].x, topPad + plotH);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // Draw active position horizontal lines inside plot
      const activePositions = positionsRef.current.filter((pos) => pos.symbol === symbol);
      const drawPriceMarkerLine = (
        price: number,
        color: string,
        dash: number[],
        label: string
      ) => {
        const y = yOf(price);
        if (y < topPad - 10 || y > topPad + plotH + 10) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(plotW, y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = "600 10px 'JetBrains Mono', monospace";
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = color;
        ctx.fillRect(8, y - 9, tw, 18);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 13, y);
        ctx.restore();
      };

      for (const pos of activePositions) {
        drawPriceMarkerLine(pos.entryPrice, '#09090B', [], `${pos.side} ${pos.leverage}x`);
        drawPriceMarkerLine(pos.liquidationPrice, '#DC2626', [4, 4], 'LIQ');
        if (pos.takeProfit) drawPriceMarkerLine(pos.takeProfit, '#16A34A', [2, 3], 'TP');
        if (pos.stopLoss) drawPriceMarkerLine(pos.stopLoss, '#DC2626', [2, 3], 'SL');
      }

      // Leading-edge live horizontal dashed line + pulsing live dot (Papertrade signature)
      const trendColor =
        priceTrendRef.current === 'up'
          ? '#16A34A'
          : priceTrendRef.current === 'down'
            ? '#DC2626'
            : '#09090B';
      const trendHaloRgb =
        priceTrendRef.current === 'up'
          ? '22, 163, 74'
          : priceTrendRef.current === 'down'
            ? '220, 38, 38'
            : '9, 9, 11';

      if (liveP > 0) {
        const tipX = panMs === 0 ? xOf(nowMs) : visible.length > 0 ? xOf(visible[visible.length - 1].t) : plotW * tipFraction;
        const tipY = yOf(liveP);

        ctx.save();
        ctx.strokeStyle = `rgba(${trendHaloRgb}, 0.42)`;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, Math.round(tipY) + 0.5);
        ctx.lineTo(plotW, Math.round(tipY) + 0.5);
        ctx.stroke();
        ctx.restore();

        if (tipX >= 0 && tipX <= plotW && tipY >= topPad && tipY <= topPad + plotH) {
          const pulse = (Math.sin(nowMs / 240) + 1) * 0.5;
          const haloRadius = 6 + pulse * 6;
          ctx.beginPath();
          ctx.arc(tipX, tipY, haloRadius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${trendHaloRgb}, ${(0.24 - pulse * 0.14).toFixed(3)})`;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(tipX, tipY, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(tipX, tipY, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = trendColor;
          ctx.fill();
        }
      }

      ctx.restore();

      // Right-axis live price pill
      if (liveP > 0) {
        const tipY = Math.min(topPad + plotH - 10, Math.max(topPad + 10, yOf(liveP)));
        ctx.fillStyle = trendColor;
        ctx.fillRect(plotW + 2, tipY - 10, rightAxisW - 4, 20);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = "600 11px 'JetBrains Mono', monospace";
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatPrice(liveP, decimalsRef.current), plotW + 10, tipY);
      }

      // Crosshair overlay when hovering
      const hover = hoverPosRef.current;
      if (hover && hover.x >= 0 && hover.x <= plotW && hover.y >= topPad && hover.y <= topPad + plotH) {
        const hoverTimeMs = viewStartMs + (hover.x / plotW) * windowMs;
        // Find nearest point in visible array
        let nearest: TickPoint | null = null;
        let bestDiff = Infinity;
        for (const pt of visible) {
          const diff = Math.abs(pt.t - hoverTimeMs);
          if (diff < bestDiff) {
            bestDiff = diff;
            nearest = pt;
          }
        }

        const cx = nearest ? xOf(nearest.t) : hover.x;
        const cy = nearest ? yOf(nearest.p) : hover.y;
        const cPrice = nearest ? nearest.p : maxY - ((hover.y - topPad) / plotH) * (maxY - minY);
        const cTime = nearest ? nearest.t : hoverTimeMs;

        ctx.save();
        ctx.strokeStyle = 'rgba(9, 9, 11, 0.30)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, topPad);
        ctx.lineTo(cx, topPad + plotH);
        ctx.moveTo(0, cy);
        ctx.lineTo(plotW, cy);
        ctx.stroke();
        ctx.restore();

        if (nearest) {
          ctx.beginPath();
          ctx.arc(cx, cy, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#09090B';
          ctx.stroke();
        }

        // Crosshair Y pill
        ctx.fillStyle = '#27272A';
        ctx.fillRect(plotW + 2, cy - 10, rightAxisW - 4, 20);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = "11px 'JetBrains Mono', monospace";
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatPrice(cPrice, decimalsRef.current), plotW + 10, cy);

        // Crosshair X pill
        const timeStr = formatAxisTime(cTime, true);
        const tw = ctx.measureText(timeStr).width + 14;
        const px = Math.min(plotW - tw, Math.max(2, cx - tw / 2));
        ctx.fillStyle = '#09090B';
        ctx.fillRect(px, topPad + plotH + 4, tw, bottomAxisH - 6);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.fillText(timeStr, px + tw / 2, topPad + plotH + bottomAxisH / 2 + 1);

        onPriceDisplayRef.current(cPrice, true);
      } else if (liveP > 0) {
        onPriceDisplayRef.current(liveP, false);
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [symbol]);

  // Attach non-passive wheel listener for smooth zoom without page scroll
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.15 : 0.87;
      windowMsRef.current = Math.min(300_000, Math.max(3_000, windowMsRef.current * factor));
    };
    wrapper.addEventListener('wheel', handleWheel, { passive: false });
    return () => wrapper.removeEventListener('wheel', handleWheel);
  }, []);

  return (
    <div
      ref={wrapperRef}
      className="absolute inset-0 select-none cursor-crosshair"
      onMouseDown={(e) => {
        isDraggingRef.current = true;
        dragLastXRef.current = e.clientX;
      }}
      onMouseMove={(e) => {
        const rect = wrapperRef.current?.getBoundingClientRect();
        if (!rect) return;
        hoverPosRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };

        if (isDraggingRef.current) {
          const dx = e.clientX - dragLastXRef.current;
          dragLastXRef.current = e.clientX;
          const plotW = Math.max(120, rect.width - 84);
          const deltaMs = (dx / plotW) * windowMsRef.current;
          panOffsetMsRef.current = Math.max(0, Math.min(600_000, panOffsetMsRef.current + deltaMs));
        }
      }}
      onMouseUp={() => {
        isDraggingRef.current = false;
      }}
      onMouseLeave={() => {
        isDraggingRef.current = false;
        hoverPosRef.current = null;
      }}
      onDoubleClick={() => {
        panOffsetMsRef.current = 0;
      }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};
