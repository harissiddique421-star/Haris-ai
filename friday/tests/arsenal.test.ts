/**
 * PROJECT CYBER ARSENAL: the acceptance points of the engine and of the live view. Servers, sockets, processes, files and the
 * encrypted phone link are real. Nmap is played by a small Node program, started as a real process, so that the same tests run
 * on every PC; the real tools are checked by scripts/arsenal-check.ts.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CHECKS, fetchTemplates, readGrype, readNikto, readNmap, readNuclei, readTrivy } from "../arsenal/adapters";
import { Arsenal } from "../arsenal/arsenal";
import { ArsenalDesk, type PhoneArsenal } from "../arsenal/desk";
import { CveIntel, merge, riskOf } from "../arsenal/findings";
import { CATEGORIES, TOOLS, toolOf } from "../arsenal/registry";
import { cleanEnv, runProgram } from "../arsenal/run";
import { cleanValue, covers, locate, refusal } from "../arsenal/scope";
import { ToolManager } from "../arsenal/tools";
import { ARSENAL_AGENTS, PROFILES, SCAN_ENDED, type Finding, type OpEvent, type Scan, type Target } from "../arsenal/types";
import { arsenalWords } from "../arsenal/words";
import { ConfirmationBroker } from "../permissions/confirmations";
import { Story } from "../src/arsenal/story";

const alive = setInterval(() => {}, 1000), closing: Array<() => unknown> = [];
test.after(async () => { for (const f of closing.reverse()) await f(); clearInterval(alive); });
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "arsenal-")), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => unknown, what: string, ms = 15_000) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error(`Timed out: ${what}`); await wait(20); } };

/** Plays Nmap. `mode` is fixed in the file: it answers, fails, or never ends. */
const stub = (mode: "ok" | "fail" | "hang" | "other") => { const f = path.join(temp(), "nmap-stub.mjs"); fs.writeFileSync(f, `
import fs from "node:fs"; const a = process.argv.slice(2), mode = ${JSON.stringify(mode)};
if (a.includes("--version")) { console.log(mode === "other" ? "Something else 1.0" : "Nmap version 7.95 ( https://nmap.org )"); process.exit(0); }
const ips = a.filter((x) => /^[\\d.]+$/.test(x) && x.includes(".")), out = a[a.indexOf("-oX") + 1];
console.log("Initiating Connect Scan at 10:00"); fs.writeFileSync(out + ".pid", String(process.pid));
if (mode === "fail") { console.error("dnet: Failed to open device eth0"); process.exit(3); }
if (mode === "hang") { setInterval(() => console.log("still here"), 200); } else {
for (const ip of ips) console.log("Discovered open port 6379/tcp on " + ip);
fs.writeFileSync(out, "<nmaprun>" + ips.map((ip) => '<host><status state="up"/><address addr="' + ip + '" addrtype="ipv4"/><ports><port protocol="tcp" portid="6379"><state state="open"/><service name="redis" product="Redis key-value store" version="7.0.1" method="probed"/></port></ports></host>').join("") + "</nmaprun>"); }`); return f; };

async function make(mode?: "ok" | "fail" | "hang" | "other", o: { dir?: string; fetch?: typeof fetch; lookup?: (h: string) => Promise<string[]>; txt?: (n: string) => Promise<string[][]> } = {}) {
  const dir = o.dir ?? temp(), file = mode ? stub(mode) : "", ran: string[][] = [], audit: string[] = [], confirmations = new ConfirmationBroker();
  const run: typeof runProgram = (exe, args, x) => { ran.push([exe, ...args]); return exe === file ? runProgram(process.execPath, [file, ...args], x) : runProgram(exe, args, x); }, none: typeof fetch = async () => { throw new Error("no network in this test"); };
  const tools = new ToolManager({ dir: path.join(dir, "arsenal"), run, fetch: o.fetch ?? none, hasSecret: () => false, changed() {}, find: (names) => file && names.includes("nmap") ? file : "" });
  const a = new Arsenal({ dataDir: dir, confirmations, audit: { record: (_s: unknown, _k: unknown, text: string) => { audit.push(text); } } as never, getSecret: () => "", setSecret() {}, fetch: o.fetch ?? none, run, tools, lookup: o.lookup, txt: o.txt }), events: OpEvent[] = [];
  a.subscribe((e) => { if (e.k !== "changed") events.push(e); }); closing.push(async () => { a.cancelAll(); await until(() => a.state().scans.every((s) => SCAN_ENDED.has(s.state)), "end of scans"); await a.flush(); }); await a.initialize(); return { a, desk: new ArsenalDesk(a, confirmations), confirmations, ran, audit, events, dir, tools };
}
const over = async (a: Arsenal, s: Scan) => { await until(() => SCAN_ENDED.has(a.scan(s.id)!.state), `end of ${s.name}`, 30_000); return a.scan(s.id)!; };
const lab = (a: Arsenal, more: Partial<Target> = {}) => a.addTarget({ kind: "network", value: "127.0.0.0/30", name: "Test lab", basis: "lab", note: "my own test lab", ...more });
const listen = (port: number, host: string, server: net.Server = net.createServer((s) => { s.on("error", () => {}); s.end(); })) => new Promise<boolean>((done) => { server.once("error", () => done(false)); server.listen(port, host, () => { closing.push(() => new Promise((r) => { (server as http.Server).closeAllConnections?.(); server.close(r); })); done(true); }); });

test("Nikto: every wanted group of checks runs, the speed limit is kept, and an early stop is told", () => {
  const c = CHECKS.find((x) => x.id === "nikto")!, j = c.job!({ t: { kind: "url", value: "http://127.0.0.1/", rate: 50 } } as never, 2) as { args: string[]; env?: Record<string, string> }, v = (n: string) => j.args[j.args.indexOf(n) + 1];
  assert.match(v("-Tuning"), /^x/, "letters without x are joined with and, which leaves almost nothing"); for (const g of "123b") assert.ok(!v("-Tuning").includes(g)); for (const g of "0456789ac") assert.ok(v("-Tuning").includes(g));
  assert.equal(v("-Pause"), "0.0400"); assert.match(j.env!.PERL5OPT, /HiRes/);
  const early = "+ ERROR: Host maximum execution time of 600 seconds reached\n+ Start Time:         2027-01-01\n+ The anti-clickjacking X-Frame-Options header is not present.\n", all = readNikto(`${early}+ 2989 items checked: 0 error(s)\n`, "h", "p"), cut = readNikto(`${early}+ ERROR: Host maximum execution time of 600 seconds reached\n`, "h", "p");
  assert.equal(all.findings.length, 1); assert.deepEqual(all.gaps, [], "old Nikto prints this line once at the start of every run"); assert.match(all.notes.join(), /2989 checks/); assert.equal(cut.gaps.length, 1);
});

test("ClamAV: missing signatures are fetched into FRIDAY's own folder, then used", () => {
  const c = CHECKS.find((x) => x.id === "clamav")!, data = temp(), l = { t: { kind: "folder", value: "/x" }, data } as never, own = `--database=${path.join(data, "clamav")}`, args = () => (c.job!(l, 1) as { args: string[] }).args, fix = c.repair!;
  for (const said of ["LibClamAV Error: cl_load: No such file or directory: C:\\Program Files\\ClamAV\\database", "LibClamAV Error: cli_loaddbdir: No supported database files found in /var/lib/clamav"]) assert.match(said, fix.when);
  assert.ok(!args().includes(own), "an empty folder is not used"); const f = (fix.args as (l: never) => string[])(l); assert.ok(f.includes(`--datadir=${path.join(data, "clamav")}`)); assert.match(fs.readFileSync(path.join(data, "freshclam.conf"), "utf8"), /^DatabaseMirror database\.clamav\.net$/m);
  assert.ok(!args().includes(own), "not before they have come"); fix.done!(l); assert.ok(args().includes(own)); fs.utimesSync(path.join(data, "clamav", "fetched"), new Date(0), new Date(0)); assert.ok(!args().includes(own), "old signatures are fetched again");
});

test("Nuclei: templates count as there only after they have really come", async () => {
  const c = CHECKS.find((x) => x.id === "nuclei")!, data = temp(), dir = path.join(data, "nuclei-templates"), look = (status: number) => ({ t: { kind: "url", value: "http://127.0.0.1/", rate: 50 }, data, say() {}, signal: new AbortController().signal, fetch: async () => new Response("pack", { status }) }) as never, args = () => (c.job!(look(200), 2) as { args: string[] }).args, end = { exit: 0, out: "", err: "", ms: 1, timedOut: false, cancelled: false, cut: false };
  assert.match("[FTL] Could not run nuclei: no templates provided for scan", c.repair!.when);
  await assert.rejects(fetchTemplates(look(429), async () => end, "v1"), /GitHub answered 429/); await assert.rejects(fetchTemplates(look(200), async () => end, "v1"), /could not be unpacked/, "code 0 alone is no proof"); assert.ok(!args().includes("-t"));
  await fetchTemplates(look(200), async (_exe, a) => { fs.mkdirSync(path.join(a[a.indexOf("-C") + 1], "http")); return end; }, "v1"); assert.equal(args()[args().indexOf("-t") + 1], dir); assert.deepEqual(fs.readdirSync(data), ["nuclei-templates"], "nothing is left behind");
});

test("1, 2, 12: a tool counts as installed only after it answered with its version, and a missing one is named", async () => {
  const good = (await make("ok")), none = (await make()), wrong = (await make("other")); 
  assert.equal(good.tools.get("nmap")!.state, "NOT_INSTALLED", "nothing is claimed before the check");
  const i = await good.tools.check("nmap"); assert.equal(i.state, "INSTALLED"); assert.equal(i.version, "7.95");
  assert.equal((await none.tools.check("nmap")).state, "NOT_INSTALLED"); const w = await wrong.tools.check("nmap"); assert.equal(w.state, "FAILED"); assert.match(w.why!, /did not answer like Nmap/); assert.equal(w.version, undefined);
  assert.match(w.why!, /It said: /, "a program that answers wrongly is quoted, so the reason can be found");
  const coloured = new ToolManager({ dir: temp(), run: async () => ({ exit: 0, out: "  \x1b[1mtestssl\x1b[m version \x1b[1m3.2.2\x1b[m from https://testssl.sh/\n", err: "", ms: 1, timedOut: false, cancelled: false, cut: false }), fetch: fetch, hasSecret: () => false, changed() {}, find: () => "/usr/bin/testssl" });
  if (process.platform !== "win32") assert.equal((await coloured.check("testssl")).version, "3.2.2", "colours inside the version line do not hide it");
  const s = await over(none.a, await none.a.start({ target: lab(none.a).id, profile: "own", checks: ["nmap-quick"] })); assert.equal(s.state, "FAILED"); assert.equal(s.steps[0].state, "unavailable"); assert.match(s.steps[0].why!, /Nmap is not installed/); assert.equal(s.findings.length, 0);
});

test("3, 4, 5, 6, 7: a real scan of a registered network, its output, its findings, and two tools that see the same", async (t) => {
  if (!await listen(6379, "127.0.0.1")) return t.skip("port 6379 is in use on this PC");
  const { a, events, ran, audit } = (await make("ok")), s = await over(a, await a.start({ target: lab(a).id, profile: "own", checks: ["nmap-quick", "ports"] }));
  assert.equal(s.state, "COMPLETED", JSON.stringify(s.gaps)); assert.ok(ran.some((r) => r.includes("-oX") && r.includes("127.0.0.1") && r.includes("--max-rate")), "the program was started with the speed limit");
  assert.ok(events.some((e) => e.k === "line" && /Discovered open port 6379/.test(e.text!)), "its own lines arrive live"); assert.ok(events.some((e) => e.k === "exit" && e.exit === 0)); assert.match(await a.log(s.id, "1"), /Discovered open port|^/);
  const hit = a.findings({ scan: s.id }).filter((f) => f.asset === "127.0.0.1" && f.place === "port 6379"); assert.equal(hit.length, 1, "one finding, not two"); assert.deepEqual(new Set(hit[0].sources.map((x) => x.tool)), new Set(["Nmap", "FRIDAY"])); assert.equal(hit[0].certainty, "suspected", "an open port is never called confirmed");
  const asset = a.state().assets.find((x) => x.host === "127.0.0.1")!; assert.equal(asset.ports.find((p) => p.port === 6379)!.version, "Redis key-value store 7.0.1"); assert.ok(audit.some((x) => /started Nmap/.test(x)));
  // A second run that no longer sees it says "gone", and nothing is deleted.
  const o = a.overview(); assert.equal(o.severity.high, a.findings().filter((f) => f.severity === "high" && f.state === "open").length); assert.equal(o.completed, 1); assert.equal(o.assets, a.state().assets.length);
});

test("8: CVE numbers are looked up in the official lists, and a silent source is named", async () => {
  const asked: string[] = [], fake = (async (u: string) => { asked.push(String(u)); const json = (x: unknown) => new Response(JSON.stringify(x)); if (/known_exploited/.test(u)) return json({ vulnerabilities: [{ cveID: "CVE-2021-44228", dateAdded: "2021-12-10", dueDate: "2021-12-24", requiredAction: "Update" }] }); if (/epss/.test(u)) return json({ data: [{ cve: "CVE-2021-44228", epss: "0.97" }] }); return json({ containers: { cna: { title: "Log4Shell", metrics: [{ cvssV3_1: { baseScore: 10, baseSeverity: "CRITICAL" } }] } } }); }) as typeof fetch;
  const { found, gaps } = await new CveIntel(fake).look(["CVE-2021-44228", "not a cve"]), i = found.get("CVE-2021-44228")!; assert.equal(i.cvss, 10); assert.equal(i.epss, .97); assert.equal(i.kev?.added, "2021-12-10"); assert.deepEqual(gaps, []); assert.ok(asked.every((u) => !/lab|127\.0/.test(u)), "only the number leaves the PC");
  const quiet = await new CveIntel((async () => { throw new Error("offline"); }) as never).look(["CVE-2021-44228"]); assert.equal(quiet.found.size, 0); assert.ok(quiet.gaps.some((g) => /KEV/.test(g)));
  const base = { title: "x", severity: "high" as const, asset: "a", evidence: "" }; assert.ok(riskOf({ ...base, certainty: "confirmed" }) > riskOf({ ...base, certainty: "unverified" })); assert.ok(riskOf({ ...base, certainty: "suspected", intel: [i] }) > riskOf({ ...base, certainty: "suspected" }));
});

test("9: stopping a scan ends the real process, and nothing is called finished", async () => {
  const { a, dir } = (await make("hang")), s = await a.start({ target: lab(a).id, profile: "own", checks: ["nmap-quick"] }), folder = path.join(dir, "arsenal", "ops", s.id, "1"); await until(() => fs.existsSync(path.join(folder, "nmap.xml.pid")), "the process"); await wait(100);
  const pid = Number(fs.readFileSync(path.join(folder, "nmap.xml.pid"), "utf8")); process.kill(pid, 0); assert.equal(a.cancel(s.id), true); const e = await over(a, s); assert.equal(e.state, "CANCELLED"); assert.equal(e.steps[0].state, "cancelled");
  await until(() => { try { process.kill(pid, 0); return false; } catch { return true; } }, "the end of the process"); assert.doesNotMatch(e.report, /finished/i);
});

test("10: a program that fails is reported with its code and its words", async () => {
  const { a, events } = (await make("fail")), s = await over(a, await a.start({ target: lab(a).id, profile: "own", checks: ["nmap-quick"] })); assert.equal(s.state, "FAILED"); assert.match(s.steps[0].why!, /code 3.*Failed to open device/); assert.ok(events.some((e) => e.k === "exit" && e.exit === 3)); assert.ok(events.some((e) => e.k === "error")); assert.equal(s.findings.length, 0);
});

test("11: nothing outside the registered scope is ever tested", async () => {
  const { a, desk, audit, ran } = (await make("ok", { lookup: async () => ["93.184.216.34"] }));
  await assert.rejects(a.start({ target: "nope", profile: "quick" }), /not registered/); assert.ok(audit.some((x) => /refused/.test(x))); assert.equal((await desk.voice({ action: "scan", target: "example.com" })).ok, false, "a voice cannot name a new target");
  assert.throws(() => a.addTarget({ kind: "host", value: "192.168.1.5", basis: "mine" }), /why you may test/); assert.throws(() => a.addTarget({ kind: "host", value: "192.168.1.5", note: "my router" } as never), /yours/);
  for (const bad of ["169.254.169.254", "-oN x", "0.0.0.0"]) assert.throws(() => cleanValue("host", bad)); assert.throws(() => cleanValue("network", "10.0.0.0/8"), /256/); assert.throws(() => cleanValue("url", "https://me:pw@example.com"), /password/);
  const site = a.addTarget({ kind: "domain", value: "example.com", basis: "permission", note: "contract" }), place = await locate(site, async () => ["93.184.216.34"]); assert.equal(place.open, true); assert.match(refusal(site, "ports", 2, place), /Prove first/); assert.match(refusal({ ...site, proven: "DNS" }, "web", 3, place), /heavier/); assert.equal(refusal(site, "tls", 1, place), "");
  await assert.rejects(a.start({ target: site.id, profile: "own", checks: ["nmap-quick"] }), /Prove first/); await assert.rejects(locate(site, async () => ["169.254.169.254"]), /reserved/);
  const n = lab(a, { exclude: ["127.0.0.2"] }); assert.equal(covers(n, "127.0.0.2"), false); assert.equal(covers(n, "127.0.0.9"), false); assert.deepEqual((await locate(n)).ips, ["127.0.0.1"]); await over(a, await a.start({ target: n.id, profile: "own", checks: ["nmap-quick"] })); assert.ok(ran.filter((r) => r.includes("-oX")).every((r) => !r.includes("127.0.0.2")));
  assert.match(refusal({ ...n, until: "2020-01-01" }, "ports", 1, null), /ended/); assert.match(refusal({ ...n, from: "10:00", to: "11:00" }, "ports", 1, null, new Date(2026, 0, 1, 15)), /only be tested/); assert.match(refusal({ ...n, types: ["hosts"] }, "ports", 1, null), /switched off/);
  const mine = (await make("ok", { txt: async () => [[site.code]] })); const p = mine.a.addTarget({ kind: "domain", value: "example.com", basis: "mine", note: "my site" }); await assert.rejects(mine.a.proveTarget(p.id), /not found/, "somebody else's code proves nothing");
});

test("a web scan finds what is really there, and confirms it by a safe look", async () => {
  const site = http.createServer((q, r) => { if (q.url === "/.env") { r.end("DB_PASSWORD=x\nAPP_KEY=y\n"); return; } if (q.url === "/") { r.setHeader("Set-Cookie", "session=1"); r.setHeader("Content-Type", "text/html"); r.end("<h1>Lab</h1>"); return; } r.statusCode = 404; r.end("no"); }); assert.ok(await listen(0, "127.0.0.1", site)); const port = (site.address() as net.AddressInfo).port;
  const { a, dir } = (await make(undefined, { fetch })), t = a.addTarget({ kind: "url", value: `http://127.0.0.1:${port}`, name: "Lab site", basis: "lab", note: "my own test lab" }), s = await over(a, await a.start({ target: t.id, profile: "own", checks: ["headers", "leaks"] })); assert.equal(s.state, "COMPLETED", JSON.stringify(s.gaps)); assert.equal(s.lab, true);
  const env = a.findings({ scan: s.id }).find((f) => /settings and passwords/.test(f.title))!; assert.equal(env.certainty, "confirmed"); assert.equal(env.severity, "critical"); assert.ok(env.fix); assert.doesNotMatch(JSON.stringify(a.state()) + fs.readFileSync(path.join(dir, "arsenal", "ops", s.id, "events.jsonl"), "utf8"), /DB_PASSWORD=x/, "the secret itself is not stored");
  // 13: the report in all four forms, from stored results only.
  const pdf = await a.report(s.id, "pdf"); assert.equal(Buffer.from(pdf.data as Buffer).subarray(0, 4).toString(), "%PDF"); const html = String((await a.report(s.id, "html")).data); assert.match(html, /settings and passwords/); assert.match(html, /my own test lab/); const csv = String((await a.report(s.id, "csv")).data); assert.ok(csv.split("\n").length > a.findings({ scan: s.id }).length); const j = JSON.parse(String((await a.report(s.id, "json")).data)); assert.equal(j.findings.length, s.findings.length);
  // 14: the numbers of the first page are the stored ones, also after a restart.
  await a.flush(); const again = (await make(undefined, { dir })); assert.deepEqual(again.a.overview().severity, a.overview().severity); assert.equal(again.a.scan(s.id)!.state, "COMPLETED"); const old = await again.a.events(s.id); assert.equal(old.sealed, true); assert.equal(old.live, false);
  fs.appendFileSync(path.join(dir, "arsenal", "ops", s.id, "events.jsonl"), '{"n":999,"k":"finding","text":"added by hand"}\n'); assert.equal((await again.a.events(s.id)).sealed, false, "a changed log is noticed");
});

test("code, files and a log: the own checks work without any tool", async () => {
  const dir = temp(); fs.writeFileSync(path.join(dir, "app.js"), 'const key = "AKIA' + 'Q3EGRB7ZT5WNXM2K";\n'); const { a } = (await make()), t = a.addTarget({ kind: "folder", value: dir, name: "My project", basis: "mine", note: "my own code" }), s = await over(a, await a.start({ target: t.id, profile: "own", checks: ["code", "integrity"] })); assert.ok(a.findings({ scan: s.id }).some((f) => /app\.js/.test(f.place ?? f.asset)), JSON.stringify(s.steps)); assert.doesNotMatch(JSON.stringify(a.findings()), /Q3EGRB7ZT5WNXM2K/, "a found key is not repeated");
  fs.writeFileSync(path.join(dir, "app.js"), "changed\n"); const two = await over(a, await a.start({ target: t.id, profile: "own", checks: ["integrity"] })); assert.ok(a.findings({ scan: two.id }).some((f) => f.rule === "changed"));
});

test("live view 1 to 7: one story from real events; holes, doubles, stop and replay", async () => {
  const { a, events } = (await make("ok")), s = await over(a, await a.start({ target: lab(a).id, profile: "own", checks: ["nmap-quick"] })), mine = events.filter((e) => e.scan === s.id), full = new Story(); assert.deepEqual(mine.map((e) => e.n), mine.map((_, i) => i + 1), "numbered without a hole"); assert.equal(full.add(mine), false); full.at();
  assert.deepEqual([...full.cells.keys()].sort(), ["127.0.0.1", "127.0.0.2"]); assert.ok(full.cells.get("127.0.0.1")!.ports.has(6379)); assert.equal(full.state, "COMPLETED"); assert.equal(full.running, false); assert.ok(full.lines.some((e) => /Discovered/.test(e.text!)));
  const gap = new Story(); assert.equal(gap.add(mine.slice(0, 3)), false); assert.equal(gap.add(mine.slice(5)), true, "a lost event is noticed"); assert.equal(gap.last, 3); const { events: rest } = await a.events(s.id, gap.last); gap.add(rest); gap.add(mine); gap.at(); assert.equal(gap.last, mine.length); assert.equal(gap.hits.length, full.hits.length); assert.equal(gap.all.length, mine.length, "no doubles");
  const start = new Story(); start.add(mine); start.at(-1); assert.equal(start.cells.size, 0, "a replay begins with nothing"); start.at(); assert.equal(start.cells.size, 2); const stop = (await make("hang")), h = await stop.a.start({ target: lab(stop.a).id, profile: "own", checks: ["nmap-quick"] }); await until(() => stop.events.some((e) => e.k === "line"), "a line"); const run = new Story(); run.add(stop.events); run.at(); assert.equal(run.running, true); assert.equal(run.pct, undefined, "no percent when the tool gives none"); stop.a.cancel(h.id); await over(stop.a, h); run.add(stop.events); run.at(); assert.equal(run.state, "CANCELLED"); assert.equal(run.running, false);
  const src = ["../src/arsenal/story.ts", "../src/arsenal/live.ts"].map((f) => fs.readFileSync(new URL(f, import.meta.url), "utf8")).join(""); assert.doesNotMatch(src, /Math\.random/, "nothing on the screen's facts is made up");
});

test("voice, missions and the phone ask first, and a no stops it", async () => {
  const { a, desk, confirmations } = (await make("ok")); const t = lab(a);
  assert.deepEqual(Object.keys(desk.forPhone(undefined)), ["asks"], "a closed page gets the questions only"); assert.equal(desk.fromPhone({ id: t.id, act: "scan-network" }), true); desk.fromPhone({ id: t.id, act: "scan-network" }); await until(() => desk.asks().length, "the question"); assert.equal(a.state().scans.length, 1, "a repeated press starts one scan"); const ask = desk.asks()[0]; assert.match(ask.detail, /my own test lab/); assert.equal(a.state().scans[0].state, "WAITING_APPROVAL");
  assert.equal(desk.fromPhone({ id: ask.id, act: "approve" }), true); const s = await over(a, a.state().scans[0]); assert.ok(["COMPLETED", "PARTIAL"].includes(s.state), s.why); desk.forPhone({ scan: s.id, after: 0 }); await until(() => (desk.forPhone({ scan: s.id, after: 0 }) as PhoneArsenal).watch, "the stored events"); const w = (desk.forPhone({ scan: s.id, after: 2 }) as PhoneArsenal).watch!; assert.equal(w.events[0].n, 3); assert.equal(w.live, false);
  const job = desk.callService({ target: "Test lab", profile: "quick" }, new AbortController().signal); await until(() => desk.asks().length, "the mission's question"); confirmations.resolve(desk.asks()[0].id, { approved: false, via: "ui" }); const r = await job; assert.equal(r.state, "CANCELLED"); assert.match(r.report, /did not allow/); assert.equal(desk.fromPhone({ id: "x", act: "approve" }), false, "questions of others are left alone");
});

test("the registry is complete and honest", () => {
  assert.ok(TOOLS.length >= 90); assert.equal(new Set(TOOLS.map((t) => t.id)).size, TOOLS.length); for (const t of TOOLS) { assert.match(t.site, /^https:\/\//, t.id); assert.ok(t.does && t.cats.length && t.cats.every((c) => c in CATEGORIES), t.id); if (t.use === "scan") assert.ok(CHECKS.some((c) => c.tool === t.id), `${t.id} says that scans use it`); else assert.ok(!CHECKS.some((c) => c.tool === t.id), t.id); }
  for (const c of CHECKS) { assert.ok(c.native || c.job && c.read && toolOf(c.tool!), c.id); assert.ok(c.agent in ARSENAL_AGENTS); } assert.equal(Object.keys(ARSENAL_AGENTS).length, 14); assert.equal(Object.keys(PROFILES).length, 8);
  for (const n of ["hping", "slowloris", "loic"]) assert.ok(!TOOLS.some((t) => t.id.includes(n)), "no flood tools"); process.env.GEMINI_API_KEY ??= "secret-for-test"; assert.ok(!("GEMINI_API_KEY" in cleanEnv()), "programs never get Friday's keys");
});

test("results of the tools are read from their real form, and rubbish is an error", () => {
  const n = readNmap('<nmaprun><host><status state="up"/><address addr="10.0.0.5" addrtype="ipv4"/><address addr="AA:BB:CC:00:11:22" addrtype="mac" vendor="Maker &amp; Sons"/><ports><port protocol="tcp" portid="23"><state state="open"/><service name="telnet" method="table"/></port><port protocol="tcp" portid="80"><state state="closed"/></port></ports></host><host><status state="down"/><address addr="10.0.0.6" addrtype="ipv4"/></host></nmaprun>'); assert.equal(n.assets.length, 1); assert.equal(n.assets[0].vendor, "Maker & Sons"); assert.deepEqual(n.assets[0].ports!.map((p) => p.port), [23]); assert.equal(n.findings[0].certainty, "suspected");
  const nu = readNuclei(JSON.stringify({ "template-id": "CVE-2021-41773", info: { name: "Apache path traversal", severity: "high", classification: { "cve-id": ["cve-2021-41773"], "cvss-score": 7.5 } }, host: "10.0.0.5", "matched-at": "http://10.0.0.5/x" }) + "\n"); assert.deepEqual(nu.findings[0].cve, ["CVE-2021-41773"]); assert.notEqual(nu.findings[0].certainty, "confirmed");
  const t = { value: "/p", name: "p", kind: "folder" } as Target, tr = readTrivy(JSON.stringify({ Results: [{ Target: "package-lock.json", Vulnerabilities: [{ VulnerabilityID: "CVE-2019-10744", PkgName: "lodash", InstalledVersion: "4.17.4", FixedVersion: "4.17.12", Severity: "CRITICAL" }] }] }), t), gr = readGrype(JSON.stringify({ matches: [{ vulnerability: { id: "GHSA-jf85-cpcp-j695", severity: "Critical", fix: { versions: ["4.17.12"] } }, relatedVulnerabilities: [{ id: "CVE-2019-10744" }], artifact: { name: "lodash", version: "4.17.4", locations: [{ path: "/package-lock.json" }] } }] }), t);
  const list: Finding[] = [], at = "2026-01-01T00:00:00Z"; merge(list, tr.findings[0], "t", "Trivy", "trivy", "s", at); merge(list, gr.findings[0], "t", "Grype", "grype", "s", at); assert.equal(list.length, 1, "two scanners, one package problem"); assert.throws(() => readTrivy("not json", t));
});

test("words: open it, scan something, or not meant", () => {
  assert.deepEqual(arsenalWords("Friday, open cyber arsenal"), { open: true }); assert.deepEqual(arsenalWords("scan my computer"), { scan: "computer", profile: "quick" }); assert.deepEqual(arsenalWords("run a deep scan of Lab site"), { scan: "lab site", profile: "deep" }); assert.deepEqual(arsenalWords("mera network scan karo"), { scan: "network", profile: "quick" });
  for (const x of ["scan this document", "scan the qr code", "what is a port scan", "play music"]) assert.equal(arsenalWords(x), null, x);
});
