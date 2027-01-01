/** What is inside a work tab: a website, a countdown, a chart, FRIDAY's answer or a task she is doing on the PC. */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { TERMINAL_TASK_STATES, type TaskView } from '../lib/appApi';
import { analyse, linesFor, viewFrame, type Analysis, type FrameView, type Plan } from '../mobile/trading/analysis';
import { drawChart } from '../mobile/trading/chart';
import { price, resolveMarket, TIMEFRAMES, type Market, type Timeframe } from '../mobile/trading/market';
import type { FileMove } from '../../link/phoneFiles';
import type { MissionView } from '../../mission/types';
import { needWords } from '../../mission/notes';
import { busyMission, candles } from './useHub';

export const isDesktop = () => !!(window as unknown as { myraa?: { isDesktop?: boolean } }).myraa?.isDesktop;
export const Steps = ({ list }: { list: string[] }) => <div className="did" role="status">{list.map((t, i) => <span key={i + t}>{t}</span>)}</div>;

interface Webview extends HTMLElement { goBack(): void; goForward(): void; reload(): void; canGoBack(): boolean; canGoForward(): boolean; getURL(): string }
/** A website inside FRIDAY's own window. In a normal browser that is not possible, so there the page opens beside it. */
export function WebWork({ url, onTitle, onDone }: { url: string; onTitle(title: string): void; onDone(): void }) {
  const box = useRef<HTMLDivElement>(null), view = useRef<Webview | null>(null), calls = useRef({ onTitle, onDone }), [at, setAt] = useState(url), [nav, setNav] = useState({ back: false, next: false }), [problem, setProblem] = useState('');
  calls.current = { onTitle, onDone };
  useEffect(() => {
    if (!isDesktop() || !box.current) { calls.current.onDone(); return; }
    const w = document.createElement('webview') as Webview; let first = true;
    w.setAttribute('partition', 'persist:friday-tabs'); w.setAttribute('allowpopups', ''); w.setAttribute('src', url);
    const moved = () => { try { setAt(w.getURL()); setNav({ back: w.canGoBack(), next: w.canGoForward() }); } catch { /* not ready yet */ } };
    w.addEventListener('did-navigate', () => { setProblem(''); moved(); }); w.addEventListener('did-navigate-in-page', moved);
    w.addEventListener('page-title-updated', e => calls.current.onTitle(String((e as unknown as { title: string }).title || '')));
    w.addEventListener('did-stop-loading', () => { moved(); if (first) { first = false; calls.current.onDone(); } });
    w.addEventListener('did-fail-load', e => { const x = e as unknown as { errorCode: number; isMainFrame: boolean }; if (x.isMainFrame && x.errorCode !== -3) setProblem('This page did not open. Check the internet, then press Reload.'); });
    box.current.append(w); view.current = w;
    return () => { w.remove(); view.current = null; };
  }, [url]);
  const host = (() => { try { return new URL(at).host.replace(/^www\./, ''); } catch { return at; } })();
  if (!isDesktop()) return <div className="paper">This page opens inside Friday only in the Windows app.<div className="row"><a className="btn main" href={url} target="_blank" rel="noreferrer">Open {host}</a></div></div>;
  return <><div className="bar-row">
    <button type="button" className="btn" disabled={!nav.back} onClick={() => view.current?.goBack()}>Back</button>
    <button type="button" className="btn" disabled={!nav.next} onClick={() => view.current?.goForward()}>Forward</button>
    <button type="button" className="btn" onClick={() => { setProblem(''); view.current?.reload(); }}>Reload</button>
    <span className="soft where">{host}</span>
    <button type="button" className="btn" onClick={() => window.open(at, '_blank')}>Open in my browser</button>
  </div>{problem && <p role="alert" className="alert">{problem}</p>}<div className="web-box" ref={box} /></>;
}

const mb = (n: number) => n < 1_000_000 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1_000_000).toFixed(1)} MB`;
export function FileWork({ move, onShow }: { move: FileMove; onShow(): void }) {
  const part = move.size ? Math.min(100, Math.round(100 * move.moved / move.size)) : move.state === 'done' ? 100 : 0, here = move.way === 'to-pc';
  return <><p className="huge">{move.state === 'failed' ? 'Stopped' : move.state === 'done' ? 'Done' : `${part}%`}</p><div className="meter wide" role="progressbar" aria-valuenow={part} aria-label={move.name}><i style={{ width: `${part}%` }} /></div>
    <div className="line"><span>{here ? 'From your phone' : 'To your phone'}</span><b>{move.size ? mb(move.size) : mb(move.moved)}</b></div>
    <p className={move.state === 'failed' ? 'alert' : 'soft'} role="status">{move.message || (move.state === 'waiting' ? 'Waiting for your phone to take it' : 'On its way')}</p>
    {here && move.state === 'done' && <div className="row"><button type="button" className="btn main" onClick={onShow}>Show in folder</button></div>}</>;
}

export function TimerWork({ dueAt, minutes, now }: { dueAt: number; minutes: number; now: number }) {
  const left = Math.max(0, Math.ceil((dueAt - now) / 1000)), h = Math.floor(left / 3600), two = (n: number) => String(n).padStart(2, '0');
  return <><p className="huge" role="timer">{h ? `${h}:${two(Math.floor(left / 60) % 60)}` : Math.floor(left / 60)}:{two(left % 60)}</p>
    <div className="meter wide"><i style={{ width: `${Math.min(100, 100 * (1 - left / (minutes * 60)))}%` }} /></div><p className="soft">{left ? `Rings at ${new Date(dueAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : 'Time is up'}</p></>;
}

/** The analysis module explains itself in Roman Urdu for the phone; this screen is in English, so the words are made here. */
export const marketOf = (words: string): { market?: Market; problem?: string } => {
  const r = resolveMarket(words, false); if (r.market) return { market: r.market };
  return { problem: r.needsKey ? 'This market needs a price key, which works on your phone only for now. Try Bitcoin, gold, EUR/USD or another coin.' : 'I do not know this market. Try Bitcoin, gold or EUR/USD.' };
};
const TREND = { up: 'up', down: 'down', range: 'no clear direction' } as const, r2 = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
export const advice = (a: Analysis): string => a.verdict === 'BUY' ? 'Buy' : a.verdict === 'SELL' ? 'Sell' : 'Wait, no trade now';
const planRows = (p: Plan): [string, string][] => [['Entry', price(p.entry)], ['Stop loss', price(p.stop)], ['Target', price(p.target)], ['Test on old prices', `${p.test.all.trades} trades, ${Math.round(p.test.all.winRate * 100)}% won, average ${r2(p.test.all.avgR)} times the risk`]];
export function chartRows(a: Analysis): [string, string][] {
  return [['Price', Number.isFinite(a.price) ? price(a.price) : 'Not known'], ['Advice', advice(a)], ['Trend', a.frames.map(f => `${f.tf} ${TREND[f.trend]}`).join(', ')],
    ...(a.plan ? planRows(a.plan) : a.next ? [['Waiting for', `A ${a.next.tf} candle that closes ${a.next.side === 'buy' ? 'above' : 'below'} ${price(a.next.entry)}`] as [string, string], ...planRows(a.next).slice(1)] : [])];
}
const pause = () => new Promise(r => setTimeout(r, 30));
export function ChartWork({ market: words, onSay, onStep, onDone }: { market: string; onSay(text: string): void; onStep(text: string): void; onDone(ok: boolean): void }) {
  const canvas = useRef<HTMLCanvasElement>(null), [tf, setTf] = useState<Timeframe>('1h'), [a, setA] = useState<Analysis | null>(null), [problem, setProblem] = useState(''), [count, setCount] = useState(110), [round, setRound] = useState(0), calls = useRef({ onSay, onStep, onDone });
  calls.current = { onSay, onStep, onDone };
  useEffect(() => {
    let on = true;
    void (async () => {
      try {
        const found = marketOf(words); if (!found.market) throw new Error(found.problem);
        const m = found.market, frames: FrameView[] = []; setProblem('');
        const got = await Promise.all(TIMEFRAMES.map(t => candles(m.code, t, 5000))); if (!on) return;
        if (!round) calls.current.onStep('Live prices loaded');
        for (let i = 0; i < TIMEFRAMES.length; i++) { frames.push(viewFrame(TIMEFRAMES[i], got[i].closed, got[i].forming, m.cost)); await pause(); if (!on) return; }
        const out = analyse(m, frames); setA(out);
        if (!round) { calls.current.onStep('Trend checked'); calls.current.onStep('Setups tested on old prices'); calls.current.onSay(out.plan ? `${advice(out)}. Stop loss ${price(out.plan.stop)}, target ${price(out.plan.target)}.` : 'Wait. No tested setup is ready right now.'); calls.current.onDone(true); }
      } catch (e) { if (on) { setProblem(e instanceof Error ? e.message : String(e)); if (!round) calls.current.onDone(false); } }
    })();
    const t = setTimeout(() => setRound(n => n + 1), 60_000); return () => { on = false; clearTimeout(t); };
  }, [words, round]);
  const frame = a?.frames.find(f => f.tf === tf);
  useEffect(() => {
    const el = canvas.current; if (!el || !a || !frame) return;
    const draw = () => drawChart(el, frame.forming ? [...frame.candles, frame.forming] : frame.candles, frame.prepared.ema50, frame.prepared.ema200, linesFor(a, tf).map(l => ({ ...l, label: l.label.replace('(intezar)', '(waiting)') })), tf, { count, back: 0 });
    draw(); const o = new ResizeObserver(draw); o.observe(el); return () => o.disconnect();
  }, [a, frame, tf, count]);
  return <>{problem && <p role="alert" className="alert">{problem}</p>}
    {a && <><div className="bar-row">{TIMEFRAMES.map(t => <button type="button" key={t} className={t === tf ? 'btn main' : 'btn'} aria-pressed={t === tf} onClick={() => setTf(t)}>{t}</button>)}<span className="where" /><button type="button" className="btn" onClick={() => setCount(c => Math.max(40, c - 30))}>Zoom in</button><button type="button" className="btn" onClick={() => setCount(c => Math.min(300, c + 30))}>Zoom out</button></div>
      <canvas ref={canvas} className="chart" role="img" aria-label={`${a.market.label} ${tf} chart`} />
      {chartRows(a).map(([k, v]) => <div className="line" key={k}><span>{k}</span><b>{v}</b></div>)}
      <p className="soft">{a.market.code === 'PAXGUSDT' ? 'This is the price of PAXG, a gold token, so your broker can show a slightly different price. ' : a.market.code === 'EURUSDT' ? 'This is Binance EUR/USDT, so your broker can show a slightly different price. ' : ''}Old results do not promise profit. You decide.</p></>}</>;
}

const MISSION: Record<MissionView['state'], string> = { CREATED: 'Waiting to start', ANALYZING: 'Looking at the job', PLANNING: 'Making a plan', DISCOVERING_CAPABILITIES: 'Finding the right tools', BUILDING_CAPABILITY: 'Making a new skill', WAITING_APPROVAL: 'Needs your yes', RUNNING: 'Agents are working', VERIFYING: 'Checking the result', RECOVERING: 'Repairing', COMPLETED: 'Finished and checked', FAILED: 'Not finished', CANCELLED: 'Stopped' };
const WHO = { research: 'Research', planning: 'Planning', coding: 'Coding', testing: 'Testing', security: 'Security', recovery: 'Recovery', discovery: 'Tool discovery', builder: 'Capability builder', execution: 'Execution', verification: 'Verification', delivery: 'Delivery' } as const;
const PART = { pending: 'Waiting', running: 'Working', done: 'Done', failed: 'Failed', skipped: 'Skipped', cancelled: 'Stopped' } as const, MARK = { pass: 'Passed', fail: 'Problem', warn: 'Have a look', not_checked: 'Not checked' } as const;
export function MissionWork({ mission: m, phone, onAct, onOpen }: { mission: MissionView; phone: boolean; onAct(action: 'cancel' | 'continue' | 'deliver'): void; onOpen(file: string): void }) {
  const busy = busyMission(m), page = m.files.find(f => /(^|\/)index\.html?$/i.test(f)) ?? m.files.find(f => /\.(html?|md|txt)$/i.test(f)), now = m.log[m.log.length - 1];
  const odd = m.checks.filter(c => c.status !== 'pass'), good = m.checks.length - odd.length;
  return <><div className="line"><span>{MISSION[m.state]}</span><b>{m.progress}%</b></div><div className="meter wide" role="progressbar" aria-valuenow={m.progress} aria-label="Mission progress"><i style={{ width: `${m.progress}%` }} /></div>
    <p className="soft" role="status">{busy ? now?.text : ''}</p>
    {!busy && <p className={m.state === 'FAILED' ? 'alert' : undefined}>{m.report}</p>}
    {m.tasks.map(t => <div className="line" key={t.id}><span className={`tick ${t.state === 'done' ? 'full' : t.state === 'running' ? 'half' : ''}`} /><span>{t.title}<small className="soft"> {WHO[t.agent]}{t.attempts > 1 ? `, try ${t.attempts}` : ''}</small></span><b>{PART[t.state]}</b></div>)}
    {m.checks.length > 0 && <p className="soft">{good} {good === 1 ? 'check' : 'checks'} passed{odd.length ? `, ${odd.length} to look at` : ''}</p>}
    {odd.slice(0, 8).map((c, i) => <div className="line" key={i}><span>{c.target}: {c.detail}</span><b>{MARK[c.status]}</b></div>)}
    {m.needs.length > 0 && <><h3>What it needed</h3>{m.needs.map(n => <div className="line" key={n.id}><span>{n.what}{n.state === 'missing' && <small className="soft"> {n.limitation}{n.alternative ? ` Instead: ${n.alternative}` : ''}</small>}</span><b>{needWords(n)}</b></div>)}</>}
    {m.deliverables.length > 0 && <><h3>Results</h3>{m.deliverables.slice(0, 12).map(d => <div className="line" key={d.path}><span>{d.path}</span><b>{mb(d.size)}</b></div>)}</>}
    {(m.agents.length > 0 || m.recoveries.length > 0 || m.approvals.length > 0) && <details><summary>How it was done</summary>
      {m.agents.map(a => <div className="line" key={a.id}><span>{WHO[a.id]} agent</span><b>{a.calls} {a.calls === 1 ? 'call' : 'calls'}{a.failures ? `, ${a.failures} failed` : ''}</b></div>)}
      {m.tools.map(t => <div className="line" key={t.name}><span>Tool: {t.name.replace(/_/g, ' ')}</span><b>{t.uses} {t.uses === 1 ? 'time' : 'times'}{t.failures ? `, ${t.failures} failed` : ''}</b></div>)}
      {m.approvals.map((a, i) => <div className="line" key={i}><span>{a.what}</span><b>{a.approved ? 'You said yes' : 'You said no'}</b></div>)}
      {m.recoveries.map((r, i) => <div className="line" key={i}><span>{r.task}: {r.cause}<small className="soft"> {r.action}</small></span><b>{r.worked === undefined ? 'Trying' : r.worked ? 'Worked' : 'Did not help'}</b></div>)}
    </details>}
    <div className="row">{!busy && page && <button type="button" className="btn main" onClick={() => onOpen(page)}>Open the result</button>}{m.files.length > 0 && <button type="button" className="btn" onClick={() => onOpen('')}>Show in folder</button>}{phone && m.state === 'COMPLETED' && m.deliverables.length > 0 && <button type="button" className="btn" onClick={() => onAct('deliver')}>Send to my phone</button>}{busy && <button type="button" className="btn" onClick={() => onAct('cancel')}>Stop the mission</button>}{m.canContinue && <button type="button" className="btn main" onClick={() => onAct('continue')}>Continue</button>}</div></>;
}

export const BUSY_TASK = (t?: TaskView) => !!t && !TERMINAL_TASK_STATES.has(t.state);
const LABEL: Partial<Record<TaskView['state'], string>> = { queued: 'Starting', planning: 'Making a plan', running: 'Working', paused: 'Paused', waiting_user: 'Needs your answer', waiting_confirmation: 'Needs your yes', user_takeover: 'You have control', recovering: 'Trying another way', completed: 'Done', failed: 'Did not work', cancelled: 'Stopped', interrupted: 'Interrupted' };
const words = (v: unknown): string => { if (v === null || v === undefined) return ''; if (typeof v !== 'object') return String(v); const o = v as Record<string, unknown>; const s = o.summary ?? o.text ?? o.message; return typeof s === 'string' ? s : ''; };
export const taskEnd = (t: TaskView) => words(t.result) || words(t.error) || LABEL[t.state] || '';
export function TaskWork({ task, onAct }: { task: TaskView; onAct(action: 'stop' | 'pause' | 'resume' | 'answer', text?: string): void }) {
  const steps = useMemo(() => task.plan?.steps?.length ? task.plan.steps : [], [task.plan]), actions = task.actions.slice(-6), busy = BUSY_TASK(task);
  const answer = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = e.currentTarget.elements.namedItem('t') as HTMLInputElement; if (f.value.trim()) onAct('answer', f.value.trim()); f.value = ''; };
  return <><div className="line"><span>{LABEL[task.state] || task.state}</span><b>{busy ? words(task.currentStatus) : ''}</b></div>
    {steps.map((s, i) => <div className="line" key={i}><span className={`tick ${s.status === 'done' ? 'full' : s.status === 'active' ? 'half' : ''}`} /><span>{s.text}</span></div>)}
    {actions.length > 0 && <div className="did">{actions.map(x => <span key={x.id}>{x.summary}{x.status === 'failed' ? ' (did not work)' : ''}</span>)}</div>}
    {!busy && <p className="paper">{taskEnd(task)}</p>}
    {task.pendingQuestion && <><p className="paper">{task.pendingQuestion.text}</p>{task.pendingQuestion.options?.length ? <div className="row">{task.pendingQuestion.options.map(o => <button type="button" className="btn" key={o} onClick={() => onAct('answer', o)}>{o}</button>)}</div> : null}
      <form className="field" onSubmit={answer}><input name="t" aria-label="Your answer" placeholder="Your answer" autoComplete="off" /><button className="btn main">Answer</button></form></>}
    {busy && <div className="row">{task.state === 'paused' ? <button type="button" className="btn" onClick={() => onAct('resume')}>Go on</button> : <button type="button" className="btn" onClick={() => onAct('pause')}>Pause</button>}<button type="button" className="btn" onClick={() => onAct('stop')}>Stop</button></div>}</>;
}
