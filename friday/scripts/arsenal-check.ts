/**
 * The real check of Cyber Arsenal on a throw-away computer (CI): installs the scan tools the way Friday does it, proves each
 * version, and runs them against a small lab on this computer. Run: npx tsx scripts/arsenal-check.ts install|lab [folder]
 * Everything is real. It installs programs, so do not run it on your own PC; use Cyber Arsenal there.
 */
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { Arsenal } from "../arsenal/arsenal";
import { TOOLS } from "../arsenal/registry";
import { SCAN_ENDED, type Scan, type Target } from "../arsenal/types";
import { ConfirmationBroker } from "../permissions/confirmations";

if (!process.env.CI) { console.error("This installs programs and is meant for a throw-away computer. Set CI=1 if this is one."); process.exit(2); }
const dir = process.argv[3] || path.join(os.tmpdir(), "arsenal-check"), yes = new ConfirmationBroker(), bad: string[] = [];
const a = new Arsenal({ dataDir: dir, confirmations: yes, audit: { record() {} } as never, getSecret: () => "", setSecret() {} }); await a.initialize();
setInterval(() => { for (const r of yes.list()) yes.resolve(r.id, { approved: true, via: "api" }); }, 100); // keeps the process alive while an install waits for its yes

if (process.argv[2] === "install") {
  const want = TOOLS.filter((t) => t.use === "scan" && t.id !== "prowler").map((t) => ({ t, by: a.tools.plan(t.id).by })), alone = want.filter((w) => w.by === "winget" || w.by === "apt"), rest = want.filter((w) => w.by === "release" || w.by === "pip");
  const one = async ({ t, by }: (typeof want)[number]) => { const began = Date.now(), plan = a.tools.plan(t.id), i = plan.hand ? { ...a.tools.get(t.id)!, state: "FAILED", why: plan.hand } : await a.install(t.id); const ok = Boolean(i.version); if (!ok) bad.push(`${t.name}: ${i.why}`); console.log(`${ok ? "ok  " : "FAIL"} ${t.name.padEnd(14)} ${by.padEnd(8)} ${i.version ?? i.why} (${((Date.now() - began) / 1000).toFixed(0)} s)`); if (!ok) console.log(`     ${(i.log ?? []).slice(-6).join("\n     ")}`); };
  await Promise.all([(async () => { for (const w of alone) await one(w); })(), ...Array.from({ length: 4 }, async () => { for (let w = rest.shift(); w; w = rest.shift()) await one(w); })]);
} else {
  const src = path.join(dir, "lab"); fs.mkdirSync(src, { recursive: true }); const put = (f: string, t: string) => fs.writeFileSync(path.join(src, f), t);
  put("package.json", '{"name":"lab","version":"1.0.0","dependencies":{"lodash":"4.17.4"}}'); put("package-lock.json", '{"name":"lab","version":"1.0.0","lockfileVersion":3,"requires":true,"packages":{"":{"name":"lab","version":"1.0.0","dependencies":{"lodash":"4.17.4"}},"node_modules/lodash":{"version":"4.17.4","resolved":"https://registry.npmjs.org/lodash/-/lodash-4.17.4.tgz"}}}');
  put("app.py", "import subprocess\ndef run(x):\n    return subprocess.call(x, shell=True)\n"); put("config.js", `const aws = "AKIA${"Q3EGRB7ZT5WNXM2K"}";\n`); put("Dockerfile", "FROM ubuntu:latest\nUSER root\nCMD [\"bash\"]\n"); put("test-virus.txt", ["X5O!P%@AP[4\\PZX54(P^)7CC)7}$", "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"].join(""));
  const site = http.createServer((q, r) => { if (q.url === "/.env") { r.end("DB_PASSWORD=lab\n"); return; } if (q.url === "/.git/config") { r.end("[core]\n\trepositoryformatversion = 0\n\tbare = false\n"); return; } r.setHeader("Content-Type", "text/html"); r.setHeader("Set-Cookie", "session=1"); r.statusCode = q.url === "/" ? 200 : 404; r.end("<title>Lab</title>"); }), vnc = net.createServer((s) => { s.on("error", () => {}); s.end("RFB 003.008\n"); });
  await new Promise<void>((r) => site.listen(18090, "127.0.0.1", r)); await new Promise<void>((r) => vnc.listen(5900, "127.0.0.1", r).on("error", () => r()));
  const scan = async (t: Partial<Target> & { kind: Target["kind"]; value: string }, checks: string[] | undefined, profile = "own") => {
    const x = a.addTarget({ basis: "lab", note: "the lab on this throw-away computer", level: 3, rate: 400, ...t }), s: Scan = await a.start({ target: x.id, profile, checks }); while (!SCAN_ENDED.has(a.scan(s.id)!.state)) await new Promise((r) => setTimeout(r, 200)); const e = a.scan(s.id)!;
    console.log(`\n== ${e.name}: ${e.state}. ${e.report}`); for (const p of e.steps) { console.log(`${p.state === "done" ? "ok  " : p.na ? "n/a " : "FAIL"} ${p.name} (${p.tool}), ${((p.ms ?? 0) / 1000).toFixed(1)} s, found ${p.found}${p.why ? `. ${p.why}` : ""}`); if (p.state !== "done" && !p.na) bad.push(`${p.tool}, ${p.name}: ${p.why}`); } return { found: a.findings({ scan: e.id }), scan: e };
  }, must = (ok: unknown, what: string) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) bad.push(what); }, win = process.platform === "win32", saw = (l: { found: ReturnType<Arsenal["findings"]> }, tool: string, re: RegExp) => l.found.some((f) => re.test(`${f.title} ${f.cve} ${f.part}`) && f.sources.some((s) => s.tool === tool));
  const n = await scan({ kind: "network", value: "127.0.0.0/30" }, ["nmap-hosts", "nmap-services", "ports"]); must(saw(n, "Nmap", /VNC|screen/i) && saw(n, "FRIDAY", /VNC|screen/i), "Nmap and Friday both see the open port, as one finding");
  const code = await scan({ kind: "folder", value: src }, ["trivy", "grype", "osv", "gitleaks", "bandit", "semgrep", "checkov", "integrity", "file", "clamav", "yara", "exiftool"]); for (const t of ["Trivy", "Grype", "OSV-Scanner"]) must(saw(code, t, /lodash/i), `${t} finds the old lodash`); must(saw(code, "Bandit", /./), "Bandit finds the shell call"); must(saw(code, "Gitleaks", /key/i), "Gitleaks finds the key"); must(saw(code, "ClamAV", /eicar/i), "ClamAV finds the test virus"); must(saw(code, "YARA", /./), "YARA finds the test virus"); must(code.found.some((f) => f.intel?.some((i) => i.cvss)), "the CVE list answered");
  const web = await scan({ kind: "url", value: "http://127.0.0.1:18090/" }, ["httpx", "headers", "leaks", "ffuf", "nuclei", "k6", ...(win ? [] : ["nikto"])]); must(saw(web, "FRIDAY", /passwords/), "the open .env file is found"); must(saw(web, "Nuclei", /git/i), "Nuclei finds the open .git folder"); if (!win) must(Number(/made (\d+) checks/.exec(web.scan.steps.find((s) => s.tool === "Nikto")?.why ?? "")?.[1]) > 1000, "Nikto made its checks, not only started");
  const pc = await scan({ kind: "this-pc", value: "" }, ["system", "connections", "nmap-quick", ...(win ? [] : ["lynis"])]); for (const f of pc.found.slice(0, 12)) console.log(`     ${f.severity}: ${f.title}`);
  for (const as of ["pdf", "html", "csv", "json"] as const) must((await a.report(web.scan.id, as)).data.length > 300, `report as ${as}`); must((await a.events(web.scan.id)).sealed, "the stored events carry a right seal");
}
await a.flush(); if (bad.length) { console.log(`\n${bad.length} problems:\n- ${bad.join("\n- ")}`); process.exit(1); } console.log("\nAll right."); process.exit(0);
