import { setupAt, WARMUP, type Prepared, type Side, type StrategyId } from './strategies';

export interface Trade { side: Side; at: number; exitAt: number; entry: number; exit: number; r: number; }
export interface Stats { trades: number; winRate: number; avgR: number; profitFactor: number; totalR: number; maxDrawdownR: number; }
export interface Backtest { strategy: StrategyId; from: number; to: number; all: Stats; older: Stats; recent: Stats; passed: boolean; why: string; }

/** Trades needed before a result means anything, in all and in the most recent 30% of the period. */
export const MIN_TRADES = 30, MIN_RECENT = 8;
/** Fifteen setups are tried per market, so some look good by luck: the average must also be clear of zero (t-value). */
export const MIN_CERTAINTY = 1.5;
const MAX_HOLD = 100;

/**
 * Replays the candles one by one. Entry is the open after the signal, one trade at a time. When stop and target fall in
 * the same candle the stop counts (nobody can know which came first), a gap past the stop fills at the worse price, and
 * cost (share of price: fees plus spread, both ways) is taken from every trade. Results are in R: 1R = the money risked.
 */
export function simulate(p: Prepared, id: StrategyId, cost: number): Trade[] {
  const { c } = p, out: Trade[] = [];
  for (let i = WARMUP; i < c.length - 1; i++) {
    const s = setupAt(p, i, id); if (!s) continue;
    const dir = s.side === 'buy' ? 1 : -1, entry = c[i + 1].o, stop = entry - dir * s.stop, target = entry + dir * s.target;
    let exit = NaN, k = i + 1;
    for (; k < c.length; k++) {
      const x = c[k];
      if (dir * (x.o - stop) <= 0) { exit = x.o; break; }
      if (dir * ((dir > 0 ? x.l : x.h) - stop) <= 0) { exit = stop; break; }
      if (dir * ((dir > 0 ? x.h : x.l) - target) >= 0) { exit = target; break; }
      if (k - i >= MAX_HOLD) { exit = x.c; break; }
    }
    if (Number.isNaN(exit)) break; // still open at the end: not a result yet
    out.push({ side: s.side, at: c[i + 1].t, exitAt: c[k].t, entry, exit, r: (dir * (exit - entry) - cost * entry) / s.stop });
    i = k - 1; // the exit candle's close may already give the next signal
  }
  return out;
}

export function stats(t: Trade[]): Stats {
  let win = 0, gain = 0, loss = 0, sum = 0, peak = 0, dd = 0;
  for (const x of t) { sum += x.r; if (x.r > 0) { win++; gain += x.r; } else loss -= x.r; peak = Math.max(peak, sum); dd = Math.max(dd, peak - sum); }
  return { trades: t.length, winRate: t.length ? win / t.length : 0, avgR: t.length ? sum / t.length : 0, profitFactor: loss > 0 ? gain / loss : gain > 0 ? 99 : 0, totalR: sum, maxDrawdownR: dd };
}

/** t-value of the average result: how far it is from zero compared with the noise in it. */
function certainty(t: Trade[]): number {
  if (t.length < 2) return 0;
  const mean = t.reduce((s, x) => s + x.r, 0) / t.length, sd = Math.sqrt(t.reduce((s, x) => s + (x.r - mean) ** 2, 0) / (t.length - 1));
  return sd > 0 ? mean / (sd / Math.sqrt(t.length)) : 0;
}

/** Passed = enough trades, and profit after costs in the older part and again in the most recent 30%. */
export function backtest(p: Prepared, id: StrategyId, cost: number): Backtest {
  const { c } = p, trades = simulate(p, id, cost);
  const start = c[Math.min(WARMUP, c.length - 1)].t, end = c[c.length - 1].t, split = start + (end - start) * 0.7;
  const all = stats(trades), older = stats(trades.filter(t => t.at < split)), recent = stats(trades.filter(t => t.at >= split));
  const why = all.trades < MIN_TRADES || recent.trades < MIN_RECENT ? `sirf ${all.trades} trades mile, bharosa karne ke liye kam hain`
    : all.profitFactor < 1.1 ? 'fees ke baad munafa nahi bana'
    : older.avgR <= 0 || recent.avgR <= 0 ? 'munafa poore arsay mein barabar nahi raha'
    : certainty(trades) < MIN_CERTAINTY ? 'munafa itna chota hai ke ittefaq ho sakta hai' : '';
  return { strategy: id, from: start, to: end, all, older, recent, passed: !why, why };
}
