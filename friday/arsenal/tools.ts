/** Finds, installs, checks and removes the programs of the arsenal. "Installed" is only said after the program itself has answered with its version. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { TOOLS, toolOf, type Get, type Os, type Tool } from "./registry";
import { findExe, runProgram, type RunResult } from "./run";
import type { ToolState } from "./types";
import { redactText } from "../shared/redact";

export const OS: Os = process.platform === "win32" ? "win" : process.platform === "darwin" ? "mac" : "linux";
export interface ToolInfo { id: string; state: ToolState; version?: string; latest?: string; path?: string; by?: string; checked?: string; why?: string; log?: string[] }
export interface Program { exe: string; pre: string[]; version: string }
export interface InstallPlan { tool: string; by: string; does: string; commands: string[]; from: string; admin: boolean; hand?: string }
type Run = typeof runProgram;
export interface ToolDeps { dir: string; run?: Run; fetch?: typeof fetch; hasSecret(id: string): boolean; changed(): void; find?: typeof findExe }

const exists = (f: string) => fs.existsSync(f);
// eslint-disable-next-line no-control-regex
const plain = (s: string) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ""); // some tools colour the middle of their version line
const last = (s: string) => { const l = s.trim().split(/\r?\n/).pop()?.trim(); return l ? ` It said: ${redactText(l, 200)}` : ""; };
const pack = (g: Extract<Get, { id: string }>) => g.from ? `https://github.com/${g.from.repo}/archive/refs/tags/${g.from.tag}.tar.gz` : g.id;
/** The newest release of a GitHub project, without its limited API. */
export async function latestTag(net: typeof fetch, repo: string, signal?: AbortSignal) { const r = await net(`https://github.com/${repo}/releases/latest`, { signal, redirect: "follow" }), m = /\/releases\/tag\/([^/?#]+)$/.exec(r.url); await r.body?.cancel(); if (!m) throw new Error("The newest release was not found on GitHub."); return decodeURIComponent(m[1]); }

export class ToolManager {
  private info = new Map<string, ToolInfo>(); private busy = new Map<string, AbortController>(); private readonly run: Run; private readonly net: typeof fetch; private readonly find: typeof findExe;
  constructor(private readonly deps: ToolDeps) { this.run = deps.run ?? runProgram; this.net = deps.fetch ?? fetch; this.find = deps.find ?? findExe; }
  private venv = (t: Tool) => path.join(this.deps.dir, "py", t.id);
  private bin = (t: Tool) => path.join(this.deps.dir, "bin", t.id);
  private own = (t: Tool) => [path.join(this.venv(t), OS === "win" ? "Scripts" : "bin"), this.bin(t)];
  restore(saved: ToolInfo[] = []) { for (const i of saved) if (toolOf(i.id)) this.info.set(i.id, i.state === "INSTALLING" || i.state === "REQUIRES_APPROVAL" ? { ...i, state: "NOT_INSTALLED" } : i); }
  list(): ToolInfo[] { return TOOLS.map((t) => this.info.get(t.id) ?? this.guess(t)); }
  get(id: string) { const t = toolOf(id); return t ? this.info.get(id) ?? this.guess(t) : undefined; }
  private guess(t: Tool): ToolInfo {
    if (t.use === "service") return { id: t.id, state: this.deps.hasSecret(t.secret!) ? "AVAILABLE" : "NOT_INSTALLED", why: this.deps.hasSecret(t.secret!) ? "Your key is saved." : "Needs your own key from the service." };
    if (!t.os.includes(OS)) return { id: t.id, state: "INCOMPATIBLE", why: "Its maker does not offer it for this system." };
    if (t.use === "own") return { id: t.id, state: "NOT_INSTALLED", why: t.note };
    return { id: t.id, state: "NOT_INSTALLED", why: "Not checked yet." };
  }
  private set(id: string, x: Partial<ToolInfo>) { const t = toolOf(id)!, next = { ...(this.info.get(id) ?? this.guess(t)), ...x, id }; this.info.set(id, next); this.deps.changed(); return next; }

  /** Where the program is, without starting it. */
  locate(t: Tool): { exe: string; pre: string[] } | null {
    const own = this.own(t);
    if (t.mod) { const py = path.join(own[0], OS === "win" ? "python.exe" : "python"); if (exists(py)) return { exe: py, pre: ["-m", t.mod] }; }
    const exe = t.exe.length ? this.find(t.exe, own) : ""; return exe ? { exe, pre: [] } : null;
  }
  /** Starts the program once and reads its version. */
  async check(id: string, signal?: AbortSignal): Promise<ToolInfo> {
    const t = toolOf(id); if (!t) throw new Error("This tool is not in the arsenal.");
    if (this.busy.has(id)) return this.get(id)!;
    if (t.use === "service" || !t.os.includes(OS) || !t.exe.length) { this.info.delete(id); return this.guess(t); }
    const at = this.locate(t), checked = new Date().toISOString();
    if (!at) { const known = this.info.get(id); return this.set(id, { state: known?.state === "FAILED" ? "FAILED" : "NOT_INSTALLED", version: undefined, path: undefined, checked, why: known?.state === "FAILED" ? known.why : t.use === "own" ? t.note : "Not found on this PC." }); }
    try {
      const r = await this.run(at.exe, [...at.pre, ...t.ver], { timeoutMs: 45_000, signal, cwd: this.deps.dir }), said = plain(`${r.out}\n${r.err}`), m = t.match.exec(said);
      if (r.timedOut) return this.set(id, { state: "FAILED", path: at.exe, checked, why: "It did not answer within 45 seconds." });
      // Python has a web library whose program is also called httpx; only the real one answers with its version line.
      if (!m) return this.set(id, { state: "FAILED", path: at.exe, version: undefined, checked, why: `A program with this name is there, but it did not answer like ${t.name}.${last(said)}` });
      const version = /\d/.test(m[1]) ? m[1] : "own build", latest = this.info.get(id)?.latest;
      return this.set(id, { state: latest && version !== "own build" && latest !== version ? "UPDATE_AVAILABLE" : "INSTALLED", version, path: at.exe, checked, why: undefined });
    } catch (e) { return this.set(id, { state: "FAILED", path: at.exe, checked, why: e instanceof Error ? e.message : String(e) }); }
  }
  async checkAll(signal?: AbortSignal) { const todo = TOOLS.filter((t) => t.exe.length && t.use !== "service" && t.os.includes(OS)).map((t) => t.id); await Promise.all(Array.from({ length: 4 }, async () => { for (let id = todo.shift(); id && !signal?.aborted; id = todo.shift()) await this.check(id, signal); })); return this.list(); }
  /** The program, proven to answer, or the reason why there is none. */
  async program(id: string, signal?: AbortSignal): Promise<Program | string> {
    const t = toolOf(id)!, old = this.info.get(id), now = old?.checked && Date.now() - Date.parse(old.checked) < 6 * 3600_000 && old.version ? old : await this.check(id, signal), at = this.locate(t);
    return at && now.version ? { ...at, version: now.version } : now.state === "INCOMPATIBLE" ? `${t.name} is not made for this system.` : now.state === "FAILED" ? `${t.name}: ${now.why}` : `${t.name} is not installed.`;
  }

  private way(t: Tool): Get | undefined {
    const fits = t.get.filter((g) => g.by === "release" ? g.files[OS] && (OS !== "mac" || process.arch === "arm64") && (OS === "mac" || process.arch === "x64") : !g.os || g.os.includes(OS));
    return fits.find((g) => g.by === "release" || g.by === "pip" || this.find([g.by === "apt" ? "apt-get" : g.by])) ?? fits[0];
  }
  python() { return this.find(OS === "win" ? ["python", "py"] : ["python3", "python"]); }
  /** What installing would do, in full, before anybody agrees to it. */
  plan(id: string): InstallPlan {
    const t = toolOf(id); if (!t) throw new Error("This tool is not in the arsenal.");
    const g = this.way(t), base = { tool: t.name, from: t.site, admin: false, commands: [] as string[], by: "", does: "" };
    if (t.use === "own" || t.use === "service" || !t.os.includes(OS) || !g) return { ...base, by: "hand", does: t.note ?? "Get it from the maker's page.", hand: t.note ?? "Get it from the maker's page." };
    if (g.by === "release") return { ...base, by: "release", does: `Downloads the newest official release from GitHub, compares it with the maker's checksum list and unpacks it into FRIDAY's own folder.`, commands: [`https://github.com/${g.repo}/releases/latest`, g.files[OS]!, this.bin(t)] };
    if (g.by === "pip") { const py = this.python(); return { ...base, by: "pip", does: `Makes a closed Python folder for this tool only and installs it there from ${g.from ? `release ${g.from.tag} of the maker on GitHub` : "PyPI"}.`, from: g.from ? `https://github.com/${g.from.repo}/releases/tag/${g.from.tag}` : `https://pypi.org/project/${g.id}/`, commands: [`${py || "python"} -m venv ${this.venv(t)}`, `python -m pip install ${pack(g)}`], ...(py ? {} : { hand: "Python is missing. Install Python from python.org first." }) }; }
    if (g.by === "winget") return { ...base, by: "winget", does: "Installs it with Windows' own package manager. Windows may ask you for administrator rights.", admin: Boolean(t.admin), from: `winget: ${g.id}`, commands: [`winget ${this.winget("install", g.id).join(" ")}`], ...(this.find(["winget"]) ? {} : { hand: `winget is missing on this PC. Get ${t.name} from ${t.site}.` }) };
    if (g.by === "brew") return { ...base, by: "brew", does: "Installs it with Homebrew.", commands: [`brew install ${g.id}`], ...(this.find(["brew"]) ? {} : { hand: "Homebrew is missing on this Mac." }) };
    const root = process.getuid?.() === 0; return { ...base, by: "apt", admin: true, does: "Installs it with the system's package manager.", commands: [`${root ? "" : "sudo -n "}apt-get install -y ${g.id}`] };
  }
  private winget = (what: string, id: string) => [what, "--id", id, "-e", "--source", "winget", "--accept-source-agreements", "--disable-interactivity", ...(what === "uninstall" ? [] : ["--accept-package-agreements"])];
  cancel(id?: string) { for (const [k, c] of this.busy) if (!id || k === id) c.abort(); }

  /** Runs the plan that the person has agreed to, then proves it. */
  async install(id: string, approve: (plan: InstallPlan) => Promise<boolean>, update = false): Promise<ToolInfo> {
    const t = toolOf(id)!, plan = this.plan(id); if (plan.hand) throw new Error(plan.hand); if (this.busy.has(id)) throw new Error(`${t.name} is already being installed.`);
    const ctl = new AbortController(), g = this.way(t)!, log: string[] = [], before = this.get(id)!, say = (s: string) => { log.push(s.slice(0, 300)); if (log.length > 120) log.shift(); this.set(id, { log: [...log] }); };
    this.busy.set(id, ctl); this.set(id, { state: "REQUIRES_APPROVAL", why: undefined });
    const go = async (exe: string, args: string[], timeoutMs = 900_000, env?: Record<string, string>) => { say(`> ${path.basename(exe)} ${args.join(" ")}`); const r = await this.run(exe, args, { timeoutMs, signal: ctl.signal, onLine: say, env, cwd: this.deps.dir }); if (r.cancelled) throw new Error("Stopped."); return r; };
    const must = (r: RunResult, what: string) => { if (r.exit !== 0) throw new Error(`${what} ended with code ${r.exit}${r.timedOut ? " after too long" : ""}.`); };
    try {
      if (!await approve(plan)) { this.busy.delete(id); return this.set(id, { ...before, why: "You did not allow it." }); }
      this.set(id, { state: "INSTALLING" }); await fsp.mkdir(this.deps.dir, { recursive: true });
      if (g.by === "release") await this.release(t, g, say, ctl.signal, go);
      else if (g.by === "pip") { const dir = this.venv(t), py = path.join(dir, OS === "win" ? "Scripts\\python.exe" : "bin/python"); if (!exists(py)) must(await go(this.python(), ["-m", "venv", dir]), "Making the Python folder"); must(await go(py, ["-m", "pip", "install", "--no-input", "--disable-pip-version-check", ...(update ? ["--upgrade"] : []), pack(g)]), "pip"); }
      else if (g.by === "winget") { const r = await go(this.find(["winget"]), this.winget(update ? "upgrade" : "install", g.id)); if (r.exit !== 0 && !this.locate(t)) must(r, "winget"); }
      else if (g.by === "brew") must(await go(this.find(["brew"]), [update ? "upgrade" : "install", g.id]), "brew");
      else { const root = process.getuid?.() === 0, exe = this.find([root ? "apt-get" : "sudo"]); if (!exe) throw new Error(`Run this yourself in a terminal: sudo apt-get install ${g.id}`); const r = await go(exe, [...(root ? [] : ["-n", "apt-get"]), "install", "-y", g.id], 900_000, { DEBIAN_FRONTEND: "noninteractive" }); if (r.exit !== 0 && !root && /password/i.test(r.err)) throw new Error(`Administrator rights are needed. Run this yourself: sudo apt-get install ${g.id}`); must(r, "apt-get"); }
      this.busy.delete(id); this.set(id, { by: plan.by, latest: undefined, log: [...log] });
      const now = await this.check(id); return now.version ? now : this.set(id, { state: "FAILED", why: `The installer ended, but ${t.name} does not answer yet. ${now.why ?? ""} Close FRIDAY, open it again and press Check.` });
    } catch (e) { this.busy.delete(id); return this.set(id, { state: before.version ? before.state : "FAILED", why: e instanceof Error ? e.message : String(e), log: [...log] }); }
  }
  private async release(t: Tool, g: Extract<Get, { by: "release" }>, say: (s: string) => void, signal: AbortSignal, go: (exe: string, args: string[], ms?: number) => Promise<RunResult>) {
    const tag = await this.tag(g.repo, signal), v = tag.replace(/^v/, ""), name = g.files[OS]!.replaceAll("{v}", v), sums = g.sums.replaceAll("{v}", v), base = `https://github.com/${g.repo}/releases/download/${tag}/`;
    const get = async (f: string) => { const r = await this.net(base + f, { signal }); if (!r.ok) throw new Error(`GitHub answered ${r.status} for ${f}.`); return Buffer.from(await r.arrayBuffer()); };
    say(`Release ${tag}: ${name}`); const list = (await get(sums)).toString("utf8"), want = list.split(/\r?\n/).map((l) => /^([a-f0-9]{64})\s+\*?(?:\.\/)?(\S+)$/i.exec(l.trim())).find((m) => m?.[2] === name)?.[1]?.toLowerCase();
    if (!want) throw new Error("The maker's checksum list has no entry for this file, so it is not used.");
    const data = await get(name), have = createHash("sha256").update(data).digest("hex"); if (have !== want) throw new Error("The download does not match the maker's checksum, so it was thrown away.");
    say(`Checksum is right: ${have.slice(0, 16)}…`);
    const dir = this.bin(t), fresh = `${dir}.new`; await fsp.rm(fresh, { recursive: true, force: true }); await fsp.mkdir(fresh, { recursive: true });
    const exe = t.exe[0] + (OS === "win" ? ".exe" : "");
    if (/\.(zip|tar\.gz|tgz)$/.test(name)) {
      const pack = path.join(fresh, `pack${/\.zip$/.test(name) ? ".zip" : ".tar.gz"}`); await fsp.writeFile(pack, data);
      const r = OS === "linux" && /\.zip$/.test(name) ? await go(this.python(), ["-I", "-m", "zipfile", "-e", pack, fresh], 120_000) : await go(this.find(["tar"]), ["-xf", pack, "-C", fresh], 120_000);
      if (r.exit !== 0) throw new Error("The download could not be unpacked."); await fsp.rm(pack);
      const found = (await fsp.readdir(fresh, { recursive: true })).map(String).find((f) => path.basename(f).toLowerCase() === exe.toLowerCase()); if (!found) throw new Error(`The download holds no ${exe}.`);
      if (path.dirname(found) !== ".") await fsp.rename(path.join(fresh, found), path.join(fresh, exe));
    } else await fsp.writeFile(path.join(fresh, exe), data);
    await fsp.chmod(path.join(fresh, exe), 0o755); const old = `${dir}.old`; await fsp.rm(old, { recursive: true, force: true }); if (exists(dir)) await fsp.rename(dir, old); await fsp.rename(fresh, dir); await fsp.rm(old, { recursive: true, force: true }).catch(() => {});
  }
  private tag(repo: string, signal?: AbortSignal) { return latestTag(this.net, repo, signal); }
  /** Looks whether the maker has something newer. Nothing is changed. */
  async updates(ids = TOOLS.map((t) => t.id)) {
    await Promise.all(ids.map(async (id) => { const t = toolOf(id)!, now = this.info.get(id); if (!now?.version || now.version === "own build") return; const g = this.way(t); let latest = "";
      try { if (g?.by === "release") latest = (await this.tag(g.repo)).replace(/^v/, ""); else if (g?.by === "pip" && !g.from) latest = String(((await (await this.net(`https://pypi.org/pypi/${g.id}/json`)).json()) as { info: { version: string } }).info.version); } catch { return; }
      if (latest && /^\d/.test(latest)) this.set(id, { latest, state: latest === now.version ? "INSTALLED" : "UPDATE_AVAILABLE" }); }));
    return this.list();
  }
  /** Removes what FRIDAY put there; anything else goes through the system's own package manager. */
  async remove(id: string, approve: (text: string) => Promise<boolean>): Promise<ToolInfo> {
    const t = toolOf(id)!, mine = [this.venv(t), this.bin(t)].filter(exists), g = this.way(t);
    if (!mine.length && g?.by !== "winget") throw new Error(`FRIDAY did not install ${t.name}. Remove it the way it was installed.`);
    if (!await approve(mine.length ? `Deletes FRIDAY's own folder of ${t.name}: ${mine.join(", ")}` : `winget ${this.winget("uninstall", (g as { id: string }).id).join(" ")}`)) return this.set(id, { why: "You did not allow it." });
    if (mine.length) for (const d of mine) await fsp.rm(d, { recursive: true, force: true }); else { const r = await this.run(this.find(["winget"]), this.winget("uninstall", (g as { id: string }).id), { timeoutMs: 600_000 }); if (r.exit !== 0) return this.set(id, { why: `winget ended with code ${r.exit}.` }); }
    this.set(id, { latest: undefined }); return this.check(id);
  }
  dump() { return [...this.info.values()].map((i) => ({ ...i, log: i.log?.slice(-40) })); }
}
