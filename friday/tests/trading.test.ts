import test from 'node:test';
import assert from 'node:assert/strict';
import { atr, adx, ema, levels, rsi, type Candle } from '../src/mobile/trading/indicators';
import { prepare, setupAt, STRATEGIES, WARMUP, type StrategyId } from '../src/mobile/trading/strategies';
import { backtest, simulate, stats } from '../src/mobile/trading/backtest';
import { parseTimeframe, readCandles, resolveMarket, TF_MS } from '../src/mobile/trading/market';
import { analyse, backtestReport, linesFor, positionSize, report, viewFrame } from '../src/mobile/trading/analysis';
import { fitAxis, place, readChart } from '../src/mobile/trading/overlay';
import { TradeDesk, type TradePhone } from '../src/mobile/trading/desk';
import { parseMobileAction } from '../src/mobile/actions';
import { agentFor } from '../src/mobile/agents';

const HOUR = 3_600_000;
/** Repeatable random walk with a drift. */
function walk(n: number, drift: number, seed = 7, step = HOUR, end = 0): Candle[] {
  let s = seed, p = 100; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5, out: Candle[] = [];
  for (let i = 0; i < n; i++) { const o = p, c = o * (1 + drift + rnd() * 0.01); out.push({ t: end + (i - n) * step, o, c, h: Math.max(o, c) * (1 + Math.abs(rnd()) * 0.004), l: Math.min(o, c) * (1 - Math.abs(rnd()) * 0.004), v: 1 }); p = c; }
  return out;
}

test('indicators on known values', () => {
  assert.deepEqual(ema([1, 2, 3, 4], 3).slice(2), [2, 3]);
  assert.equal(rsi(Array.from({ length: 30 }, (_, i) => i + 1))[29], 100);
  assert.equal(rsi(new Array(30).fill(5))[29], 50);
  const flat = Array.from({ length: 40 }, (_, i) => ({ t: i, o: 10, h: 11, l: 9, c: 10, v: 0 }));
  assert.ok(Math.abs(atr(flat)[39] - 2) < 1e-9); assert.equal(adx(flat)[39], 0);
  const up = Array.from({ length: 60 }, (_, i) => ({ t: i, o: i + 10, h: i + 11.5, l: i + 9.5, c: i + 11, v: 0 }));
  assert.ok(adx(up)[59] > 99);
});
test('no setup and no indicator changes when later candles are added (the backtest cannot see the future)', () => {
  const all = walk(900, 0.0002), full = prepare(all);
  for (const cut of [300, 555, 777]) {
    const part = prepare(all.slice(0, cut)), i = cut - 1;
    for (const k of ['ema20', 'ema50', 'ema200', 'rsi', 'atr', 'adx', 'high', 'low'] as const) assert.equal(part[k][i], full[k][i], k);
    for (const id of Object.keys(STRATEGIES) as StrategyId[]) assert.deepEqual(setupAt(part, i, id), setupAt(full, i, id));
  }
});
test('backtest: next open entry, stop first when both are touched, gaps fill worse, costs are taken', () => {
  const c = walk(800, 0.0006, 3), p = prepare(c), i = Array.from({ length: 700 }, (_, k) => k + WARMUP).find(k => k < 790 && setupAt(p, k, 'breakout')?.side === 'buy')!;
  assert.ok(i, 'the walk has a breakout');
  const s = setupAt(p, i, 'breakout')!, entry = c[i + 1].o, free = simulate(p, 'breakout', 0)[0], paid = simulate(p, 'breakout', 0.002)[0];
  assert.equal(free.entry, entry); assert.equal(free.at, c[i + 1].t);
  assert.ok(Math.abs(free.r - paid.r - 0.002 * entry / s.stop) < 1e-9);
  const both = c.slice(); both[i + 1] = { ...c[i + 1], h: entry + 9 * s.target, l: entry - s.stop * 1.01 };
  assert.ok(Math.abs(simulate({ ...p, c: both }, 'breakout', 0)[0].r + 1) < 1e-9, 'stop counts first');
  const gap = c.slice(), low = entry - 3 * s.stop; gap[i + 1] = { ...c[i + 1], h: entry, l: entry, c: entry }; gap[i + 2] = { t: c[i + 2].t, o: low, h: low, l: low, c: low, v: 1 };
  assert.ok(Math.abs(simulate({ ...p, c: gap }, 'breakout', 0)[0].r + 3) < 1e-9, 'a gap past the stop loses more than 1R');
});
test('stats and the pass rule', () => {
  const t = [1, -1, 2, -1].map((r, i) => ({ side: 'buy' as const, at: i, exitAt: i, entry: 1, exit: 1, r }));
  assert.deepEqual(stats(t), { trades: 4, winRate: 0.5, avgR: 0.25, profitFactor: 1.5, totalR: 1, maxDrawdownR: 1 });
  let passes = 0; for (let seed = 1; seed <= 20; seed++) { const p = prepare(walk(3000, 0, seed * 97)); for (const id of Object.keys(STRATEGIES) as StrategyId[]) if (backtest(p, id, 0.002).passed) passes++; }
  assert.ok(passes <= 2, `random prices after costs should almost never pass, ${passes} of 60 did`);
});
test('support is below and resistance above the price, stronger with more touches', () => {
  const c: Candle[] = Array.from({ length: 200 }, (_, i) => { const m = 100 + 10 * Math.sin(i / 8); return { t: i, o: m, h: m + 0.5, l: m - 0.5, c: m, v: 0 }; });
  const l = levels(c, 1);
  const r = l.find(x => x.kind === 'resistance')!, s = l.find(x => x.kind === 'support')!;
  assert.ok(Math.abs(r.price - 110.5) < 0.6 && r.touches >= 3); assert.ok(Math.abs(s.price - 89.5) < 0.6 && s.touches >= 3);
});
test('markets and time frames in the user\'s words', () => {
  assert.equal(resolveMarket('btc', false).market?.code, 'BTCUSDT'); assert.equal(resolveMarket('BINANCE:ETHUSDT.P', false).market?.code, 'ETHUSDT');
  assert.equal(resolveMarket('BTC/USD', false).market?.code, 'BTCUSDT'); assert.equal(resolveMarket('EUR/USD', false).market?.code, 'EURUSDT');
  const gold = resolveMarket('sona', false).market!; assert.equal(gold.code, 'PAXGUSDT'); assert.match(gold.note!, /PAXG/);
  for (const w of ['gold', 'XAUUSD', 'XAUUSDT', 'XAUUSDm', 'OANDA:XAUUSD']) assert.equal(resolveMarket(w, true).market?.code, 'XAU/USD', w);
  assert.ok(resolveMarket('GBPUSD', false).needsKey); assert.equal(resolveMarket('GBPUSD', true).market?.kind, 'forex');
  assert.ok(resolveMarket('AAPL', false).needsKey); assert.match(resolveMarket('KSE-100', true).problem!, /PSX/);
  assert.equal(parseTimeframe('4 ghante'), '4h'); assert.equal(parseTimeframe('H1'), '1h'); assert.equal(parseTimeframe('15 min'), '15m'); assert.equal(parseTimeframe('240'), '4h'); assert.equal(parseTimeframe('3 saal'), null);
});
test('a candle still forming is never used for a signal, and broken rows are dropped', () => {
  const now = 10 * HOUR + 1000, r = readCandles([[8 * HOUR, 1, 2, 0.5, 1.5, 3], [8 * HOUR, 1, 2, 0.5, 1.5, 3], [9 * HOUR, 5, 4, 3, 5, 1], ['x'], [10 * HOUR, 1, 2, 0.5, 1.2, 1]], '1h', now);
  assert.equal(r.closed.length, 1); assert.equal(r.forming?.t, 10 * HOUR);
});
test('position size never risks more than asked', () => {
  const m = (l: string) => resolveMarket(l, true).market!;
  const fx = positionSize(m('EURUSD'), { entry: 1.1, stop: 1.095 }, { capital: 1000, riskPct: 1 })!;
  assert.equal(Math.round(fx.units), 2000); assert.match(fx.text, /^0\.0[12] lot/); assert.equal(fx.riskMoney, 10);
  const jpy = positionSize(m('USDJPY'), { entry: 150, stop: 149 }, { capital: 1000, riskPct: 1 })!; assert.ok(Math.abs(jpy.units * 1 / 149 - 10) < 1e-6);
  const btc = positionSize(m('BTC'), { entry: 100_000, stop: 99_900 }, { capital: 500, riskPct: 1 })!; assert.ok(btc.capped && btc.units * 100_000 <= 500.001 && btc.riskMoney < 5);
  const gold = positionSize(m('gold'), { entry: 3600, stop: 3550 }, { capital: 500, riskPct: 1 })!; assert.match(gold.tooSmall, /\$50\.00/); assert.equal(fx.tooSmall, '');
  assert.equal(positionSize(m('EURGBP'), { entry: 0.85, stop: 0.84 }, { capital: 500, riskPct: 1 }), null);
  assert.equal(positionSize(m('BTC'), { entry: 1, stop: 2 }, { capital: 0, riskPct: 1 }), null);
});
test('a signal that failed its backtest is WAIT, and a stale market is WAIT', () => {
  const m = resolveMarket('btc', false).market!; let failed = 0;
  for (let seed = 1; seed < 400 && failed < 3; seed++) {
    const c = walk(500, 0, seed * 31), f = viewFrame('1h', c, null, m.cost), a = analyse(m, [f], 1000);
    const setup = f.tests.some(t => setupAt(f.prepared, c.length - 1, t.strategy)); if (!setup || f.tests.some(t => t.passed)) continue;
    failed++; assert.equal(a.verdict, 'WAIT'); assert.equal(a.plan, null); assert.match(a.reasons.join(' '), /pass nahi hua/);
  }
  assert.equal(failed, 3);
  assert.match(analyse(m, [viewFrame('1h', walk(500, 0), null, m.cost)], 60 * HOUR).reasons[0], /band/);
});
test('a passed setup on the last candle gives entry, stop and target on the right sides', () => {
  const m = resolveMarket('btc', false).market!; let found = 0;
  for (let seed = 1; seed < 3000 && !found; seed++) {
    const c = walk(400, 0.0008, seed * 13), f = viewFrame('4h', c, null, 0); if (!setupAt(f.prepared, c.length - 1, 'breakout')) continue;
    for (const t of f.tests) { t.passed = true; t.why = ''; }
    const a = analyse(m, [f], 1000); if (!a.plan) continue; found++;
    const buy = a.plan.side === 'buy'; assert.equal(a.verdict, buy ? 'BUY' : 'SELL');
    assert.ok(buy ? a.plan.stop < a.plan.entry && a.plan.target > a.plan.entry : a.plan.stop > a.plan.entry && a.plan.target < a.plan.entry);
    const text = report(a, { capital: 500, riskPct: 1 }); assert.match(text, /SL /); assert.match(text, /guarantee nahi/);
    assert.ok(linesFor(a, '4h').some(l => l.kind === 'stop'));
    // The very same candles as 1h: passed or not, only the 4h breakout may become a trade.
    const h = viewFrame('1h', c, null, 0); for (const t of h.tests) { t.passed = true; t.why = ''; }
    const b = analyse(m, [h], 1000); assert.equal(b.verdict, 'WAIT'); assert.equal(b.plan, null); assert.equal(b.next, null); assert.match(b.reasons.join(' '), /bharose ke qabil nahi/);
    assert.match(backtestReport(a), /abhi PASS hai/); assert.match(backtestReport(b), /pass nahi/);
  }
  assert.equal(found, 1);
});

const AXIS = [100, 110, 120, 130].map((p, i) => ({ price: p, y: 800 - i * 200 }));
test('lines go to the right height on the user\'s chart, or nowhere', () => {
  assert.equal(Math.round(fitAxis(AXIS)!(115)), 500);
  const log = [100, 1000, 10_000].map((p, i) => ({ price: p, y: 800 - i * 300 })); assert.equal(Math.round(fitAxis(log)!(1000)), 500);
  assert.equal(fitAxis(AXIS.slice(0, 2)), null, 'two labels are too few'); assert.equal(fitAxis([...AXIS, { price: 125, y: 700 }]), null, 'a misread label');
  assert.equal(fitAxis(AXIS.map(a => ({ ...a, y: 1000 - a.y }))), null, 'upside down');
  const r = readChart({ is_chart: true, symbol: 'BTCUSDT', timeframe: '4h', price: '112.0', axis: AXIS.map(a => ({ price: String(a.price), y: a.y })), top: 100, bottom: 850, left: 0, right: 850 })!;
  const p = place(r, [{ price: 105, label: 'Support', kind: 'support' }, { price: 200, label: 'TP', kind: 'target' }], 1)!;
  assert.equal(p.lines.length, 1); assert.equal(Math.round(p.lines[0].y), 680); assert.equal(p.outside[0].price, 201);
  assert.equal(readChart({ is_chart: false, axis: AXIS }), null);
});

function phone(over: Partial<TradePhone> = {}): TradePhone & { drawn: string[]; panels: number; asked: number } {
  const now = Date.now(), x: any = { drawn: [], panels: 0, asked: 0, hasKey: () => false, load: () => null, save: () => {}, clearLines: () => {}, showPanel: () => { x.panels++; }, drawLines: (j: string) => { x.drawn.push(j); return true; },
    readChart: async () => ({ ok: false, message: 'no' }), candles: async (_: unknown, tf: keyof typeof TF_MS) => { x.asked++; return { ok: true, rows: walk(600, 0.0001, 5, TF_MS[tf], now - now % TF_MS[tf] + TF_MS[tf]).map(c => [c.t, c.o, c.h, c.l, c.c, c.v]) }; }, ...over };
  return x;
}
test('trade desk: analysis, the one-minute memory, backtest and problems in plain words', async () => {
  const p = phone(), d = new TradeDesk(p), r = await d.handle({ action: 'trade', symbol: 'BTC' });
  assert.equal(r.status, 'done'); assert.match(r.report, /^BTC\/USD/); assert.ok(['BUY', 'SELL', 'WAIT'].includes(r.verdict)); assert.match(r.message, /never your own/);
  assert.equal(p.asked, 5); await d.handle({ trade_command: 'chart' }); assert.equal(p.asked, 5); assert.equal(p.panels, 1);
  assert.match((await d.handle({ trade_command: 'backtest', timeframe: '1h' })).report, /1h Breakout/);
  assert.equal((await d.handle({ symbol: 'GBPUSD' })).status, 'needs_key');
  assert.equal((await d.handle({ trade_command: 'risk', risk_percent: 50 })).status, 'invalid'); assert.equal(d.risk.riskPct, 1);
  assert.equal((await d.handle({ trade_command: 'risk', capital: 500 })).status, 'saved');
  const off = await new TradeDesk(phone({ candles: async () => ({ ok: false, message: 'Internet nahi' }) })).handle({ symbol: 'btc' }); assert.equal(off.status, 'unavailable'); assert.equal(off.message, 'Internet nahi');
});
test('drawing on the chart app: right market only, and FRIDAY\'s own chart when no other app is in front', async () => {
  const p = phone(), d = new TradeDesk(p), at = (await d.analyse('BTC')).price;
  const axis = [-0.1, -0.05, 0, 0.05, 0.1].map((k, i) => ({ price: at * (1 + k), y: 900 - i * 200 }));
  const reading = { is_chart: true, symbol: 'BTCUSDT', timeframe: '1h', price: at * 1.001, axis, top: 50, bottom: 950, left: 0, right: 850 };
  p.readChart = async () => ({ ok: true, reading });
  assert.equal((await d.handle({ trade_command: 'draw' })).status, 'done'); assert.ok(JSON.parse(p.drawn[0]).lines.length > 0);
  p.readChart = async () => ({ ok: true, reading: { ...reading, price: at * 1.05 } });
  assert.equal((await d.handle({ trade_command: 'draw' })).status, 'failed'); assert.equal(p.drawn.length, 1);
  p.readChart = async () => ({ ok: false, own: true }); assert.equal((await d.handle({ trade_command: 'draw' })).status, 'done'); assert.equal(p.panels, 1);
});
test('typed trading requests', () => {
  assert.equal(agentFor('trade'), 'finance');
  const is = (t: string, v: object) => assert.deepEqual(parseMobileAction(t), { action: 'trade', ...v }, t);
  is('BTC ka analysis', { symbol: 'BTC' }); is('gold mein trade loon ya nahi?', { symbol: 'gold' }); is('market kaisi chal rahi hai', {});
  is('gold backtest 4h', { trade_command: 'backtest', symbol: 'gold', timeframe: '4h' }); is('chart par draw karo', { trade_command: 'draw' }); is('BTC chart', { trade_command: 'chart', symbol: 'BTC' });
  is('EUR/USD analysis 1 hour', { symbol: 'EUR/USD', timeframe: '1h' }); is('trading capital 1,500 dollar', { trade_command: 'risk', capital: 1500 }); is('risk 2%', { trade_command: 'risk', risk_percent: 2 }); is('chart se lines hatao', { trade_command: 'hide' });
  for (const t of ['company ka analysis karo', 'mere business ka analysis', 'is document ka analysis karo', 'make a chart of my sales', 'Ali ko call karo']) assert.notEqual((parseMobileAction(t) as any)?.action, 'trade', t);
});
