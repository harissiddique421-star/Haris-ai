/**
 * The golden home of FRIDAY on the PC: particles join when she wakes up, living fibres lead from her core to six
 * dashboards, and every piece of work opens as its own tab on this same screen, with a soft sound.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react';
import '@fontsource/saira-semi-condensed/latin-300.css';
import '@fontsource/saira-semi-condensed/latin-400.css';
import '@fontsource/saira-semi-condensed/latin-500.css';
import '@fontsource/saira-semi-condensed/latin-600.css';
import './golden.css';
import type { DayItem } from '../../link/dayStore';
import { api, type TaskView } from '../lib/appApi';
import type { LiveState } from '../lib/audio';
import type { MissionView } from '../../mission/types';
import { price } from '../mobile/trading/market';
import { NeuronWeb, WakeCore } from './canvas';
import { cap, readOrder, VIEWS, voiceTab, type NewTab, type PhoneKind } from './commands';
import { tone, type Tone } from './tone';
import { busyMission, candles, dayOf, send, thisWeek, todayPlan, useHub } from './useHub';
import { ArsenalWork } from './Arsenal';
import { EchoWork } from './Echo';
import { BUSY_TASK, ChartWork, marketOf, Steps, TaskWork, taskEnd, FileWork, MissionWork, TimerWork, WebWork } from './Work';

type Tab = { id: number; kind: NewTab['kind'] | 'task' | 'file' | 'mission' | 'echo' | 'arsenal'; want?: string; fileId?: string; missionId?: string; title: string; steps: string[]; busy: boolean; url?: string; minutes?: number; market?: string; text?: string; taskId?: string; dueAt?: number; utility?: string; failed?: boolean };
const TITLES = ["Today's plan", 'Your phone', 'Memory', 'This week', 'This computer', 'Trading'], MAX_TABS = 8;
const ICONS = ['M4 5h16v16H4zM4 10h16M8 3v4M16 3v4', 'M7 2.5h10v19H7zM10.5 18.5h3', 'M12 6.5C10 5 6.5 4.5 3 5v13.5c3.5-.5 7 0 9 1.5 2-1.5 5.5-2 9-1.5V5c-3.5-.5-7 0-9 1.5z', 'M5 21V4h13l-3 4.5 3 4.5H5', 'M3 4h18v12H3zM8 20h8M12 16v4', 'M4 20v-6h3v6zM10.5 20v-10h3v10zM17 20V5h3v15z'];
const PLACES = ICONS.map((_, i) => { const r = (-90 + i * 60) * Math.PI / 180; return { left: `${50 + 42 * Math.cos(r)}%`, top: `${50 + 42 * Math.sin(r)}%` }; });
const QUIET = 'friday.golden.quiet';
const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const take = (e: FormEvent<HTMLFormElement>, name = 't') => { e.preventDefault(); const f = e.currentTarget.elements.namedItem(name) as HTMLInputElement, v = f.value.trim(); f.value = ''; return v; };
const clockText = (t: string) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const Meter = ({ v }: { v: number }) => <span className="meter"><i style={{ width: `${Math.max(0, Math.min(100, v))}%` }} /></span>;
const message = (e: unknown) => e instanceof Error ? e.message : String(e);

export interface GoldenHomeProps {
  voice: LiveState; heard: string; said: string; error: string | null; tasks: Record<string, TaskView>; memories: number;
  onTalk(): void; onClearError(): void; onSettings(): void; onMemories(): void; onClassic(): void; onHistory(): void;
}

export function GoldenHome(p: GoldenHomeProps) {
  const [awake, setAwake] = useState(false), [step, setStep] = useState(0), [view, setView] = useState(-1), [tabs, setTabs] = useState<Tab[]>([]), [active, setActive] = useState(0);
  const [say, setSay] = useState(''), [quiet, setQuiet] = useState(() => localStorage.getItem(QUIET) === '1'), [now, setNow] = useState(Date.now()), [torch, setTorch] = useState(false), [battery, setBattery] = useState<number | null>(null), [gold, setGold] = useState<{ path: string; price: string } | null>(null);
  const { data, refresh } = useHub(true), core = useRef<WakeCore | null>(null), small = useRef<WakeCore | null>(null), web = useRef<NeuronWeb | null>(null), calm = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), nextId = useRef(1), since = useRef(Date.now()), rung = useRef(new Set<number>()), aborts = useRef(new Map<number, AbortController>()), chats = useRef<Promise<unknown>>(Promise.resolve()), seen = useRef(new Set<string>());
  const live = useRef({ tabs, active, quiet, awake, view, tasks: p.tasks }); live.current = { tabs, active, quiet, awake, view, tasks: p.tasks };
  const items = data?.items ?? [], phone = data?.phone, pc = data?.pc, today = dayOf(new Date(now));
  const plan = useMemo(() => todayPlan(items, new Date(now)), [items, today]), left = plan.filter(i => !i.done), notes = items.filter(i => i.kind === 'note').slice().reverse(), goals = items.filter(i => i.kind === 'goal'), week = thisWeek(new Date(now));

  const sound = useCallback((k: Tone) => { if (!live.current.quiet) tone(k); }, []);
  const speak = useCallback((text: string) => {
    setSay(text); clearTimeout(calm.current); for (const c of [core.current, small.current]) if (c) c.target = 1;
    calm.current = setTimeout(() => { for (const c of [core.current, small.current]) if (c) c.target = 0.15; }, 2200);
  }, []);

  // ---- canvases
  const bigCanvas = useCallback((el: HTMLCanvasElement | null) => {
    core.current?.stop(); core.current = null; const box = el?.parentElement?.querySelector<HTMLElement>('.hub .core'); if (!el || !box) return;
    core.current = new WakeCore(el, box, live.current.awake); core.current.start();
  }, []);
  const webCanvas = useCallback((el: HTMLCanvasElement | null) => { web.current?.stop(); web.current = null; if (el) { web.current = new NeuronWeb(el); web.current.start(); } }, []);
  const smallCanvas = useCallback((el: HTMLCanvasElement | null) => { small.current?.stop(); small.current = null; if (el?.parentElement) { small.current = new WakeCore(el, el.parentElement, true); small.current.start(); } }, []);

  // ---- waking up and sleeping
  const ready = useRef({ data, phone, left }); ready.current = { data, phone, left };
  const wake = useCallback(() => {
    if (live.current.awake || step) return;
    sound('wake'); core.current?.wake(); if (core.current) core.current.target = 1; setStep(1);
    const t = setInterval(() => setStep(s => { if (s < 4) return s + 1; clearInterval(t); return s; }), 750);
  }, [step, sound]);
  useEffect(() => {
    if (step !== 4 || awake) return;
    const t = setTimeout(() => {
      const { left: l, phone: ph } = ready.current; setAwake(true); setStep(0); sound('open');
      speak(`${greet()}. ${l.length ? `You have ${l.length} ${l.length === 1 ? 'task' : 'tasks'} left today.` : 'Your plan is clear.'}${ph?.paired && ph.online ? ' Your phone is connected.' : ''} What shall we do?`);
    }, 700); return () => clearTimeout(t);
  }, [step, awake, sound, speak]);
  const sleep = useCallback(() => { sound('shut'); setAwake(false); setStep(0); setView(-1); setActive(0); if (core.current) { core.current.target = 0.15; core.current.sleep(); } }, [sound]);
  useEffect(() => { if (p.voice !== 'disconnected') wake(); }, [p.voice, wake]);
  useEffect(() => { for (const c of [core.current, small.current]) if (c) c.target = p.voice === 'speaking' ? 1 : p.voice === 'listening' ? 0.4 : 0.15; }, [p.voice, active, view]);
  useEffect(() => { if (p.said) setSay(p.said); }, [p.said]);

  // ---- tabs
  const patch = useCallback((id: number, f: (t: Tab) => Partial<Tab>) => setTabs(all => all.map(t => t.id === id ? { ...t, ...f(t) } : t)), []);
  const addStep = useCallback((id: number, text: string) => patch(id, t => t.steps.includes(text) ? {} : { steps: [...t.steps, text] }), [patch]);
  const finish = useCallback((id: number, ok = true) => { const t = live.current.tabs.find(x => x.id === id); if (t?.busy) sound('done'); patch(id, () => ({ busy: false, failed: !ok })); }, [patch, sound]);
  const openTab = useCallback((tab: NewTab | { kind: 'task'; title: string; taskId: string } | { kind: 'file'; title: string; fileId: string } | { kind: 'mission'; title: string; missionId: string } | { kind: 'echo'; title: string; want?: string } | { kind: 'arsenal'; title: string }): number => {
    const id = nextId.current++, base: Tab = { ...tab, id, steps: [], busy: true };
    // The oldest finished tab gives way; work that is still going keeps its tab.
    setTabs(all => { const drop = all.length >= MAX_TABS ? all.find(t => !t.busy || t.kind === 'web')?.id : undefined; return [...all.filter(t => t.id !== drop), base]; });
    setActive(id); if (live.current.awake) sound('open'); else wake();
    if (tab.kind === 'web') { addStep(id, 'Opening the page'); speak(`${tab.title} is opening here.`); }
    else if (tab.kind === 'paper') { addStep(id, 'Written'); patch(id, () => ({ busy: false })); speak(`${tab.title} is ready in its own tab.`); }
    else if (tab.kind === 'chart') speak(`Checking ${marketOf(tab.market).market?.label ?? tab.market} now.`);
    else if (tab.kind === 'file') { /* the effect that follows files speaks */ }
    else if (tab.kind === 'mission') speak('The agents are starting. Watch every step here.');
    else if (tab.kind === 'echo') speak(tab.want ? 'Echo is working on it. It is not learned yet.' : 'These are the skills Friday has.');
    else if (tab.kind === 'arsenal') { patch(id, () => ({ busy: false })); speak('Cyber Arsenal is open.'); }
    else if (tab.kind === 'task') speak('I opened a tab for this work, so you can watch every step.');
    else if (tab.kind === 'timer') {
      // A timer set by voice already runs; this tab only follows it.
      (tab.utility ? send<{ id: string; dueAt: number }[]>('/api/utilities').then(l => { const u = l.find(x => x.id === tab.utility); if (!u) throw new Error('This timer is over.'); return u; }) : send<{ id: string; dueAt: number }>('/api/utilities', { kind: 'timer', label: 'Timer', inSeconds: Math.round(tab.minutes * 60) }))
        .then(u => { const n = Math.round((u.dueAt - Date.now()) / 1000); patch(id, () => ({ dueAt: u.dueAt, utility: u.id, minutes: n / 60, steps: ['Timer started'] })); speak(`Your ${n < 60 ? `${n} second` : `${+(n / 60).toFixed(1)} minute`} timer is running.`); })
        .catch(e => { patch(id, () => ({ text: message(e) })); finish(id, false); });
    } else {
      speak('I am on it. The answer comes in this tab.'); addStep(id, 'Understood what you need');
      const c = new AbortController(); aborts.current.set(id, c);
      // FRIDAY answers one thing at a time; a second request waits for its turn in its own tab.
      const turn = chats.current.then(() => { c.signal.throwIfAborted(); return send<{ text: string; taskId?: string }>('/api/chat', { text: tab.text }, c.signal); }); chats.current = turn.catch(() => {});
      void turn
        .then(r => { if (r.taskId) { seen.current.add(r.taskId); patch(id, () => ({ kind: 'task', taskId: r.taskId, text: 'I started the work.' })); addStep(id, 'Started the work on this PC'); speak('I am working on it. You can watch every step here.'); } else { patch(id, () => ({ text: r.text })); addStep(id, 'Finished'); speak(r.text.length < 170 ? r.text : 'The answer is ready in this tab.'); finish(id); } })
        .catch(e => { if (c.signal.aborted) return; patch(id, () => ({ text: message(e) })); speak('That did not work. The reason is in this tab.'); finish(id, false); })
        .finally(() => aborts.current.delete(id));
    }
    return id;
  }, [addStep, finish, patch, sound, speak, wake]);
  const shut = useCallback((id: number) => {
    const t = live.current.tabs.find(x => x.id === id), rest = live.current.tabs.filter(x => x.id !== id); sound('shut'); aborts.current.get(id)?.abort();
    if (t?.kind === 'timer' && t.utility && t.busy) void send(`/api/utilities/${t.utility}`, undefined, undefined, 'DELETE').catch(() => {});
    if (t?.missionId && t.busy) { void send(`/api/missions/${t.missionId}/cancel`, {}).catch(() => {}); speak('I stopped that mission. Finished files are kept.'); }
    if (t?.taskId) { seen.current.add(t.taskId); const task = live.current.tasks[t.taskId]; if (BUSY_TASK(task)) { void api.taskAction(t.taskId, 'stop').catch(() => {}); speak('I stopped that work.'); } }
    setTabs(rest); if (live.current.active === id) setActive(rest[rest.length - 1]?.id ?? 0);
  }, [sound, speak]);
  useEffect(() => () => { for (const c of aborts.current.values()) c.abort(); clearTimeout(calm.current); }, []);
  // Work that was started by voice, from the phone or by FRIDAY herself gets a tab too.
  useEffect(() => {
    for (const t of Object.values(p.tasks)) {
      const mine = tabs.find(x => x.taskId === t.id);
      if (mine) { if (mine.busy && !BUSY_TASK(t)) { speak(taskEnd(t).slice(0, 170)); finish(mine.id, t.state === 'completed'); } continue; }
      if (!BUSY_TASK(t) || Date.parse(t.startedAt) < since.current - 2000 || tabs.some(x => x.kind === 'chat' && x.busy)) continue;
      if (seen.current.has(t.id)) continue; seen.current.add(t.id); openTab({ kind: 'task', title: cap(t.goal.length > 42 ? `${t.goal.slice(0, 40)}…` : t.goal), taskId: t.id });
    }
  }, [p.tasks, tabs, openTab, finish, speak]);
  useEffect(() => { const on = (e: Event) => { const d = (e as CustomEvent).detail || {}; if (d.kind === 'arsenal') { const old = live.current.tabs.find(x => x.kind === 'arsenal'); if (old) setActive(old.id); else openTab({ kind: 'arsenal', title: 'Cyber Arsenal' }); return; } if (d.kind === 'echo') { const old = live.current.tabs.find(x => x.kind === 'echo'); if (old) setActive(old.id); else openTab({ kind: 'echo', title: 'Echo' }); return; } const t = voiceTab(d); if (t) openTab(t); }; window.addEventListener('friday:tab', on); return () => window.removeEventListener('friday:tab', on); }, [openTab]);

  // A file that goes to the phone or comes from it, whoever started it.
  useEffect(() => {
    for (const f of phone?.files ?? []) {
      const mine = tabs.find(t => t.fileId === f.id), busy = f.state === 'waiting' || f.state === 'moving', end = f.way === 'to-pc' ? `${f.name} came from your phone.` : `${f.name} is on your phone.`;
      if (mine) { if (mine.busy && !busy) { speak(f.state === 'done' ? end : f.message); finish(mine.id, f.state === 'done'); } continue; }
      if (seen.current.has(f.id) || f.at < since.current) continue; seen.current.add(f.id);
      openTab({ kind: 'file', title: f.name.length > 42 ? `${f.name.slice(0, 40)}…` : f.name, fileId: f.id }); speak(f.way === 'to-pc' ? `${f.name} is coming from your phone.` : `Sending ${f.name} to your phone.`);
    }
  }, [phone?.files, tabs, openTab, finish, speak]);

  // A mission, whoever started it: typed here, by voice or from the phone.
  useEffect(() => {
    for (const m of data?.missions ?? []) {
      const mine = tabs.find(t => t.missionId === m.id), busy = busyMission(m);
      if (mine) { if (mine.busy && !busy) { speak(m.state === 'COMPLETED' ? 'The mission is finished and checked.' : m.state === 'CANCELLED' ? 'The mission stopped.' : 'The mission is not finished. The reason is in its tab.'); finish(mine.id, m.state === 'COMPLETED'); } else if (!mine.busy && busy) patch(mine.id, () => ({ busy: true, failed: false })); continue; }
      if (!busy || seen.current.has(m.id)) continue; seen.current.add(m.id); showMission(m);
    }
  }, [data?.missions, tabs, finish, patch, speak]); // eslint-disable-line react-hooks/exhaustive-deps
  const showMission = (m: MissionView) => { const t = live.current.tabs.find(x => x.missionId === m.id); if (t) { setActive(t.id); return; } const id = openTab({ kind: 'mission', title: cap(m.objective.length > 42 ? `${m.objective.slice(0, 40)}…` : m.objective), missionId: m.id }); if (!busyMission(m)) { patch(id, () => ({ busy: false, failed: m.state === 'FAILED' })); speak('Here is that mission.'); } };
  const startMission = async (objective: string) => {
    if (!objective) { show(4, 'What should the agents make? Write it under Missions.'); return; }
    try { await send('/api/missions', { objective }); await refresh(); } catch (e) { speak(message(e)); }
  };

  // ---- the clock, timers, this PC's battery and the small gold chart
  const fast = tabs.some(t => t.kind === 'timer' && t.busy) || !!phone?.code;
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), fast ? 250 : 15_000); return () => clearInterval(t); }, [fast]);
  useEffect(() => { for (const t of tabs) if (t.kind === 'timer' && t.busy && t.dueAt && now >= t.dueAt && !rung.current.has(t.id)) { rung.current.add(t.id); finish(t.id); addStep(t.id, 'Time is up'); speak('Time is up.'); for (const ms of [900, 1800]) setTimeout(() => sound('done'), ms); } }, [now, tabs, finish, addStep, speak, sound]);
  useEffect(() => { let b: any, on = true; const read = () => { if (on) setBattery(b && !(b.charging && b.level === 1 && b.dischargingTime === Infinity) ? Math.round(b.level * 100) : null); }; void (navigator as any).getBattery?.().then((x: any) => { b = x; read(); x.addEventListener('levelchange', read); }).catch(() => {}); return () => { on = false; b?.removeEventListener('levelchange', read); }; }, []);
  useEffect(() => {
    let on = true; const load = () => candles('PAXGUSDT', '1h', 72).then(r => {
      const c = [...r.closed, ...(r.forming ? [r.forming] : [])].map(x => x.c); if (!on || c.length < 2) return; const lo = Math.min(...c), hi = Math.max(...c);
      setGold({ path: 'M' + c.map((v, i) => `${(i / (c.length - 1) * 260).toFixed(1)} ${(54 - (v - lo) / (hi - lo || 1) * 48).toFixed(1)}`).join('L'), price: price(c[c.length - 1]) });
    }).catch(() => {}); void load(); const t = setInterval(load, 300_000); return () => { on = false; clearInterval(t); };
  }, []);

  // ---- what the owner asks for
  const show = useCallback((i: number, text?: string) => { sound(i < 0 ? 'shut' : 'open'); setActive(0); setView(i); speak(text ?? (i < 0 ? 'Here are all your dashboards.' : lines()[i])); }, [data, sound, speak]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = () => [
    left.length ? `You have ${left.length} ${left.length === 1 ? 'task' : 'tasks'} left today. Next is: ${left[0].text}.` : plan.length ? 'Everything on your plan is done. Well done.' : 'Nothing is planned for today. Add your first task.',
    !phone?.paired ? 'Connect your phone once. After that it finds this PC by itself.' : phone.online ? 'Your phone is connected. You can use it from here.' : 'Your phone is not answering. Open Friday on it and keep both on the same Wi-Fi.',
    'Tell me anything and I will keep it here and on your phone.', goals.length ? 'Press a goal to mark today.' : 'Add a goal and I will count your days.', 'Which app or file should I open?', 'Choose a market and I will check the chart for you.'];
  const save = async (body: Partial<DayItem>, done?: string) => { try { await send('/api/day', body); await refresh(); if (done) speak(done); } catch (e) { speak(message(e)); } };
  const onPhone = async (kind: PhoneKind | 'stop_ring' | 'copy', text = '', on = true) => {
    if (!phone?.paired) { show(1); return; }
    speak({ ring: 'Ringing your phone now.', stop_ring: 'Stopping the ringing.', call: `Your phone is calling ${text}.`, open_app: `Opening ${text} on your phone.`, play_youtube: `Playing ${text} on your phone.`, torch: on ? 'Turning on the torch.' : 'Turning off the torch.', copy: 'Sending it to your phone.' }[kind]);
    try { const r = await send<{ ok: boolean; message: string }>('/api/phone/command', { kind, text, on }); if (r.ok && kind === 'torch') setTorch(on); speak(r.ok ? r.message || 'Done on your phone.' : r.message); } catch (e) { speak(message(e)); }
  };
  const sendFiles = async (body: { text?: string; paths?: string[] }) => {
    if (!phone?.paired) { setActive(0); show(1); return; }
    speak(body.paths || body.text ? 'Sending it to your phone.' : 'Looking for the file you marked.'); setTimeout(() => void refresh(), 400);
    try { const r = await send<{ ok: boolean; message: string }>('/api/phone/file', body); speak(r.message); } catch (e) { speak(message(e)); } void refresh();
  };
  const dropped = (list: FileList | null) => {
    const at = (window as unknown as { myraa?: { filePath?(f: File): string } }).myraa?.filePath, paths = [...list ?? []].map(f => at?.(f) || '').filter(Boolean);
    if (paths.length) void sendFiles({ paths }); else if (list?.length) speak('Files can be sent only from the Windows app.');
  };
  const run = (text: string) => {
    const o = readOrder(text); if (!o) return;
    if (o.do === 'show') show(o.view); else if (o.do === 'sleep') sleep(); else if (o.do === 'tab') openTab(o.tab);
    else if (o.do === 'mission') void startMission(o.text);
    else if (o.do === 'echo') showEcho(o.text);
    else if (o.do === 'arsenal') { showArsenal(); if (o.scan) void send<{ name: string }>('/api/arsenal/say', { target: o.scan, profile: o.profile }).then(s => speak(`${s.name} started. Nothing is found yet.`), e => speak(message(e))); }
    else if (o.do === 'file') void sendFiles({ text: o.text });
    else if (o.do === 'phone') { setActive(0); setView(1); void onPhone(o.kind, o.text, o.on); }
    else { setActive(0); setView(o.kind === 'note' ? 2 : 0); sound('open'); void save({ kind: o.kind, text: o.text, ...(o.kind === 'plan' ? { day: today, time: o.time } : {}) }, o.kind === 'note' ? 'I will remember that.' : `Added to today: ${o.text}.`); }
  };
  const showArsenal = () => window.dispatchEvent(new CustomEvent('friday:tab', { detail: { kind: 'arsenal' } }));
  const showEcho = (want = '') => { const t = tabs.find(x => x.kind === 'echo'); if (!t) openTab({ kind: 'echo', title: 'Echo', ...(want ? { want } : {}) }); else { setActive(t.id); sound('open'); if (want) { patch(t.id, () => ({ want })); speak('Echo is working on it. It is not learned yet.'); } } };
  const ask = (e: FormEvent<HTMLFormElement>) => run(take(e));
  const act = (t: TaskView, a: 'stop' | 'pause' | 'resume' | 'answer', text?: string) => void api.taskAction(t.id, a, text).catch(e => speak(message(e)));
  const pair = (path: string, text: string) => void send(path, {}).then(() => refresh()).then(() => speak(text), e => speak(message(e)));

  // ---- pieces of the screen
  const talking = p.voice !== 'disconnected', status = p.heard && talking ? `“${p.heard}”` : say;
  const talkButton = <button type="button" className={talking ? 'btn main' : 'btn'} aria-pressed={talking} disabled={p.voice === 'connecting'} onClick={p.onTalk}>{p.voice === 'connecting' ? 'Connecting' : talking ? 'Stop talking' : 'Talk'}</button>;
  const form = (hint: string) => <form className="field" onSubmit={ask}><input name="t" aria-label="Tell Friday what to do" placeholder={hint} autoComplete="off" /><button className="btn main">Send</button>{talkButton}</form>;
  const done = plan.length - left.length, count = (g: DayItem) => week.filter(d => g.days.includes(d)).length;
  const ringing = (part: number) => <svg viewBox="0 0 64 64" width="72" height="72" aria-hidden="true"><circle cx="32" cy="32" r="27" fill="none" stroke="#4a2a0a" strokeWidth="6" /><circle cx="32" cy="32" r="27" fill="none" stroke="#ffb85a" strokeWidth="6" strokeDasharray={`${(169.6 * part).toFixed(1)} 170`} transform="rotate(-90 32 32)" /></svg>;
  const Row = (a: string, b = '', m?: number) => <div className="mini" key={a + b}><span>{a}</span>{m !== undefined && <Meter v={m} />}<b>{b}</b></div>;
  const cards: ReactNode[] = [
    <div className="ringed">{ringing(plan.length ? done / plan.length : 0)}<span><b>{plan.length ? `${done} of ${plan.length} done` : 'Nothing planned'}</b><span className="soft">{left.length ? `Next: ${left[0].text} ${clockText(left[0].time)}` : plan.length ? 'All done today' : 'Press to add a task'}</span></span></div>,
    phone?.paired ? <>{Row(phone.name || 'Phone', phone.online ? 'Connected' : 'Not answering')}{phone.battery !== null && Row(phone.charging ? 'Charging' : 'Battery', `${phone.battery}%`, phone.battery)}</> : <>{Row('No phone connected')}<span className="soft">Press to connect it</span></>,
    <>{Row(notes[0]?.text || 'Nothing saved yet')}{Row('Notes saved', String(notes.length))}{Row('Friday remembers', String(p.memories))}</>,
    goals.length ? goals.slice(0, 3).map(g => Row(g.text, `${count(g)} of 7`, count(g) / 7 * 100)) : <>{Row('No goals yet')}<span className="soft">Press to add one</span></>,
    pc ? <>{Row('Processor', `${pc.cpu}%`, pc.cpu)}{Row('Memory', `${pc.memory}%`, pc.memory)}{battery !== null && Row('Battery', `${battery}%`, battery)}</> : Row('Starting'),
    gold ? <><svg viewBox="0 0 260 60" width="100%" height="58" preserveAspectRatio="none" aria-hidden="true"><path d={gold.path} fill="none" stroke="#ffb85a" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>{Row('Gold', gold.price)}</> : <>{Row('Gold')}<span className="soft">Prices are not here yet</span></>];
  const side = (ids: number[], from: number) => <div className="side">{ids.map((i, k) => <button type="button" className="card" key={i} data-to={i} style={{ animationDelay: `${(0.75 + (from + k) * 0.22).toFixed(2)}s` }} onClick={() => show(i)} onMouseEnter={() => { if (web.current) web.current.hot = i; }} onMouseLeave={() => { if (web.current) web.current.hot = -1; }}><h3>{TITLES[i]}</h3>{cards[i]}</button>)}</div>;
  const nodes = VIEWS.map((n, i) => <button type="button" className={i === view ? 'node on' : 'node'} key={n} data-node={i} aria-pressed={i === view} style={PLACES[i]} onClick={() => show(i)}><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d={ICONS[i]} /></svg>{n}</button>);
  const drop = (i: DayItem) => <button type="button" className="x" aria-label={`Delete ${i.text}`} onClick={() => void save({ id: i.id, gone: true }, 'Deleted.')}>✕</button>;
  const btn = (t: string, go: () => void) => <button type="button" className="btn" key={t} onClick={go}>{t}</button>;

  const online = !!phone?.online, codeLeft = phone?.code ? Math.max(0, Math.ceil((phone.code.until - now) / 1000)) : 0;
  const detail = (): { sub: string; body: ReactNode } => [
    () => ({ sub: plan.length ? `${plan.length} ${plan.length === 1 ? 'task' : 'tasks'}, ${done} done` : 'Nothing planned yet', body: <>{plan.map(i => <div className="line" key={i.id}><button type="button" className="grow" aria-pressed={i.done} onClick={() => void save({ id: i.id, done: !i.done }, i.done ? `${i.text} is back on your plan.` : `Done: ${i.text}.`)}><span className={i.done ? 'tick full' : 'tick'} /><span className={i.done ? 'struck' : ''}>{i.text}</span></button><b>{i.day < today ? 'Late' : clockText(i.time)}</b>{drop(i)}</div>)}
      <form className="field" onSubmit={e => { const time = take(e, 'time'), text = take(e); if (text) void save({ kind: 'plan', text, day: today, time }, `Added to today: ${text}.`); }}><input name="t" aria-label="Add a task" placeholder="Add a task" autoComplete="off" /><input name="time" type="time" aria-label="Time, if it has one" className="time" /><button className="btn">Add</button></form></> }),
    () => ({ sub: phone?.code ? 'Waiting for your phone' : !phone?.paired ? 'Not connected' : online ? `${phone.name} is connected on your Wi-Fi` : `${phone.name} is not answering right now`, body: phone?.code ? <><p>On your phone, open Friday, then Settings, then PC, and type this code:</p><p className="code">{phone.code.text}</p><p className="soft">The code works once and ends in {Math.floor(codeLeft / 60)}:{String(codeLeft % 60).padStart(2, '0')}. Both must be on the same Wi-Fi.</p><div className="row">{btn('Cancel', () => pair('/api/phone/pair/cancel', 'Cancelled.'))}</div></>
      : !phone?.paired ? <><p>You can then ring, call and use your phone from here, and your plan, goals and notes stay the same on both.</p><div className="row"><button type="button" className="btn main" onClick={() => pair('/api/phone/pair', 'Type this code on your phone.')}>Connect phone</button></div></>
        : <>{phone.battery !== null && <div className="line"><span>{phone.charging ? 'Battery, charging' : 'Battery'}</span><Meter v={phone.battery} /><b>{phone.battery}%</b></div>}<div className="line"><span>Last heard from</span><b>{online ? 'Just now' : phone.seen ? new Date(phone.seen).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Not yet'}</b></div>
          <form className="field" onSubmit={e => { const t = take(e); if (t) void onPhone('call', t); }}><input name="t" aria-label="Who to call" placeholder="Name or number to call" autoComplete="off" /><button className="btn">Call</button></form>
          <form className="field" onSubmit={e => { const t = take(e); if (t) void onPhone('copy', t); }}><input name="t" aria-label="Text for your phone" placeholder="Text or link to copy on your phone" autoComplete="off" /><button className="btn">Send</button></form>
          <div className="row"><label className="btn">Send a file<input type="file" multiple className="hidden-file" onChange={e => { dropped(e.target.files); e.target.value = ''; }} /></label><span className="soft">or drop it anywhere on Friday</span></div>
          <div className="row">{btn('Ring my phone', () => void onPhone('ring'))}{btn('Stop ringing', () => void onPhone('stop_ring'))}{btn(torch ? 'Torch off' : 'Torch on', () => void onPhone('torch', '', !torch))}{btn('Disconnect', () => pair('/api/phone/unpair', 'Your phone is disconnected.'))}</div></> }),
    () => ({ sub: 'Things you asked me to remember', body: <>{notes.map(i => <div className="line" key={i.id}><span>{i.text}</span>{drop(i)}</div>)}<form className="field" onSubmit={e => { const t = take(e); if (t) void save({ kind: 'note', text: t }, 'I will remember that.'); }}><input name="t" aria-label="Something to remember" placeholder="Something to remember" autoComplete="off" /><button className="btn">Add</button></form><div className="row">{btn(`What Friday learned about you (${p.memories})`, p.onMemories)}{btn('Old talks', p.onHistory)}</div></> }),
    () => ({ sub: 'Press a goal to mark today', body: <>{goals.map(g => { const on = g.days.includes(today); return <div className="line" key={g.id}><button type="button" className="grow" aria-pressed={on} onClick={() => void save({ id: g.id, days: on ? g.days.filter(d => d !== today) : [...g.days, today] }, on ? `${g.text}: today is unmarked.` : `${g.text}: done for today.`)}><span>{g.text}</span>{week.map(d => <span key={d} className={g.days.includes(d) ? 'dot full' : 'dot'} />)}<b>{count(g)} of 7</b></button>{drop(g)}</div>; })}<form className="field" onSubmit={e => { const t = take(e); if (t) void save({ kind: 'goal', text: t }, `New goal: ${t}.`); }}><input name="t" aria-label="Add a goal" placeholder="Add a goal" autoComplete="off" /><button className="btn">Add</button></form></> }),
    () => ({ sub: pc?.name || '', body: <>{pc && <><div className="line"><span>Processor</span><Meter v={pc.cpu} /><b>{pc.cpu}%</b></div><div className="line"><span>Memory</span><Meter v={pc.memory} /><b>{pc.memory}%</b></div>{battery !== null && <div className="line"><span>Battery</span><Meter v={battery} /><b>{battery}%</b></div>}<div className="line"><span>On for</span><b>{pc.uptime >= 86_400 ? `${Math.floor(pc.uptime / 86_400)} d ` : ''}{Math.floor(pc.uptime / 3600) % 24} h {Math.floor(pc.uptime / 60) % 60} min</b></div><div className="line"><span>Internet</span><b>{navigator.onLine ? 'Connected' : 'Not connected'}</b></div></>}<div className="row">{btn('Open YouTube', () => run('open youtube'))}{btn('Open Downloads', () => run('Open my Downloads folder'))}{btn('Free up memory', () => run('Which open programs use the most memory? Tell me, and close nothing.'))}</div>
      <h3>Missions</h3><p className="soft">Several agents build it together and check it. They ask you before deleting, installing or running anything.</p>
      <form className="field" onSubmit={e => { const t = take(e); if (t) void startMission(t); }}><input name="t" aria-label="What should the agents make?" placeholder="Like a website for my shop, with prices" autoComplete="off" maxLength={6000} /><button className="btn main">Start</button></form>
      {(data?.missions ?? []).slice(0, 5).map(m => <div className="line" key={m.id}><button type="button" className="grow" onClick={() => showMission(m)}><span>{m.objective.length > 70 ? `${m.objective.slice(0, 68)}…` : m.objective}</span></button><b>{busyMission(m) ? `${m.progress}%` : m.state === 'COMPLETED' ? 'Finished' : m.state === 'FAILED' ? 'Not finished' : 'Stopped'}</b></div>)}
      <h3>Echo</h3><p className="soft">{(data?.skills ?? []).length ? `${data!.skills!.filter(s => s.ready).length} of ${data!.skills!.length} skills ready${data!.skills!.some(s => s.next || s.status === 'waiting') ? ', and something waits for your yes' : ''}.` : 'Friday can learn small exact skills, and tests each one before she uses it.'}</p><div className="row">{btn('Open Echo', () => showEcho())}</div>
      <h3>Cyber Arsenal</h3><p className="soft">Real security checks of your own computer, network, websites and code, live on a neural map.</p><div className="row">{btn('Open Cyber Arsenal', showArsenal)}</div></> }),
    () => ({ sub: 'Live prices. You always decide.', body: <>{gold && <div className="line"><span>Gold</span><b>{gold.price}</b></div>}<div className="row">{['Gold', 'Bitcoin', 'Ethereum', 'EUR/USD'].map(m => btn(m, () => openTab({ kind: 'chart', title: `${m} chart`, market: m })))}</div><form className="field" onSubmit={e => { const t = take(e); if (t) openTab({ kind: 'chart', title: `${cap(t)} chart`, market: t }); }}><input name="t" aria-label="Another market" placeholder="Another market, like Solana" autoComplete="off" /><button className="btn">Check</button></form></> }),
  ][view]();

  const inside = (t: Tab): ReactNode => {
    const task = t.taskId ? p.tasks[t.taskId] : undefined;
    if (t.kind === 'web') return <WebWork url={t.url!} onTitle={x => x && patch(t.id, () => ({ title: x.slice(0, 60) }))} onDone={() => patch(t.id, () => ({ busy: false, steps: [] }))} />;
    const mission = t.missionId && data?.missions?.find(m => m.id === t.missionId); if (mission) return <MissionWork mission={mission} phone={!!phone?.online} onAct={a => void send(`/api/missions/${mission.id}/${a}`, {}).then(r => { if (a === 'deliver') speak(String((r as { message?: string })?.message || 'It is on its way to your phone.')); return refresh(); }).catch(e => speak(message(e)))} onOpen={file => void send(`/api/missions/${mission.id}/open`, { file }).catch(e => speak(message(e)))} />;
    const move = t.fileId && phone?.files.find(f => f.id === t.fileId); if (move) return <FileWork move={move} onShow={() => void send('/api/phone/file/show', { id: move.id }).catch(e => speak(message(e)))} />;
    if (t.kind === 'echo') return <EchoWork shown={t.id === active} want={t.want} onSay={speak} onBusy={b => { if (b !== t.busy) patch(t.id, () => ({ busy: b })); }} />;
    if (t.kind === 'arsenal') return <ArsenalWork shown={t.id === active} onSay={speak} onBusy={b => { if (b !== t.busy) patch(t.id, () => ({ busy: b })); }} onBack={() => setActive(0)} />;
    if (t.kind === 'timer' && t.dueAt) return <TimerWork dueAt={t.dueAt} minutes={t.minutes!} now={now} />;
    if (t.kind === 'chart') return <ChartWork market={t.market!} onSay={speak} onStep={x => addStep(t.id, x)} onDone={ok => finish(t.id, ok)} />;
    if (task) return <TaskWork task={task} onAct={(a, x) => act(task, a, x)} />;
    return t.kind === 'chat' && t.busy ? <p className="paper soft">Working on it</p> : <p className="paper" role={t.failed ? 'alert' : undefined}>{t.text}</p>;
  };
  const home = active === 0, tab = tabs.find(t => t.id === active), dots = ['Voice ready', data ? 'PC ready' : 'PC is starting', !phone?.paired ? 'No phone connected yet' : online ? 'Phone connected' : 'Phone is not near'];

  const overFile = (e: DragEvent) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } };
  return <div className={awake ? 'gold' : 'gold asleep'} onDragOver={overFile} onDrop={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); dropped(e.dataTransfer.files); } }}>
    {home && view < 0 && <canvas className="sky" ref={bigCanvas} aria-hidden="true" />}
    {awake && home && view < 0 && <canvas className="sky" ref={webCanvas} aria-hidden="true" />}
    <header><h1>Friday</h1>
      {awake && tabs.length > 0 && <nav className="tabs" aria-label="Open work"><span className={home ? 'tab on' : 'tab'}><button type="button" aria-current={home ? 'page' : undefined} onClick={() => show(-1, 'What shall we do next?')}>Home</button></span>
        {tabs.map(t => <span className={t.id === active ? 'tab on' : 'tab'} key={t.id}><button type="button" aria-current={t.id === active ? 'page' : undefined} title={t.title} onClick={() => { sound('open'); setActive(t.id); }}>{t.busy && <i className="busy" />}{t.title}</button><button type="button" className="x" aria-label={`Close ${t.title}`} onClick={() => shut(t.id)}>✕</button></span>)}</nav>}
      <div className="tools">{awake && <button type="button" onClick={() => { localStorage.setItem(QUIET, quiet ? '0' : '1'); setQuiet(!quiet); }}>{quiet ? 'Sound off' : 'Sound on'}</button>}<button type="button" onClick={p.onClassic}>Character</button><button type="button" onClick={p.onSettings}>Settings</button><span>{new Date(now).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })}</span></div></header>
    {p.error && <p className="alert" role="alert">{p.error} <button type="button" className="btn" onClick={p.onClearError}>Close</button></p>}

    {home && view < 0 && <><div className="hub">{side([0, 5, 4], 0)}<div className="core">{nodes}</div>{side([1, 2, 3], 3)}</div>
      <div className="talk"><p role="status">{status}</p><form className="field" onSubmit={ask}><input name="t" aria-label="Tell Friday what to do" placeholder="Write a letter, open YouTube, set a timer" autoComplete="off" /><button className="btn main">Send</button>{talkButton}<button type="button" className="btn" onClick={sleep}>Sleep</button></form></div></>}
    {!awake && <div className="wake"><h2>{step ? 'Waking up' : 'Ready when you are'}</h2><div role="status" className="did">{dots.slice(0, Math.max(0, step - 1)).map(d => <span key={d}>{d}</span>)}</div><button type="button" className="btn main" disabled={step > 0} onClick={wake}>{step ? 'Starting' : 'Start Friday'}</button></div>}

    {home && view >= 0 && <div className="stage"><section>{btn('All dashboards', () => show(-1))}<h2>{TITLES[view]}</h2><p className="soft sub">{detail().sub}</p>{detail().body}</section>
      <div className="core"><canvas ref={smallCanvas} aria-hidden="true" />{nodes}</div>
      <section><p className="soft">Friday says</p><p role="status" className="says">{status}</p><p className="soft">Try one of these</p>{['What is left today?', 'Where is my phone?', 'Open YouTube', 'Set a 10 minute timer', 'Write a letter to Ali'].map(q => <button type="button" className="line" key={q} onClick={() => run(q)}>{q}</button>)}{form('Tell Friday what to do')}</section></div>}

    {/* Every tab stays alive behind the others, so a video goes on and a page keeps its place. */}
    {tabs.length > 0 && <div className={tab ? 'work' : 'work away'} aria-hidden={!tab}><div className="wins">{tabs.map(t => <section key={t.id} className={`win ${t.kind}${t.id === active ? '' : ' away'}`} aria-label={t.title} inert={t.id !== active}>
      <div className="win-head"><h2>{t.title}</h2>{btn('Close this tab', () => shut(t.id))}</div>{t.steps.length > 0 && t.kind !== 'web' && <Steps list={t.steps} />}{inside(t)}
      {(t.kind === 'chat' || t.kind === 'paper') && !t.busy && !t.failed && t.text && <div className="row">{btn('Copy it', () => void navigator.clipboard.writeText(t.text!).then(() => speak('Copied.'), () => speak('Copying did not work.')))}{btn('Keep as a note', () => void save({ kind: 'note', text: t.text!.slice(0, 500) }, 'Saved in Memory.'))}</div>}
    </section>)}</div>
      {tab && <section className="helper"><div className="core"><canvas ref={smallCanvas} aria-hidden="true" /></div><p className="soft">Friday says</p><p role="status" className="says">{status}</p>{form('Give me more work')}</section>}</div>}
  </div>;
}
