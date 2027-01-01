/**
 * What the screen of an operation shows, worked out from its stored events and from nothing else. Live and replay use the
 * same story, so a replay cannot show something that did not happen.
 */
import { SEVERITIES, type ArsenalAgent, type OpEvent, type Severity } from '../../arsenal/types';

export interface Cell { host: string; name?: string; at: number; ports: Map<number, { at: number; name?: string }>; sev: Severity | ''; busy?: boolean; /** A check, for targets without devices. */ step?: string; done?: boolean }
export interface Hit { n: number; t: number; id: string; title: string; sev: Severity; host: string; port?: number; step?: string }
export interface StepView { id: string; run: boolean; exit?: number | null; lines: number; ended: boolean; last: string }
export const worse = (a: Severity | '', b: Severity | ''): Severity | '' => !a ? b : !b ? a : SEVERITIES.indexOf(a) < SEVERITIES.indexOf(b) ? a : b;
const KEEP = 3000;

export class Story {
  readonly all: OpEvent[] = []; last = 0;
  cells!: Map<string, Cell>; hits!: Hit[]; lines!: OpEvent[]; log!: OpEvent[]; steps!: Map<string, StepView>; agents!: Map<ArsenalAgent, OpEvent>; done!: number; of!: number; stage!: string; pct!: number | undefined; state!: string; t!: number; said!: string; private next!: number;
  constructor() { this.reset(); }
  private reset() { this.cells = new Map(); this.hits = []; this.lines = []; this.log = []; this.steps = new Map(); this.agents = new Map(); this.done = this.of = 0; this.stage = ''; this.pct = undefined; this.state = ''; this.t = 0; this.said = ''; this.next = 0; }
  get end() { return this.all[this.all.length - 1]?.t ?? 0; }
  /** Takes events in any order of arrival. Doubles are dropped; a hole is not jumped over. Returns true when something is missing before `list`. */
  add(list: readonly OpEvent[]): boolean {
    for (const e of [...list].sort((a, b) => a.n - b.n)) { if (e.n <= this.last) continue; if (e.n > this.last + 1) return true; this.all.push(e); this.last = e.n; } return false;
  }
  /** The state at second `t` of the operation; without `t`, all that is known. */
  at(t = Infinity): this {
    if (t < this.t) this.reset();
    while (this.next < this.all.length && this.all[this.next].t <= t) this.take(this.all[this.next++]);
    this.t = t === Infinity ? this.end : t; return this;
  }
  private take(e: OpEvent) {
    if (e.k === 'line') { this.lines.push(e); if (this.lines.length > KEEP) this.lines.splice(0, KEEP / 3); if (e.text) this.said = `${this.said} ${e.text.replace(/\s+/g, ' ')}`.slice(-1600); }
    else if (e.k === 'launch' || e.k === 'exit' || e.k === 'recover' || e.k === 'error') this.lines.push(e);
    if (e.k !== 'line' && e.text) this.log.push(e);
    if (e.agent && (e.k !== 'line' || this.agents.get(e.agent)?.k === 'line')) this.agents.set(e.agent, e);
    if (e.done !== undefined) this.done = e.done; if (e.of !== undefined) this.of = e.of; if (e.state) this.state = e.state;
    if (e.pct !== undefined) this.pct = e.pct; if (e.k === 'exit' || e.k === 'launch') this.pct = undefined;
    if ((e.k === 'stage' || e.k === 'start' || e.k === 'plan' || e.k === 'launch' || e.k === 'done') && e.text) this.stage = e.k === 'launch' ? `${e.name ?? 'A tool'} is running` : e.text;
    if (e.step) {
      const s = this.steps.get(e.step) ?? { id: e.step, run: false, lines: 0, ended: false, last: '' }; this.steps.set(e.step, s); if (e.k === 'line') s.lines++; if (e.text) s.last = e.text;
      if (e.k === 'launch') s.run = true; if (e.k === 'exit') { s.run = false; s.exit = e.exit; } if (e.k === 'stage' && e.done !== undefined || e.k === 'skip' || e.k === 'error') { s.run = false; s.ended = true; }
    }
    if (e.k === 'done') for (const s of this.steps.values()) s.run = false;
    if (e.host && ['host', 'asset', 'port', 'service', 'finding'].includes(e.k)) {
      const c = this.cells.get(e.host) ?? { host: e.host, at: e.t, ports: new Map(), sev: '' } as Cell; this.cells.set(e.host, c); if (e.name && (e.k === 'host' || e.k === 'asset')) c.name = e.name;
      if (e.port && e.k !== 'finding') c.ports.set(e.port, { at: e.t, ...c.ports.get(e.port), ...(e.name ? { name: e.name } : {}) });
      if (e.k === 'finding' && e.sev && e.sev !== 'info') c.sev = worse(c.sev, e.sev);
    }
    if (e.k === 'finding') this.hits.push({ n: e.n, t: e.t, id: e.finding ?? '', title: e.text ?? '', sev: e.sev ?? 'info', host: e.host ?? '', port: e.port || undefined, step: e.step });
  }
  get running() { return [...this.steps.values()].some((s) => s.run); }
}
