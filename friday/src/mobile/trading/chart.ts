import type { Line } from './analysis';
import type { Candle } from './indicators';
import { price, TF_MS, type Timeframe } from './market';

export const LINE_COLORS: Record<Line['kind'], string> = { support: '#22c58b', resistance: '#ff7a6b', entry: '#5aa9ff', stop: '#ff4d5e', target: '#1fe0a0' };
export interface ChartView { count: number; back: number; }

/** FRIDAY's own chart: candles, EMA 50 and 200, levels and the trade, each line with its price on the right. */
export function drawChart(canvas: HTMLCanvasElement, candles: Candle[], ema50: number[], ema200: number[], lines: Line[], tf: Timeframe, view: ChartView): void {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1), g = canvas.getContext('2d');
  if (!g || !w || !h) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.font = '11px system-ui, sans-serif'; g.textBaseline = 'middle';
  if (!candles.length) return;
  const end = Math.max(1, candles.length - view.back), start = Math.max(0, end - view.count), shown = candles.slice(start, end);
  const axis = Math.max(58, g.measureText(price(shown[shown.length - 1].c)).width + 14), pw = w - axis, ph = h - 20;
  let lo = Math.min(...shown.map(c => c.l)), hi = Math.max(...shown.map(c => c.h)); const span = hi - lo || hi * 0.01;
  // The trade is always in view; a level only when it is near, so candles stay readable.
  for (const l of lines) if (l.kind === 'entry' || l.kind === 'stop' || l.kind === 'target' || (l.price > lo - span * 0.35 && l.price < hi + span * 0.35)) { lo = Math.min(lo, l.price); hi = Math.max(hi, l.price); }
  const pad = (hi - lo) * 0.05 || 1; lo -= pad; hi += pad;
  const y = (p: number) => 6 + (hi - p) / (hi - lo) * (ph - 12), step = pw / Math.max(20, shown.length), x = (i: number) => (i + 0.5) * step;
  g.strokeStyle = 'rgba(140,170,220,.12)'; g.fillStyle = '#8ea3c7'; g.lineWidth = 1;
  for (let i = 0; i <= 4; i++) { const p = lo + (hi - lo) * (i + 0.5) / 5, yy = y(p); g.beginPath(); g.moveTo(0, yy); g.lineTo(pw, yy); g.stroke(); g.fillText(price(p), pw + 6, yy); }
  const stamp = (t: number) => { const d = new Date(t), z = (n: number) => String(n).padStart(2, '0'); return TF_MS[tf] >= 14_400_000 ? `${d.getDate()}/${d.getMonth() + 1}` : `${d.getDate()}/${d.getMonth() + 1} ${z(d.getHours())}:${z(d.getMinutes())}`; };
  g.textAlign = 'center'; for (const q of [0.17, 0.5, 0.83]) { const i = Math.floor(shown.length * q); if (shown[i]) g.fillText(stamp(shown[i].t), Math.max(34, x(i)), h - 8); } g.textAlign = 'left';
  const entry = lines.find(l => l.kind === 'entry'), zone = (k: Line['kind'], fill: string) => { const l = lines.find(v => v.kind === k); if (!entry || !l) return; g.fillStyle = fill; g.fillRect(pw * 0.6, Math.min(y(entry.price), y(l.price)), pw * 0.4, Math.abs(y(entry.price) - y(l.price))); };
  zone('stop', 'rgba(255,77,94,.13)'); zone('target', 'rgba(31,224,160,.12)');
  shown.forEach((c, i) => { const up = c.c >= c.o; g.strokeStyle = g.fillStyle = up ? '#21c08b' : '#f0616d'; g.beginPath(); g.moveTo(x(i), y(c.h)); g.lineTo(x(i), y(c.l)); g.stroke(); const bw = Math.max(1, step * 0.64); g.fillRect(x(i) - bw / 2, y(Math.max(c.o, c.c)), bw, Math.max(1, Math.abs(y(c.o) - y(c.c)))); });
  g.save(); g.beginPath(); g.rect(0, 0, pw, ph); g.clip();
  for (const [v, color] of [[ema50, '#f5b83d'], [ema200, '#a98bff']] as const) { g.strokeStyle = color; g.lineWidth = 1.4; g.beginPath(); let on = false; for (let i = 0; i < shown.length; i++) { const e = v[start + i]; if (!Number.isFinite(e)) continue; if (on) g.lineTo(x(i), y(e)); else { g.moveTo(x(i), y(e)); on = true; } } g.stroke(); }
  g.restore();
  // Price tags on the right never cover each other: they are pushed apart from top to bottom.
  const tags = lines.filter(l => l.price >= lo && l.price <= hi).map(l => ({ l, y: y(l.price), ty: y(l.price) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < tags.length; i++) tags[i].ty = Math.max(tags[i].ty, tags[i - 1].ty + 16);
  for (let i = tags.length - 1, floor = ph - 8; i >= 0; i--) { tags[i].ty = Math.min(tags[i].ty, floor); floor = tags[i].ty - 16; }
  for (const { l, y: yy, ty } of tags) {
    const trade = l.kind === 'entry' || l.kind === 'stop' || l.kind === 'target';
    g.strokeStyle = LINE_COLORS[l.kind]; g.lineWidth = trade ? 1.8 : 1.2; g.setLineDash(trade ? [] : [5, 4]); g.beginPath(); g.moveTo(0, yy); g.lineTo(pw, yy); g.stroke(); g.setLineDash([]);
    g.fillStyle = LINE_COLORS[l.kind]; g.fillRect(pw + 1, ty - 8, axis - 1, 15); g.fillStyle = '#06101f'; g.fillText(price(l.price), pw + 6, ty);
    const tw = g.measureText(l.label).width; g.fillStyle = 'rgba(6,14,30,.8)'; g.fillRect(4, ty - 8, tw + 8, 15); g.fillStyle = LINE_COLORS[l.kind]; g.fillText(l.label, 8, ty);
  }
}
