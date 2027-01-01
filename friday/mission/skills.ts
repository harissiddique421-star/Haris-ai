/**
 * The skill library: small functions FRIDAY made for itself, tested and kept.
 *
 * A skill is data in, data out. Its code only ever runs in the isolated room
 * (sandbox.ts). A skill that reads a public service names one https address; the
 * app fetches that address, the code itself never reaches the internet. Only a
 * skill whose tests passed is kept, and its tests run again before each mission
 * that wants it.
 *
 * Since Project ECHO a skill has versions, a history of its runs, a state, and it
 * may use other skills. Every new field is optional, so older libraries load.
 */
import { validateJson, type JsonSchema } from "../shared/jsonSchema";
import { audit } from "./echo/audit";
import { Lab } from "./echo/lab";
import { redactText } from "../shared/redact";
import { words } from "./dna";

/** The device a skill was tested on. A skill counts as working only where its tests passed. */
export type Device = "pc" | "phone";
/** Another skill that the code calls as use("as", input), fixed to the version that was tested. */
export interface SkillRef { id: string; as: string; seal: string }
export type RunKind = "input" | "service" | "timeout" | "memory" | "result" | "error";
export interface SkillRun { at: string; rev: number; ok: boolean; ms: number; kind?: RunKind; error?: string; /** Kept on this device only, to repair the skill. */ input?: string }
export interface SkillVersion { rev: number; draft: SkillDraft; seal: string; at: string; why: string; uses: number; failures: number }
/** A better version that waits for the person's yes. */
export interface Proposal { draft: SkillDraft; why: string; at: string; tests: number; before: { passed: number; of: number; ms: number }; after: { passed: number; of: number; ms: number }; from: "echo" | Device }
export interface SkillTest { name: string; input: unknown; expect?: unknown }
export interface Skill {
  version: 1; id: string; name: string; does: string;
  input: JsonSchema; output: JsonSchema;
  code: string;
  /** Public https address with {placeholders}, read with GET and without a key. */
  url?: string;
  tests: SkillTest[];
  /** Fingerprint of what was tested. A skill that was changed afterwards is not used. */
  seal: string;
  madeFor: string; madeAt: string; uses: number; failures: number; lastUsedAt?: string;
  // Since Project ECHO.
  needs?: SkillRef[]; category?: string; rev?: number; updatedAt?: string;
  /** Missing = verified. "waiting" needs the person's yes, "disabled" was switched off. */
  status?: "verified" | "waiting" | "disabled"; why?: string;
  /** When its tests passed, on each device. Missing = made here before this was written down. */
  tested?: Partial<Record<Device, string>>;
  history?: SkillVersion[]; runs?: SkillRun[]; next?: Proposal;
  /** Marks of its earlier versions, to tell an update from a different skill of the same name. */
  was?: string[];
  origin?: "made" | "imported" | Device; notes?: string[];
  /** The version ECHO already tried to improve by itself. */
  tried?: number;
}
export type SkillDraft = Pick<Skill, "name" | "does" | "input" | "output" | "code" | "url" | "tests" | "needs" | "category">;
export interface SkillView { id: string; name: string; does: string; host: string; tests: number; uses: number; failures: number; madeAt: string; ready: boolean; rev: number; category: string; status: "verified" | "waiting" | "disabled" | "failing"; why: string; updatedAt: string; origin: string; devices: Device[]; needs: string[]; avgMs: number | null; next?: { why: string; before: Proposal["before"]; after: Proposal["after"]; tests: number; host: string }; versions: Array<{ rev: number; at: string; why: string; uses: number; failures: number }> }

const MAX_SKILLS = 120, MAX_CODE = 20_000, MAX_RUNS = 20, MAX_VERSIONS = 5;
export const skillId = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

/** Not a signature: it notices a damaged or edited file, not an attacker who can also write the seal. */
export function seal(s: SkillDraft): string {
  const t = JSON.stringify([s.code, s.url || "", s.input, s.output, s.tests, ...(s.needs?.length ? [s.needs.map((n) => [n.as, n.seal])] : [])]); let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b, 33) ^ c; }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${t.length}`;
}

export function same(a: unknown, b: unknown): boolean {
  if (typeof a === "number" && typeof b === "number") return a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") { const x = a as Record<string, unknown>, y = b as Record<string, unknown>, k = Object.keys(x); return k.length === Object.keys(y).length && k.every((n) => n in y && same(x[n], y[n])); }
  return a === b;
}

/** Everything that must be true before any of its code runs. */
export function inspect(d: SkillDraft): string[] {
  const bad: string[] = [];
  if (!skillId(d.name)) bad.push("It needs a name with letters.");
  if (!d.does.trim()) bad.push("It must say what it does.");
  if (!/\bfunction\s+run\s*\(/.test(d.code)) bad.push("The code must define function run(input, data).");
  if (d.code.length > MAX_CODE) bad.push(`The code is longer than ${MAX_CODE} characters.`);
  bad.push(...audit(d));
  if (/\bMath\s*\.\s*random\b|\bDate\s*\.\s*now\b|\bnew\s+Date\s*(\(\s*\)|(?!\s*\())/.test(d.code)) bad.push("It uses chance or the current time, so it would give different results for the same input. Take the date from the input.");
  if (d.input?.type !== "object") bad.push("The input schema must be an object.");
  if (d.url) { const why = badAddress(d.url, d.input); if (why) bad.push(why); } else if (d.tests.length < 2) bad.push("It needs at least two tests.");
  if (!d.tests.length) bad.push("It needs a test.");
  if (!d.url && d.tests.some((t) => t.expect === undefined)) bad.push("Every test must say the expected result.");
  return bad;
}

function badAddress(url: string, input: JsonSchema): string {
  const m = /^https:\/\/([^/?#]+)([/?#].*)?$/i.exec(url);
  if (!m) return "The service address must start with https://.";
  if (/[{}@:]/.test(m[1]) || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(m[1])) return "The host name of the service must be fixed.";
  if (/(api[_-]?key|token|secret|password|appid|access[_-]?key)=/i.test(url)) return "The service needs a key. Only services without a key can be connected here.";
  for (const [, name] of url.matchAll(/\{(\w+)\}/g)) if (!input.properties?.[name]) return `{${name}} in the address is not part of the input.`;
  if (/\.(local|localdomain|internal|intranet|lan|home|corp|test|invalid|localhost)$/i.test(m[1])) return "The address belongs to a private network.";
  const secret = [...url.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).find((n) => /pass(word|code|wd)|^pin$|otp|cvv|cnic|secret|token|card_?(no|num)/i.test(n));
  return secret ? `It would send "${secret}" to a service. Skills never send private information.` : "";
}
export const hostOf = (url?: string) => url ? /^https:\/\/([^/?#]+)/i.exec(url)?.[1].toLowerCase() || "" : "";
export const addressFor = (url: string, input: Record<string, unknown>) => url.replace(/\{(\w+)\}/g, (_, n) => encodeURIComponent(String(input[n] ?? "")));

export type GetJson = (url: string, signal: AbortSignal) => Promise<unknown>;

/** What went wrong, in one word. Only some of it is the skill's own fault. */
export class SkillProblem extends Error { constructor(readonly kind: RunKind, message: string) { super(message); this.name = "SkillProblem"; } }
export const kindOf = (e: unknown): RunKind => e instanceof SkillProblem ? e.kind : "error";

/** Where code is run: the isolated room, with the other skills it uses already inside. */
export interface Room { bundle(d: SkillDraft): string; lab: Lab; why: string }
const ALONE: Room = { bundle: (d) => { if (d.needs?.length) throw new Error("It uses other skills."); return d.code; }, lab: new Lab(), why: "test" };

/** One checked run: input fits, code runs in the room, output fits. */
export async function runSkill(s: SkillDraft, input: unknown, getJson: GetJson | undefined, signal: AbortSignal, room: Room = ALONE): Promise<unknown> {
  const before = validateJson(input, s.input); if (!before.valid) throw new SkillProblem("input", `The input does not fit the skill: ${before.errors.slice(0, 3).join("; ")}`);
  let data: unknown;
  if (s.url) {
    if (!getJson) throw new SkillProblem("service", "This device cannot read web services. Start the mission on the PC.");
    try { data = await getJson(addressFor(s.url, input as Record<string, unknown>), signal); } catch (e) { if (signal.aborted) throw e; throw new SkillProblem("service", e instanceof Error ? e.message : String(e)); }
  }
  signal.throwIfAborted();
  const out = await room.lab.run(s.name, room.why, room.bundle(s), input, data);
  const after = validateJson(out, s.output); if (!after.valid) throw new SkillProblem("result", `The result has the wrong form: ${after.errors.slice(0, 3).join("; ")}`);
  return out;
}

export interface TestRun { name: string; input: unknown; result?: unknown; error?: string; kind?: RunKind; ms: number }
/** Runs every test. The tests decide, not the agent that wrote the code. */
export async function testSkill(s: SkillDraft, getJson: GetJson | undefined, signal: AbortSignal, room: Room = ALONE): Promise<{ ok: boolean; runs: TestRun[] }> {
  const runs: TestRun[] = [];
  for (const t of s.tests.slice(0, 16)) {
    const began = performance.now(), ms = () => Math.round((performance.now() - began) * 10) / 10;
    try {
      const result = await runSkill(s, t.input, getJson, signal, room), wrong = t.expect !== undefined && !s.url && !same(result, t.expect);
      runs.push({ name: t.name, input: t.input, result, ms: ms(), ...(wrong ? { kind: "result" as const, error: `expected ${JSON.stringify(t.expect).slice(0, 300)}, got ${JSON.stringify(result).slice(0, 300)}` } : {}) });
    } catch (e) { if (signal.aborted) throw e; runs.push({ name: t.name, input: t.input, error: e instanceof Error ? e.message : String(e), kind: kindOf(e), ms: ms() }); }
  }
  return { ok: runs.length > 0 && runs.every((r) => !r.error), runs };
}

/** One version of a skill, the same on every device. With the number, so that going back to old code is a newer version too. */
export const markOf = (s: { seal: string; rev?: number }) => `${s.seal}.${s.rev || 1}`;

/** The parts of a draft and nothing else, so that a proposal or a file from outside cannot bring its own state along. */
export const draftOf = (s: SkillDraft): SkillDraft => ({ name: s.name, does: s.does, input: s.input, output: s.output, code: s.code, tests: s.tests, ...(s.url ? { url: s.url } : {}), ...(s.needs?.length ? { needs: s.needs } : {}), ...(s.category ? { category: s.category } : {}) });

export class SkillLibrary {
  private all: Skill[] = [];
  /** Skills the person removed here, by fingerprint. The other device does not bring them back. */
  gone: string[] = [];
  constructor(readonly device: Device = "pc", readonly lab: Lab = new Lab()) {}
  load(list: unknown, gone: unknown = []) {
    this.all = (Array.isArray(list) ? list as Skill[] : []).filter((s) => s?.version === 1 && !!s.id && typeof s.code === "string" && Array.isArray(s.tests));
    this.gone = Array.isArray(gone) ? gone.filter((x) => typeof x === "string").slice(-300) : [];
  }
  data(): Skill[] { return this.all; }
  get(id: string): Skill | undefined { const k = skillId(id.replace(/^skill:/, "")); return this.all.find((s) => s.id === k); }

  /** The code with every skill it uses inside it. Throws when one is gone or is not the tested version any more. */
  bundle(d: SkillDraft, path: string[] = []): string {
    if (!d.needs?.length) return d.code;
    if (path.length > 4) throw new Error("Too many skills use each other.");
    const parts = d.needs.map((n) => {
      const s = this.get(n.id); if (!s) throw new Error(`The skill "${n.id}" that it uses is not here.`);
      if (path.includes(s.id)) throw new Error(`The skill "${s.id}" would use itself.`);
      if (s.seal !== n.seal || s.seal !== seal(s)) throw new Error(`The skill "${n.id}" that it uses has changed.`);
      if (s.url) throw new Error(`The skill "${n.id}" reads a service, so another skill cannot use it.`);
      return `${JSON.stringify(n.as)}:(() => {${this.bundle(s, [...path, s.id])}\n;return run;})()`;
    });
    return `const use=(() => {const all=Object.assign(Object.create(null),{${parts.join(",")}});return (name,input) => {const f=all[name];if(!f)throw new Error("There is no skill "+name);return f(JSON.parse(JSON.stringify(input)),null);};})();\n${d.code}`;
  }
  room(why: string): Room { return { bundle: (d) => this.bundle(d), lab: this.lab, why }; }
  test(d: SkillDraft, getJson: GetJson | undefined, signal: AbortSignal, why = "test") { return testSkill(d, getJson, signal, this.room(why)); }

  private failing(s: Skill) { return s.failures >= 3 && s.failures * 2 > s.uses; }
  private whole(s: Skill, depth = 0): boolean { return s.seal === seal(s) && depth < 5 && (s.needs || []).every((n) => { const d = this.get(n.id); return !!d && d.seal === n.seal && (d.status ?? "verified") === "verified" && this.whole(d, depth + 1); }); }
  /** Kept, approved, tested on this device, unchanged since its tests, and not failing again and again. */
  ready(s: Skill): boolean { return (s.status ?? "verified") === "verified" && (!s.tested || !!s.tested[this.device]) && this.whole(s) && !this.failing(s); }
  view(s: Skill): SkillView {
    const ready = this.ready(s), ok = (s.runs || []).filter((r) => r.ok && r.rev === (s.rev || 1)), status = s.status === "waiting" || s.status === "disabled" ? s.status : ready ? "verified" : "failing";
    return {
      id: s.id, name: s.name, does: s.does, host: hostOf(s.url), tests: s.tests.length, uses: s.uses, failures: s.failures, madeAt: s.madeAt, ready, rev: s.rev || 1, category: s.category || "data", status,
      why: s.why || (status !== "failing" ? "" : this.failing(s) ? "It failed too often." : !this.whole(s) ? "It changed after its tests, or a skill that it uses is not ready." : "Its tests did not run on this device yet."),
      updatedAt: s.updatedAt || s.madeAt, origin: s.origin || "made", devices: s.tested ? (["pc", "phone"] as const).filter((d) => s.tested![d]) : [this.device], needs: (s.needs || []).map((n) => n.id), avgMs: ok.length ? Math.round(ok.reduce((n, r) => n + r.ms, 0) / ok.length * 10) / 10 : null,
      ...(s.next ? { next: { why: s.next.why, before: s.next.before, after: s.next.after, tests: s.next.tests, host: hostOf(s.next.draft.url) } } : {}), versions: (s.history || []).map(({ rev, at, why, uses, failures }) => ({ rev, at, why, uses, failures })),
    };
  }
  list(): SkillView[] { return this.all.map((s) => this.view(s)); }
  find(text: string, limit = 5, any = false): Skill[] {
    const mine = new Set(words(text)); if (!mine.size) return [];
    return this.all.filter((s) => any || this.ready(s)).map((s) => ({ s, n: words(`${s.name} ${s.does} ${s.category || ""}`).filter((w) => mine.has(w)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || b.s.uses - a.s.uses).slice(0, limit).map((x) => x.s);
  }

  add(d: SkillDraft, madeFor: string, more: Partial<Pick<Skill, "status" | "why" | "origin" | "was" | "notes" | "rev">> = {}): Skill {
    let id = skillId(d.name); const taken = this.get(id);
    // A working skill of that name is never replaced by another one, and neither is one that waits or is switched off.
    if (taken && (this.ready(taken) || taken.status === "waiting" || taken.status === "disabled" || this.usedBy(taken.id).length)) for (let n = 2; this.get(id); n++) id = `${skillId(d.name).slice(0, 44)}-${n}`;
    else if (taken) this.all = this.all.filter((s) => s !== taken);
    const now = new Date().toISOString(), plain = draftOf(d);
    const s: Skill = { version: 1, id, ...plain, name: d.name.trim().slice(0, 80), does: d.does.trim().slice(0, 400), seal: seal(plain), madeFor, madeAt: now, uses: 0, failures: 0, rev: 1, updatedAt: now, tested: { [this.device]: now }, origin: "made", ...more };
    this.all.unshift(s);
    if (this.all.length > MAX_SKILLS) { const least = [...this.all].slice(1).filter((x) => !this.usedBy(x.id).length).sort((a, b) => a.uses - b.uses || a.madeAt.localeCompare(b.madeAt))[0]; this.all = this.all.filter((x) => x !== least); }
    return s;
  }
  /** One real use. A wrong input is the caller's mistake and an absent service is nobody's here, so they do not count against the skill. */
  used(s: Skill, ok: boolean, run: { ms?: number; error?: unknown; input?: unknown } = {}) {
    const kind = ok ? undefined : kindOf(run.error);
    if (kind !== "input" && kind !== "service") { s.uses += 1; if (!ok) s.failures += 1; }
    s.lastUsedAt = new Date().toISOString();
    s.runs = [...(s.runs || []), { at: s.lastUsedAt, rev: s.rev || 1, ok, ms: run.ms || 0, ...(ok ? {} : { kind, error: redactText(run.error instanceof Error ? run.error.message : String(run.error ?? "It gave no result."), 300), input: redactText(JSON.stringify(run.input ?? null), 4000) }) }].slice(-MAX_RUNS);
  }

  usedBy(id: string): Skill[] { return this.all.filter((s) => s.needs?.some((n) => n.id === id)); }
  /** Everything that uses it, also through other skills. */
  above(id: string, seen = new Set<string>()): Skill[] { for (const s of this.usedBy(id)) if (!seen.has(s.id)) { seen.add(s.id); this.above(s.id, seen); } return this.all.filter((s) => seen.has(s.id)); }
  /** A copy of the library in which one skill has another version. For trying it out. */
  with(id: string, d: SkillDraft): SkillLibrary { const l = new SkillLibrary(this.device, this.lab); l.all = structuredClone(this.all); const s = l.get(id); if (s) l.change(s, d, "trial"); return l; }

  /** Puts a tested version in place of the one that is there. The old one stays in the history. */
  change(s: Skill, d: SkillDraft, why: string): Skill {
    const now = new Date().toISOString();
    s.history = [{ rev: s.rev || 1, draft: draftOf(s), seal: s.seal, at: s.updatedAt || s.madeAt, why: s.why || "", uses: s.uses, failures: s.failures }, ...(s.history || [])].slice(0, MAX_VERSIONS);
    s.was = [...(s.was || []), markOf(s)].slice(-30);
    for (const k of ["url", "needs", "category"] as const) delete s[k];
    // The name stays: people and missions know the skill by it.
    Object.assign(s, { ...draftOf(d), name: s.name, rev: (s.rev || 1) + 1, updatedAt: now, tested: { [this.device]: now }, uses: 0, failures: 0, why });
    delete s.next; s.seal = seal(s); this.follow(s); return s;
  }
  /** Skills that use it are tied to its new version. The caller has run their tests with it. */
  private follow(s: Skill) {
    for (const u of this.usedBy(s.id)) if (u.needs!.some((n) => n.id === s.id && n.seal !== s.seal)) { u.was = [...(u.was || []), markOf(u)].slice(-30); u.needs = u.needs!.map((n) => n.id === s.id ? { ...n, seal: s.seal } : n); u.seal = seal(u); this.follow(u); }
  }
  remove(id: string): boolean {
    const s = this.get(id); if (!s) return false;
    const users = this.usedBy(s.id); if (users.length) throw new Error(`${users.map((u) => u.name).join(", ")} ${users.length === 1 ? "uses" : "use"} this skill. Remove that first, or switch this one off.`);
    this.all = this.all.filter((x) => x !== s); this.gone = [...this.gone, markOf(s), ...(s.was || [])].slice(-300); return true;
  }
}
