/** Connects the arsenal with the rest of FRIDAY: the web page of this PC, the voice, missions and the paired phone. */
import type { Express, Request, Response } from "express";
import type { ConfirmationBroker } from "../permissions/confirmations";
import { appEvents } from "../shared/appEvents";
import { CHECKS } from "./adapters";
import type { Arsenal, ScanRequest } from "./arsenal";
import { fitting, profileFits } from "./scope";
import { CATEGORIES, TOOLS } from "./registry";
import { ARSENAL_AGENTS, PROFILES, SCAN_ENDED, type OpEvent, type Scan, type Severity, type Target } from "./types";

export const ARSENAL_TOOL = "cyberArsenal";
/** What the phone shows. Small, because it travels every few seconds. */
/** Without an open page on the phone only the questions go there. */
export interface PhoneArsenal { overview: ReturnType<Arsenal["overview"]>; targets: Array<{ id: string; name: string; kind: string; value: string; profiles: string[] }>; scans: Array<Pick<Scan, "id" | "name" | "state" | "at" | "counts" | "report" | "targetName" | "targetValue" | "scope" | "startedAt" | "endedAt" | "lab" | "by"> & { steps: Array<Pick<Scan["steps"][number], "id" | "name" | "tool" | "agent" | "state" | "why" | "found">> }>; watch?: { scan: string; live: boolean; events: OpEvent[]; findings: Array<{ id: string; title: string; severity: Severity; certainty: string; asset: string; place?: string; why?: string; fix?: string; risk: number; cve?: string[]; kev?: boolean; tools: string[] }> }; asks: Array<{ id: string; title: string; text: string; detail: string }> }
type Wrap = (h: (req: Request, res: Response) => unknown) => (req: Request, res: Response) => unknown;
const profilesFor = (t: Target) => Object.keys(PROFILES).filter((p) => profileFits(t.kind, p) && PROFILES[p].types.some((x) => t.types.includes(x)));

export class ArsenalDesk {
  constructor(readonly arsenal: Arsenal, private readonly confirmations: ConfirmationBroker) { arsenal.subscribe((e) => appEvents.publish(e.k === "changed" ? "arsenal.changed" : "arsenal.event", e.k === "changed" ? {} : e)); }
  asks() { return this.confirmations.list().filter((r) => r.details.arsenal).map((r) => ({ id: r.id, title: r.title, text: r.description, detail: Object.entries(r.details).filter(([k]) => k !== "arsenal").map(([k, v]) => `${k}: ${String(v)}`).join("\n").slice(0, 1500) })); }
  /** A registered target by its name or address. A target is never made here. */
  find(words: string): Target | string {
    const q = words.trim().toLowerCase(), all = this.arsenal.targets(), pc = /^(?:this |my )?(?:pc|computer|laptop|system)$/.test(q), hit = all.filter((t) => pc ? t.kind === "this-pc" : t.name.toLowerCase() === q || t.value.toLowerCase().replace(/^https?:\/\/|\/$/g, "") === q.replace(/^https?:\/\/|\/$/g, "")), near = hit.length ? hit : all.filter((t) => t.name.toLowerCase().includes(q)); if (near.length === 1) return near[0];
    if (near.length > 1) return `Several targets fit: ${near.map((t) => t.name).join(", ")}. Say one name in full.`; return all.length ? `"${words}" is not a registered target. Registered are: ${all.slice(0, 8).map((t) => t.name).join(", ")}. New ones are added by the person in Cyber Arsenal on the PC.` : "No target is registered yet. The person adds one in Cyber Arsenal on the PC, with the reason why it may be tested.";
  }
  async startByWords(words: string, profile: string, by: Scan["by"]) { let t = this.find(words); if (typeof t === "string" && /^(?:this |my )?(?:pc|computer|laptop|system)$/i.test(words.trim())) t = this.arsenal.addTarget({ kind: "this-pc", value: "" }); if (typeof t === "string") throw new Error(t); const ok = profilesFor(t); return this.arsenal.start({ target: t.id, profile: ok.includes(profile) ? profile : ok[0] ?? "quick" }, by); }
  private brief(s: Scan) { return { name: s.name, target: s.targetName, state: s.state, checks: s.steps.map((x) => `${x.name}: ${x.state}`), findings: this.arsenal.findings({ scan: s.id }).filter((f) => f.severity !== "info").slice(0, 8).map((f) => ({ title: f.title, severity: f.severity, certainty: f.certainty, asset: f.asset, fix: f.fix })), counts: s.counts, report: s.report }; }
  /** The live voice's tool. */
  async voice(a: Record<string, unknown>): Promise<{ ok: boolean; result?: unknown; error?: string }> {
    try { const scans = this.arsenal.state().scans, now = scans.find((s) => !SCAN_ENDED.has(s.state));
      if (a.action === "scan") { const s = await this.startByWords(String(a.target || ""), String(a.profile || "quick"), "voice"); return { ok: true, result: { started: s.name, say: "Say in one line that the scan started. Nothing is found yet. A bigger scan waits for a yes on the screen." } }; }
      if (a.action === "stop") { if (!now) return { ok: false, error: "No scan is running." }; for (const s of scans) if (!SCAN_ENDED.has(s.state)) this.arsenal.cancel(s.id); return { ok: true, result: "The scan is stopping." }; }
      if (a.action === "targets") return { ok: true, result: this.arsenal.targets().map((t) => ({ name: t.name, value: t.value, scans: profilesFor(t) })) };
      const last = now ?? scans[0]; return { ok: true, result: last ? { ...this.brief(last), waitingFor: this.asks().map((x) => x.title), say: "Call a finding confirmed only when its certainty is confirmed. Say numbers from here only." } : "No scan has run yet." };
    } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
  }
  /** The same for missions and ECHO, as a service they can find. It waits for the real end. */
  readonly service = { id: "security_scan", name: "Security scan", does: 'Runs a real, defensive scan of a target that the person registered in Cyber Arsenal, after the person\'s yes. Input {"target":"name","profile":"quick|standard|web|network|code|malware|cloud"}. Returns the state and the findings with their certainty. It cannot scan anything that is not registered.' };
  async callService(input: Record<string, unknown>, signal: AbortSignal) {
    const s = await this.startByWords(String(input.target || ""), String(input.profile || "quick"), "mission"), stop = () => this.arsenal.cancel(s.id); signal.addEventListener("abort", stop, { once: true });
    try { await new Promise<void>((done) => { const off = this.arsenal.subscribe(() => check()), check = () => { if (SCAN_ENDED.has(this.arsenal.scan(s.id)?.state ?? "CANCELLED")) { off(); done(); } }; check(); }); } finally { signal.removeEventListener("abort", stop); } return this.brief(this.arsenal.scan(s.id)!);
  }

  // ---- phone
  forPhone(ask: unknown): PhoneArsenal | Pick<PhoneArsenal, "asks"> {
    if (!ask || typeof ask !== "object") return { asks: this.asks() }; const a = ask as { scan?: unknown; after?: unknown }, st = this.arsenal.state(), base: PhoneArsenal = { overview: st.overview, targets: st.targets.slice(0, 40).map((t) => ({ id: t.id, name: t.name, kind: t.kind, value: t.value, profiles: profilesFor(t) })), scans: st.scans.slice(0, 12).map(({ id, name, state, at, counts, report, targetName, targetValue, scope, startedAt, endedAt, lab, by, steps }) => ({ id, name, state, at, counts, report, targetName, targetValue, scope, startedAt, endedAt, lab, by, steps: steps.map((s) => ({ id: s.id, name: s.name, tool: s.tool, agent: s.agent, state: s.state, why: s.why?.slice(0, 160), found: s.found })) })), asks: this.asks() };
    const id = typeof a.scan === "string" ? a.scan : "", s = id ? this.arsenal.scan(id) : undefined; if (s) { const all = this.arsenal.recent(id) ?? this.old.get(id); if (all) base.watch = this.slice(s, all, Number(a.after) || 0); else void this.load(id).catch(() => {}); } return base;
  }
  /** Events of ended scans are on disk; they are read once and kept for the phone that watches them. */
  private old = new Map<string, OpEvent[]>();
  private async load(id: string) { const { events, live } = await this.arsenal.events(id, 0, 10_000); if (live) return; this.old.set(id, events); if (this.old.size > 3) this.old.delete(this.old.keys().next().value!); }
  private slice(s: Scan, all: readonly OpEvent[], after: number): PhoneArsenal["watch"] { return { scan: s.id, live: !SCAN_ENDED.has(s.state), events: all.slice(after, after + 400).map((e) => e.text && e.text.length > 220 ? { ...e, text: `${e.text.slice(0, 220)}…` } : e), findings: this.arsenal.findings({ scan: s.id }).slice(0, 60).map((f) => ({ id: f.id, title: f.title, severity: f.severity, certainty: f.certainty, asset: f.asset, place: f.place, why: f.why?.slice(0, 300), fix: f.fix?.slice(0, 300), risk: f.risk, cve: f.cve?.slice(0, 4), kev: f.intel?.some((i) => i.kev) || undefined, tools: [...new Set(f.sources.map((x) => x.tool))] })) }; }
  /** What was pressed on the paired phone. True when it was meant for the arsenal. */
  fromPhone(act: unknown): boolean {
    const a = act as { id?: unknown; act?: unknown }, id = String(a?.id ?? ""), what = String(a?.act ?? "");
    if ((what === "approve" || what === "refuse") && this.asks().some((x) => x.id === id)) { this.confirmations.resolve(id, { approved: what === "approve", via: "phone" }); return true; }
    const start = /^scan-([a-z]+)$/.exec(what)?.[1]; if (start && start !== "stop") { if (!this.pressed.has(`${id}|${start}`)) { this.pressed.add(`${id}|${start}`); setTimeout(() => this.pressed.delete(`${id}|${start}`), 30_000).unref(); void this.arsenal.start({ target: id, profile: start }, "phone").catch(() => {}); } return true; }
    if (what === "scan-stop") { this.arsenal.cancel(id); return true; } return false;
  }
  /** The phone repeats a press until it was heard; one press starts one scan. */
  private pressed = new Set<string>();

  routes(app: Express, wrap: Wrap) {
    const a = this.arsenal, id = (r: Request) => String(r.params.id);
    app.get("/api/arsenal", wrap(async () => { await a.initialize(); return { ...a.state(), asks: this.asks() }; }));
    app.get("/api/arsenal/catalog", wrap(() => ({ tools: TOOLS.map((t) => ({ id: t.id, name: t.name, cats: t.cats, use: t.use, site: t.site, does: t.does, os: t.os, note: t.note, admin: t.admin, needs: t.needs, service: t.secret?.replace("arsenal:", ""), ways: t.get.map((g) => g.by), checks: CHECKS.filter((c) => c.tool === t.id).map((c) => ({ name: c.name, tried: c.tried })) })), cats: CATEGORIES, checks: CHECKS.map((c) => ({ id: c.id, name: c.name, type: c.type, kinds: c.kinds, level: c.level, tool: c.tool ? TOOLS.find((t) => t.id === c.tool)!.name : "FRIDAY", toolId: c.tool, agent: c.agent })), profiles: PROFILES, agents: ARSENAL_AGENTS, fitting })));
    app.post("/api/arsenal/target", wrap((r) => a.addTarget(r.body ?? {}))); app.post("/api/arsenal/target/:id/remove", wrap((r) => ({ ok: a.removeTarget(id(r)) }))); app.post("/api/arsenal/target/:id/prove", wrap((r) => a.proveTarget(id(r)))); app.post("/api/arsenal/target/:id/base", wrap((r) => { a.acceptBase(id(r)); return { ok: true }; }));
    app.post("/api/arsenal/say", wrap((r) => this.startByWords(String(r.body?.target ?? ""), String(r.body?.profile ?? "quick"), "person"))); app.post("/api/arsenal/scan", wrap((r) => a.start(r.body as ScanRequest, "person"))); app.post("/api/arsenal/scan/:id/stop", wrap((r) => ({ ok: a.cancel(id(r)) }))); app.post("/api/arsenal/scan/:id/remove", wrap(async (r) => ({ ok: await a.removeScan(id(r)) })));
    app.get("/api/arsenal/scan/:id/events", wrap((r) => a.events(id(r), Number(r.query.after) || 0, 5000))); app.get("/api/arsenal/scan/:id/log/:step", wrap(async (r, res) => { res.type("text/plain; charset=utf-8").send(await a.log(id(r), String(r.params.step))); }));
    app.get("/api/arsenal/scan/:id/report.:as", wrap(async (r, res) => { const as = String(r.params.as); if (!["html", "pdf", "csv", "json"].includes(as)) throw new Error("This form of report does not exist."); const f = await a.report(id(r), as as "pdf"); res.setHeader("Content-Type", f.type); res.setHeader("Content-Disposition", `attachment; filename="${f.name}"`); res.send(f.data); }));
    app.post("/api/arsenal/finding/:id", wrap((r) => a.setFinding(id(r), r.body?.state))); app.post("/api/arsenal/profile", wrap((r) => a.addProfile(r.body))); app.post("/api/arsenal/profile/:id/remove", wrap((r) => { a.removeProfile(id(r)); return { ok: true }; }));
    app.post("/api/arsenal/tools/check", wrap(async () => { await a.tools.checkAll(); void a.tools.updates().catch(() => {}); return a.tools.list(); })); app.get("/api/arsenal/tool/:id/plan", wrap((r) => a.tools.plan(id(r))));
    app.post("/api/arsenal/tool/:id/:act", wrap((r) => { const t = id(r); switch (r.params.act) { case "check": return a.tools.check(t); case "install": return a.install(t); case "update": return a.install(t, true); case "remove": return a.uninstall(t); case "stop": a.tools.cancel(t); return { ok: true }; default: throw new Error("Unknown action."); } }));
    app.post("/api/arsenal/key", wrap(async (r) => { await a.setKey(String(r.body?.name ?? ""), String(r.body?.value ?? "")); return { ok: true }; })); app.post("/api/arsenal/keep", wrap((r) => { a.setKeep(Number(r.body?.days)); return { ok: true }; }));
    app.get("/api/arsenal/lab", wrap(() => a.lab())); app.post("/api/arsenal/lab/:act", wrap((r) => r.params.act === "start" ? a.labStart() : a.labStop()));
  }
}
