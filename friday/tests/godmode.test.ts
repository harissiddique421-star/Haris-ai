/** Project Godmode: the ten scenarios, and the parts they rest on. The model is simulated; the engine, the isolated room, the checks and the folder are real. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CancellationScope } from "../agent/cancellation";
import { levelOf } from "../mission/capabilities";
import { MissionControl } from "../mission/control";
import { MissionDesk } from "../mission/node/desk";
import { getJson } from "../mission/node/ports";
import { MissionFiles } from "../mission/node/store";
import { FolderWorkspace, folderName } from "../mission/node/workspace";
import { runIsolated } from "../mission/sandbox";
import { inspect, seal, type SkillDraft } from "../mission/skills";
import { MissionFault, missionView, type MissionEvent, type MissionLimits, type MissionPorts, type ThinkRequest } from "../mission/types";
import { ConfirmationBroker } from "../permissions/confirmations";

const alive = setInterval(() => {}, 1000);
test.after(() => clearInterval(alive));

const say = (actions: unknown[], extra = {}) => ({ actions, done: true, success: true, summary: "Done.", ...extra });
const write = (p: string, text: string) => ({ tool: "write_file", path: p, text });
const good = { meets: true, missing: [], summary: "Right." };
const taskOf = (r: ThinkRequest) => /YOUR TASK: Do (\S+)/.exec(r.prompt)?.[1] ?? "";
type Step = { id: string; agent?: string; dependsOn?: string[]; writes?: string[] };
const plan = (tasks: Step[], needs: unknown[] = [], extra = {}) => ({ summary: "Plan", domain: "data and reports", criteria: ["The total is right"], needs, tasks: tasks.map((t) => ({ title: `Do ${t.id}`, agent: "execution", instructions: `Work on ${t.id}`, dependsOn: [], writes: [`${t.id}.txt`], ...t })), ...extra });
const total = (code = "function run(i){return {total:i.numbers.reduce((a,b)=>a+b,0)}}", extra = {}) => ({
  name: "Number total", does: "Adds a list of numbers and gives the total.", code,
  input: JSON.stringify({ type: "object", required: ["numbers"], properties: { numbers: { type: "array", items: { type: "number" } } } }), output: JSON.stringify({ type: "object", required: ["total"], properties: { total: { type: "number" } } }),
  tests: [{ name: "some", input: '{"numbers":[1,2,3]}', expect: '{"total":6}' }, { name: "none", input: '{"numbers":[]}', expect: '{"total":0}' }], ...extra,
});

async function setup(brain: (r: ThinkRequest, n: number, signal: AbortSignal) => unknown, ports: Partial<MissionPorts> = {}, limits: Partial<MissionLimits> = {}, dir?: string) {
  const data = dir || await fs.mkdtemp(path.join(os.tmpdir(), "friday-godmode-")), root = new CancellationScope("test"), asked: string[] = [], calls: ThinkRequest[] = [], events: MissionEvent[] = [];
  const store = new MissionFiles(data), control = new MissionControl({
    async think(r, signal) {
      calls.push(r); const a = await brain(r, calls.filter((c) => c.agent === r.agent && c.purpose === r.purpose).length, signal); if (a !== undefined) return a;
      if (/review/.test(r.purpose)) return good;
      if (r.agent === "recovery") return { cause: "A mistake in the work", retry: true, advice: "Write valid JSON this time." };
      return say([write(`${taskOf(r)}.txt`, "hello")]);
    },
    policy: (c) => ["DELETE_FILE", "RUN_COMMAND", "MODIFY_SYSTEM_SETTINGS"].includes(c) ? "ask" : "allow",
    async ask(r) { asked.push(r.capability); return false; },
    workspace: async (m) => FolderWorkspace.open(m.folder || path.join(data, "work", folderName(m.objective, m.id))), ...ports,
  }, store, root, { taskMs: 20_000, ...limits });
  await control.initialize(); control.subscribe((_, e) => events.push(e));
  return { control, asked, calls, events, data, store, go: async (goal = "Report the total of my sales") => missionView(await control.ended(control.start(goal).id)) };
}
const states = (e: MissionEvent[], text: RegExp) => e.some((x) => x.kind === "mission.state" && text.test(x.text));

test("scenario 1: a task that existing tools can do needs no new skill", async () => {
  const s = await setup((r) => r.agent === "planning" ? plan([{ id: "facts", agent: "research" }], [{ id: "web", what: "Current facts from the web", use: "tool:search" }])
    : taskOf(r) === "facts" ? r.prompt.includes("TOOL RESULTS") || /blue/.test(r.prompt) ? say([write("facts.txt", "The sky is blue.")]) : { ...say([{ tool: "web_search", query: "sky" }]), done: false } : undefined,
  { search: async () => ({ text: "The sky is blue.", sources: [{ title: "Sky", url: "https://sky.example" }] }) });
  const m = await s.go();
  assert.equal(m.state, "COMPLETED", m.failure);
  assert.deepEqual(m.needs.map((n) => [n.state, n.use]), [["ready", "tool:search"]]);
  assert.ok(m.tools.some((t) => t.name === "web_search" && t.uses === 1));
  assert.ok(!s.calls.some((c) => c.agent === "builder" || c.agent === "discovery"), "nothing was looked for or built without a reason");
});

test("scenario 2: a missing tool is discovered among the connected services", async () => {
  const used: unknown[] = [];
  const s = await setup((r) => r.agent === "planning" ? plan([{ id: "rate" }], [{ id: "a", what: "Today's exchange rate" }])
    : r.agent === "discovery" ? (assert.match(r.prompt, /service:fx/), assert.match(r.prompt, /Keyed FX.*a key/), { decisions: [{ id: "need-1", action: "use", use: "service:fx" }] })
    : taskOf(r) === "rate" ? (assert.match(r.prompt, /service:fx/), say([{ tool: "use_skill", skill: "service:fx", input: '{"from":"USD"}', path: "rate.txt" }])) : undefined,
  { services: { list: () => [{ id: "fx", name: "FX", does: "Exchange rates. Input: from" }], find: () => [{ name: "Keyed FX", does: "Rates", needs: "a key", url: "https://k.example" }], call: async (_i, input) => { used.push(input); return { rate: 280 }; } } });
  const m = await s.go();
  assert.equal(m.state, "COMPLETED", m.failure);
  assert.deepEqual(used, [{ from: "USD" }]);
  assert.equal(m.needs[0].use, "service:fx");
  assert.ok(states(s.events, /everything the plan needs/));
});

test("scenario 3: a missing skill is written, tested in the isolated room, kept and used again by the next mission", async () => {
  const brain = (r: ThinkRequest) => r.agent === "planning" ? plan([{ id: "sum", writes: ["sum.json"] }], [{ id: "a", what: "Exact total of a list", tasks: ["sum"], use: r.prompt.includes("skill:number-total") ? "skill:number-total" : "" }])
    : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "build", build: "Add a list of numbers" }] } : r.agent === "builder" ? total()
    : taskOf(r) === "sum" ? say([{ tool: "use_skill", skill: "number-total", input: '{"numbers":[10,20,12.5]}', path: "sum.json" }]) : undefined;
  const s = await setup(brain), m = await s.go();
  assert.equal(m.state, "COMPLETED", m.failure);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(m.folder, "sum.json"), "utf8")), { total: 42.5 });
  assert.equal(m.needs[0].state, "built");
  assert.ok(states(s.events, /making a new skill/));
  assert.deepEqual(s.control.skillList().map((k) => [k.id, k.uses, k.ready]), [["number-total", 1, true]]);
  await s.control.flush();
  const again = await setup(brain, {}, {}, s.data), n = await again.go("Report the total of my costs");
  assert.equal(n.state, "COMPLETED", n.failure);
  assert.equal(n.needs[0].state, "ready");
  assert.ok(!again.calls.some((c) => c.agent === "builder"), "the kept skill was used again");
  assert.equal(again.control.removeSkill("number-total"), true);
  assert.equal(again.control.skillList().length, 0);
});

test("scenario 4: a wrong skill and a broken file are found, repaired and tried again", async () => {
  const s = await setup((r, n) => r.agent === "planning" ? plan([{ id: "code", agent: "coding", writes: ["data.json"] }], [{ id: "a", what: "Exact total" }])
    : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "build", build: "Add numbers" }] }
    : r.agent === "builder" ? (n > 1 && assert.match(r.prompt, /IT WAS REFUSED/), total(n === 1 ? "function run(i){return {total:i.numbers.length}}" : undefined))
    : taskOf(r) === "code" ? n === 1 ? { actions: [], done: true, success: false, summary: "The library is missing." } : (assert.match(r.prompt, /Write valid JSON/), say([write("data.json", '{"ok":true}')])) : undefined);
  const m = await s.go();
  assert.equal(m.state, "COMPLETED", m.failure);
  assert.equal(m.tasks[0].attempts, 2);
  assert.ok(m.recoveries.some((r) => r.task.startsWith("New skill") && r.worked === true));
  assert.ok(m.recoveries.some((r) => r.task === "Do code" && /library is missing/.test(r.error) && r.cause && r.worked === true));
});

test("scenario 5: approval. A level 3 step is asked every time, even when the permission says allow", async () => {
  const answers = [true, false];
  const asked: string[] = [];
  const s = await setup((r, n) => r.agent === "planning" ? plan([{ id: "tidy", agent: "coding" }]) : taskOf(r) === "tidy" ? n === 1
    ? { ...say([write("a.txt", "a"), write("b.txt", "b"), write("tidy.txt", "x")]), done: false } : n === 2 ? { ...say([{ tool: "delete_file", path: "a.txt" }, { tool: "delete_file", path: "b.txt" }]), done: false } : say([]) : undefined,
  { policy: () => "allow", ask: async (q) => { asked.push(q.capability); return answers.shift()!; } });
  const m = await s.go();
  assert.equal(m.state, "COMPLETED", m.failure);
  assert.deepEqual(asked, ["DELETE_FILE", "DELETE_FILE"]);
  assert.deepEqual(m.approvals.map((a) => [a.approved, a.level]), [[true, 3], [false, 3]]);
  assert.deepEqual(m.deliverables.map((d) => d.path).sort(), ["b.txt", "tidy.txt"]);
  assert.deepEqual([levelOf("WRITE_FILE"), levelOf("NETWORK_API"), levelOf("RUN_COMMAND"), levelOf("RUN_COMMAND", { risk: "high" }), levelOf("SEND_MESSAGE"), levelOf("PURCHASE"), levelOf("INSTALL_SOFTWARE")], [1, 2, 2, 3, 3, 3, 3]);
});

test("scenario 6: a cancelled mission stops at once, also while a skill is being made", async () => {
  let began!: () => void; const started = new Promise<void>((r) => { began = r; });
  const s = await setup((r, _n, signal) => r.agent === "planning" ? plan([{ id: "x" }], [{ id: "a", what: "Exact total" }]) : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "build", build: "Add" }] }
    : r.agent === "builder" ? new Promise((_, no) => { began(); signal.addEventListener("abort", () => no(new Error("aborted")), { once: true }); }) : undefined);
  const id = s.control.start("Report the total").id; await started;
  assert.equal(s.control.get(id).state, "BUILDING_CAPABILITY");
  s.control.cancel(id); const m = missionView(await s.control.ended(id));
  assert.equal(m.state, "CANCELLED");
  assert.equal(m.deliverables.length, 0);
  assert.equal(s.control.skillList().length, 0);
  assert.ok(!s.calls.some((c) => taskOf(c) === "x"));
});

test("scenario 7: what cannot be done fails with the exact reason; with an alternative it goes on and says so", async () => {
  const brain = (alternative: string) => (r: ThinkRequest) => r.agent === "planning" ? plan([{ id: "light" }], [{ id: "a", what: "Control of the lamp in the kitchen" }])
    : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "missing", limitation: "No smart home system is connected.", alternative }] } : undefined;
  const no = await (await setup(brain(""))).go("Switch on the kitchen lamp");
  assert.equal(no.state, "FAILED");
  assert.match(no.report, /No smart home system is connected/);
  assert.equal(no.tasks.every((t) => t.state !== "done"), true);
  const s = await setup(brain("Write the steps to connect the lamp.")), yes = await s.go("Switch on the kitchen lamp");
  assert.equal(yes.state, "COMPLETED", yes.failure);
  assert.ok(s.calls.some((c) => taskOf(c) === "light" && /NOT AVAILABLE.*lamp[\s\S]*Write the steps/.test(c.prompt)), "the agent is told");
  assert.ok(s.calls.some((c) => c.purpose === "mission.review" && /AGREED LIMITS/.test(c.prompt)), "the check is told");
  assert.ok(yes.checks.some((c) => c.name === "Capability" && c.status === "warn"), "the person is told");
});

test("scenario 8: two independent tasks run at the same time", async () => {
  let now = 0, most = 0;
  const s = await setup(async (r) => { if (r.agent === "planning") return plan([{ id: "a" }, { id: "b" }]); if (!taskOf(r)) return; most = Math.max(most, ++now); await new Promise((d) => setTimeout(d, 60)); now--; });
  const m = await s.go(); assert.equal(m.state, "COMPLETED", m.failure); assert.equal(most, 2);
});

test("scenario 9: a dependent task waits and receives the earlier result", async () => {
  const order: string[] = [];
  const s = await setup((r) => { if (r.agent === "planning") return plan([{ id: "second", dependsOn: ["first"] }, { id: "first" }]); const t = taskOf(r); if (t) order.push(t); if (t === "first") return say([write("first.txt", "42")], { summary: "The number is 42." }); if (t === "second") assert.match(r.prompt, /The number is 42/); });
  const m = await s.go(); assert.equal(m.state, "COMPLETED", m.failure); assert.deepEqual(order, ["first", "second"]);
});

test("scenario 10: a real result that anybody can check: size and fingerprint of the files on disk", async () => {
  const text = "<!doctype html><html><head><title>Shop</title></head><body><h1>Shop</h1></body></html>";
  const s = await setup((r) => r.agent === "planning" ? plan([{ id: "page", agent: "coding", writes: ["index.html"] }]) : taskOf(r) === "page" ? say([write("index.html", text)]) : undefined);
  const m = await s.go("Make a page for my shop"); assert.equal(m.state, "COMPLETED", m.failure);
  const ws = await FolderWorkspace.open(m.folder), real = (await ws.list()).find((f) => f.path === "index.html")!;
  assert.deepEqual(m.deliverables, [{ path: "index.html", size: Buffer.byteLength(text), hash: real.hash }]);
  assert.equal(await fs.readFile(path.join(m.folder, "index.html"), "utf8"), text);
  const sent: string[][] = [], desk = new MissionDesk(s.control, new ConfirmationBroker());
  await assert.rejects(desk.deliver(m.id), /No phone/);
  desk.toPhone = async (p) => { sent.push(p); return { ok: true, message: "sent" }; };
  desk.fromPhone({ id: m.id, act: "deliver" }); await new Promise((d) => setTimeout(d, 10));
  assert.deepEqual(sent, [[path.join(m.folder, "index.html")]]);
  const phone = desk.forPhone()[0]; assert.equal(phone.files, 1); assert.ok(phone.notes!.some((n) => /index\.html/.test(n))); assert.ok(!JSON.stringify(phone).includes(m.folder));
});

test("a skill that never passes is not kept, and the tries are limited", async () => {
  const s = await setup((r) => r.agent === "planning" ? plan([{ id: "x" }], [{ id: "a", what: "Exact total" }]) : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "build", build: "Add" }] } : r.agent === "builder" ? total("function run(){return {total:1}}") : undefined);
  const m = await s.go(); assert.equal(m.state, "FAILED"); assert.match(m.report, /No working skill after 3 tries/);
  assert.equal(s.calls.filter((c) => c.agent === "builder").length, 3); assert.equal(s.control.skillList().length, 0);
  assert.ok(m.recoveries.every((r) => r.worked !== true));
});

test("a second agent can refuse a skill whose own tests share its mistake", async () => {
  const s = await setup((r, n) => r.agent === "planning" ? plan([{ id: "x" }], [{ id: "a", what: "Exact total" }]) : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "build", build: "Add" }] } : r.agent === "builder" ? total()
    : r.purpose === "mission.skillreview" && n === 1 ? { meets: false, missing: ["Negative numbers were not tried."], summary: "Incomplete" } : undefined);
  const m = await s.go(); assert.equal(m.state, "COMPLETED", m.failure); assert.equal(s.calls.filter((c) => c.agent === "builder").length, 2);
});

test("a new service is asked about, also when the network is allowed; a no is final", async () => {
  const service = total("function run(i,d){return {total:d.sum}}", { url: "https://api.example.com/sum?n={numbers}", tests: [{ name: "live", input: '{"numbers":[1]}' }] }), got: string[] = [];
  const brain = (r: ThinkRequest) => r.agent === "planning" ? plan([{ id: "x" }], [{ id: "a", what: "Total from the service" }]) : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "build", build: "Read the service", alternative: "" }] } : r.agent === "builder" ? service : undefined;
  const no = await setup(brain, { getJson: async (u) => { got.push(u); return { sum: 1 }; } }), m = await no.go();
  assert.equal(m.state, "FAILED"); assert.deepEqual(no.asked, ["NETWORK_API"]); assert.deepEqual(got, [], "nothing was sent before the yes"); assert.match(m.report, /did not allow contact with api\.example\.com/);
  const yes = await setup(brain, { getJson: async (u) => { got.push(u); return { sum: 1 }; }, ask: async () => true }), k = await yes.go();
  assert.equal(k.state, "COMPLETED", k.failure); assert.deepEqual(got, ["https://api.example.com/sum?n=1"]);
});

test("the isolated room has no way out, and is stopped when it runs too long or too big", async () => {
  const run = (code: string) => runIsolated(code, {});
  assert.deepEqual(await runIsolated("function run(i){return i.a+1}", { a: 1 }), 2);
  for (const name of ["process", "require", "fetch", "setTimeout", "window", "document", "XMLHttpRequest", "WebAssembly"]) assert.equal(await run(`function run(){return typeof ${name}}`), "undefined", name);
  assert.equal(await run("function run(){return String((()=>{}).constructor('return typeof process')())}"), "undefined");
  await assert.rejects(run("function run(){for(;;){}}"), /longer than/);
  await assert.rejects(run("function run(){let s='x';for(;;)s+=s}"));
  await assert.rejects(run("function run(){return import('fs')}"));
  assert.equal(await run("function run(){return 'fine'}"), "fine");
});

test("a skill is refused before it runs when it is unsafe, and not used when its file was changed", async () => {
  const d = (x: Partial<SkillDraft>): SkillDraft => ({ name: "T", does: "t", input: { type: "object", properties: { q: { type: "string" } } }, output: { type: "object" }, code: "function run(){return {}}", tests: [{ name: "a", input: {}, expect: {} }, { name: "b", input: {}, expect: {} }], ...x });
  assert.deepEqual(inspect(d({})), []);
  for (const [x, why] of [[{ code: "const run=1" }, /function run/], [{ code: "function run(){return eval('1')}" }, /eval/], [{ url: "http://a.example.com/{q}" }, /https/], [{ url: "https://{q}.example.com/" }, /fixed/], [{ url: "https://a.example.com/?api_key=1" }, /key/], [{ tests: [] }, /test/]] as const) assert.match(inspect(d(x as Partial<SkillDraft>)).join(" "), why);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "friday-godmode-")), draft = d({}), file = path.join(dir, "missions", "skills.v1.json");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify([{ version: 1, id: "t", ...draft, code: "function run(){return {changed:1}}", seal: seal(draft), madeFor: "m", madeAt: "2027-01-01", uses: 0, failures: 0 }]));
  const s = await setup(() => undefined, {}, {}, dir);
  assert.ok(s.control.skillList().every((k) => !k.ready)); assert.ok(!s.control.abilities().some((a) => a.id === "skill:t"));
});

test("reading a service: no redirects to another address, a size limit, and only JSON", async () => {
  const signal = new AbortController().signal, answer = (r: Response) => getJson("https://a.example.com/", signal, async (_u, o) => { assert.equal(o?.maxRedirects, 0); return r; });
  assert.deepEqual(await answer(new Response('{"a":1}')), { a: 1 });
  await assert.rejects(answer(new Response("<html>")), /JSON/); await assert.rejects(answer(new Response("no", { status: 500 })), /500/); await assert.rejects(answer(new Response("1".repeat(2_000_001))), /2 MB/);
  await assert.rejects(getJson("http://127.0.0.1/x", signal), /Private/);
});

test("recovery can hand the task to another agent and order a missing skill", async () => {
  const s = await setup((r, n) => r.agent === "planning" ? plan([{ id: "x", agent: "research" }]) : r.agent === "recovery" ? { cause: "It needs exact sums", retry: true, advice: "Use the new skill.", agent: "execution", need: "Exact total of numbers" }
    : r.agent === "discovery" ? { decisions: [{ id: /need-\d+/.exec(r.prompt)![0], action: "build", build: "Add numbers" }] } : r.agent === "builder" ? total()
    : taskOf(r) === "x" ? r.agent === "research" ? { actions: [], done: true, success: false, summary: "I cannot add exactly." } : say([{ tool: "use_skill", skill: "number-total", input: '{"numbers":[1,1]}', path: "x.txt" }]) : undefined);
  const m = await s.go(); assert.equal(m.state, "COMPLETED", m.failure); assert.equal(m.tasks[0].agent, "execution"); assert.equal(m.needs[0].state, "built"); assert.match(m.recoveries.at(-1)!.action + m.recoveries[0].action, /Execution agent takes over/);
});

test("no key and no quota still end at once, in every new stage", async () => {
  for (const at of ["discovery", "builder"]) {
    const s = await setup((r) => { if (r.agent === "planning") return plan([{ id: "x" }], [{ id: "a", what: "Exact total" }]); if (r.agent === at) throw new MissionFault("The key was refused."); if (r.agent === "discovery") return { decisions: [{ id: "need-1", action: "build", build: "Add" }] }; });
    const m = await s.go(); assert.equal(m.state, "FAILED"); assert.match(m.report, /key was refused/); assert.equal(s.calls.filter((c) => c.agent === at).length, 1);
  }
});
