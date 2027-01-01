/** The screen of one operation, the same on the PC and on the phone: map, agents, findings, terminal and timeline, live or as a replay. */
import { ARSENAL_AGENTS, SCAN_ENDED, SEVERITIES, type ArsenalAgent, type OpEvent, type Scan, type Severity, type Step } from '../../arsenal/types';
import { NeuralMap, MOST_CELLS, type Neuron } from './neural';
import { Story, worse } from './story';
import '@fontsource/chakra-petch/latin-400.css';
import '@fontsource/chakra-petch/latin-500.css';
import '@fontsource/chakra-petch/latin-600.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import './arsenal.css';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const SEV_WORDS: Record<Severity, string> = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', info: 'Note' };
export const SURE_WORDS: Record<string, string> = { confirmed: 'Confirmed by a direct measurement', suspected: 'Suspected, not confirmed', unverified: 'Only reported by a tool, not checked' };
export const STATE_WORDS: Record<Scan['state'], string> = { QUEUED: 'In the queue', WAITING_APPROVAL: 'Waiting for your yes', RUNNING: 'Running', COMPLETED: 'Finished', PARTIAL: 'Finished with gaps', FAILED: 'Failed', CANCELLED: 'Stopped' };
export const clock = (s: number) => s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s`;
export type OpStep = Pick<Step, 'id' | 'name' | 'tool' | 'agent' | 'state' | 'why' | 'found'> & { na?: boolean; command?: string };
export type OpScan = Pick<Scan, 'id' | 'name' | 'state' | 'at' | 'counts' | 'report' | 'targetName' | 'targetValue' | 'scope' | 'startedAt' | 'endedAt' | 'lab' | 'by'> & { steps: OpStep[]; gaps?: string[] };
export interface OpFinding { id: string; title: string; severity: Severity; certainty: string; asset: string; place?: string; why?: string; fix?: string; evidence?: string; risk: number; cve?: string[]; kev?: boolean; epss?: number; cvss?: number; tools: string[]; state?: string }
export interface OpAsk { id: string; title: string; text: string; detail: string }
export interface OpHooks { back(): void; stop(): void; answer(id: string, yes: boolean): void; /** PC only. */ log?(step: string): void; mark?(id: string, state: string): void; report?(as: string): void; again?(): void }
const PRIVATE = /^(?:https?:\/\/)?(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|localhost|\[?(?:::1|f[cd]))/i;
/** Where it is. An address alone never tells a place, so that is said too. */
export const placeWords = (value: string) => PRIVATE.test(value) ? 'Your own network' : !/[.:]/.test(value) || /^(?:[a-z]:\\|\/|~)/i.test(value) ? 'This computer' : 'DATA UNAVAILABLE';
export const isNetwork = (value: string) => !value.includes('://') && /^[\d.]+(?:\/\d{1,2}|-\d+)$/.test(value.trim());
const same24 = (hosts: string[]) => { const p = hosts.map((h) => /^(\d+\.\d+\.\d+)\.(\d+)$/.exec(h)); return hosts.length > 0 && p.every((m) => m && m[1] === p[0]![1]); };
export const hostLabel = (h: string, all: string[]) => same24(all) ? `.${h.split('.')[3]}` : h.replace(/^https?:\/\//, '').slice(0, 22);

const HTML = `<canvas data-cv role="img" aria-label="Neural map of this operation"></canvas>
<header><button type="button" data-back>Back</button><h1 data-name></h1><span class="badge" data-badge></span><span class="badge lab" data-lab hidden>LAB TARGET</span><dl data-facts></dl><button type="button" class="stop" data-stop hidden>Stop the scan</button><span class="files" data-files hidden></span></header>
<div data-ask role="alert"></div>
<section class="p pane" data-p="agents"><h2><span>Agents</span> <button type="button" data-full>Expand</button></h2><div class="sc" data-agents></div></section>
<section class="mid" data-mid><button type="button" class="fm" data-map>Full map</button><div class="cap"><span><b data-st></b><small data-st2></small></span><span class="steps" data-bars></span></div></section>
<nav aria-label="Panels"><button type="button" data-t="findings">Findings</button><button type="button" data-t="term">Terminal</button><button type="button" data-t="agents">Agents</button><button type="button" data-t="time">Timeline</button></nav>
<section class="p pane on" data-p="findings"><h2><span data-fh>Findings</span> <button type="button" data-full>Expand</button></h2><div class="sc" data-finds></div></section>
<section class="p pane" data-p="term"><h2><span>Terminal</span> <select data-which aria-label="Which tool"><option value="">All tools</option></select><button type="button" data-log hidden>Whole log</button><button type="button" data-full>Expand</button></h2><div class="sc" data-out tabindex="0"></div></section>
<section class="p pane" data-p="time"><h2><span>Timeline</span> <button type="button" data-full>Expand</button></h2><div class="sc" data-tl tabindex="0"></div></section>
<section class="p play" data-play hidden><button type="button" class="go" data-go>Replay</button><button type="button" data-sp aria-label="Speed">1x</button><input data-at type="range" min="0" step="0.05" aria-label="Time in the recording"><span data-pos></span></section>`;

export class OpView {
  readonly story = new Story(); readonly el: HTMLElement; scan?: OpScan; private finds = new Map<string, OpFinding>(); private asks: OpAsk[] = []; private map: NeuralMap; private sig = ''; private t = Infinity; private play = false; private speed = 1; private prev = 0; private t0 = 0; private told = 0; private gone = ''; private raf = 0; private timer: ReturnType<typeof setInterval>; private watch: ResizeObserver; private network = false; private fresh = false; private openNotes = false;
  private q = <T extends HTMLElement = HTMLElement>(s: string) => this.el.querySelector<T>(`[data-${s}]`)!;
  constructor(host: HTMLElement, private hooks: OpHooks) {
    this.el = document.createElement('div'); this.el.className = 'aop'; this.el.innerHTML = HTML; host.append(this.el); const narrow = () => this.el.classList.toggle('nar', this.el.clientWidth <= 900); narrow(); this.watch = new ResizeObserver(narrow); this.watch.observe(this.el);
    this.map = new NeuralMap(this.q<HTMLCanvasElement>('cv'), this.q('mid')); this.map.onPick = () => { this.sig = ''; this.paint(); this.tab('findings'); };
    this.q('back').onclick = () => hooks.back(); this.q('stop').onclick = () => { this.q<HTMLButtonElement>('stop').disabled = true; hooks.stop(); };
    this.q('map').onclick = (e) => { e.stopPropagation(); this.q('map').textContent = this.el.classList.toggle('big') ? 'Close' : 'Full map'; this.map.size(); };
    this.el.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; const d = b.dataset; if (d.full !== undefined) b.textContent = b.closest('.p')!.classList.toggle('full') ? 'Close' : 'Expand'; else if (d.t) this.tab(d.t); else if (d.all !== undefined) { this.map.pick = ''; this.sig = ''; this.paint(); } else if (d.yes) hooks.answer(d.yes, true); else if (d.no) hooks.answer(d.no, false); else if (d.mark) hooks.mark?.(d.id!, d.mark); else if (d.file) hooks.report?.(d.file); else if (d.again !== undefined) hooks.again?.(); });
    this.el.addEventListener('toggle', (e) => { const d = e.target as HTMLDetailsElement; if (d.dataset.notes !== undefined) this.openNotes = d.open; }, true);
    this.q('which').onchange = () => { this.q('log').hidden = !hooks.log || !this.q<HTMLSelectElement>('which').value; this.sig = ''; this.paint(); }; this.q('log').onclick = () => hooks.log?.(this.q<HTMLSelectElement>('which').value);
    this.q('go').onclick = () => { if (this.t >= this.story.end) { this.t = 0; this.story.at(0); } this.play = !this.play; this.told = this.story.hits.at(-1)?.n ?? 0; this.sig = ''; this.run(); };
    this.q('sp').onclick = (e) => { this.speed = { 1: 4, 4: 16, 16: 1 }[this.speed]!; (e.target as HTMLElement).textContent = `${this.speed}x`; };
    this.q('at').oninput = (e) => { this.t = +(e.target as HTMLInputElement).value; this.play = false; this.told = Infinity; this.sig = ''; this.paint(); this.told = this.story.hits.at(-1)?.n ?? 0; };
    this.tab('findings'); this.timer = setInterval(() => this.paint(), 250);
  }
  close() { clearInterval(this.timer); cancelAnimationFrame(this.raf); this.watch.disconnect(); this.map.stop(); this.el.remove(); }
  private tab(id: string) { for (const p of this.el.querySelectorAll<HTMLElement>('.pane')) p.classList.toggle('on', p.dataset.p === id); for (const b of this.el.querySelectorAll<HTMLElement>('nav button')) { b.classList.toggle('on', b.dataset.t === id); b.setAttribute('aria-pressed', String(b.dataset.t === id)); } const o = this.q(id === 'term' ? 'out' : 'tl'); o.scrollTop = 1e6; }
  /** What is known beside the events. `lost` says why nothing new can arrive. */
  set(scan: OpScan, finds: OpFinding[], asks: OpAsk[], lost = '') {
    const ended = this.scan && !SCAN_ENDED.has(this.scan.state) && SCAN_ENDED.has(scan.state); this.scan = scan; this.network = isNetwork(scan.targetValue); this.finds = new Map(finds.map((f) => [f.id, f])); this.asks = asks; this.gone = lost; if (ended) this.sig = ''; this.sig = '';
    const s = this.q<HTMLSelectElement>('which'), had = s.value, list = scan.steps.filter((x) => !x.na); if (s.options.length !== list.length + 1) { s.innerHTML = `<option value="">All tools</option>${list.map((x) => `<option value="${esc(x.id)}">${esc(x.tool)}: ${esc(x.name)}</option>`).join('')}`; s.value = had; } this.paint();
  }
  /** Returns true when events are missing in between; then ask for those after `story.last`. */
  feed(events: readonly OpEvent[]): boolean {
    const first = !this.story.last, hole = this.story.add(events), e = this.story.all.at(-1); if (e) { const t0 = performance.now() - e.t * 1000; this.t0 = this.t0 ? Math.min(this.t0, t0) : t0; } if (this.live) this.story.at(); if (first) this.told = this.story.at().hits.at(-1)?.n ?? 0; this.sig = ''; this.paint(); return hole;
  }
  private get ended() { return !!this.scan && SCAN_ENDED.has(this.scan.state); }
  /** Follows what happens now, or shows the end. Otherwise it is a replay. */
  private get live() { return !this.ended || this.t === Infinity; }
  private run() { cancelAnimationFrame(this.raf); this.prev = performance.now(); const go = (now: number) => { if (!this.play) { this.paint(); return; } this.t = Math.min(this.story.end, this.t + (now - this.prev) / 1000 * this.speed); this.prev = now; if (this.t >= this.story.end) this.play = false; this.paint(); this.raf = requestAnimationFrame(go); }; this.raf = requestAnimationFrame(go); }

  private paint() {
    const scan = this.scan, { story: S, q } = this; if (!scan) return; S.at(this.live ? Infinity : this.t); const replay = this.ended && this.t !== Infinity && (this.play || this.t < S.end), busy = !this.ended, now = busy && !this.gone && scan.startedAt ? Math.max(S.end, (performance.now() - this.t0) / 1000) : S.t;
    q('badge').textContent = this.gone ? 'NOT CONNECTED' : replay ? 'REPLAY of a real scan' : scan.state === 'RUNNING' ? 'LIVE EXECUTION' : STATE_WORDS[scan.state].toUpperCase(); q('badge').dataset.s = this.gone ? 'off' : replay ? 'replay' : scan.state;
    q('play').hidden = !this.ended || S.end <= 0; const at = q<HTMLInputElement>('at'); at.max = String(S.end); if (document.activeElement !== at || this.play) at.value = String(S.t); q('pos').textContent = `${clock(S.t)} of ${clock(S.end)}`; q('go').textContent = this.play ? 'Pause' : replay ? 'Go on' : 'Replay'; const clk = this.el.querySelector('[data-clk]'); if (clk) clk.textContent = clock(now);
    const sig = [S.last, S.log.length, S.lines.length, this.map.pick, this.live, this.play, replay].join(); if (sig === this.sig) return; this.sig = sig;
    const run = S.running && (busy || replay), A = ARSENAL_AGENTS, steps = scan.steps.filter((s) => !s.na), cur = steps.filter((s) => S.steps.get(s.id)?.run), next = busy || replay ? steps.find((s) => !S.steps.has(s.id) && s.state !== 'unavailable') : undefined, hosts = [...S.cells.keys()];
    q('name').textContent = scan.name; q('lab').hidden = !scan.lab; q('stop').hidden = this.ended; if (this.ended) q<HTMLButtonElement>('stop').disabled = false; q('files').hidden = !this.ended || !this.hooks.report || !scan.startedAt; if (!q('files').innerHTML && this.hooks.report) q('files').innerHTML = `Report ${['pdf', 'html', 'csv', 'json'].map((x) => `<button type="button" data-file="${x}">${x.toUpperCase()}</button>`).join('')}${this.hooks.again ? '<button type="button" data-again>Scan again</button>' : ''}`;
    q('facts').innerHTML = ([['Target', scan.targetName === scan.targetValue || !scan.targetValue ? scan.targetName : `${scan.targetName}, ${scan.targetValue}`], ['Allowed', scan.scope], ['Time', ''], ...(cur.length ? [['Tool', [...new Set(cur.map((s) => s.tool))].join(', ')]] : []), ...(next ? [['Next', next.name]] : []), ['Place', placeWords(scan.targetValue)]] as string[][]).map(([a, b]) => `<div><dt>${a}</dt><dd${a === 'Time' ? ' data-clk' : ''} title="${esc(b)}">${a === 'Time' ? clock(now) : esc(b)}</dd></div>`).join('');
    q('ask').innerHTML = this.asks.map((a) => `<div class="ask"><b>${esc(a.title)}</b><p>${esc(a.text)}</p>${a.detail ? `<pre>${esc(a.detail)}</pre>` : ''}<button type="button" class="go" data-yes="${esc(a.id)}">Yes, do it</button><button type="button" data-no="${esc(a.id)}">No</button></div>`).join('');
    // ---- the map
    const sevOf = (f: { sev: Severity }) => f.sev === 'info' ? '' as const : f.sev, hitAt = (host: string, port?: number) => S.hits.filter((h) => h.host === host && (!port || h.port === port)).reduce<Severity | ''>((a, h) => worse(a, sevOf(h)), '');
    const device = (c: (typeof S.cells) extends Map<string, infer T> ? T : never): Neuron => ({ id: c.host, label: hostLabel(c.host, hosts), sev: hitAt(c.host), on: true, ports: [...c.ports.keys()].map((port) => ({ port, sev: hitAt(c.host, port) })) });
    const cells: Neuron[] = this.network ? [...S.cells.values()].map(device) : [...steps.map((s): Neuron => { const v = S.steps.get(s.id); return { id: `#${s.id}`, label: s.tool === 'FRIDAY' ? s.name.length > 24 ? `${s.name.slice(0, 22)}…` : s.name : s.tool, sev: S.hits.filter((h) => h.step === s.id).reduce<Severity | ''>((a, h) => worse(a, sevOf(h)), ''), on: !!v?.ended && s.state !== 'unavailable' && s.state !== 'failed', busy: !!v?.run, ports: [] }; }), ...[...S.cells.values()].filter((c) => c.ports.size).map(device)];
    this.map.show({ cells, run, said: S.said });
    const fresh = S.hits.filter((h) => h.n > this.told); if (fresh.length) { this.told = fresh[fresh.length - 1].n; const f = fresh.filter((h) => h.sev !== 'info').sort((a, b) => SEVERITIES.indexOf(a.sev) - SEVERITIES.indexOf(b.sev))[0]; if (f) { const d = this.finds.get(f.id), sure = d?.certainty ?? 'found'; this.map.hit(this.network || S.cells.get(f.host)?.ports.size ? f.host : `#${f.step}`, d?.title ?? f.title, `${sure} on ${f.host}${f.port ? `, port ${f.port}` : ''}`, f.sev); } }
    let ports = 0; for (const c of S.cells.values()) ports += c.ports.size; const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`, over = cells.length - MOST_CELLS;
    q('st').textContent = (['QUEUED', 'WAITING_APPROVAL'].includes(S.state) ? '' : S.stage) || (busy ? STATE_WORDS[scan.state] : scan.report); q('st2').textContent = [S.of ? `${S.done} of ${S.of} checks done` : '', S.pct !== undefined && run ? `${cur[0]?.tool ?? 'The tool'} says ${S.pct}%` : '', S.cells.size ? count(S.cells.size, 'device') : '', ports ? count(ports, 'open port') : ''].filter(Boolean).join(', ') + `. ${this.network ? 'A bright thread is an open port' : 'Each cell is one check'}${over > 0 ? `. ${over} more are not drawn` : ''}.`;
    q('bars').innerHTML = steps.length <= 24 ? steps.map((s) => { const v = S.steps.get(s.id); return `<i class="${v?.run ? 'now' : v?.ended ? s.state === 'failed' ? 'bad' : s.state === 'unavailable' ? 'left' : 'on' : ''}" title="${esc(s.name)}"></i>`; }).join('') : '';
    // ---- agents
    const last = S.log.at(-1)?.agent, over2 = S.state !== '' && SCAN_ENDED.has(S.state as Scan['state']), idle: string[] = [];
    q('agents').innerHTML = (Object.keys(A) as ArsenalAgent[]).map((id) => {
      const mine = steps.filter((s) => s.agent === id), e = S.agents.get(id), on = mine.filter((s) => S.steps.get(s.id)?.run), left = mine.filter((s) => !S.steps.has(s.id) && s.state !== 'unavailable'), failed = mine.length > 0 && mine.every((s) => s.state === 'failed' && S.steps.get(s.id)?.ended), late = id === 'verify' || id === 'report'; if (!e && !mine.length && !late) { idle.push(A[id].name.replace(/ Agent$/, '')); return ''; }
      const still = S.state === 'QUEUED' || S.state === 'WAITING_APPROVAL', [c, w] = still ? ['', 'Waiting'] : on.length ? ['run', 'Running'] : !over2 && e && last === id && !mine.length && (busy || replay) ? ['run', id === 'verify' ? 'Verifying' : 'Working'] : failed ? ['bad', 'Failed'] : !over2 && left.length ? ['', 'Waiting'] : e || mine.some((s) => S.steps.get(s.id)?.ended) ? ['fin', 'Completed'] : ['', over2 ? 'Not used' : 'Waiting'];
      return `<div class="ag ${c}"><i></i><b>${A[id].name}</b><span>${w}</span><small>${on.length ? `Tool: ${esc([...new Set(on.map((s) => s.tool))].join(', '))}. ` : ''}${esc((on.length ? S.steps.get(on[on.length - 1].id)?.last : e?.text)?.slice(0, 160) ?? (late && !over2 ? id === 'verify' ? 'Waits for the checks to end' : 'Waits for the verification' : A[id].does))}</small></div>`;
    }).join('') + (idle.length ? `<p class="none">Not needed here: ${idle.join(', ')}.</p>` : '');
    // ---- findings
    const pick = this.map.pick, hits = S.hits.filter((h) => !pick || (pick.startsWith('#') ? h.step === pick.slice(1) : h.host === pick)), cards = [...new Map(hits.map((h) => [h.id, h])).values()].map((h) => this.finds.get(h.id) ?? { id: h.id, title: h.title, severity: h.sev, certainty: 'unverified', asset: h.host, place: h.port ? `port ${h.port}` : undefined, risk: 0, tools: [] } as OpFinding).sort((a, b) => b.risk - a.risk || SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity)), real = cards.filter((f) => f.severity !== 'info'), notes = cards.filter((f) => f.severity === 'info'), pn = pick.startsWith('#') ? scan.steps.find((s) => s.id === pick.slice(1))?.name : pick;
    q('fh').textContent = real.length ? `Findings, ${real.length}` : 'Findings'; q('finds').innerHTML = (pick ? `<button type="button" class="all" data-all>Only ${esc(pn)}. Show all</button>` : '') + real.map((f) => findingCard(f, !!this.hooks.mark)).join('') + (real.length ? '' : `<p class="none">${this.ended && !replay ? scan.state === 'COMPLETED' ? 'These checks found no problem. That is not a promise that there is none.' : 'No finding was stored.' : 'Nothing found yet. A finding comes after a tool has ended and its result was read.'}</p>`) + (notes.length ? `<details data-notes ${this.openNotes ? 'open' : ''}><summary>${notes.length} ${notes.length === 1 ? 'note' : 'notes'} without a risk</summary>${notes.map((f) => findingCard(f, false)).join('')}</details>` : '') + (this.ended && !replay && scan.gaps?.length ? `<div class="gaps"><b>Not checked</b>${scan.gaps.map((x) => `<p>${esc(x)}</p>`).join('')}</div>` : '');
    // ---- terminal and timeline; a reader who scrolled up is left in peace
    const low = (e: HTMLElement) => e.scrollTop + e.clientHeight > e.scrollHeight - 60, o = q('out'), l = q('tl'), a = low(o), b = low(l), which = q<HTMLSelectElement>('which').value, list = S.lines.filter((e) => !which || e.step === which).slice(-700);
    o.innerHTML = list.length ? list.map((e) => `<div class="${e.k === 'launch' ? 'c' : e.k === 'exit' ? e.exit === 0 ? 'x' : 'r' : e.k === 'error' || e.err ? 'r' : e.k === 'recover' ? 'd' : ''}">${esc(e.text)}</div>`).join('') : '<p class="none">No tool has printed anything yet.</p>';
    l.innerHTML = S.log.slice(-500).map((e) => `<div class="e ${e.k}${e.sev ? ` ${e.sev}` : ''}"><time>${e.t.toFixed(1)} s</time><span>${esc(e.text)}${e.own ? ' <small>(Friday’s own plan)</small>' : ''}</span></div>`).join(''); if (a) o.scrollTop = 1e6; if (b) l.scrollTop = 1e6;
  }
}

export function findingCard(f: OpFinding, marks: boolean) {
  const facts = [f.cve?.length ? f.cve.slice(0, 4).join(', ') + (f.cve.length > 4 ? ` and ${f.cve.length - 4} more` : '') : '', f.cvss ? `CVSS ${f.cvss}` : '', f.epss !== undefined ? `EPSS ${(f.epss * 100).toFixed(1)}%` : ''].filter(Boolean).join(', ');
  return `<article class="f ${f.severity}"><b>${esc(f.title)}</b><span><em>${SEV_WORDS[f.severity]}</em>, ${esc(f.asset)}${f.place ? ` ${esc(f.place)}` : ''}</span>${f.kev ? '<p class="kev">Attackers use this weakness now (CISA KEV).</p>' : ''}${f.why ? `<p>${esc(f.why)}</p>` : ''}${f.fix ? `<p><strong>Fix:</strong> ${esc(f.fix)}</p>` : ''}${facts ? `<p>${esc(facts)}</p>` : ''}<p class="sure">${SURE_WORDS[f.certainty] ?? f.certainty}.${f.tools.length ? ` Seen by ${esc(f.tools.join(', '))}.` : ''}</p>${f.evidence ? `<details><summary>Evidence</summary><pre>${esc(f.evidence)}</pre></details>` : ''}${marks && f.id ? `<div class="marks">${f.state && f.state !== 'open' ? `<button type="button" data-id="${esc(f.id)}" data-mark="open">Marked as ${({ fixed: 'fixed', accepted: 'accepted', false: 'false alarm', gone: 'gone' } as Record<string, string>)[f.state]}. Open again</button>` : [['fixed', 'Fixed'], ['accepted', 'Accept the risk'], ['false', 'False alarm']].map(([k, w]) => `<button type="button" data-id="${esc(f.id)}" data-mark="${k}">${w}</button>`).join('')}</div>` : ''}</article>`;
}
