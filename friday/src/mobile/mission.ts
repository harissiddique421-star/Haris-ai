/**
 * Zero Gravity on the phone (Settings > Missions). Small missions run here with the same Mission Control, agents and
 * checks as on the PC (../../mission); their files stay inside the app until a mission is finished, then they are saved
 * in Downloads/FRIDAY. Missions of the connected PC can be started, followed, approved and stopped from the same page.
 */
import { CancellationScope } from '../../agent/cancellation';
import { AGENTS } from '../../mission/agents';
import { MissionControl, type MissionStorage } from '../../mission/control';
import { cleanPath } from '../../mission/security';
import { MISSION_ENDED, MissionFault, type FileInfo, type MissionPorts, type MissionState, type Workspace } from '../../mission/types';
import type { PhoneMission } from '../../mission/node/desk';

export interface MissionBridge {
  missionCall?(id: string, json: string): void; missionCancel?(id: string): void; missionSave?(json: string): string;
  pcState?(): string; pcAsk?(text: string): boolean; pcMission?(id: string, act: string): void;
}
type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const KEY = 'friday.missions.1', FILES = 'friday.mission.files.', KEEP = 8, MAX_FILES = 40, MAX_TEXT = 1_500_000;

/** A mission's folder inside the app. Nothing on the phone's storage can be reached from it. */
export class PhoneWorkspace implements Workspace {
  readonly folder = 'this phone';
  private files: Record<string, string>;
  constructor(private readonly box: Box, private readonly key: string) { try { this.files = JSON.parse(box.getItem(key) || '{}'); } catch { this.files = {}; } }
  async list(): Promise<FileInfo[]> { return Object.entries(this.files).sort(([a], [b]) => a.localeCompare(b)).map(([path, t]) => ({ path, size: t.length, hash: hash(t) })); }
  async read(path: string) { const t = this.files[cleanPath(path)]; if (t === undefined) throw new Error(`${path} does not exist.`); return t; }
  async write(path: string, text: string) {
    const next = { ...this.files, [cleanPath(path)]: text };
    if (Object.keys(next).length > MAX_FILES || Object.values(next).reduce((n, t) => n + t.length, 0) > MAX_TEXT) throw new Error('This is too big for the phone. Start it on the PC.');
    this.save(next);
  }
  async remove(path: string) { const next = { ...this.files }; delete next[cleanPath(path)]; this.save(next); }
  private save(next: Record<string, string>) { try { this.box.setItem(this.key, JSON.stringify(next)); } catch { throw new Error('The app has no space left for this file.'); } this.files = next; }
  /** Compiled only, never run. */
  async syntax(path: string, text: string): Promise<string | null | undefined> {
    if (!/\.(js|cjs)$/i.test(path) || /^\s*(import|export)\b/m.test(text)) return undefined;
    try { new Function(text); return null; } catch (e) { return e instanceof SyntaxError ? `SyntaxError: ${e.message}` : undefined; }
  }
}
function hash(t: string) { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b, 33) ^ c; } return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${t.length}`; }

export class PhoneStorage implements MissionStorage {
  constructor(private readonly box: Box) {}
  async load() { try { const v = JSON.parse(this.box.getItem(KEY) || '{}'); return { missions: Array.isArray(v.missions) ? v.missions : [], dna: Array.isArray(v.dna) ? v.dna : [] }; } catch { return { missions: [], dna: [] }; } }
  save(missions: any[], dna: any[]) {
    for (const old of missions.slice(KEEP)) if (MISSION_ENDED.has(old.state)) this.box.removeItem(FILES + old.id);
    const kept = missions.filter((m, i) => i < KEEP || !MISSION_ENDED.has(m.state)).map(m => ({ ...m, log: m.log.slice(-60) }));
    try { this.box.setItem(KEY, JSON.stringify({ missions: kept, dna: dna.slice(0, 40) })); } catch { /* the mission goes on; only its history is not kept */ }
  }
}

export interface PhoneAsk { id: string; mission: string; title: string; text: string; detail: string; answer(yes: boolean): void }
export class PhoneMissions {
  readonly control: MissionControl; readonly asks: PhoneAsk[] = [];
  private calls = new Map<string, { resolve(v: any): void; reject(e: Error): void }>(); private readonly root = new CancellationScope('phone'); private n = 0;
  constructor(private readonly bridge: MissionBridge, private readonly box: Box, private readonly changed: () => void) {
    const call = (body: object, signal: AbortSignal) => new Promise<any>((resolve, reject) => {
      if (!bridge.missionCall) { reject(new MissionFault('A newer Friday app is needed for missions on the phone.')); return; }
      const id = `mission-${Date.now().toString(36)}-${++this.n}`, stop = () => { this.calls.delete(id); bridge.missionCancel?.(id); reject(new Error('cancelled')); };
      if (signal.aborted) { reject(new Error('cancelled')); return; }
      signal.addEventListener('abort', stop, { once: true });
      const end = <T,>(f: (v: T) => void) => (v: T) => { signal.removeEventListener('abort', stop); this.calls.delete(id); f(v); };
      this.calls.set(id, { resolve: end(resolve), reject: end(reject) }); bridge.missionCall(id, JSON.stringify(body));
    });
    const ports: MissionPorts = {
      note: 'This runs on a phone. Make each page one self-contained .html file with its styles and scripts inside, or a .md or .txt text. Use 1 to 4 tasks. Commands, installs and other apps are not available.',
      think: async (r, signal) => { const a = await call({ system: r.system, prompt: r.prompt, schema: wire(r.schema) }, signal); try { return JSON.parse(a.text); } catch { throw new Error('The model answered in the wrong form.'); } },
      search: async (query, signal) => { const a = await call({ prompt: `Search the web and answer with concrete facts, numbers and dates, naming the source of each: ${query}`, search: true }, signal); return { text: a.text, sources: a.sources || [] }; },
      policy: c => ['READ_FILE', 'WRITE_FILE', 'NETWORK_API'].includes(c) ? 'allow' : c === 'DELETE_FILE' || c === 'MODIFY_SYSTEM_SETTINGS' ? 'ask' : 'deny',
      ask: (r, signal) => new Promise<boolean>(done => {
        const end = (yes: boolean) => { const i = this.asks.indexOf(ask); if (i < 0) return; this.asks.splice(i, 1); signal.removeEventListener('abort', no); changed(); done(yes); }, no = () => end(false);
        const ask: PhoneAsk = { id: `ask-${++this.n}`, mission: r.missionId, title: r.title, text: r.description, detail: '', answer: end };
        this.asks.push(ask); signal.addEventListener('abort', no, { once: true }); changed();
      }),
      workspace: async m => new PhoneWorkspace(box, FILES + m.id),
    };
    this.control = new MissionControl(ports, new PhoneStorage(box), this.root, { concurrency: 2, maxTasks: 5, modelCalls: 30, turnsPerTask: 6 });
    this.control.subscribe(() => changed());
  }
  /** An answer of Android to `missionCall`. */
  event(e: any) {
    const p = this.calls.get(String(e.id)); if (!p) return;
    if (e.ok) p.resolve(e); else p.reject(e.fatal ? new MissionFault(String(e.message)) : new Error(String(e.message || 'The model did not answer.')));
  }
  /** Saves the finished files in Downloads/FRIDAY. Returns what to tell the person. */
  save(id: string): string {
    const m = this.control.get(id); let files: Record<string, string> = {}; try { files = JSON.parse(this.box.getItem(FILES + id) || '{}'); } catch { /* nothing to save */ }
    const made = m.files.filter(f => files[f] !== undefined).map(f => ({ name: f, text: files[f] })); if (!made.length) return 'The files of this mission are no longer in the app.';
    return this.bridge.missionSave?.(JSON.stringify({ title: m.objective.slice(0, 50), files: made })) || 'The files could not be saved.';
  }
}
/** Google refuses some length rules; the answer is still checked with them. */
function wire(s: unknown): unknown { return Array.isArray(s) ? s.map(wire) : s && typeof s === 'object' ? Object.fromEntries(Object.entries(s).filter(([k, v]) => !(['maxLength', 'minLength', 'maxItems'].includes(k) && typeof v === 'number')).map(([k, v]) => [k, wire(v)])) : s; }

export const MISSION_MENU = '<button data-go="missions"><b>Missions</b><small>Several agents build one result and check it</small></button>';
export const MISSION_PAGE = `<div class="settings-page" data-page="missions" hidden>
  <div class="card"><b>New mission</b><small>Say what you want in the end, like a website for your shop or a researched report. Agents plan it, make it and check it. They ask you before they delete anything.</small>
    <label>What should they make?<textarea id="mission-goal" maxlength="1000" rows="3" placeholder="A website for my bakery with a menu and a contact section"></textarea></label>
    <div class="row"><button id="mission-here" type="button" class="primary" style="margin-top:0">Start on this phone</button><button id="mission-pc" type="button" hidden>Start on the PC</button></div>
    <p id="mission-note" class="muted" role="status" aria-live="polite">Keep Friday open while a mission runs on this phone. Big work is better on the PC.</p></div>
  <div id="mission-list"></div></div>`;
const STATE: Record<MissionState, string> = { CREATED: 'Waiting to start', ANALYZING: 'Looking at the job', PLANNING: 'Making a plan', WAITING_APPROVAL: 'Needs your yes', RUNNING: 'Agents are working', VERIFYING: 'Checking the result', RECOVERING: 'Repairing', COMPLETED: 'Finished and checked', FAILED: 'Not finished', CANCELLED: 'Stopped' };
const PART: Record<string, string> = { pending: 'waiting', running: 'working', done: 'done', failed: 'failed', skipped: 'skipped', cancelled: 'stopped' };

export function setupMissions(bridge: MissionBridge | undefined, notice: (text: string) => void, page: HTMLElement, box: Box = localStorage) {
  const $ = <T extends HTMLElement>(id: string) => page.querySelector<T>(`#${id}`)!;
  const mine = new PhoneMissions(bridge ?? {}, box, () => render()), told = new Set<string>(); let shown = '', ready = false; const startedHere = new Set<string>();
  const loaded = mine.control.initialize().then(() => { ready = true; render(); });
  const pc = (): { paired: boolean; online: boolean; missions: PhoneMission[] } => { try { const s = JSON.parse(bridge?.pcState?.() || '{}'); return { paired: !!s.paired, online: !!s.online, missions: s.missions || [] }; } catch { return { paired: false, online: false, missions: [] }; } };
  const add = (to: HTMLElement, tag: string, text: string, cls = '') => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; to.append(e); return e; };
  const button = (to: HTMLElement, text: string, go: () => void, cls = '') => { const b = add(to, 'button', text, cls) as HTMLButtonElement; b.type = 'button'; b.style.marginTop = '0'; b.onclick = () => { b.disabled = true; try { go(); } catch (e) { notice(e instanceof Error ? e.message : String(e)); } shown = ''; render(); }; };
  function render() {
    if (!ready) return;
    const link = pc(); $('mission-pc').hidden = !link.paired;
    const here: PhoneMission[] = mine.control.list().slice(0, KEEP).map(m => ({ id: m.id, objective: m.objective, state: m.state, progress: m.progress, report: m.report, canContinue: m.canContinue, tasks: m.tasks.map(t => ({ title: t.title, agent: AGENTS[t.agent].name, state: t.state })), asks: mine.asks.filter(a => a.mission === m.id) }));
    for (const m of here) if (startedHere.has(m.id) && MISSION_ENDED.has(m.state as MissionState) && !told.has(m.id)) { told.add(m.id); if (m.state !== 'CANCELLED') notice(m.state === 'COMPLETED' ? 'The mission is finished and checked. See Settings > Missions.' : 'The mission is not finished. See Settings > Missions for the reason.'); }
    for (const a of [...mine.asks, ...link.missions.flatMap(m => m.asks)]) if (!told.has(a.id)) { told.add(a.id); notice(`A mission needs your yes: ${a.title}. See Settings > Missions.`); }
    const all = [...here.map(m => ({ m, where: 'phone' as const })), ...link.missions.map(m => ({ m, where: 'pc' as const }))], now = JSON.stringify([all, link.online]);
    if (now === shown) return; shown = now; const list = $('mission-list'); list.textContent = '';
    for (const { m, where } of all) {
      const card = add(list, 'div', '', 'card'); add(card, 'b', m.objective); const busy = !MISSION_ENDED.has(m.state as MissionState);
      add(card, 'small', `${where === 'pc' ? 'On the PC' : 'On this phone'}: ${STATE[m.state as MissionState] ?? m.state}${busy ? `, ${m.progress}%` : ''}${where === 'pc' && !link.online ? ' (the PC is not answering now)' : ''}`);
      for (const a of m.asks) {
        const q = add(card, 'div', ''); q.setAttribute('role', 'alert'); add(q, 'p', `${a.title}. ${a.text}`); if (a.detail) add(q, 'small', a.detail).style.whiteSpace = 'pre-wrap'; const row = add(q, 'div', '', 'row');
        const say = (yes: boolean) => where === 'pc' ? bridge?.pcMission?.(a.id, yes ? 'approve' : 'refuse') : mine.asks.find(x => x.id === a.id)?.answer(yes);
        button(row, 'Yes, do it', () => say(true), 'primary'); button(row, 'No', () => say(false));
      }
      for (const t of m.tasks) add(card, 'p', `${t.state === 'done' ? '✓' : t.state === 'running' ? '●' : t.state === 'failed' ? '✕' : '○'} ${t.title} (${t.agent}, ${PART[t.state] ?? t.state})`, t.state === 'pending' ? 'muted' : '');
      if (!busy && m.report) add(card, 'p', m.report);
      const row = add(card, 'div', '', 'row');
      if (busy) button(row, 'Stop', () => where === 'pc' ? bridge?.pcMission?.(m.id, 'cancel') : mine.control.cancel(m.id));
      if (where === 'phone' && m.state === 'COMPLETED') button(row, 'Save and open', () => notice(mine.save(m.id)), 'primary');
      if (m.canContinue) button(row, 'Continue', () => where === 'pc' ? bridge?.pcMission?.(m.id, 'continue') : (told.delete(m.id), startedHere.add(m.id), mine.control.continue(m.id)));
    }
  }
  /** Starts a mission on this phone; for the button and for the voice. */
  async function start(goal: string) { await loaded; const m = mine.control.start(goal); startedHere.add(m.id); render(); return m; }
  const go = (send: (goal: string) => void | Promise<unknown>) => async () => { const t = $<HTMLTextAreaElement>('mission-goal'), goal = t.value.trim(); if (!goal) { $('mission-note').textContent = 'Write what they should make first.'; return; } try { await send(goal); t.value = ''; } catch (e) { $('mission-note').textContent = e instanceof Error ? e.message : String(e); } };
  $('mission-here').onclick = go(async goal => { await start(goal); $('mission-note').textContent = 'The mission started. Keep Friday open while it runs.'; });
  $('mission-pc').onclick = go(goal => { if (!bridge?.pcAsk?.(`start a mission: ${goal.slice(0, 950)}`)) throw new Error('The PC is not connected.'); $('mission-note').textContent = 'Sent to the PC. It shows here in a few seconds.'; });
  return { render, event: (e: any) => mine.event(e), start, missions: mine };
}
