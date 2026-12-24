import { levels, type Candle, type Level } from './indicators';
import { prepare, setupAt, STRATEGIES, WARMUP, type Prepared, type Side, type StrategyId } from './strategies';
import { backtest, type Backtest } from './backtest';
import { price, TF_MS, TIMEFRAMES, type Market, type Timeframe } from './market';

export type Trend = 'up' | 'down' | 'range';
export interface FrameView { tf: Timeframe; candles: Candle[]; forming: Candle | null; prepared: Prepared; trend: Trend; adx: number; rsi: number; atr: number; levels: Level[]; tests: Backtest[]; }
export interface Plan { side: Side; tf: Timeframe; strategy: StrategyId; entry: number; stop: number; target: number; rr: number; test: Backtest; }
export interface Analysis {
  market: Market; at: number; price: number; frames: FrameView[]; verdict: 'BUY' | 'SELL' | 'WAIT';
  /** Set when there is a trade to take now. */
  plan: Plan | null;
  /** Without a trade now: a breakout that would be one, from a setup that passed its backtest. */
  next: Plan | null;
  reasons: string[]; cautions: string[];
}

/**
 * Where a trade may be suggested at all. In a month by month replay (12 markets, 2019 to Nov 2026, each month judged only
 * on the candles before it) signals that had passed the backtest made +0.23R a trade on the 4h breakout, and about nothing
 * or a loss on 1h, 1d and with the other setups. Those stay visible in the backtest but never become a BUY or SELL.
 */
export const proven = (tf: Timeframe, id: StrategyId): boolean => tf === '4h' && id === 'breakout';

export const trendOf = (p: Prepared): Trend => {
  const i = p.c.length - 1; if (i < WARMUP || !(p.adx[i] >= 20)) return 'range';
  if (p.ema50[i] > p.ema200[i] && p.c[i].c > p.ema200[i]) return 'up';
  if (p.ema50[i] < p.ema200[i] && p.c[i].c < p.ema200[i]) return 'down';
  return 'range';
};
export const TREND_WORD: Record<Trend, string> = { up: 'upar', down: 'neeche', range: 'saaf rukh nahi' };

export function viewFrame(tf: Timeframe, candles: Candle[], forming: Candle | null, cost: number): FrameView {
  const p = prepare(candles), i = candles.length - 1;
  return { tf, candles, forming, prepared: p, trend: trendOf(p), adx: p.adx[i], rsi: p.rsi[i], atr: p.atr[i], levels: levels(candles, p.atr[i]), tests: (Object.keys(STRATEGIES) as StrategyId[]).map(id => backtest(p, id, cost)) };
}

/**
 * The decision. A trade is suggested only when a setup appears on the last closed candle AND the very same rules made
 * money in the backtest of that market and time frame. Everything else is WAIT, with the reason.
 */
export function analyse(market: Market, frames: FrameView[], now = Date.now()): Analysis {
  const usable = frames.filter(f => f.candles.length > WARMUP + 50);
  const newest = [...frames].sort((a, b) => TF_MS[a.tf] - TF_MS[b.tf])[0];
  const last = newest?.forming ?? newest?.candles[newest.candles.length - 1];
  const out: Analysis = { market, at: now, price: last?.c ?? NaN, frames, verdict: 'WAIT', plan: null, next: null, reasons: [], cautions: [] };
  if (!usable.length) { out.reasons.push('Itna purana data nahi mila ke bharose se kuch kaha ja sake.'); return out; }
  if (last && now - last.t > TF_MS[newest.tf] * 3 + 600_000) { out.reasons.push('Market is waqt band lagti hai (aakhri candle purani hai), is liye abhi koi trade nahi.'); return out; }

  const good: Plan[] = [], refused: string[] = [];
  for (const f of usable) for (const test of f.tests) {
    const i = f.candles.length - 1, s = setupAt(f.prepared, i, test.strategy); if (!s) continue;
    const name = `${f.tf} par ${STRATEGIES[test.strategy].name} (${s.side === 'buy' ? 'BUY' : 'SELL'})`;
    if (!test.passed) { refused.push(`${name} ka signal bana, lekin backtest mein yeh pass nahi hua: ${test.why}.`); continue; }
    if (!proven(f.tf, test.strategy)) { refused.push(`${name} ka signal bana, lekin is tarah ke signals mahina ba mahina test mein bharose ke qabil nahi nikle.`); continue; }
    if (Math.abs(out.price - f.candles[i].c) > f.atr * 0.5) { refused.push(`${name} ka signal bana tha, lekin price wahan se nikal chuki hai. Peeche na bhagein.`); continue; }
    const dir = s.side === 'buy' ? 1 : -1;
    good.push({ side: s.side, tf: f.tf, strategy: test.strategy, entry: out.price, stop: out.price - dir * s.stop, target: out.price + dir * s.target, rr: s.target / s.stop, test });
  }
  good.sort((a, b) => b.test.all.avgR - a.test.all.avgR);
  if (good.length && good.some(p => p.side !== good[0].side)) { out.reasons.push('Alag time frames ulte signal de rahe hain, is liye abhi door rehna behtar hai.'); return out; }

  if (good.length) {
    const p = good[0]; out.plan = p; out.verdict = p.side === 'buy' ? 'BUY' : 'SELL';
    out.reasons.push(`${p.tf} par ${STRATEGIES[p.strategy].name}: ${STRATEGIES[p.strategy].how}.`);
    if (p.side === 'sell' && market.kind === 'crypto') out.cautions.push('SELL ka matlab short hai, jo sirf futures mein hota hai. Spot par ho to bas kharidari na karein.');
    const against = usable.filter(f => TF_MS[f.tf] > TF_MS[p.tf] && f.trend === (p.side === 'buy' ? 'down' : 'up'));
    if (against.length) out.cautions.push(`${against.map(f => f.tf).join(', ')} ka trend is trade ke ulta hai, is liye risk aadha rakhein.`);
    const block = usable.find(f => f.tf === p.tf)!.levels.find(l => l.touches >= 2 && (p.side === 'buy' ? l.price > p.entry && l.price < p.entry + (p.entry - p.stop) : l.price < p.entry && l.price > p.entry - (p.stop - p.entry)));
    if (block) out.cautions.push(`${price(block.price)} par ${block.kind === 'resistance' ? 'resistance' : 'support'} kareeb hai, price wahan ruk sakti hai.`);
    return out;
  }
  out.reasons.push(...refused.slice(0, 2));
  // The next breakout of a setup that passed: a clear price to wait for instead of guessing.
  const pending: Plan[] = [];
  for (const f of usable) {
    const test = f.tests.find(t => t.passed && proven(f.tf, t.strategy)); if (!test) continue;
    const i = f.candles.length - 1, pr = f.prepared, up = pr.ema50[i] > pr.ema200[i] && f.candles[i].c > pr.ema200[i], down = pr.ema50[i] < pr.ema200[i] && f.candles[i].c < pr.ema200[i];
    if (!up && !down) continue;
    // The 20 candles ending now, which is what the next candle will be compared with.
    const recent = f.candles.slice(-20), dir = up ? 1 : -1, entry = up ? Math.max(...recent.map(x => x.h)) : Math.min(...recent.map(x => x.l));
    pending.push({ side: up ? 'buy' : 'sell', tf: f.tf, strategy: 'breakout', entry, stop: entry - dir * 2 * f.atr, target: entry + dir * 5 * f.atr, rr: 2.5, test });
  }
  pending.sort((a, b) => b.test.all.avgR - a.test.all.avgR); out.next = pending[0] ?? null;
  if (!out.reasons.length) out.reasons.push(usable.some(f => f.tests.some(t => t.passed && proven(f.tf, t.strategy))) ? 'Is waqt koi setup mukammal nahi bana.' : 'Is market mein 4h breakout abhi backtest mein pass nahi, is liye yahan trade lena munasib nahi.');
  return out;
}

export interface RiskSettings { capital: number; riskPct: number; }
export const DEFAULT_RISK_PCT = 1;
/** Position size from the money the user is ready to lose. Only for prices quoted in dollars, or pairs that start with USD. */
export function positionSize(m: Market, p: Pick<Plan, 'entry' | 'stop'>, r: RiskSettings): { riskMoney: number; units: number; text: string; capped: boolean; tooSmall: string } | null {
  const distance = Math.abs(p.entry - p.stop);
  if (!(r.capital > 0) || !(r.riskPct > 0) || !(distance > 0)) return null;
  const riskMoney = r.capital * r.riskPct / 100, [base, quote] = m.label.includes('/') ? m.label.split('/') : ['', 'USD'];
  let units: number, unitUsd: number;
  if (quote === 'USD') { units = riskMoney / distance; unitUsd = p.entry; }
  else if (base === 'USD') { units = riskMoney * p.stop / distance; unitUsd = 1; }
  else return null;
  // Coins and shares are bought with the money you have; forex and metals are normally traded with leverage.
  const spot = m.kind === 'crypto' || m.kind === 'stock', most = spot ? r.capital / unitUsd : r.capital * 10 / unitUsd, capped = units > most;
  if (capped) units = most;
  const n = (v: number, d: number) => (Math.floor(v * 10 ** d) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: d });
  const text = m.kind === 'forex' ? `${n(units / 100_000, 2)} lot (${n(units, 0)} units)` : m.kind === 'metal' ? `${n(units, 2)} oz${base === 'XAG' ? ` (${n(units / 5000, 4)} lot)` : ` (${n(units / 100, 4)} lot)`}` : m.kind === 'stock' ? `${n(units, 0)} shares` : `${n(units, 6)} ${base}`;
  // Brokers sell forex and metals in steps of 0.01 lot: when the safe size is under that, the trade is too big for this account.
  const lot = m.kind === 'forex' ? 100_000 : m.kind === 'metal' ? (base === 'XAG' ? 5000 : 100) : 0, money = distance / (quote === 'USD' ? 1 : p.stop);
  const tooSmall = lot && units < lot * 0.01 ? `Broker ka sab se chota lot 0.01 hota hai, us par SL ka nuqsan $${(lot * 0.01 * money).toFixed(2)} banega jo aapki risk limit se zyada hai. Is account se yeh trade na lein, ya chote size wala account istemal karein.` : '';
  return { riskMoney: capped ? units * distance / (quote === 'USD' ? 1 : p.stop) : riskMoney, units, text, capped, tooSmall };
}

const pct = (v: number) => `${Math.round(v * 100)}%`, sign = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}R`;
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
export function testLine(t: Backtest, tf: Timeframe): string {
  return `${tf} ${STRATEGIES[t.strategy].name}: ${t.all.trades} trades, ${pct(t.all.winRate)} jeete, average ${sign(t.all.avgR)}, sab se bari giravat ${t.all.maxDrawdownR.toFixed(1)}R (${day(t.from)} se ${day(t.to)}) ${t.passed ? 'PASS' : `FAIL: ${t.why}`}`;
}
const planLines = (a: Analysis, p: Plan, r: RiskSettings) => {
  const size = positionSize(a.market, p, r);
  return [`Entry ${price(p.entry)} | SL ${price(p.stop)} | TP ${price(p.target)} (risk 1, reward ${p.rr})`,
    size ? `Size: ${size.text}, SL lagne par nuqsan taqreeban $${size.riskMoney.toFixed(2)}${size.capped ? ' (aapke capital ke hisab se size kam rakha gaya)' : ''}${size.tooSmall ? `\n${size.tooSmall}` : ''}` : r.capital > 0 ? 'Is pair ka size FRIDAY nahi nikal sakti, broker ke calculator se dekhein.' : 'Lot size ke liye apna capital batayein, jaise "mera trading capital 500 dollar hai".'];
};

/** The analysis in Roman Urdu for the chat. */
export function report(a: Analysis, r: RiskSettings): string {
  const L = [`${a.market.label}: ${Number.isFinite(a.price) ? price(a.price) : '-'}  →  ${a.verdict === 'WAIT' ? 'WAIT (abhi trade na lein)' : a.verdict}`];
  L.push('Trend: ' + a.frames.map(f => `${f.tf} ${TREND_WORD[f.trend]}`).join(', '));
  if (a.plan) L.push(...planLines(a, a.plan, r), 'Backtest: ' + testLine(a.plan.test, a.plan.tf));
  L.push(...a.reasons);
  if (a.next) L.push(`Intezar karein: ${a.next.tf} candle ${price(a.next.entry)} ke ${a.next.side === 'buy' ? 'upar' : 'neeche'} band ho to ${a.next.side === 'buy' ? 'BUY' : 'SELL'} ka setup banega.`, ...planLines(a, a.next, r), 'Backtest: ' + testLine(a.next.test, a.next.tf));
  const f = a.frames.find(x => x.tf === (a.plan ?? a.next)?.tf) ?? a.frames.find(x => x.tf === '4h') ?? a.frames[a.frames.length - 1];
  if (f?.levels.length) for (const kind of ['resistance', 'support'] as const) { const v = f.levels.filter(l => l.kind === kind); if (v.length) L.push(`${kind === 'support' ? 'Support' : 'Resistance'} (${f.tf}): ${v.map(l => price(l.price)).join(', ')}`); }
  L.push(...a.cautions.map(c => `Ehtiyat: ${c}`)); if (a.market.note) L.push(a.market.note);
  L.push('Backtest purane data par hai, aage munafe ki guarantee nahi. Faisla aapka hai.');
  return L.join('\n');
}
export function backtestReport(a: Analysis, only?: Timeframe | null): string {
  const L = [`${a.market.label} backtest (fees aur spread ke baad, R = ek trade ka risk):`];
  for (const tf of TIMEFRAMES) { const f = a.frames.find(x => x.tf === tf); if (!f || (only && only !== tf)) continue; if (f.candles.length <= WARMUP + 50) { L.push(`${tf}: data kam hai`); continue; } for (const t of f.tests) L.push(testLine(t, tf)); }
  const ready = a.frames.some(f => f.tests.some(t => t.passed && proven(f.tf, t.strategy)));
  L.push(`FRIDAY trade sirf 4h Breakout par suggest karti hai, kyun ke mahina ba mahina test mein wohi bharose ke qabil nikla. Is market mein woh abhi ${ready ? 'PASS hai' : 'pass nahi, is liye yahan trade suggest nahi hogi'}.`, 'Purana nateeja aage ki guarantee nahi.');
  if (a.market.note) L.push(a.market.note);
  return L.join('\n');
}

export interface Line { price: number; label: string; kind: 'support' | 'resistance' | 'entry' | 'stop' | 'target'; }
/** What is drawn on a chart of this time frame: its levels, and the trade (or the one being waited for). */
export function linesFor(a: Analysis, tf: Timeframe): Line[] {
  const f = a.frames.find(x => x.tf === tf), out: Line[] = (f?.levels ?? []).map(l => ({ price: l.price, label: l.kind === 'support' ? 'Support' : 'Resistance', kind: l.kind }));
  const p = a.plan ?? a.next;
  if (p) { const wait = a.plan ? '' : ' (intezar)'; out.push({ price: p.entry, label: `${p.side === 'buy' ? 'BUY' : 'SELL'} entry${wait}`, kind: 'entry' }, { price: p.stop, label: 'SL', kind: 'stop' }, { price: p.target, label: 'TP', kind: 'target' }); }
  return out;
}
