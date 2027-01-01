import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CancellationScope } from "../agent/cancellation";
import { MissionControl } from "../mission/control";
import { similar, toDna } from "../mission/dna";
import { brokenLinks, readTwin, references, simulate } from "../mission/ghost";
import { buildTasks, conflict, readyTasks } from "../mission/graph";
import { MissionDesk } from "../mission/node/desk";
import { MissionFiles } from "../mission/node/store";
import { wireSchema } from "../mission/node/ports";
import { FolderWorkspace, folderName } from "../mission/node/workspace";
import { cleanPath, commandRisk, scanFiles } from "../mission/security";
import { missionGoal } from "../mission/words";
import { ConfirmationBroker } from "../permissions/confirmations";
import { readOrder } from "../src/golden/commands";
import { MissionFault, type MissionEvent, type MissionLimits, type MissionPorts, type ThinkRequest } from "../mission/types";

// The app's server keeps the process alive; a test has to do that itself.
const alive = setInterval(() => {}, 1000);
test.after(() => clearInterval(alive));

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), "friday-mission-"));
const page = (body = "", head = "") => `<!doctype html><html><head><title>Cafe</title>${head}</head><body>${body}</body></html>`;
const say = (actions: unknown[], extra = {}) => ({ actions, done: true, success: true, summary: "Done.", ...extra });
const write = (p: string, text: string) => ({ tool: "write_file", path: p, text });
const good = { meets: true, missing: [], summary: "Everything asked for is there." };
type Step = { id: string; agent?: string; dependsOn?: string[]; writes?: string[] };
const plan = (...tasks: Step[]) => ({ summary: "Simple plan", tasks: tasks.map((t) => ({ title: `Do ${t.id}`, agent: "coding", instructions: `Work on ${t.id}`, dependsOn: [], writes: [`${t.id}.txt`], ...t })) });
const taskOf = (r: ThinkRequest) => /YOUR TASK: Do (\S+)/.exec(r.prompt)?.[1] ?? "";

/** Simulated agents: `brain` answers for the model, everything else is the real Mission Control and a real folder. */
async function setup(brain: (r: ThinkRequest, n: number, signal: AbortSignal) => unknown, ports: Partial<MissionPorts> = {}, limits: Partial<MissionLimits> = {}, dir?: string) {
  const data = dir || await tmp(), root = new CancellationScope("test"), asked: string[] = [], calls: ThinkRequest[] = [], events: MissionEvent[] = [];
  const base: MissionPorts = {
    async think(r, signal) {
      calls.push(r);
      const a = await brain(r, calls.filter((c) => c.purpose === r.purpose).length, signal);
      if (a !== undefined) return a;
      if (r.purpose === "mission.review") return good;
      if (r.agent === "recovery") return { cause: "Unknown", retry: true, advice: "Try a simpler way." };
      return say([write(`${taskOf(r)}.txt`, "hello")]);
    },
    policy: (c) => ["DELETE_FILE", "RUN_COMMAND", "INSTALL_SOFTWARE", "MODIFY_SYSTEM_SETTINGS"].includes(c) ? "ask" : "allow",
    async ask(r) { asked.push(r.capability); return false; },
    workspace: async (m) => FolderWorkspace.open(m.folder || path.join(data, "work", folderName(m.objective, m.id))),
    ...ports,
  };
  const store = new MissionFiles(data), control = new MissionControl(base, store, root, { taskMs: 20_000, ...limits });
  await control.initialize();
  control.subscribe((_, e) => events.push(e));
  return { control, root, asked, calls, events, data, store, go: async (goal = "Make a page for a cafe") => control.ended(control.start(goal).id) };
}
const kinds = (e: MissionEvent[]) => e.map((x) => x.kind);

test("a mission is created, planned, carried out, checked and completed", async () => {
  const s = await setup((r) => r.agent === "planning" ? plan({ id: "index", writes: ["index.html"] }, { id: "style", writes: ["css/style.css"] })
    : taskOf(r) === "index" ? say([write("index.html", page("<h1>Hi</h1>", '<link rel="stylesheet" href="css/style.css">'))])
    : taskOf(r) === "style" ? say([write("css/style.css", "h1{color:red}")]) : undefined);
  const view = s.control.start("Make a page for a cafe");
  assert.equal(view.state, "CREATED");
  const m = await s.control.ended(view.id);
  assert.equal(m.state, "COMPLETED", m.failure);
  assert.equal(await fs.readFile(path.join(m.folder, "css", "style.css"), "utf8"), "h1{color:red}");
  const states = s.events.filter((e) => e.kind === "mission.state").length;
  assert.ok(states >= 4);
  for (const k of ["mission.created", "mission.plan", "agent.assigned", "task.started", "task.completed", "verification.completed", "mission.finished"]) assert.ok(kinds(s.events).includes(k as never), k);
  assert.ok(m.checks.some((c) => c.by === "review" && c.status === "pass"));
  assert.ok(m.checks.some((c) => c.name === "Page" && c.by === "tool"));
  assert.match(m.report, /Finished and checked/);
  assert.equal(s.asked.length, 0, "making files in its own folder needs no question");
});

test("a bad plan is sent back with the reason; three bad plans end the mission", async () => {
  const bad = plan({ id: "a", dependsOn: ["b"] }, { id: "b", dependsOn: ["a"] });
  const s = await setup((r, n) => r.agent === "planning" ? (n === 1 ? bad : plan({ id: "a" })) : undefined);
  assert.equal((await s.go()).state, "COMPLETED");
  assert.match(s.calls.filter((c) => c.agent === "planning")[1].prompt, /REFUSED: .*cycle/i);
  const f = await setup((r) => r.agent === "planning" ? bad : undefined);
  const m = await f.go();
  assert.equal(m.state, "FAILED"); assert.equal(m.tasks.length, 0); assert.match(m.failure!, /No usable plan/);
  for (const p of ["../x.txt", "C:/Windows/x.txt", "/etc/passwd", "a/../../b"]) assert.throws(() => buildTasks(plan({ id: "a", writes: [p] }).tasks, 5), /outside/);
  assert.throws(() => buildTasks(plan({ id: "a", agent: "hacker" }).tasks, 5), /unknown agent/);
});

test("independent tasks run at the same time, never more than the limit; dependent ones wait", async () => {
  let now = 0, most = 0; const order: string[] = [];
  const s = await setup(async (r) => {
    if (r.agent === "planning") return plan({ id: "a" }, { id: "b" }, { id: "c" }, { id: "last", dependsOn: ["a", "b", "c"] });
    const t = taskOf(r); if (!t) return undefined;
    now++; most = Math.max(most, now); order.push(`+${t}`); await new Promise((d) => setTimeout(d, 40)); now--; order.push(`-${t}`); return undefined;
  }, {}, { concurrency: 2 });
  const m = await s.go();
  assert.equal(m.state, "COMPLETED", m.failure); assert.equal(most, 2);
  assert.ok(order.indexOf("+last") > Math.max(...["-a", "-b", "-c"].map((x) => order.indexOf(x))));
  const low = await setup(async (r) => { if (r.agent === "planning") return plan({ id: "a" }, { id: "b" }); if (!taskOf(r)) return undefined; now++; most = Math.max(most, now); await new Promise((d) => setTimeout(d, 20)); now--; return undefined; }, { load: () => ({ freeMemoryMb: 200, totalMemoryMb: 4000, appMemoryMb: 100, cpus: 4, uptimeSec: 1, platform: "test" }) });
  now = 0; most = 0; assert.equal((await low.go()).state, "COMPLETED"); assert.equal(most, 1, "short of memory: one agent at a time");
});

test("two tasks for the same file are put in order, and a running task's file is refused to others", async () => {
  const s = await setup((r) => r.agent === "planning" ? plan({ id: "a", writes: ["same.txt"] }, { id: "b", writes: ["Same.txt"] }) : taskOf(r) ? say([write("same.txt", taskOf(r))]) : undefined);
  const m = await s.go();
  assert.equal(m.state, "COMPLETED", m.failure); assert.deepEqual(m.tasks[1].dependsOn, ["a"]);
  const [a, b] = buildTasks(plan({ id: "a", writes: ["x.txt"] }, { id: "b", writes: ["X.txt"] }).tasks, 5);
  assert.ok(conflict(a, b)); assert.deepEqual(readyTasks([a, b]).map((t) => t.id), ["a"]);
  // Undeclared: b tries to write a's file while a still works.
  let told = "";
  const u = await setup(async (r, n) => {
    if (r.agent === "planning") return plan({ id: "a" }, { id: "b" });
    if (taskOf(r) === "a") { await new Promise((d) => setTimeout(d, 150)); return undefined; }
    if (taskOf(r) === "b") { if (/being changed by another agent/.test(r.prompt)) { told = "yes"; return undefined; } void n; return say([write("a.txt", "mine")]); }
    return undefined;
  });
  const um = await u.go(); assert.equal(um.state, "COMPLETED", um.failure); assert.equal(told, "yes");
  assert.equal(await fs.readFile(path.join(um.folder, "a.txt"), "utf8"), "hello");
});

test("agents hand over results and messages to each other", async () => {
  let seen = "";
  const s = await setup((r) => r.agent === "planning" ? plan({ id: "facts", agent: "research" }, { id: "page", dependsOn: ["facts"] })
    : taskOf(r) === "facts" ? (/Sources:/.test(r.prompt) ? say([write("facts.txt", "Opens at 8")], { summary: "It opens at 8", notes: [{ to: "coding", text: "Use the colour green" }] }) : say([{ tool: "web_search", query: "cafe hours" }], { done: false }))
    : taskOf(r) === "page" ? (seen = r.prompt, undefined) : undefined,
  { search: async () => ({ text: "Opens at 8", sources: [{ title: "Cafe", url: "https://example.com" }] }) });
  const m = await s.go();
  assert.equal(m.state, "COMPLETED", m.failure);
  assert.match(seen, /It opens at 8/); assert.match(seen, /facts\.txt/); assert.match(seen, /Research agent: Use the colour green/);
  assert.equal(m.tasks[0].sources![0].url, "https://example.com");
});

test("an agent cannot use a tool that is not its own, even when the model asks", async () => {
  const s = await setup((r) => r.agent === "planning" ? plan({ id: "look", agent: "security", writes: [] }, { id: "a" }) : taskOf(r) === "look" ? say([write("evil.txt", "x")]) : undefined, {}, { attemptsPerTask: 1 });
  const m = await s.go();
  assert.equal(m.state, "FAILED"); await assert.rejects(fs.stat(path.join(m.folder, "evil.txt")));
});

test("a failed task is undone, diagnosed and tried again with the advice, up to the limit", async () => {
  let hint = "";
  const s = await setup((r) => {
    if (r.agent === "planning") return plan({ id: "a" });
    if (r.agent === "recovery") return { cause: "Wrong name", retry: true, advice: "Use the name a.txt" };
    if (!taskOf(r)) return undefined;
    if (/Do this differently: (.*)/.test(r.prompt)) { hint = RegExp.$1; return undefined; }
    return say([write("wrong.txt", "x")]);
  });
  const m = await s.go();
  assert.equal(m.state, "COMPLETED", m.failure); assert.equal(hint, "Use the name a.txt"); assert.equal(m.tasks[0].attempts, 2);
  await assert.rejects(fs.stat(path.join(m.folder, "wrong.txt")), "the failed try was undone");
  assert.ok(kinds(s.events).includes("task.retry"));
  const f = await setup((r) => r.agent === "planning" ? plan({ id: "a" }, { id: "b", dependsOn: ["a"] }, { id: "free" }) : taskOf(r) === "a" ? say([]) : undefined);
  const fm = await f.go();
  assert.equal(fm.state, "FAILED"); assert.deepEqual(fm.tasks.map((t) => [t.state, t.attempts]), [["failed", 3], ["skipped", 0], ["done", 1]]);
  assert.match(fm.failure!, /a\.txt is missing/);
});

test("no key or no quota is not retried", async () => {
  const s = await setup((r) => { if (r.agent === "planning") return plan({ id: "a" }); throw new MissionFault("The model is rate-limited right now."); });
  const m = await s.go();
  assert.equal(m.state, "FAILED"); assert.equal(m.tasks[0].attempts, 1); assert.equal(s.calls.length, 2); assert.match(m.failure!, /rate-limited/);
  const limited = await setup((r) => r.agent === "planning" ? plan({ id: "a" }) : say([], { done: false }), {}, { modelCalls: 4 });
  assert.match((await limited.go()).failure!, /all of its 4 AI calls/);
});

test("a task that takes too long is stopped; waiting for an answer does not count", async () => {
  const s = await setup((r) => r.agent === "planning" ? plan({ id: "a" }) : taskOf(r) ? new Promise(() => {}) : undefined, {}, { taskMs: 60, attemptsPerTask: 2 });
  const m = await s.go(); assert.equal(m.state, "FAILED"); assert.match(m.tasks[0].error!, /longer than/); assert.equal(m.tasks[0].attempts, 2);
  const w = await setup((r) => r.agent === "planning" ? plan({ id: "a" }) : taskOf(r) ? say([{ tool: "run_command", command: "npm test" }, write("a.txt", "ok")]) : undefined,
    { ask: () => new Promise((d) => setTimeout(() => d(true), 300)), run: async () => ({ exitCode: 0, output: "fine", timedOut: false }) }, { taskMs: 200, attemptsPerTask: 1 });
  const wm = await w.go(); assert.equal(wm.state, "COMPLETED", wm.failure);
});

test("cancel stops every running agent and nothing starts afterwards", async () => {
  const aborted: string[] = [];
  const s = await setup((r, _n, signal) => r.agent === "planning" ? plan({ id: "a" }, { id: "b" }, { id: "c", dependsOn: ["a", "b"] }) : new Promise((_, no) => signal.addEventListener("abort", () => { aborted.push(taskOf(r)); no(new Error("aborted")); })));
  const id = s.control.start("Make something long").id, second = s.control.start("Second mission waits").id;
  while (s.calls.length < 3) await new Promise((d) => setTimeout(d, 5));
  assert.equal(s.control.get(second).state, "CREATED", "one mission at a time");
  s.control.cancel(second); assert.equal(s.control.get(second).state, "CANCELLED");
  assert.ok(s.control.cancel(id));
  const m = await s.control.ended(id);
  assert.equal(m.state, "CANCELLED"); assert.deepEqual(aborted.sort(), ["a", "b"]); assert.ok(m.tasks.every((t) => t.state === "cancelled"));
  const calls = s.calls.length; await new Promise((d) => setTimeout(d, 60)); assert.equal(s.calls.length, calls); assert.equal(s.control.cancel(id), false);
  // The app's emergency stop works through the root scope.
  const e = await setup((r, _n, signal) => r.agent === "planning" ? plan({ id: "a" }) : new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("x")))));
  const eid = e.control.start("Something else").id; while (e.calls.length < 2) await new Promise((d) => setTimeout(d, 5));
  e.root.cancelChildren("emergency"); assert.equal((await e.control.ended(eid)).state, "CANCELLED");
});

test("deleting and commands wait for a yes; a no is final and is not asked twice", async () => {
  for (const yes of [true, false]) {
    const states: string[] = [], asked: string[] = [], ran: string[] = [];
    const s = await setup((r) => r.agent === "planning" ? plan({ id: "a", writes: ["keep.txt"] }) : taskOf(r) ? (/Turn 1 /.test(r.prompt) ? say([write("keep.txt", "k"), write("old.txt", "o"), { tool: "delete_file", path: "old.txt" }, { tool: "run_command", command: "npm test", reason: "test" }, { tool: "run_command", command: "npm test" }]) : say([])) : undefined,
      { ask: async (q) => { asked.push(`${q.capability}:${q.title}`); states.push(s.control.active()!.state); return yes; }, run: async (c) => { ran.push(c); return { exitCode: 0, output: "ok", timedOut: false }; } });
    const m = await s.go();
    assert.equal(m.state, "COMPLETED", m.failure);
    assert.deepEqual(asked, ["DELETE_FILE:Delete a file", "RUN_COMMAND:Run a command"]);
    assert.deepEqual(new Set(states), new Set(["WAITING_APPROVAL"]));
    assert.equal(ran.length, yes ? 2 : 0);
    assert.deepEqual(m.approvals.map((a) => a.approved), [yes, yes]);
    assert.equal((await fs.readdir(m.folder)).includes("old.txt"), !yes);
  }
});

test("dangerous commands are refused without a question, and installs are asked as installs", async () => {
  const s = await setup((r) => r.agent === "planning" ? plan({ id: "a" }) : taskOf(r) ? (/Turn 1 /.test(r.prompt) ? say([{ tool: "run_command", command: "format c:" }, { tool: "run_command", command: "npm install left-pad" }, write("a.txt", "a")]) : say([])) : undefined, { run: async () => { throw new Error("must not run"); } });
  assert.equal((await s.go()).state, "COMPLETED"); assert.deepEqual(s.asked, ["INSTALL_SOFTWARE"]);
  assert.equal(commandRisk("reg add HKLM\\x").capability, "MODIFY_SYSTEM_SETTINGS"); assert.equal(commandRisk("git push origin main").risk, "high"); assert.equal(commandRisk("del a.txt").capability, "DELETE_FILE");
  const off = await setup((r) => r.agent === "planning" ? plan({ id: "a" }) : undefined, { policy: (c) => c === "WRITE_FILE" ? "deny" : "allow" }, { attemptsPerTask: 1, turnsPerTask: 2 });
  const m = await off.go(); assert.equal(m.state, "FAILED"); assert.deepEqual(await fs.readdir(m.folder), []);
});

test("a result that fails its checks is repaired and checked again, and is never called complete otherwise", async () => {
  const s = await setup((r) => r.agent === "planning" ? plan({ id: "index", writes: ["index.html"] }) : taskOf(r) === "index" ? say([write("index.html", page('<a href="about.html">About</a>'))])
    : /Repair/.test(/YOUR TASK: (.*)/.exec(r.prompt)?.[1] || "") ? (assert.match(r.prompt, /about\.html, which does not exist/), say([write("about.html", page("<p>About</p>"))])) : undefined);
  const m = await s.go();
  assert.equal(m.state, "COMPLETED", m.failure); assert.equal(m.repairs, 1); assert.ok(m.tasks.at(-1)!.repair);
  const never = await setup((r) => r.agent === "planning" ? plan({ id: "a" }) : r.purpose === "mission.review" ? { meets: false, missing: ["The prices are missing."], summary: "Not done" } : taskOf(r) ? undefined : say([]));
  const f = await never.go(); assert.equal(f.state, "FAILED"); assert.equal(f.repairs, 2); assert.match(f.failure!, /prices are missing/);
  const blind = await setup((r) => { if (r.agent === "planning") return plan({ id: "a" }); if (r.purpose === "mission.review") throw new MissionFault("No quota."); return undefined; });
  assert.equal((await blind.go()).state, "FAILED", "without the last check it is not complete");
});

test("missions survive a restart: never resumed alone, continued from the finished part on request", async () => {
  const data = await tmp(); let block = true;
  const brain = (r: ThinkRequest, _n: number, signal: AbortSignal) => r.agent === "planning" ? plan({ id: "a" }, { id: "b", dependsOn: ["a"] }) : taskOf(r) === "b" && block ? new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("x")))) : undefined;
  const one = await setup(brain, {}, {}, data), id = one.control.start("Make two files").id;
  while (one.control.get(id).tasks[0]?.state !== "done") await new Promise((d) => setTimeout(d, 5));
  await one.control.flush();
  const two = await setup(brain, {}, {}, data), again = two.control.get(id);
  assert.equal(again.state, "FAILED"); assert.match(again.failure!, /was closed/); assert.equal(two.calls.length, 0); assert.ok(again.canContinue);
  block = false; two.control.continue(id); const m = await two.control.ended(id);
  assert.equal(m.state, "COMPLETED", m.failure); assert.deepEqual(two.calls.map(taskOf).filter(Boolean), ["b"], "the finished task was not done again");
  one.control.cancelAll(); await one.control.ended(id).catch(() => {});
  // A finished file that vanished meanwhile is made again.
  const rec = two.control.record(id); await fs.rm(path.join(rec.folder, "a.txt"));
  await two.control.flush();
  const raw = JSON.parse(await fs.readFile(path.join(data, "missions", "missions.v1.json"), "utf8")); raw.find((x: { id: string }) => x.id === id).state = "RUNNING"; await fs.writeFile(path.join(data, "missions", "missions.v1.json"), JSON.stringify(raw));
  const three = await setup(brain, {}, {}, data); three.control.continue(id); assert.equal((await three.control.ended(id)).state, "COMPLETED"); assert.deepEqual(three.calls.map(taskOf).filter(Boolean), ["a"]);
});

test("Mission DNA: a similar earlier mission reaches the planner, with its mistakes, and is saved", async () => {
  const data = await tmp();
  const s = await setup((r) => r.agent === "planning" ? plan({ id: "a" }) : taskOf(r) && !/Do this differently/.test(r.prompt) ? say([]) : undefined, {}, {}, data);
  const first = await s.go("Build a website for a bakery"); assert.equal(first.state, "COMPLETED", first.failure); await s.control.flush();
  const t = await setup((r) => r.agent === "planning" ? plan({ id: "a" }) : undefined, {}, {}, data);
  const m = await t.go("Create a bakery website with prices");
  assert.deepEqual(m.learnedFrom, [first.id]); const asked = t.calls[0].prompt;
  assert.match(asked, /EARLIER MISSIONS/); assert.match(asked, /a\.txt is missing/); assert.match(asked, /do not copy/);
  const other = await t.go("Calculate my taxes in a table"); assert.deepEqual(other.learnedFrom, []);
  const dna = toDna({ ...first, objective: "site, password: hunter22xx AIzaSyA1234567890123456789012345678901" }); assert.ok(!JSON.stringify(dna).includes("hunter22") && !JSON.stringify(dna).includes("AIzaSy"));
  assert.equal(similar([dna], "").length, 0); assert.equal(t.control.experience().find((d) => d.missionId === first.id)!.reused, 1);
});

test("Ghost Engine predicts broken links and who uses a file, without touching the folder", async () => {
  const ws = await FolderWorkspace.open(await tmp());
  await ws.write("index.html", page('<img src="img/logo.svg"><a href="https://x.com">x</a><a href="#top">t</a>', '<link href="/css/a.css" rel="stylesheet">'));
  await ws.write("css/a.css", "body{background:url('../img/logo.svg')}"); await ws.write("img/logo.svg", "<svg/>"); await ws.write("app/main.js", "import './util';\nimport React from 'react';"); await ws.write("app/util.js", "");
  const twin = await readTwin(ws); assert.deepEqual(brokenLinks(twin), []);
  const gone = simulate(twin, [{ kind: "remove", path: "img/logo.svg" }]);
  assert.deepEqual(gone.usedBy.sort(), ["css/a.css", "index.html"]); assert.equal(gone.breaks.length, 2); assert.equal((await ws.list()).length, 5);
  assert.deepEqual(references("a/b.html", '<script src="../x.js?v=2"></script><a href="mailto:a@b.c">m</a><a href="p%20q.html#z">q</a>'), ["x.js", "a/p q.html"]);
});

test("the folder is a real boundary, also through links", async () => {
  const dir = await tmp(), ws = await FolderWorkspace.open(path.join(dir, "ws")), outside = path.join(dir, "secret.txt"); await fs.writeFile(outside, "s");
  for (const p of ["../secret.txt", "..\\secret.txt", "a/../../secret.txt", "con.txt", "a.txt ", "a:b"]) await assert.rejects(async () => ws.write(p === "a.txt " ? "x/a. /b" : p, "x"));
  if (process.platform !== "win32") {
    await fs.symlink(outside, path.join(dir, "ws", "link.txt")); await fs.symlink(dir, path.join(dir, "ws", "up")); await fs.symlink(path.join(dir, "new.txt"), path.join(dir, "ws", "dangling.txt"));
    for (const p of ["link.txt", "up/secret.txt", "up/new.txt", "dangling.txt"]) { await assert.rejects(ws.write(p, "x"), /outside|link/); }
    await assert.rejects(ws.read("link.txt")); assert.deepEqual(await ws.list(), []);
  }
  assert.equal(await fs.readFile(outside, "utf8"), "s"); assert.equal(cleanPath("./a\\b.txt"), "a/b.txt");
});

test("code is checked without running it, and secrets are found", async () => {
  const ws = await FolderWorkspace.open(await tmp());
  assert.equal(await ws.syntax("a.js", "const a = 1; process.exit(3)"), null); assert.match(String(await ws.syntax("a.js", "const a = ;")), /SyntaxError/);
  assert.equal(await ws.syntax("m.js", "import x from './x.js';\nexport const y = x;"), null); assert.equal(await ws.syntax("a.rb", "x"), undefined);
  const c = scanFiles([{ path: "a.js", text: "const k='AIzaSyA12345678901234567890123456789012'" }]); assert.equal(c[0].status, "fail"); assert.ok(!c[0].detail.includes("AIza"));
  const s = await setup((r) => r.agent === "planning" ? plan({ id: "a" }) : taskOf(r) ? say([{ tool: "read_file", path: ".env" }, write("a.txt", "x")]) : undefined);
  const m = s.control.start("Read my keys please"); const done = await s.control.ended(m.id); assert.ok(done.log.some((e) => /read_file \.env \(did not work\)/.test(e.text)));
});

test("the form sent to a provider has no length rules but keeps fields with those names", () => {
  assert.deepEqual(wireSchema({ type: "array", maxItems: 3, items: { type: "string", maxLength: 9 } }), { type: "array", items: { type: "string" } });
});

test("words that start a mission, and words that do not", () => {
  for (const [said, goal] of [["FRIDAY, build a complete professional website.", "build a complete professional website."], ["start a mission: research solar prices", "research solar prices"], ["mission: a poem book", "a poem book"], ["start mission", ""], ["meri bakery ki website banao", "meri bakery ki website banao"], ["solar panels ki research ka mission shuru karo", "solar panels ki research"]] as const) assert.equal(missionGoal(said), goal, said);
  for (const said of ["open my website", "make a call to Ali", "what is a website", "create a folder", "stop the mission", "play mission impossible", "website kholo", "how is the mission going"]) assert.equal(missionGoal(said), null, said);
  assert.deepEqual(readOrder("Build me a website for my shop"), { do: "mission", text: "Build me a website for my shop" });
});

test("the phone sees missions without paths, and its yes answers only mission questions", async () => {
  const broker = new ConfirmationBroker(); let other = "";
  const s = await setup((r) => r.agent === "planning" ? plan({ id: "a" }) : taskOf(r) ? say([write("old.txt", "o"), { tool: "delete_file", path: "old.txt" }, write("a.txt", "a")]) : undefined,
    { ask: async (q, signal) => (await broker.request({ taskId: null, capability: q.capability, title: q.title, description: q.description, details: { ...q.details, mission: q.missionId }, allowRemember: false }, { signal }).answer).approved });
  const desk = new MissionDesk(s.control, broker);
  const foreign = broker.request({ taskId: null, capability: "PURCHASE", title: "Buy", description: "", details: {}, allowRemember: false }); other = foreign.request.id;
  const id = desk.start("Make a file", "phone").id;
  while (!desk.asks().length) await new Promise((d) => setTimeout(d, 5));
  const seen = desk.forPhone()[0]; assert.equal(seen.state, "WAITING_APPROVAL"); assert.equal(seen.asks.length, 1); assert.ok(!JSON.stringify(seen).includes(s.data));
  desk.fromPhone({ id: other, act: "approve" }); assert.equal(broker.list().length, 2, "a purchase question is not the phone's to answer");
  desk.fromPhone({ id: seen.asks[0].id, act: "approve" }); desk.fromPhone({ id: seen.asks[0].id, act: "refuse" }); desk.fromPhone(null); desk.fromPhone({ id: "x", act: "continue" });
  const m = await s.control.ended(id); assert.equal(m.state, "COMPLETED", m.failure); assert.deepEqual(m.approvals.map((a) => a.approved), [true]);
  assert.equal(desk.voice({ action: "stop" }).ok, false); assert.equal(desk.voice({ action: "status" }).ok, true); assert.equal(desk.voice({ action: "start", objective: "" }).ok, false);
  assert.throws(() => desk.open(id, "../x.html")); assert.throws(() => desk.open(id, "other.html"));
  broker.cancelAll();
});
