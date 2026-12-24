import type { Line } from './analysis';

/** What the vision model read off the user's own chart app: price-axis labels with their height (0 top, 1000 bottom). */
export interface ChartReading { symbol: string; timeframe: string; price: number; axis: { price: number; y: number }[]; top: number; bottom: number; left: number; right: number; }
const num = (v: unknown) => typeof v === 'number' ? v : Number(String(v ?? '').replace(/[, ]/g, '') || NaN);

export function readChart(d: any): ChartReading | null {
  if (!d || typeof d !== 'object' || d.is_chart === false || !Array.isArray(d.axis)) return null;
  const axis = d.axis.slice(0, 20).map((x: any) => ({ price: num(x?.price), y: num(x?.y) })).filter((x: any) => x.price > 0 && x.y >= 0 && x.y <= 1000);
  const top = num(d.top), bottom = num(d.bottom), left = num(d.left), right = num(d.right);
  if (!(top >= 0 && bottom <= 1000 && bottom - top >= 100 && left >= 0 && right <= 1000 && right - left >= 200)) return null;
  return { symbol: String(d.symbol ?? '').slice(0, 30), timeframe: String(d.timeframe ?? '').slice(0, 12), price: num(d.price), axis, top, bottom, left, right };
}

/**
 * Turns the axis labels into a price-to-height rule. Tries a normal and a logarithmic axis and refuses (null) when the
 * labels do not sit on either within 0.8% of the screen: a line at a wrong price is worse than no line.
 */
export function fitAxis(axis: ChartReading['axis']): ((price: number) => number) | null {
  if (axis.length < 3) return null;
  let best: { err: number; at: (p: number) => number } | null = null;
  for (const f of [(p: number) => p, Math.log]) {
    const xs = axis.map(a => f(a.price)), n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = axis.reduce((s, a) => s + a.y, 0) / n;
    const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0); if (!(sxx > 0)) return null;
    const slope = xs.reduce((s, x, i) => s + (x - mx) * (axis[i].y - my), 0) / sxx;
    if (!(slope < 0)) continue; // higher prices must be higher on the screen
    const at = (p: number) => my + slope * (f(p) - mx), err = Math.max(...axis.map(a => Math.abs(at(a.price) - a.y)));
    if (!best || err < best.err) best = { err, at };
  }
  return best && best.err <= 8 ? best.at : null;
}

/** Lines placed on the user's chart. offset: how much their broker's price differs from FRIDAY's. Lines outside the chart are left out and counted. */
export function place(r: ChartReading, lines: Line[], offset: number): { lines: { y: number; label: string; kind: Line['kind']; price: number }[]; outside: Line[] } | null {
  const at = fitAxis(r.axis); if (!at) return null;
  const inside: { y: number; label: string; kind: Line['kind']; price: number }[] = [], outside: Line[] = [];
  for (const l of lines) { const p = l.price + offset, y = at(p); if (y >= r.top && y <= r.bottom) inside.push({ y, label: l.label, kind: l.kind, price: p }); else outside.push({ ...l, price: p }); }
  return { lines: inside, outside };
}
