/** The engine of PROJECT CYBER ARSENAL: registered targets, a queue of scans, real processes, and one stream of events that every screen is drawn from. */
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AuditLog } from "../agent/audit";
import type { ConfirmationBroker } from "../permissions/confirmations";
import { DebouncedJsonWriter, readJsonFile } from "../shared/jsonFile";
import { redactText } from "../shared/redact";
import { CHECKS, checkOf, type Check } from "./adapters";
import { bySeverity, CveIntel, merge, riskOf } from "./findings";
import { Skip, type Found, type Look } from "./native";
import { toolOf, TOOLS } from "./registry";
import { toCsv, toHtml, toJson, toPdf, summary, type ReportData } from "./report";
import { findExe, runProgram } from "./run";
import { cleanValue, fitting, locate, newCode, prove, refusal, ScopeError, type Place } from "./scope";
import { ToolManager, type ToolInfo } from "./tools";
import { LEVELS, PROFILES, SCAN_ENDED, SCAN_TYPES, SEVERITIES, type Asset, type Finding, type Intel, type Level, type OpEvent, type Scan, type ScanType, type Step, type Target, type TargetKind } from "./types";

export type By = Scan["by"];
export interface ScanRequest { target: string; profile: string; name?: string; level?: Level; /** Single checks, for a scan put together by hand. */ checks?: string[] }
export interface ArsenalDeps { dataDir: string; confirmations: ConfirmationBroker; audit: Pick<AuditLog, "record">; getSecret(name: string): string; setSecret(name: string, value: string): Promise<void> | void; fetch?: typeof fetch; run?: typeof runProgram; lookup?(host: string): Promise<string[]>; tools?: ToolManager; txt?(name: string): Promise<string[][]> }
interface Saved { targets: Target[]; scans: Scan[]; findings: Finding[]; assets: Asset[]; tools: ToolInfo[]; profiles: Array<{ id: string; name: string; checks: string[]; level: Level }>; base: Record<string, Record<string, string>>; cve: Record<string, Intel & { got: number }>; keepDays: number }
const EMPTY = (): Saved => ({ targets: [], scans: [], findings: [], assets: [], tools: [], profiles: [], base: {}, cve: {}, keepDays: 90 });
const KEEP_SCANS = 100, MAX_LINES = 3000, SECRETS = ["virustotal", "abuseipdb", "shodan"], GB = 1024 ** 3, LAB = "friday-lab-juice", LAB_IMAGE = "bkimminich/juice-shop:latest";
const YARA_START = `// Your own YARA rules. FRIDAY reads this file; write more rules below or include other files.\nrule Antivirus_test_file {\n  meta:\n    description = "The harmless file that antivirus programs are tested with"\n    severity = "low"\n  strings:\n    $a = "EICAR-STANDARD-ANTIVIRUS-TEST-FILE"\n  condition:\n    $a\n}\n`;
type Live = { scan: Scan; ctl: AbortController; n: number; t0: number; lines: number; file: fs.WriteStream; hash: ReturnType<typeof createHash>; events: OpEvent[] };

export class Arsenal {
  readonly dir: string; readonly tools: ToolManager; readonly intel: CveIntel;
  private s = EMPTY(); private readonly writer: DebouncedJsonWriter; private readonly run: typeof runProgram; private readonly net: typeof fetch;
  private live = new Map<string, Live>(); private queue: string[] = []; private working = false; private heavy: Promise<void> = Promise.resolve(); private listeners = new Set<(e: OpEvent | { k: "changed" }) => void>(); private ready: Promise<void> | null = null; onEnd?: (scan: Scan) => void;
  constructor(private readonly deps: ArsenalDeps) {
    this.dir = path.join(deps.dataDir, "arsenal"); this.writer = new DebouncedJsonWriter(path.join(this.dir, "arsenal.json"), 500); this.run = deps.run ?? runProgram; this.net = deps.fetch ?? fetch;
    this.tools = deps.tools ?? new ToolManager({ dir: this.dir, run: deps.run, fetch: deps.fetch, hasSecret: (id) => Boolean(deps.getSecret(id)), changed: () => { this.s.tools = this.tools.dump(); this.changed(); } }); this.intel = new CveIntel((u, o) => this.net(u, o));
  }
  initialize() { return this.ready ??= (async () => {
    await fsp.mkdir(path.join(this.dir, "rules"), { recursive: true }); await fsp.writeFile(path.join(this.dir, "rules", "index.yar"), YARA_START, { flag: "wx" }).catch(() => {});
    this.s = { ...EMPTY(), ...await readJsonFile<Partial<Saved>>(path.join(this.dir, "arsenal.json"), {}) }; this.tools.restore(this.s.tools); Object.assign(this.intel, new CveIntel((u, o) => this.net(u, o), this.s.cve));
    for (const x of this.s.scans) if (!SCAN_ENDED.has(x.state)) { x.state = "FAILED"; x.why = "FRIDAY was closed while this scan was running."; x.report = x.why; x.endedAt = new Date().toISOString(); for (const p of x.steps) if (p.state === "running" || p.state === "waiting") { p.state = "cancelled"; p.why = "FRIDAY was closed."; } }
    await this.clean();
  })(); }
  subscribe(fn: (e: OpEvent | { k: "changed" }) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private tell(e: OpEvent | { k: "changed" }) { for (const f of [...this.listeners]) try { f(e); } catch { /* a broken screen must not stop a scan */ } }
  private changed() { this.writer.schedule(() => this.s); this.tell({ k: "changed" }); }
  async flush() { await this.writer.flush(); }
  private audit(text: string, detail?: Record<string, string | number | boolean | null>, scan: string | null = null) { this.deps.audit.record(scan, "action", `Arsenal: ${text}`, detail); }
  private async clean() { const old = Date.now() - this.s.keepDays * 86400_000, drop = this.s.scans.filter((x, i) => i >= KEEP_SCANS || Date.parse(x.at) < old); this.s.scans = this.s.scans.filter((x) => !drop.includes(x)); for (const x of drop) await fsp.rm(this.folder(x.id), { recursive: true, force: true }).catch(() => {}); }
  private folder(id: string) { if (!/^[\w-]+$/.test(id)) throw new Error("This scan does not exist."); return path.join(this.dir, "ops", id); }

  // ---- targets -------------------------------------------------------------
  targets() { return this.s.targets; }
  target(id: string) { return this.s.targets.find((t) => t.id === id); }
  /** Only the person on the PC calls this. A model can suggest a target but never add one. */
  addTarget(x: Partial<Target> & { kind: TargetKind; value: string }): Target {
    if (!fitting[x.kind]) throw new ScopeError("This kind of target does not exist."); const value = cleanValue(x.kind, String(x.value ?? "")), note = String(x.note ?? "").trim().slice(0, 400); if (x.kind !== "this-pc" && note.length < 3) throw new ScopeError("Write why you may test this, for example: my own router.");
    if (!["mine", "permission", "lab"].includes(x.basis ?? (x.kind === "this-pc" ? "mine" : ""))) throw new ScopeError("Say whether it is yours, or whether you have written permission."); if ((x.kind === "folder" || x.kind === "file") && !fs.existsSync(value)) throw new ScopeError("This path does not exist on this PC.");
    const day = (v?: string) => v && /^\d{4}-\d\d-\d\d$/.test(v) ? v : undefined, hour = (v?: string) => v && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : undefined, list = (v?: string[]) => (Array.isArray(v) ? v : []).map((s) => String(s).trim().toLowerCase()).filter((s) => /^(\*\.)?[\w.:-]+(\/\d{1,3})?$/.test(s)).slice(0, 50), old = x.id ? this.target(x.id) : undefined, types = (x.types ?? fitting[x.kind]).filter((k) => fitting[x.kind].includes(k));
    const t: Target = { id: old?.id ?? randomUUID().slice(0, 8), name: String(x.name ?? "").trim().slice(0, 80) || (x.kind === "this-pc" ? "This computer" : value.slice(0, 80)), kind: x.kind, value, basis: x.basis ?? "mine", note: note || "My own computer.", include: list(x.include), exclude: list(x.exclude), types, level: ([1, 2, 3] as const).find((n) => n === Number(x.level)) ?? 2, rate: Math.max(1, Math.min(500, Math.round(Number(x.rate) || 60))), from: hour(x.from), to: hour(x.to), until: day(x.until), at: old?.at ?? new Date().toISOString(), code: old?.code ?? newCode(), proven: old && old.value === value ? old.proven : undefined };
    const same = this.s.targets.find((o) => o.kind === t.kind && o.value === t.value && o.id !== t.id); if (same) throw new ScopeError(`This is already there as ${same.name}.`); this.s.targets = [...this.s.targets.filter((o) => o.id !== t.id), t]; this.audit(`target ${old ? "changed" : "added"}: ${t.name}`, { kind: t.kind, value: t.value, basis: t.basis }); this.changed(); return t;
  }
  removeTarget(id: string) { const t = this.target(id); if (!t) return false; for (const l of this.live.values()) if (l.scan.target === id) this.cancel(l.scan.id); this.s.targets = this.s.targets.filter((x) => x.id !== id); this.s.findings = this.s.findings.filter((f) => f.target !== id); this.s.assets = this.s.assets.filter((a) => a.target !== id); delete this.s.base[id]; this.audit(`target removed: ${t.name}`); this.changed(); return true; }
  async proveTarget(id: string) { const t = this.target(id); if (!t) throw new ScopeError("This target does not exist."); t.proven = await prove(t, async (u) => { const r = await this.net(u, { redirect: "error", signal: AbortSignal.timeout(10_000) }); return r.ok ? (await r.text()).slice(0, 200) : ""; }, this.deps.txt); this.audit(`ownership proven: ${t.name}`, { how: t.proven }); this.changed(); return t; }
  acceptBase(id: string) { delete this.s.base[id]; for (const f of this.s.findings) if (f.target === id && ["changed", "added", "removed"].includes(f.rule ?? "")) f.state = "accepted"; this.audit("new base accepted"); this.changed(); }
  addProfile(x: { name: string; checks: string[]; level?: Level }) { const checks = x.checks.filter((c) => checkOf(c)), name = x.name.trim().slice(0, 60); if (!name || !checks.length) throw new Error("Give it a name and choose at least one check."); const p = { id: `own-${randomUUID().slice(0, 6)}`, name, checks, level: x.level ?? 2 }; this.s.profiles.push(p); this.changed(); return p; }
  removeProfile(id: string) { this.s.profiles = this.s.profiles.filter((p) => p.id !== id); this.changed(); }

  // ---- scans ---------------------------------------------------------------
  /** The checks that fit, without asking any tool yet. Of one tool's variants only the most thorough stays. */
  checksFor(t: Target, r: ScanRequest): Check[] {
    const own = this.s.profiles.find((p) => p.id === r.profile), p = PROFILES[r.profile], picked = r.checks ?? own?.checks, level = Math.min(t.level, r.level ?? own?.level ?? p?.level ?? 3); if (!picked && !p) throw new Error("This kind of scan does not exist.");
    const all = CHECKS.filter((c) => c.kinds.includes(t.kind) && (picked ? picked.includes(c.id) : p.types.includes(c.type) && c.level <= level)); if (picked) return all; const best = new Map<string, Check>(); for (const c of all) { const k = c.tool ? `${c.tool}|${c.type}` : c.id, o = best.get(k); if (!o || c.level > o.level) best.set(k, c); } return [...best.values()].sort((a, b) => a.phase - b.phase);
  }
  async start(r: ScanRequest, by: By = "person"): Promise<Scan> {
    await this.initialize(); const t = this.target(r.target); if (!t) { this.audit("refused: a target that is not registered", { by }); throw new ScopeError(refusal(undefined, "ports", 1, null)); }
    const checks = this.checksFor(t, r); if (!checks.length) throw new Error(`Nothing in this kind of scan fits ${t.name}.`); const place = await locate(t, this.deps.lookup), stops = checks.map((c) => refusal(t, c.type, c.level, place)); if (stops.every(Boolean)) { this.audit(`refused: ${t.name}`, { why: stops[0] }); throw new ScopeError(stops[0]); }
    const twin = this.s.scans.find((s) => this.live.has(s.id) && s.target === t.id && s.profile === (r.checks ? "own" : r.profile) && (!r.checks || s.steps.every((x) => r.checks!.includes(x.check))) && !SCAN_ENDED.has(s.state)); if (twin) return twin;
    const id = `${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 8)}`, label = PROFILES[r.profile]?.name ?? this.s.profiles.find((p) => p.id === r.profile)?.name ?? "Own choice";
    const steps: Step[] = []; for (const [i, c] of checks.entries()) { const step: Step = { id: `${i + 1}`, check: c.id, name: c.name, tool: c.tool ? toolOf(c.tool)!.name : "FRIDAY", agent: c.agent, type: c.type, level: c.level, state: stops[i] ? "unavailable" : "waiting", why: stops[i] || undefined, found: 0 }; steps.push(step); }
    const scan: Scan = { id, name: (r.name?.trim() || `${label}: ${t.name}`).slice(0, 120), profile: r.checks ? "own" : r.profile, target: t.id, targetName: t.name, targetValue: t.value, scope: place.hosts.length > 8 ? `${place.hosts.length} addresses, ${place.hosts[0]} to ${place.hosts[place.hosts.length - 1]}` : place.hosts.join(", ") || t.value, by, state: "QUEUED", at: new Date().toISOString(), steps, report: "", findings: [], counts: { critical: 0, high: 0, medium: 0, low: 0, info: 0 }, lab: t.basis === "lab" || undefined, gaps: [] };
    await fsp.mkdir(this.folder(id), { recursive: true }); this.s.scans.unshift(scan); const live: Live = { scan, ctl: new AbortController(), n: 0, t0: Date.now(), lines: 0, file: fs.createWriteStream(path.join(this.folder(id), "events.jsonl")), hash: createHash("sha256"), events: [] }; live.file.on("error", () => {}); this.live.set(id, live); this.audit(`scan queued: ${scan.name}`, { target: t.value, by, checks: checks.map((c) => c.id).join(" ") }, id);
    this.emit(live, { k: "start", text: `${scan.name}`, agent: "recon", own: true, state: "QUEUED", of: steps.length, done: 0 }); this.queue.push(id); void this.pump(); this.changed(); return scan;
  }
  private emit(l: Live, e: Omit<OpEvent, "n" | "t" | "scan">) {
    if (e.k === "line") { if (++l.lines > MAX_LINES) { if (l.lines === MAX_LINES + 1) e = { ...e, text: "More output follows. It is kept in the log of this check, not shown here." }; else return; } }
    const x: OpEvent = { ...e, ...(e.text ? { text: redactText(e.text, 600) } : {}), n: ++l.n, t: Math.round((Date.now() - l.t0) / 10) / 100, scan: l.scan.id }, s = JSON.stringify(x); l.events.push(x); l.file.write(`${s}\n`); l.hash.update(`${s}\n`); this.tell(x);
  }
  /** One scan at a time; inside it as many checks as this PC can carry. */
  private async pump() { if (this.working) return; this.working = true; try { for (let id = this.queue.shift(); id; id = this.queue.shift()) { const l = this.live.get(id); if (!l) continue; try { await this.perform(l); } catch (e) { await this.finish(l, "FAILED", e instanceof Error ? e.message : String(e)); } } } finally { this.working = false; } }
  parallel() { return Math.max(1, Math.min(4, Math.floor(os.totalmem() / (3 * GB)), os.cpus().length)); }
  private async perform(l: Live) {
    const { scan, ctl } = l, t = this.target(scan.target); if (ctl.signal.aborted) return this.finish(l, "CANCELLED"); if (!t) return this.finish(l, "FAILED", "The target was removed.");
    const open = scan.steps.filter((s) => s.state === "waiting"), top = Math.max(...open.map((s) => s.level));
    if (top === 3 || scan.by !== "person" && (top > 1 || scan.by === "mission")) {
      scan.state = "WAITING_APPROVAL"; this.changed(); this.emit(l, { k: "stage", text: "Waiting for your yes", agent: "recon", own: true, state: scan.state });
      const { answer } = this.deps.confirmations.request({ taskId: null, capability: "RUN_COMMAND", title: `Start "${scan.name}"?`, description: `${LEVELS[top as Level]} test of ${t.value}. ${top === 3 ? "It can slow a weak device down." : ""}`.trim(), details: { arsenal: scan.id, Target: t.value, Reason: t.note, Checks: open.map((s) => `${s.name} (${s.tool})`).join(", "), Speed: `at most ${t.rate} a second` }, allowRemember: false }, { timeoutMs: 15 * 60_000, signal: ctl.signal }), a = await answer;
      this.audit(a.approved ? "scan allowed" : "scan not allowed", { via: a.via }, scan.id); if (!a.approved) return this.finish(l, "CANCELLED", a.via === "timeout" ? "Nobody answered the question." : a.via === "cancel" ? undefined : "You did not allow it.");
    }
    scan.state = "RUNNING"; scan.startedAt = new Date().toISOString(); this.changed(); const place = await locate(t, this.deps.lookup);
    this.emit(l, { k: "scope", agent: "recon", text: `Allowed: ${scan.scope}. Reason: ${t.note}`, state: "RUNNING" });
    for (const s of scan.steps) if (s.state === "unavailable") { this.emit(l, { k: "skip", step: s.id, agent: s.agent, text: `${s.name} is left out. ${s.why}` }); }
    // Missing programs are found out now, and FRIDAY's own check steps in where there is one.
    const need = [...new Set(open.map((s) => checkOf(s.check)!).flatMap((c) => c.tool ?? c.insteadOf ?? []))], have = new Map(await Promise.all(need.map(async (id) => [id, await this.tools.program(id, ctl.signal)] as const)));
    for (const s of open) { const c = checkOf(s.check)!; if (c.insteadOf && typeof have.get(c.insteadOf) !== "string" && !scan.profile.startsWith("own")) { scan.steps.splice(scan.steps.indexOf(s), 1); continue; } const p = c.tool ? have.get(c.tool) : null; if (typeof p === "string") { s.state = "unavailable"; s.why = p; this.emit(l, { k: "skip", step: s.id, agent: s.agent, text: `${s.name} is left out. ${p}` }); } }
    const names = [...new Set(scan.steps.filter((s) => s.state === "waiting").map((s) => s.tool))]; this.emit(l, { k: "plan", agent: "recon", own: true, text: `Chosen: ${names.join(", ") || "nothing that can run here"}`, of: scan.steps.length, done: scan.steps.filter((s) => s.state !== "waiting").length }); this.changed();
    for (const phase of [0, 1, 2]) { const todo = scan.steps.filter((s) => s.state === "waiting" && checkOf(s.check)!.phase === phase); await Promise.all(Array.from({ length: Math.min(this.parallel(), todo.length) }, async () => { for (let s = todo.shift(); s && !ctl.signal.aborted; s = todo.shift()) await this.step(l, s, t, place, have); })); }
    if (ctl.signal.aborted) return this.finish(l, "CANCELLED"); await this.verify(l, t); if (ctl.signal.aborted) return this.finish(l, "CANCELLED");
    const ran = scan.steps.filter((s) => s.state === "done"), covered = new Set(ran.map((s) => s.type)), holes = scan.steps.some((s) => s.state === "failed" || s.state === "unavailable" && !s.na && !covered.has(s.type)); await this.finish(l, !ran.length ? "FAILED" : holes ? "PARTIAL" : "COMPLETED", ran.length ? undefined : scan.steps.map((s) => s.why).find(Boolean));
  }
  private async step(l: Live, s: Step, t: Target, first: Place, have: Map<string, Awaited<ReturnType<ToolManager["program"]>>>) {
    const c = checkOf(s.check)!, { scan, ctl } = l, began = Date.now(), dir = path.join(this.folder(scan.id), s.id), done = () => scan.steps.filter((x) => x.state !== "waiting" && x.state !== "running").length; let release = () => {};
    if (c.heavy) { const before = this.heavy; this.heavy = new Promise((r) => { release = r; }); await before; } if (ctl.signal.aborted) { release(); return; }
    try {
      // The address is looked up again: a name that moved since the start is not followed out of the scope.
      const place = first.hosts.length ? await locate(t, this.deps.lookup) : first, stop = refusal(t, c.type, c.level, place); if (stop) throw new ScopeError(stop);
      s.state = "running"; s.startedAt = new Date().toISOString(); await fsp.mkdir(dir, { recursive: true }); this.changed();
      const log = fs.createWriteStream(path.join(dir, "output.log")); log.on("error", () => {}); let size = 0; const keep = (x: string) => { if (size < 3_000_000) { const r = redactText(x, 4000); size += r.length; log.write(`${r}\n`); } };
      const look: Look = { t, place, signal: ctl.signal, dir, data: this.dir, fetch: this.net, secret: (id) => this.deps.getSecret(id), nvd: (cpe) => this.intel.byVersion(cpe, ctl.signal), assets: this.s.assets.filter((a) => a.target === t.id && a.scan === scan.id), say: (x) => { keep(x); this.emit(l, { k: "line", step: s.id, agent: s.agent, text: x }); }, host: (h) => this.emit(l, { k: "host", step: s.id, agent: s.agent, host: h, text: `${h} answers` }), port: (h, p) => this.emit(l, { k: "port", step: s.id, agent: s.agent, host: h, port: p, text: `Port ${p} is open on ${h}` }), base: { get: (id) => this.s.base[id], set: (id, v) => { this.s.base[id] = v; } } };
      let out: Found;
      try {
        if (c.native) { s.command = `FRIDAY: ${c.name}`; this.emit(l, { k: "launch", step: s.id, agent: s.agent, name: s.tool, text: `${c.name} started` }); out = await c.native(look); }
        else {
          const p = have.get(c.tool!)!; if (typeof p === "string") throw new Error(p); const job = c.job!(look, c.level); if (typeof job === "string") { s.na = true; s.state = "unavailable"; s.why = job; this.emit(l, { k: "skip", step: s.id, agent: s.agent, text: `${c.name} is left out. ${job}`, done: done(), of: scan.steps.length }); return; }
          for (const [f, text] of Object.entries(job.write ?? {})) await fsp.writeFile(path.join(dir, f), text); const args = [...p.pre, ...job.args]; s.command = [path.basename(p.exe), ...args].map((a) => /[\s"]/.test(a) ? JSON.stringify(a) : a).join(" ").replaceAll(dir + path.sep, ""); this.audit(`started ${s.tool} ${p.version}`, { command: s.command, target: t.value }, scan.id);
          this.emit(l, { k: "launch", step: s.id, agent: s.agent, name: s.tool, text: `$ ${s.command}` }); keep(`$ ${s.command}`);
          const go = (exe: string, list: string[]) => this.run(exe, list, { cwd: dir, timeoutMs: job.minutes * 60_000, signal: ctl.signal, env: job.env, input: job.input, onLine: (x, err) => { keep(x); this.emit(l, { k: "line", step: s.id, agent: s.agent, text: x, err: err || undefined }); const e = c.line?.(x); if (e) this.emit(l, { k: "stage", step: s.id, agent: s.agent, ...e }); } }); let r = await go(p.exe, args);
          const fix = c.repair; if (fix && !r.cancelled && !(job.ok ?? [0]).includes(r.exit ?? -1) && fix.when.test(r.err + r.out)) { const exe = fix.exe ? findExe([fix.exe], [path.dirname(p.exe)]) : p.exe; if (exe) { this.emit(l, { k: "recover", step: s.id, agent: s.agent, text: fix.says }); let q = r; if (fix.own) { await fix.own(look, go); q = { ...r, exit: 0, cancelled: ctl.signal.aborted }; } else q = await go(exe, typeof fix.args === "function" ? fix.args(look) : fix.args ?? []); if (q.exit === 0 && !q.cancelled) { fix.done?.(look); const again = c.job!(look, c.level); r = await go(p.exe, typeof again === "string" ? args : [...p.pre, ...again.args]); } else if (!q.cancelled) throw new Error(`${fix.says} That ended with code ${q.exit}.`); else r = q; } } s.exit = r.exit;
          this.emit(l, { k: "exit", step: s.id, agent: s.agent, exit: r.exit, text: r.cancelled ? `${s.tool} was stopped` : r.timedOut ? `${s.tool} was stopped after ${job.minutes} minutes` : `${s.tool} ended with code ${r.exit} after ${(r.ms / 1000).toFixed(1)} s` }); if (r.cancelled) { s.state = "cancelled"; return; } if (r.timedOut) throw new Error(`It needed longer than ${job.minutes} minutes and was stopped.`);
          if (!(job.ok ?? [0]).includes(r.exit ?? -1)) throw new Error(`It ended with code ${r.exit}. ${(r.err || r.out).trim().split("\n").slice(-2).join(" ").slice(0, 300)}`.trim());
          let text = r.out; if (job.file) { const f = path.join(dir, job.file); text = await fsp.readFile(f, "utf8").catch(() => { throw new Error("It ended without writing a result."); }); await fsp.rm(f, { force: true }); } if (r.cut) throw new Error("Its output was larger than 24 MB and could not be read fully."); out = c.read!(text, look);
        }
      } finally { await new Promise<void>((r) => log.end(r)); }
      if (ctl.signal.aborted) { s.state = "cancelled"; return; }
      const at = new Date().toISOString(); for (const a of out.assets) this.asset(l, t, s, a, at);
      for (const raw of out.findings) { const { finding: f } = merge(this.s.findings, raw, t.id, s.tool, c.id, scan.id, at); if (!scan.findings.includes(f.id)) { scan.findings.push(f.id); s.found++; this.emit(l, { k: "finding", step: s.id, agent: s.agent, finding: f.id, host: f.asset, port: Number(/^port (\d+)$/.exec(f.place ?? "")?.[1]) || undefined, sev: f.severity, name: f.certainty, text: `${f.title} on ${f.asset}` }); } }
      for (const g of out.gaps) scan.gaps.push(`${s.name}: ${g}`); s.why = [...out.notes, ...out.gaps].join(" ").slice(0, 500) || undefined; s.state = "done"; this.emit(l, { k: "stage", step: s.id, agent: s.agent, text: `${s.name}: ${s.found ? `${s.found} new in this scan` : "nothing new"}`, done: done(), of: scan.steps.length });
    } catch (e) { if (ctl.signal.aborted) { s.state = "cancelled"; return; } const why = e instanceof Error ? e.message : String(e), left = e instanceof ScopeError || e instanceof Skip; s.na = e instanceof Skip || undefined; s.state = left ? "unavailable" : "failed"; s.why = redactText(why, 400); if (!s.na) scan.gaps.push(`${s.name}: ${s.why}`); this.emit(l, { k: left ? "skip" : "error", step: s.id, agent: s.agent, text: `${s.name}: ${s.why}`, done: done(), of: scan.steps.length }); }
    finally { s.ms = Date.now() - began; release(); this.counts(scan); this.changed(); }
  }
  private asset(l: Live, t: Target, s: Step, a: Found["assets"][number], at: string) {
    const id = `${t.id}|${a.host.toLowerCase()}`, old = this.s.assets.find((x) => x.id === id), fresh = !old || old.scan !== l.scan.id, x: Asset = old ?? { id, target: t.id, host: a.host, kind: a.kind, ports: [], first: at, last: at, scan: l.scan.id }; if (!old) this.s.assets.push(x); if (fresh) x.ports = []; x.scan = l.scan.id; x.last = at; x.name = a.name ?? x.name; x.mac = a.mac ?? x.mac; x.vendor = a.vendor ?? x.vendor; x.note = a.note ?? x.note;
    for (const p of a.ports ?? []) { const q = x.ports.find((y) => y.port === p.port); if (q) Object.assign(q, Object.fromEntries(Object.entries(p).filter(([, v]) => v))); else x.ports.push({ ...p, at }); if (p.service || p.version) this.emit(l, { k: "service", step: s.id, agent: s.agent, host: a.host, port: p.port, name: p.version ?? p.service, text: `${a.host} port ${p.port}: ${p.version ?? p.service}` }); } x.ports.sort((m, n) => m.port - n.port); if (fresh) this.emit(l, { k: "asset", step: s.id, agent: s.agent, host: a.host, name: a.name, text: `${a.kind === "name" ? "Name" : "Asset"}: ${a.host}${a.name ? ` (${a.name})` : ""}` });
  }
  /** Joins, compares with the last time, and asks the public sources about every CVE number. */
  private async verify(l: Live, t: Target) {
    const { scan } = l, mine = this.s.findings.filter((f) => scan.findings.includes(f.id)), doubles = mine.filter((f) => f.sources.filter((s) => s.scan === scan.id).length > 1).length; this.emit(l, { k: "stage", agent: "verify", text: `${mine.length} findings read${doubles ? `, ${doubles} were seen by more than one tool and joined` : ""}` });
    const ran = new Set(scan.steps.filter((s) => s.state === "done").map((s) => s.check)), gone = this.s.findings.filter((f) => f.target === t.id && f.state === "open" && !scan.findings.includes(f.id) && f.sources.every((s) => ran.has(s.check))); for (const f of gone) f.state = "gone"; if (gone.length) this.emit(l, { k: "stage", agent: "verify", text: `${gone.length} earlier ${gone.length === 1 ? "finding is" : "findings are"} no longer there` });
    const ids = [...new Set(mine.flatMap((f) => f.cve ?? []))]; if (ids.length) { this.emit(l, { k: "stage", agent: "vuln", text: `Asking the CVE list, CISA KEV and EPSS about ${ids.length} ${ids.length === 1 ? "number" : "numbers"}` }); const { found, gaps } = await this.intel.look(ids, l.ctl.signal); this.s.cve = this.intel.dump(); for (const f of mine) if (f.cve?.length) { const i = f.cve.map((c) => found.get(c)).filter((x) => x !== undefined); if (i.length) { f.intel = i.sort((a, b) => Number(Boolean(b.kev)) - Number(Boolean(a.kev)) || (b.cvss ?? 0) - (a.cvss ?? 0)).slice(0, 12); f.risk = riskOf(f); } } scan.gaps.push(...gaps.slice(0, 5)); const kev = [...found.values()].filter((i) => i.kev).length; this.emit(l, { k: gaps.length ? "recover" : "stage", agent: "vuln", text: `${found.size} of ${ids.length} known${kev ? `, ${kev} used by attackers now` : ""}${gaps.length ? `. No answer: ${gaps[0]}` : ""}` }); }
    this.counts(scan);
  }
  private counts(scan: Scan) { for (const s of SEVERITIES) scan.counts[s] = this.s.findings.filter((f) => f.severity === s && scan.findings.includes(f.id)).length; }
  private async finish(l: Live, state: Scan["state"], why?: string) {
    const { scan } = l; if (SCAN_ENDED.has(scan.state)) return; for (const s of scan.steps) if (s.state === "waiting" || s.state === "running") { s.state = "cancelled"; s.why ??= "It did not run."; } this.counts(scan); scan.state = state; scan.why = why; scan.endedAt = new Date().toISOString(); scan.report = [why, summary({ scan, target: null, findings: this.ofScan(scan), assets: [], gaps: [], seal: "" })].filter(Boolean).join(" ");
    if (state === "COMPLETED" || state === "PARTIAL") this.emit(l, { k: "report", agent: "report", text: "The report is ready" }); this.emit(l, { k: "done", agent: "report", text: scan.report, state }); scan.seal = l.hash.digest("hex"); await new Promise<void>((r) => l.file.end(r)); this.live.delete(scan.id); this.audit(`scan ended: ${scan.state}`, { seal: scan.seal, findings: scan.findings.length }, scan.id); this.changed(); this.onEnd?.(scan);
  }
  cancel(id: string) { const l = this.live.get(id); if (!l) return false; if (!l.ctl.signal.aborted) { this.audit("scan stopped", {}, id); l.ctl.abort(); } if (this.queue.includes(id)) { this.queue = this.queue.filter((x) => x !== id); void this.finish(l, "CANCELLED"); } return true; }
  cancelAll() { for (const id of [...this.live.keys()]) this.cancel(id); this.tools.cancel(); }
  scan(id: string) { return this.s.scans.find((s) => s.id === id); }
  /** The events of a running scan, at once. */
  recent(id: string): readonly OpEvent[] | undefined { return this.live.get(id)?.events; }
  /** Everything after number `after`, from memory or from the stored log. Used to catch up after a lost connection and for the replay. */
  async events(id: string, after = 0, max = 2000): Promise<{ events: OpEvent[]; live: boolean; sealed: boolean | null }> {
    const l = this.live.get(id); if (l) return { events: l.events.slice(after, after + max), live: true, sealed: null }; const s = this.scan(id); if (!s) throw new Error("This scan does not exist."); const text = await fsp.readFile(path.join(this.folder(id), "events.jsonl"), "utf8").catch(() => ""), all = text.split("\n").filter(Boolean).flatMap((x) => { try { return [JSON.parse(x) as OpEvent]; } catch { return []; } }); return { events: all.filter((e) => e.n > after).slice(0, max), live: false, sealed: s.seal ? createHash("sha256").update(text).digest("hex") === s.seal : null };
  }
  async log(id: string, step: string) { if (!/^\d+$/.test(step)) throw new Error("This check does not exist."); return fsp.readFile(path.join(this.folder(id), step, "output.log"), "utf8").catch(() => ""); }
  async removeScan(id: string) { if (this.live.has(id)) throw new Error("Stop the scan first."); if (!this.scan(id)) return false; this.s.scans = this.s.scans.filter((s) => s.id !== id); await fsp.rm(this.folder(id), { recursive: true, force: true }); this.audit("scan deleted", {}, id); this.changed(); return true; }

  // ---- results -------------------------------------------------------------
  private ofScan(s: Scan) { return this.s.findings.filter((f) => s.findings.includes(f.id)).sort(bySeverity); }
  findings(f: { scan?: string; target?: string } = {}) { const s = f.scan ? this.scan(f.scan) : undefined; return (f.scan ? s ? this.ofScan(s) : [] : this.s.findings.filter((x) => !f.target || x.target === f.target)).slice().sort(bySeverity); }
  setFinding(id: string, state: Finding["state"]) { const f = this.s.findings.find((x) => x.id === id); if (!f || !["open", "fixed", "accepted", "false"].includes(state)) throw new Error("This finding does not exist."); f.state = state; this.audit(`finding marked ${state}: ${f.title}`); this.changed(); return f; }
  async report(id: string, as: "html" | "pdf" | "csv" | "json"): Promise<{ type: string; name: string; data: string | Buffer }> { const scan = this.scan(id); if (!scan) throw new Error("This scan does not exist."); if (!SCAN_ENDED.has(scan.state)) throw new Error("The report comes when the scan has ended."); const d: ReportData = { scan, target: this.target(scan.target) ?? null, findings: this.ofScan(scan), assets: this.s.assets.filter((a) => a.scan === id), gaps: [...scan.gaps, ...scan.steps.filter((s) => s.state !== "done").map((s) => `${s.name} (${s.tool}): ${s.why ?? s.state}`)].filter((x, i, a) => a.indexOf(x) === i), seal: scan.seal ?? "" }, name = `friday-${id}.${as}`; return as === "pdf" ? { type: "application/pdf", name, data: toPdf(d) } : as === "csv" ? { type: "text/csv; charset=utf-8", name, data: toCsv(d) } : as === "json" ? { type: "application/json", name, data: toJson(d) } : { type: "text/html; charset=utf-8", name, data: toHtml(d) }; }
  /** Numbers for the first page. All are counted from what is stored, at this moment. */
  overview() {
    const open = this.s.findings.filter((f) => f.state === "open"), tools = this.tools.list(), count = (s: string[]) => this.s.scans.filter((x) => s.includes(x.state)).length, mem = os.totalmem(), load = os.loadavg()[0];
    return { assets: this.s.assets.length, targets: this.s.targets.length, active: count(["RUNNING", "WAITING_APPROVAL", "QUEUED"]), completed: count(["COMPLETED"]), partial: count(["PARTIAL"]), failed: count(["FAILED"]), cancelled: count(["CANCELLED"]), severity: Object.fromEntries(SEVERITIES.map((s) => [s, open.filter((f) => f.severity === s).length])) as Record<(typeof SEVERITIES)[number], number>, tools: { installed: tools.filter((i) => i.version).length, all: TOOLS.length, runs: TOOLS.filter((t) => t.use === "scan").length, ready: TOOLS.filter((t) => t.use === "scan" && this.tools.get(t.id)?.version).length }, pc: { memory: Math.round((1 - os.freemem() / mem) * 100), total: Math.round(mem / GB), cpus: os.cpus().length, load: process.platform === "win32" ? null : Math.round(load / os.cpus().length * 100), parallel: this.parallel() } };
  }
  state() { return { overview: this.overview(), targets: this.s.targets, scans: this.s.scans, findings: this.findings(), assets: this.s.assets, tools: this.tools.list(), profiles: this.s.profiles, keys: Object.fromEntries(SECRETS.map((k) => [k, Boolean(this.deps.getSecret(`arsenal:${k}`))])), keepDays: this.s.keepDays, root: process.getuid?.() === 0 }; }
  async setKey(name: string, value: string) { if (!SECRETS.includes(name)) throw new Error("This service is not known."); await this.deps.setSecret(`arsenal:${name}`, value.trim()); this.audit(`key ${value.trim() ? "saved" : "removed"}: ${name}`); this.changed(); }
  setKeep(days: number) { this.s.keepDays = Math.max(1, Math.min(3650, Math.round(days) || 90)); this.changed(); }

  // ---- programs ------------------------------------------------------------
  private async yes(title: string, description: string, details: Record<string, unknown>, capability: "INSTALL_SOFTWARE" | "RUN_COMMAND" = "INSTALL_SOFTWARE") { const a = await this.deps.confirmations.request({ taskId: null, capability, title, description, details: { arsenal: "tools", ...details }, allowRemember: false }, { timeoutMs: 10 * 60_000 }).answer; this.audit(`${title} ${a.approved ? "allowed" : "not allowed"}`, { via: a.via }); return a.approved; }
  install(id: string, update = false) { return this.tools.install(id, (p) => this.yes(`${update ? "Update" : "Install"} ${p.tool}?`, `${p.does}${p.admin ? " It needs administrator rights." : ""}`, { From: p.from, Steps: p.commands.join("\n") }), update); }
  uninstall(id: string) { return this.tools.remove(id, (text) => this.yes(`Remove ${toolOf(id)?.name}?`, text, {})); }

  // ---- laboratory ----------------------------------------------------------
  private docker(args: string[], timeoutMs = 60_000) { const exe = findExe(["docker"]); if (!exe) throw new Error("Docker is not installed. Get Docker Desktop from docker.com."); return this.run(exe, args, { timeoutMs }); }
  async lab(): Promise<{ state: "none" | "off" | "on" | "missing"; why?: string; url: string }> { const url = "http://127.0.0.1:3090"; try { const v = await this.docker(["version", "--format", "{{.Server.Version}}"], 15_000); if (v.exit !== 0) return { state: "none", why: "Docker is installed but not running. Start Docker Desktop.", url }; const r = await this.docker(["inspect", "-f", "{{.State.Running}}", LAB], 15_000); return { state: r.exit !== 0 ? "missing" : r.out.trim() === "true" ? "on" : "off", url }; } catch (e) { return { state: "none", why: (e as Error).message, url }; } }
  /** Starts the practice shop fresh. It is reachable from this PC only. */
  async labStart() {
    const s = await this.lab(); if (s.state === "none") throw new Error(s.why); if (!await this.yes("Start the practice shop?", "Downloads OWASP Juice Shop (about 500 MB the first time) and starts it in Docker. It is broken on purpose, so only this PC can reach it.", { From: LAB_IMAGE, Address: s.url }, "RUN_COMMAND")) throw new Error("You did not allow it.");
    await this.docker(["rm", "-f", LAB]); const r = await this.docker(["run", "-d", "--name", LAB, "-p", "127.0.0.1:3090:3000", "--memory", "768m", "--pids-limit", "300", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", LAB_IMAGE], 15 * 60_000); if (r.exit !== 0) throw new Error(`Docker could not start it. ${r.err.trim().slice(-300)}`);
    for (let i = 0; i < 60; i++) { if (await this.net(s.url, { signal: AbortSignal.timeout(2000) }).then((x) => x.ok, () => false)) { const old = this.s.targets.find((t) => t.kind === "url" && t.value === `${s.url}/`), target = old ?? this.addTarget({ kind: "url", value: s.url, name: "Practice shop", basis: "lab", note: "OWASP Juice Shop, made for practice, on this PC only.", level: 3, rate: 100 }); this.audit("laboratory started"); return { ...await this.lab(), target: target.id }; } await new Promise((x) => setTimeout(x, 1500)); } throw new Error("The practice shop was started but does not answer after 90 seconds.");
  }
  async labStop() { await this.docker(["rm", "-f", LAB]); this.audit("laboratory removed"); return this.lab(); }
  static types = SCAN_TYPES as Record<ScanType, string>;
}
