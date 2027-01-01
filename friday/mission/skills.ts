/**
 * The skill library: small functions FRIDAY made for itself, tested and kept.
 *
 * A skill is data in, data out. Its code only ever runs in the isolated room
 * (sandbox.ts). A skill that reads a public service names one https address; the
 * app fetches that address, the code itself never reaches the internet. Only a
 * skill whose tests passed is kept, and its tests run again before each mission
 * that wants it.
 */
import { validateJson, type JsonSchema } from "../shared/jsonSchema";
import { runIsolated } from "./sandbox";
import { scanFiles } from "./security";
import { words } from "./dna";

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
}
export type SkillDraft = Pick<Skill, "name" | "does" | "input" | "output" | "code" | "url" | "tests">;
export interface SkillView { id: string; name: string; does: string; host: string; tests: number; uses: number; failures: number; madeAt: string; ready: boolean }

const MAX_SKILLS = 120, MAX_CODE = 20_000;
export const skillId = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

/** Not a signature: it notices a damaged or edited file, not an attacker who can also write the seal. */
export function seal(s: SkillDraft): string {
  const t = JSON.stringify([s.code, s.url || "", s.input, s.output, s.tests]); let a = 0x811c9dc5, b = 5381;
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
  if (/\b(eval|Function)\s*\(/.test(d.code)) bad.push("The code builds other code from text (eval), which is not allowed.");
  for (const c of scanFiles([{ path: "skill.js", text: `${d.code}\n${d.url || ""}` }])) if (c.status === "fail") bad.push(c.detail);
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
  return "";
}
export const hostOf = (url?: string) => url ? /^https:\/\/([^/?#]+)/i.exec(url)?.[1].toLowerCase() || "" : "";
export const addressFor = (url: string, input: Record<string, unknown>) => url.replace(/\{(\w+)\}/g, (_, n) => encodeURIComponent(String(input[n] ?? "")));

export type GetJson = (url: string, signal: AbortSignal) => Promise<unknown>;

/** One checked run: input fits, code runs in the room, output fits. */
export async function runSkill(s: SkillDraft, input: unknown, getJson: GetJson | undefined, signal: AbortSignal): Promise<unknown> {
  const before = validateJson(input, s.input); if (!before.valid) throw new Error(`The input does not fit the skill: ${before.errors.slice(0, 3).join("; ")}`);
  let data: unknown;
  if (s.url) { if (!getJson) throw new Error("This device cannot read web services. Start the mission on the PC."); data = await getJson(addressFor(s.url, input as Record<string, unknown>), signal); }
  signal.throwIfAborted();
  const out = await runIsolated(s.code, input, data);
  const after = validateJson(out, s.output); if (!after.valid) throw new Error(`The result has the wrong form: ${after.errors.slice(0, 3).join("; ")}`);
  return out;
}

export interface TestRun { name: string; input: unknown; result?: unknown; error?: string }
/** Runs every test. The tests decide, not the agent that wrote the code. */
export async function testSkill(s: SkillDraft, getJson: GetJson | undefined, signal: AbortSignal): Promise<{ ok: boolean; runs: TestRun[] }> {
  const runs: TestRun[] = [];
  for (const t of s.tests.slice(0, 8)) {
    try {
      const result = await runSkill(s, t.input, getJson, signal);
      runs.push({ name: t.name, input: t.input, result, ...(t.expect !== undefined && !s.url && !same(result, t.expect) ? { error: `expected ${JSON.stringify(t.expect).slice(0, 300)}, got ${JSON.stringify(result).slice(0, 300)}` } : {}) });
    } catch (e) { if (signal.aborted) throw e; runs.push({ name: t.name, input: t.input, error: e instanceof Error ? e.message : String(e) }); }
  }
  return { ok: runs.length > 0 && runs.every((r) => !r.error), runs };
}

export class SkillLibrary {
  private all: Skill[] = [];
  load(list: unknown) { this.all = (Array.isArray(list) ? list as Skill[] : []).filter((s) => s?.version === 1 && !!s.id && typeof s.code === "string" && Array.isArray(s.tests)); }
  data(): Skill[] { return this.all; }
  /** Kept, unchanged since its tests, and not failing again and again. */
  ready(s: Skill): boolean { return s.seal === seal(s) && !(s.failures >= 3 && s.failures * 2 > s.uses); }
  get(id: string): Skill | undefined { const k = skillId(id.replace(/^skill:/, "")); return this.all.find((s) => s.id === k); }
  list(): SkillView[] { return this.all.map((s) => ({ id: s.id, name: s.name, does: s.does, host: hostOf(s.url), tests: s.tests.length, uses: s.uses, failures: s.failures, madeAt: s.madeAt, ready: this.ready(s) })); }
  find(text: string, limit = 5): Skill[] {
    const mine = new Set(words(text)); if (!mine.size) return [];
    return this.all.filter((s) => this.ready(s)).map((s) => ({ s, n: words(`${s.name} ${s.does}`).filter((w) => mine.has(w)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || b.s.uses - a.s.uses).slice(0, limit).map((x) => x.s);
  }
  add(d: SkillDraft, madeFor: string): Skill {
    let id = skillId(d.name); const taken = this.get(id);
    // A working skill of that name is never replaced by another one.
    if (taken && this.ready(taken)) for (let n = 2; this.get(id); n++) id = `${skillId(d.name).slice(0, 44)}-${n}`;
    else if (taken) this.all = this.all.filter((s) => s !== taken);
    const s: Skill = { version: 1, id, name: d.name.trim().slice(0, 80), does: d.does.trim().slice(0, 400), input: d.input, output: d.output, code: d.code, ...(d.url ? { url: d.url } : {}), tests: d.tests, seal: seal(d), madeFor, madeAt: new Date().toISOString(), uses: 0, failures: 0 };
    this.all.unshift(s);
    if (this.all.length > MAX_SKILLS) { const least = [...this.all].slice(1).sort((a, b) => a.uses - b.uses || a.madeAt.localeCompare(b.madeAt))[0]; this.all = this.all.filter((x) => x !== least); }
    return s;
  }
  used(s: Skill, ok: boolean) { s.uses += 1; if (!ok) s.failures += 1; s.lastUsedAt = new Date().toISOString(); }
  remove(id: string): boolean { const s = this.get(id); if (!s) return false; this.all = this.all.filter((x) => x !== s); return true; }
}
