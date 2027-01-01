/**
 * Project ECHO: makes skills that are missing, makes weak ones better, and keeps, shares and shows all of them.
 *
 * It uses what is already there: the agents and ports of Mission Control, the isolated room, the one skill library.
 * A skill counts as learned only when `library.add` was reached, which happens only after its tests passed in the room.
 * A working skill is never replaced without the person's yes, and ECHO never writes to FRIDAY's own program files.
 */
import { CancellationScope, isCancelledError } from "../../agent/cancellation";
import { redactText } from "../../shared/redact";
import { askAgent } from "../agents";
import { abilities } from "../capabilities";
import { develop, score, type FactoryPorts } from "../factory";
import { hostOf, markOf, runSkill, seal, type Proposal, type Skill, type SkillDraft, type SkillLibrary, type SkillRun } from "../skills";
import { MissionFault, type AgentId, type MissionPorts } from "../types";
import { audit } from "./audit";
import { decide } from "./discover";
import { pack, take, type SkillFile, type SkillPackage, type Taken } from "./share";
import { ECHO_TEAM, type EchoAgent } from "./team";

export const JOB_STATES = ["QUEUED", "ANALYZING", "RESEARCHING", "WRITING", "TESTING", "CHECKING", "WAITING_APPROVAL", "REGISTERED", "REUSED", "READY", "NOT_POSSIBLE", "FAILED", "CANCELLED"] as const;
export type JobState = (typeof JOB_STATES)[number];
/** REGISTERED: a new tested skill. REUSED: a kept skill passed its tests again. READY: FRIDAY already has a tool for it. */
export const JOB_ENDED: ReadonlySet<JobState> = new Set<JobState>(["WAITING_APPROVAL", "REGISTERED", "REUSED", "READY", "NOT_POSSIBLE", "FAILED", "CANCELLED"]);
export interface EchoJob { id: string; kind: "learn" | "improve"; by: "person" | "mission" | "echo"; want: string; state: JobState; at: string; endedAt?: string; skill?: string; calls: number; tries: number; report: string; steps: Array<{ at: string; agent: EchoAgent; text: string }> }
/** The actual status, for missions and everyone else. There is no "success" without a registered skill. */
export interface EchoResult { status: Extract<JobState, "REGISTERED" | "REUSED" | "WAITING_APPROVAL" | "FAILED">; skill?: Skill; reason: string }
export interface EchoRequest extends FactoryPorts { want: string; objective: string; madeFor: string; /** Id of a skill to make better. */ improve?: string; /** The person's yes to a better version, while the mission waits. */ approve?(s: Skill, p: Proposal): Promise<boolean>; help?: string }
export interface EchoLimits { tries: number; calls: number; jobMs: number; autoPerDay: number }

const KEEP_JOBS = 30, KEEP_LOG = 120, BATCH = 120_000;
const text = (e: unknown) => redactText(e instanceof Error ? e.message : String(e), 500);

export class Echo {
  private jobs: EchoJob[] = []; private log: Array<{ at: string; text: string }> = [];
  private auto = true; private today = { day: "", n: 0 }; private refused: string[] = [];
  private readonly running = new Map<string, CancellationScope>(); private chain: Promise<unknown> = Promise.resolve(); private readonly ends = new Map<string, Array<(j: EchoJob) => void>>();
  private readonly listeners = new Set<() => void>();
  /** Called when something the person or ECHO itself started has ended. */
  onEnd?: (j: EchoJob) => void;
  readonly limits: EchoLimits;

  constructor(private readonly ports: MissionPorts, readonly library: SkillLibrary, private readonly root: CancellationScope, private readonly busy: () => boolean, private readonly save: () => void, limits: Partial<EchoLimits> = {}) {
    this.limits = { tries: 3, calls: 14, jobMs: 10 * 60_000, autoPerDay: 2, ...limits };
  }

  load(skills: unknown, raw: unknown) {
    const e = (raw && typeof raw === "object" ? raw : {}) as Partial<ReturnType<Echo["data"]>>;
    this.library.load(skills, e.gone);
    this.jobs = (Array.isArray(e.jobs) ? e.jobs : []).filter((j) => j?.id && Array.isArray(j.steps)).slice(0, KEEP_JOBS);
    for (const j of this.jobs) if (!JOB_ENDED.has(j.state)) { j.state = "FAILED"; j.report = "FRIDAY was closed while this was running. Nothing was registered."; j.endedAt = new Date().toISOString(); }
    this.log = Array.isArray(e.log) ? e.log.slice(0, KEEP_LOG) : []; this.auto = e.auto !== false; this.refused = Array.isArray(e.refused) ? e.refused.slice(-200) : []; if (e.today?.day) this.today = e.today;
  }
  data() { return { jobs: this.jobs, log: this.log, auto: this.auto, today: this.today, refused: this.refused, gone: this.library.gone }; }
  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  /** Changes when the set of known skill versions does, so the other device knows when to ask. */
  get rev(): string { let a = 5381; for (const c of this.have().join()) a = (Math.imul(a, 33) ^ c.charCodeAt(0)) >>> 0; return a.toString(36); }
  private changed() { this.save(); for (const f of this.listeners) { try { f(); } catch { /* a window must not stop the work */ } } }
  private note(what: string, kind: "action" | "error" | "permission" | "recovery" = "action") { const t = redactText(what, 300); this.log = [{ at: new Date().toISOString(), text: t }, ...this.log].slice(0, KEEP_LOG); this.ports.audit?.("echo", kind, `ECHO: ${t}`); }

  // ---- making and improving -------------------------------------------------------

  /** The structured way in for missions: a need goes in, the real outcome comes out. Throws only for a stop, or when the AI service cannot go on. */
  async request(r: EchoRequest, signal: AbortSignal): Promise<EchoResult> { return this.make(this.job(r.improve ? "improve" : "learn", "mission", r.want), r, signal); }

  private async make(j: EchoJob, r: EchoRequest, signal: AbortSignal): Promise<EchoResult> {
    const old = r.improve ? this.library.get(r.improve) : undefined;
    const end = (state: EchoResult["status"], reason: string, skill?: Skill): EchoResult => { j.skill = skill?.id ?? j.skill; this.finish(j, state, reason); return { status: state, skill, reason }; };
    try {
      this.state(j, "WRITING", "code", `${old ? `Writing a better version of "${old.name}"` : "Writing the skill and its tests"}.`);
      const from = old?.seal;
      const b = await develop({ what: r.want, objective: r.objective, madeFor: r.madeFor, tries: this.limits.tries, old, help: r.help }, this.library, {
        getJson: this.ports.getJson,
        think: (agent, prompt, review) => { j.calls += 1; if (agent === "builder") { j.tries += 1; if (j.tries > 1) this.state(j, "WRITING", "code", `Writing try ${j.tries}.`); } else this.state(j, "CHECKING", "testing", "A second agent judges the real results."); return r.think(agent, prompt, review); },
        allow: async (host, d) => { const yes = await r.allow(host, d); this.note(`${yes ? "Allowed" : "Refused"}: contact with ${host}`, "permission"); return yes; },
        tell: (t, agent) => { if (agent === "testing") this.state(j, "TESTING", agent, t); else this.step(j, agent || "testing", t); r.tell(t, agent); },
        failed: (error, fix) => { this.step(j, "debugging", `${error.split("\n")[0]}${fix ? ` ${fix}.` : ""}`); r.failed(error, fix); },
      }, signal);
      if (!old) {
        const s = this.library.add(b.draft, r.madeFor);
        this.step(j, "registry", `Kept as "${s.id}", version 1, with ${s.tests.length} passed tests.`); this.note(`Registered the skill ${s.id} after ${b.tries} ${b.tries === 1 ? "try" : "tries"}`);
        return end("REGISTERED", `New skill tested and kept: ${s.name}. ${s.does}`, s);
      }
      if (old.seal !== from || this.library.get(old.id) !== old) return end("FAILED", "The skill was changed or removed while the better version was being made.");
      if (seal(b.draft) === old.seal) return end("FAILED", "The result is the same as the version that is already here.", old);
      const p: Proposal = { draft: b.draft, why: redactText(r.want, 300), at: new Date().toISOString(), tests: b.draft.tests.length, before: b.before!, after: b.after, from: "echo" };
      this.step(j, "optimization", `On the same cases the old version passes ${p.before.passed} of ${p.before.of} (${p.before.ms} ms), the new one ${p.after.passed} of ${p.after.of} (${p.after.ms} ms).`);
      old.next = p;
      if (!r.approve) return end("WAITING_APPROVAL", `A better version of "${old.name}" passed its tests and waits for your yes. Until then the version you have stays in use.`, old);
      this.state(j, "CHECKING", "registry", "Waiting for your yes to the better version."); this.changed();
      if (!(await r.approve(old, p))) { await this.refuse(old.id); return end("FAILED", "You did not approve the better version, so nothing was changed."); }
      const done = await this.approve(old.id); return end("REGISTERED", done, this.library.get(old.id));
    } catch (e) {
      if (isCancelledError(e) || signal.aborted) { this.finish(j, "CANCELLED", "Stopped. Nothing was registered."); throw e; }
      const why = text(e);
      // No key, no quota left: another need would end in the same way, so the mission has to know.
      if (e instanceof MissionFault && !/did not allow contact/.test(e.message)) { this.finish(j, "FAILED", why); throw e; }
      return end("FAILED", why);
    }
  }

  /** "Learn to do this." Looks first at what is here; makes something only when nothing fits. */
  learn(want: string, by: EchoJob["by"] = "person"): EchoJob {
    const w = want.trim(); if (w.length < 4) throw new Error("Say what the skill should do."); if (w.length > 2000) throw new Error("Describe the skill in fewer than 2,000 characters.");
    return this.start("learn", by, w, async (j, own, signal) => {
      this.state(j, "ANALYZING", "architect", "Looking at what FRIDAY already has for this.");
      const have = abilities(this.ports, this.library), kept = this.library.find(w, 3); if (kept.length) this.step(j, "research", `Similar skills here: ${kept.map((s) => s.name).join(", ")}.`);
      const d = (await decide(this.ports, have, w, [{ id: "need-1", what: w }], (prompt) => own.think("discovery", prompt)))[0] ?? { action: "build" as const, id: "need-1" };
      const found = d.use ? have.find((a) => a.id === d.use || a.id.split(":")[1] === d.use) : undefined;
      if (d.action === "use" && found?.kind === "skill") {
        const s = this.library.get(found.id)!; this.state(j, "TESTING", "testing", `"${s.name}" covers this. Running its tests again.`);
        if (s.url || (await this.library.test(s, this.ports.getJson, signal, "before use")).ok) { j.skill = s.id; this.finish(j, "REUSED", `FRIDAY already has this: "${s.name}". ${s.url ? "" : `Its ${s.tests.length} tests passed again. `}No new skill was needed.`); return; }
        this.step(j, "testing", "It no longer passes, so it is not used.");
      } else if (d.action === "use" && found) { this.finish(j, "READY", `FRIDAY can already do this with "${found.name}". No new skill was needed.`); return; }
      if (d.action === "missing") { this.finish(j, "NOT_POSSIBLE", `This cannot become a skill here. ${d.limitation || "Nothing on this device covers it."}${d.alternative ? ` Instead: ${d.alternative}` : ""}`); return; }
      let help = "";
      if (d.research?.trim() && this.ports.search) {
        this.state(j, "RESEARCHING", "research", `Searching the web for: ${d.research.trim()}`); j.calls += 1;
        try { const r = await this.ports.search(d.research.trim(), signal); help = `${r.text.slice(0, 5000)}\nSources: ${r.sources.slice(0, 5).map((s) => s.url).join(", ")}`; this.step(j, "research", `Found ${r.sources.length} ${r.sources.length === 1 ? "source" : "sources"}.`); } catch (e) { if (signal.aborted || e instanceof MissionFault) throw e; this.step(j, "research", `The search did not work (${text(e)}). Going on without it.`); }
      }
      await this.make(j, { ...own, want: d.build?.trim() || w, objective: w, madeFor: "echo", help, ...(d.action === "improve" && found?.kind === "skill" ? { improve: found.id } : {}) }, signal);
    });
  }

  /** Works on a better version. It only becomes the one in use after the person's yes. */
  improve(id: string, how = "", by: EchoJob["by"] = "person"): EchoJob {
    const s = this.need(id); if (s.status === "waiting") throw new Error("Approve or refuse this skill first."); if (s.next) throw new Error("A better version is already waiting for your answer.");
    const wrong = this.ownFailures(s);
    return this.start("improve", by, how.trim().slice(0, 1000) || (wrong.length ? `Repair "${s.name}": ${wrong[wrong.length - 1].error}` : `Make "${s.name}" more reliable: cover the edge cases it does not handle yet.`), async (j, own, signal) => { j.skill = s.id; s.tried = s.rev || 1; await this.make(j, { ...own, want: j.want, objective: s.does, madeFor: "echo", improve: s.id }, signal); }, s.id);
  }

  private start(kind: EchoJob["kind"], by: EchoJob["by"], want: string, work: (j: EchoJob, own: FactoryPorts, signal: AbortSignal) => Promise<void>, skill?: string): EchoJob {
    if (this.jobs.filter((j) => !JOB_ENDED.has(j.state)).length >= 5) throw new Error("ECHO is still working on earlier requests. Let one finish or stop one first.");
    if (skill && this.jobs.some((j) => j.skill === skill && !JOB_ENDED.has(j.state))) throw new Error("ECHO is already working on this skill.");
    const j = this.job(kind, by, want); if (skill) j.skill = skill;
    const scope = this.root.child(`echo:${j.id}`); this.running.set(j.id, scope);
    // One at a time, so that two jobs never fight over the AI quota.
    this.chain = this.chain.then(async () => {
      if (scope.cancelled) { this.finish(j, "CANCELLED", "Stopped before it started."); return; }
      const clock = setTimeout(() => scope.cancel("time limit"), this.limits.jobMs); (clock as { unref?: () => void }).unref?.();
      const own: FactoryPorts = {
        think: (agent: AgentId, prompt, review) => { if (agent === "discovery") j.calls += 1; if (j.calls > this.limits.calls) throw new MissionFault(`ECHO used its ${this.limits.calls} AI calls for this and stopped.`); return scope.race(askAgent(this.ports, agent, prompt, scope.signal, review)); },
        allow: (host, d) => this.ask("Connect a new service", `Let the new skill "${d.name}" read from ${host}?`, { service: host, address: d.url || "", does: d.does }, scope.signal), tell: () => {}, failed: () => {},
      };
      try { await work(j, own, scope.signal); }
      catch (e) {
        if (scope.reason === "time limit") this.finish(j, "FAILED", `Not finished within ${Math.round(this.limits.jobMs / 60_000)} minutes, so ECHO stopped. Nothing was registered.`);
        else if (!JOB_ENDED.has(j.state)) { if (isCancelledError(e) || scope.cancelled) this.finish(j, "CANCELLED", "Stopped. Nothing was registered."); else this.finish(j, "FAILED", text(e)); }
      } finally { clearTimeout(clock); }
    }).finally(() => { this.running.delete(j.id); scope.dispose(); this.tellEnd(j); });
    return structuredClone(j);
  }
  cancel(id: string): boolean { const s = this.running.get(id); if (!s) return false; s.cancel("stopped by the person"); const j = this.jobs.find((x) => x.id === id); if (j?.state === "QUEUED") this.finish(j, "CANCELLED", "Stopped before it started."); return true; }
  cancelAll(reason = "stopped") { for (const s of this.running.values()) s.cancel(reason); }
  ended(id: string): Promise<EchoJob> { const j = this.jobs.find((x) => x.id === id); if (!j) return Promise.reject(new Error("This request was not found.")); if (!this.running.has(id)) return Promise.resolve(structuredClone(j)); return new Promise((done) => this.ends.set(id, [...(this.ends.get(id) || []), done])); }
  private tellEnd(j: EchoJob) { for (const f of this.ends.get(j.id) || []) f(structuredClone(j)); this.ends.delete(j.id); try { this.onEnd?.(structuredClone(j)); } catch { /* telling somebody must not stop the next job */ } }

  private async ask(title: string, description: string, details: Record<string, unknown>, signal: AbortSignal): Promise<boolean> {
    if (this.ports.policy("NETWORK_API", { detail: String(details.service || "") }) === "deny") return false;
    return this.ports.ask({ missionId: "echo", capability: "NETWORK_API", title, description, details }, signal);
  }

  // ---- self-improvement -------------------------------------------------------------

  private ownFailures(s: Skill): SkillRun[] { return (s.runs || []).filter((r) => !r.ok && r.rev === (s.rev || 1) && r.kind !== "input" && r.kind !== "service"); }
  /** After real work: goes back from a version that keeps failing, and repairs a failure that came back. Bounded, and never while a mission runs. */
  lookAfter(): void {
    this.changed(); if (!this.auto || this.busy()) return;
    for (const s of this.library.data()) if (s.status !== "waiting" && s.status !== "disabled") {
      const wrong = this.ownFailures(s), last = s.history?.[0], good = (v: { uses: number; failures: number }) => v.uses > v.failures && !(v.failures >= 3 && v.failures * 2 > v.uses);
      if (wrong.length >= 2 && s.failures * 2 > s.uses && last && good(last)) { void this.restore(s.id, last.rev, "The newer version failed again and again").catch((e) => this.note(`Could not go back for ${s.id}: ${text(e)}`, "error")); continue; }
      const kinds = wrong.map((r) => r.kind), again = kinds.some((k, i) => kinds.indexOf(k) !== i), day = new Date().toISOString().slice(0, 10);
      if (!again || s.next || s.tried === (s.rev || 1) || this.jobs.some((j) => !JOB_ENDED.has(j.state))) continue;
      if (this.today.day !== day) this.today = { day, n: 0 };
      if (this.today.n >= this.limits.autoPerDay) continue;
      this.today.n += 1; this.note(`"${s.name}" failed ${wrong.length} times in real use, so ECHO works on a better version`, "recovery");
      try { this.improve(s.id, "", "echo"); } catch { /* somebody was faster */ }
      return;
    }
  }
  setAuto(on: boolean) { this.auto = on; this.note(`Improving by itself was switched ${on ? "on" : "off"}`); this.changed(); return { auto: on }; }

  // ---- the library, as the person uses it ---------------------------------------------

  private need(id: string): Skill { const s = this.library.get(id); if (!s) throw new Error("This skill was not found."); return s; }
  private get signal() { return this.root.signal; }
  private async passes(d: SkillDraft, s: Skill | undefined, why: string): Promise<void> {
    const t = await this.library.test(d, this.ports.getJson, this.signal, why), bad = t.runs.find((r) => r.error); if (!t.ok) throw new Error(`Its tests do not pass: ${bad ? `${bad.name}: ${bad.error}` : "there are none"}`);
    if (s) { const trial = this.library.with(s.id, d); for (const u of trial.above(s.id)) if (!(await trial.test(u, this.ports.getJson, this.signal, why)).ok) throw new Error(`"${u.name}" uses this skill and would stop working.`); }
  }
  /** The person's yes: to a better version, or to a skill that came from outside. Tested once more, because other skills may have changed. */
  async approve(id: string): Promise<string> {
    const s = this.need(id); let said: string;
    if (s.next) { const p = s.next, at = s.seal; await this.passes(p.draft, s, "approval"); if (s.seal !== at || s.next !== p) throw new Error("The skill changed meanwhile. Look at it again."); this.library.change(s, p.draft, p.why); said = `"${s.name}" is now version ${s.rev}. The earlier version is kept.`; }
    else if (s.status === "waiting") { await this.passes(s, undefined, "approval"); delete s.status; delete s.why; s.tested = { ...s.tested, [this.library.device]: new Date().toISOString() }; said = `"${s.name}" passed its tests and can be used.`; }
    else throw new Error("Nothing waits for your answer here.");
    this.note(`Approved: ${said}`, "permission"); this.changed(); return said;
  }
  async refuse(id: string): Promise<string> {
    const s = this.need(id);
    if (s.next) { delete s.next; this.note(`Refused a new version of ${s.id}`, "permission"); this.changed(); return `"${s.name}" stays as it is.`; }
    if (s.status !== "waiting") throw new Error("Nothing waits for your answer here.");
    this.library.remove(s.id); this.note(`Refused the skill ${s.id}`, "permission"); this.changed(); return `"${s.name}" was not kept.`;
  }
  disable(id: string): string { const s = this.need(id); if (s.status === "waiting") throw new Error("Approve or refuse this skill first."); s.status = "disabled"; this.note(`Switched off ${s.id}`); this.changed(); return `"${s.name}" is switched off.`; }
  async enable(id: string): Promise<string> { const s = this.need(id); if (s.status !== "disabled") throw new Error("This skill is not switched off."); await this.passes(s, undefined, "switch on"); delete s.status; this.note(`Switched on ${s.id}`); this.changed(); return `"${s.name}" passed its tests and is switched on.`; }
  remove(id: string): boolean { const s = this.library.get(id); if (!s) return false; this.library.remove(s.id); this.note(`Removed ${s.id}`); this.changed(); return true; }
  /** An earlier version comes back as the newest one, after its tests passed again. Nothing in the history is lost. */
  async restore(id: string, rev: number, why = ""): Promise<string> {
    const s = this.need(id), v = s.history?.find((x) => x.rev === rev); if (!v) throw new Error(`Version ${rev} is no longer kept.`); if (s.status === "waiting") throw new Error("Approve or refuse this skill first.");
    // A skill that it used may have moved on since; take the version that is here now, if the tests agree.
    const d = structuredClone(v.draft); if (d.needs) d.needs = d.needs.map((n) => ({ ...n, seal: this.library.get(n.id)?.seal ?? n.seal }));
    await this.passes(d, s, "restore"); this.library.change(s, d, `Version ${rev} restored${why ? `. ${why}` : ""}`); this.note(`Restored version ${rev} of ${s.id}${why ? ` (${why})` : ""}`, "recovery"); this.changed(); return `Version ${rev} of "${s.name}" passed its tests and is in use again, as version ${s.rev}.`;
  }
  async test(id: string): Promise<{ ok: boolean; text: string }> {
    const s = this.need(id); if (s.url && s.status === "waiting") throw new Error("Approve this skill first. Its tests contact a web service.");
    const t = await this.library.test(s, this.ports.getJson, this.signal, "test again"), r = score(t.runs), bad = t.runs.find((x) => x.error);
    if (t.ok) { s.tested = { ...s.tested, [this.library.device]: new Date().toISOString() }; this.changed(); }
    this.note(`Tested ${s.id}: ${r.passed} of ${r.of} passed`); return { ok: t.ok, text: `${r.passed} of ${r.of} tests passed.${bad ? ` ${bad.name}: ${bad.error}` : ""}` };
  }
  /** Runs one skill for the person, outside a mission. */
  async use(id: string, input: unknown): Promise<unknown> {
    const s = this.need(id); if (!this.library.ready(s)) throw new Error(`"${s.name}" is not ready: ${this.library.view(s).why}`);
    const host = hostOf(s.url); if (host) { const can = this.ports.policy("NETWORK_API", { detail: host }); if (can === "deny" || (can === "ask" && !(await this.ask("Use a web service", `Send this request to ${host}?`, { service: host, input: JSON.stringify(input).slice(0, 500) }, this.signal)))) throw new Error("This web service was not allowed."); }
    const began = performance.now(), ms = () => Math.round(performance.now() - began);
    try { const out = await runSkill(s, input, this.ports.getJson, this.signal, this.library.room("use")); this.library.used(s, true, { ms: ms() }); return out; }
    catch (e) { this.library.used(s, false, { ms: ms(), error: e, input }); throw e; }
    finally { this.lookAfter(); }
  }

  // ---- files and the other device ---------------------------------------------------------

  export(ids?: string[]): SkillFile { return { format: "friday-skills", version: 1, skills: pack(this.library, ids?.length ? ids.map((id) => this.need(id)) : this.library.data().filter((s) => s.status !== "waiting")) }; }
  async import(raw: unknown): Promise<Taken[]> {
    const f = raw as Partial<SkillFile>; if (f?.format !== "friday-skills" || f.version !== 1 || !Array.isArray(f.skills)) throw new Error("This is not a file with FRIDAY skills."); if (f.skills.length > 50) throw new Error("A file can hold up to 50 skills.");
    return this.takeAll(f.skills, null);
  }
  private async takeAll(list: unknown[], own: "pc" | "phone" | null): Promise<Taken[]> {
    const out: Taken[] = [];
    for (const p of list) { let r: Taken; try { r = await take(p, this.library, own, !!this.ports.getJson, this.signal); } catch (e) { r = { id: "", name: "A skill", result: "refused", why: text(e) }; }
      if (r.result === "refused" && own && typeof (p as SkillPackage)?.seal === "string") this.refused = [...this.refused, markOf(p as SkillPackage).slice(0, 90)].slice(-200);
      if (r.result !== "same") this.note(`${own ? "From your other device" : "Import"}: ${r.name}: ${r.result}. ${r.why}`, r.result === "refused" ? "error" : "action"); out.push(r); }
    if (out.length) this.changed(); return out;
  }
  /** Everything this device knows or does not want, as fingerprints. */
  private have(): string[] { return [...new Set([...this.library.data().flatMap((s) => [markOf(s), ...(s.was || [])]), ...this.library.gone, ...this.refused])]; }
  /** What to send to the person's other device: only tested skills in use, and only what it does not know. Skills with a web service stay, because that permission belongs to one device. */
  offer(theirs: unknown): { have: string[]; send: SkillPackage[] } {
    const known = new Set(Array.isArray(theirs) ? theirs.map(String) : []), send: SkillPackage[] = [], left = new Set<string>(); let room = BATCH;
    if (Array.isArray(theirs)) for (const p of pack(this.library, this.library.data().filter((s) => !s.url && this.library.ready(s)))) { const size = JSON.stringify(p).length; if (known.has(markOf(p))) continue; if (size > room || p.draft.needs?.some((n) => left.has(n.seal))) { left.add(p.seal); continue; } room -= size; send.push(p); }
    return { have: this.have(), send };
  }
  receive(list: unknown, from: "pc" | "phone"): Promise<Taken[]> { return Array.isArray(list) && list.length ? this.takeAll(list.slice(0, 60), from) : Promise.resolve([]); }

  // ---- what people see ------------------------------------------------------------------------

  private job(kind: EchoJob["kind"], by: EchoJob["by"], want: string): EchoJob {
    const j: EchoJob = { id: `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, kind, by, want: redactText(want, 600), state: "QUEUED", at: new Date().toISOString(), calls: 0, tries: 0, report: "", steps: [] };
    const live = this.jobs.filter((x) => !JOB_ENDED.has(x.state)); this.jobs = [j, ...live, ...this.jobs.filter((x) => JOB_ENDED.has(x.state))].slice(0, Math.max(KEEP_JOBS, live.length + 1)); this.changed(); return j;
  }
  private step(j: EchoJob, agent: EchoAgent, what: string) { j.steps.push({ at: new Date().toISOString(), agent, text: redactText(what, 300) }); if (j.steps.length > 40) j.steps.splice(0, j.steps.length - 40); this.changed(); }
  private state(j: EchoJob, state: JobState, agent: EchoAgent, what: string) { j.state = state; this.step(j, agent, what); }
  private finish(j: EchoJob, state: JobState, report: string) { if (JOB_ENDED.has(j.state)) return; j.state = state; j.report = redactText(report, 600); j.endedAt = new Date().toISOString(); this.note(`${j.kind === "learn" ? "Learn" : "Improve"} "${j.want.slice(0, 80)}": ${state}`, state === "FAILED" ? "error" : "action"); this.changed(); }

  /** One skill with everything that is known about it. */
  skill(id: string) { const s = this.need(id); return { ...this.library.view(s), code: s.code, input: s.input, output: s.output, address: s.url || "", testCases: s.tests, runs: [...(s.runs || [])].reverse().map(({ input: _i, ...r }) => r), findings: audit(s), usedBy: this.library.usedBy(s.id).map((u) => u.name), proposed: s.next?.draft.code, page: this.page(s) }; }
  /** The documentation agent: a page made only from facts that were tested or counted. */
  private page(s: Skill): string {
    const v = this.library.view(s), t = s.tests[0];
    return [`# ${s.name}`, "", s.does, "", `- Version ${v.rev}, ${v.updatedAt.slice(0, 10)}, ${v.status}`, `- Tested on: ${v.devices.map((d) => d === "pc" ? "PC" : "phone").join(", ") || "not yet"}`, `- Permissions: ${v.host ? `reads from ${v.host}` : "none"}`, `- Uses: ${v.needs.join(", ") || "no other skill"}`, `- Real use: ${v.uses ? `${v.uses - v.failures} of ${v.uses} worked` : "not used yet"}`, "", "## Example", "", "Input:", "```json", JSON.stringify(t?.input, null, 2), "```", ...(t?.expect !== undefined ? ["Result:", "```json", JSON.stringify(t.expect, null, 2), "```"] : []), "", "## Tests", "", ...s.tests.map((x) => `- ${x.name}`), ...(s.history?.length ? ["", "## Earlier versions", "", ...s.history.map((h) => `- Version ${h.rev}, ${h.at.slice(0, 10)}${h.why ? `: ${h.why}` : ""}`)] : [])].join("\n");
  }
  /** A few lines for the person's other device. */
  brief() { const v = this.view(); return { counts: v.counts, jobs: this.jobs.slice(0, 3).map((j) => ({ want: j.want.slice(0, 160), state: j.state, report: j.report.slice(0, 300) })), skills: v.skills.slice(0, 60).map((s) => ({ name: s.name, does: s.does.slice(0, 200), host: s.host, status: s.status })) }; }
  view() {
    const skills = this.library.list(), runs = this.library.data().flatMap((s) => (s.runs || []).map((r) => ({ skill: s.name, at: r.at, ok: r.ok, ms: r.ms, rev: r.rev, error: r.error }))).sort((a, b) => b.at.localeCompare(a.at)), ever = skills.flatMap((s) => [s, ...s.versions]), uses = ever.reduce((n, s) => n + s.uses, 0), failures = ever.reduce((n, s) => n + s.failures, 0);
    return {
      device: this.library.device, auto: this.auto,
      counts: { total: skills.length, verified: skills.filter((s) => s.status === "verified").length, developing: this.jobs.filter((j) => !JOB_ENDED.has(j.state)).length, waiting: skills.filter((s) => s.status === "waiting" || s.next).length, failing: skills.filter((s) => s.status === "failing").length, disabled: skills.filter((s) => s.status === "disabled").length },
      skills, jobs: structuredClone(this.jobs), lab: this.library.lab.view(), stats: { uses, failures, calls: this.jobs.reduce((n, j) => n + j.calls, 0) }, runs: runs.slice(0, 20),
      security: this.library.data().flatMap((s) => audit(s).map((f) => ({ skill: s.name, finding: f }))), team: ECHO_TEAM.map(({ id, name, how, does }) => ({ id, name, how, does })), log: this.log.slice(0, 40), services: this.ports.services?.list().length ?? 0,
    };
  }
}
export type EchoView = ReturnType<Echo["view"]>;
