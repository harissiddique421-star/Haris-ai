import { adx, atr, channel, ema, rsi, type Candle } from './indicators';

export type Side = 'buy' | 'sell';
export type StrategyId = 'pullback' | 'breakout' | 'range';
/** A setup seen at the close of a candle. Entry is the next candle's open; stop and target are distances in price. */
export interface Setup { side: Side; stop: number; target: number; }
export interface Prepared { c: Candle[]; ema20: number[]; ema50: number[]; ema200: number[]; rsi: number[]; atr: number[]; adx: number[]; high: number[]; low: number[]; }

export const WARMUP = 210;
export const STRATEGIES: Record<StrategyId, { name: string; how: string }> = {
  pullback: { name: 'Trend pullback', how: 'trend ke sath, price EMA 20 tak wapas aa kar phir trend ki taraf mure' },
  breakout: { name: 'Breakout', how: 'pichli 20 candles ki high ya low trend ki taraf toote' },
  range: { name: 'Range bounce', how: 'bina trend wali market mein price bohot gir ya charh kar wapas mure' },
};

export function prepare(c: Candle[]): Prepared {
  const close = c.map(x => x.c), ch = channel(c, 20);
  return { c, ema20: ema(close, 20), ema50: ema(close, 50), ema200: ema(close, 200), rsi: rsi(close), atr: atr(c), adx: adx(c), high: ch.high, low: ch.low };
}

/** Textbook rules with their usual settings; they are deliberately not tuned to past prices. */
export function setupAt(p: Prepared, i: number, id: StrategyId): Setup | null {
  if (i < WARMUP) return null;
  const { c } = p, x = c[i], prev = c[i - 1], a = p.atr[i];
  if (!(a > 0)) return null;
  const up = p.ema50[i] > p.ema200[i] && x.c > p.ema200[i], down = p.ema50[i] < p.ema200[i] && x.c < p.ema200[i];
  if (id === 'pullback') {
    if (p.adx[i] < 20) return null;
    if (up && prev.c <= p.ema20[i - 1] && x.c > p.ema20[i] && x.c > x.o && p.rsi[i] < 65) return { side: 'buy', stop: 2 * a, target: 4 * a };
    if (down && prev.c >= p.ema20[i - 1] && x.c < p.ema20[i] && x.c < x.o && p.rsi[i] > 35) return { side: 'sell', stop: 2 * a, target: 4 * a };
    return null;
  }
  if (id === 'breakout') {
    if (up && x.c > p.high[i] && prev.c <= p.high[i - 1]) return { side: 'buy', stop: 2 * a, target: 5 * a };
    if (down && x.c < p.low[i] && prev.c >= p.low[i - 1]) return { side: 'sell', stop: 2 * a, target: 5 * a };
    return null;
  }
  if (p.adx[i] >= 20) return null;
  if (p.rsi[i - 1] < 30 && p.rsi[i] >= 30) return { side: 'buy', stop: 1.5 * a, target: 2.25 * a };
  if (p.rsi[i - 1] > 70 && p.rsi[i] <= 70) return { side: 'sell', stop: 1.5 * a, target: 2.25 * a };
  return null;
}
