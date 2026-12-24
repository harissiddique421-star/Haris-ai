/** One price candle. t = open time in ms (UTC). */
export interface Candle { t: number; o: number; h: number; l: number; c: number; v: number; }

/** Every series here is causal: the value at i uses candles 0..i only, so a backtest can never see the future. NaN until there is enough data. */
export function ema(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  if (values.length < period) return out;
  let e = 0; for (let i = 0; i < period; i++) e += values[i];
  e /= period; out[period - 1] = e;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) { e += k * (values[i] - e); out[i] = e; }
  return out;
}

/** Wilder's RSI. */
export function rsi(values: number[], period = 14): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  let up = 0, down = 0;
  for (let i = 1; i < values.length; i++) {
    const d = values[i] - values[i - 1], u = Math.max(0, d), n = Math.max(0, -d);
    if (i <= period) { up += u / period; down += n / period; } else { up += (u - up) / period; down += (n - down) / period; }
    if (i >= period) out[i] = up + down === 0 ? 50 : 100 * up / (up + down);
  }
  return out;
}

const trueRange = (c: Candle[], i: number) => Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c));

/** Wilder's ATR: how far price normally moves in one candle. */
export function atr(c: Candle[], period = 14): number[] {
  const out = new Array<number>(c.length).fill(NaN); let a = 0;
  for (let i = 1; i < c.length; i++) {
    a = i <= period ? a + trueRange(c, i) / period : a + (trueRange(c, i) - a) / period;
    if (i >= period) out[i] = a;
  }
  return out;
}

/** Wilder's ADX: trend strength (about 20 and under means no trend). */
export function adx(c: Candle[], period = 14): number[] {
  const out = new Array<number>(c.length).fill(NaN);
  let tr = 0, plus = 0, minus = 0, value = 0;
  for (let i = 1; i < c.length; i++) {
    const up = c[i].h - c[i - 1].h, down = c[i - 1].l - c[i].l;
    const p = up > down && up > 0 ? up : 0, m = down > up && down > 0 ? down : 0;
    tr += trueRange(c, i) - (i > period ? tr / period : 0); plus += p - (i > period ? plus / period : 0); minus += m - (i > period ? minus / period : 0);
    if (i < period) continue;
    const sum = plus + minus, dx = tr === 0 || sum === 0 ? 0 : 100 * Math.abs(plus - minus) / sum;
    if (i < 2 * period) value += dx / period; else value += (dx - value) / period;
    if (i >= 2 * period - 1) out[i] = value;
  }
  return out;
}

/** Highest high (or lowest low) of the period candles BEFORE i. */
export function channel(c: Candle[], period: number): { high: number[]; low: number[] } {
  const high = new Array<number>(c.length).fill(NaN), low = new Array<number>(c.length).fill(NaN);
  for (let i = period; i < c.length; i++) {
    let h = -Infinity, l = Infinity;
    for (let k = i - period; k < i; k++) { if (c[k].h > h) h = c[k].h; if (c[k].l < l) l = c[k].l; }
    high[i] = h; low[i] = l;
  }
  return { high, low };
}

export interface Level { price: number; touches: number; lastTouch: number; kind: 'support' | 'resistance'; }
/**
 * Support and resistance: swing highs and lows (higher/lower than `wing` candles on both sides) grouped when they are
 * within half an ATR. A price that turned the market more often, and more recently, is the stronger level.
 */
export function levels(c: Candle[], atrNow: number, lookback = 300, wing = 4, max = 3): Level[] {
  if (!(atrNow > 0) || c.length < wing * 2 + 2) return [];
  const from = Math.max(wing, c.length - lookback), points: { p: number; i: number }[] = [];
  for (let i = from; i < c.length - wing; i++) {
    let top = true, bottom = true;
    for (let k = i - wing; k <= i + wing; k++) { if (k === i) continue; if (c[k].h > c[i].h) top = false; if (c[k].l < c[i].l) bottom = false; }
    if (top) points.push({ p: c[i].h, i }); if (bottom) points.push({ p: c[i].l, i });
  }
  points.sort((a, b) => a.p - b.p);
  const groups: { p: number; i: number }[][] = [];
  for (const x of points) { const g = groups[groups.length - 1]; if (g && x.p - g[0].p <= atrNow * 0.5) g.push(x); else groups.push([x]); }
  const price = c[c.length - 1].c;
  const all = groups.map(g => { const p = g.reduce((s, x) => s + x.p, 0) / g.length; return { price: p, touches: g.length, lastTouch: c[Math.max(...g.map(x => x.i))].t, kind: (p <= price ? 'support' : 'resistance') as Level['kind'] }; });
  // Levels with two or more touches first; a single swing only fills an empty side. Then the nearest ones to price.
  const side = (kind: Level['kind']) => {
    const mine = all.filter(l => l.kind === kind).sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price));
    const strong = mine.filter(l => l.touches >= 2);
    return (strong.length ? strong : mine).slice(0, max);
  };
  return [...side('resistance').reverse(), ...side('support')];
}
