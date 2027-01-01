import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { missionGoal } from "../mission/words";
import { Orchestrator } from "../src/mobile/agents";
import { romanise } from "../src/mobile/instant";
import { MOBILE_TOOL } from "../src/mobile/actions";
import { missionByVoice, PhoneMissions, PhoneWorkspace, type MissionBridge } from "../src/mobile/mission";

const alive = setInterval(() => {}, 1000);
test.after(() => clearInterval(alive));

class Box { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }
const html = "<!doctype html><html><head><title>Bakery</title></head><body><h1>Bakery</h1></body></html>";
const plan = { summary: "One page", tasks: [{ id: "page", title: "Do page", agent: "coding", instructions: "Make the page", dependsOn: [], writes: ["index.html"] }] };
const say = (actions: unknown[]) => ({ actions, done: true, success: true, summary: "Done." });
const good = { meets: true, missing: [], summary: "All there." };

/** Android's half, simulated: every call is answered like MissionPhone.java does. */
function phone(answer: (body: any, n: number) => any, box = new Box()) {
  const calls: any[] = [], cancelled: string[] = [], saved: any[] = []; let missions: PhoneMissions;
  const bridge: MissionBridge = {
    missionCall(id, json) { const body = JSON.parse(json); calls.push(body); const a = answer(body, calls.length); if (a !== undefined) setTimeout(() => missions.event({ type: "mission", id, ok: true, sources: [], ...(a.raw ?? { text: JSON.stringify(a) }) }), 1); },
    missionCancel(id) { cancelled.push(id); }, missionSave(json) { saved.push(JSON.parse(json)); return "Saved Mission index.html, in Downloads/FRIDAY."; },
  };
  missions = new PhoneMissions(bridge, box, () => {});
  return { missions, calls, cancelled, saved, box };
}
const isPlan = (b: any) => /OBJECTIVE:/.test(b.prompt) && /smallest plan/.test(b.prompt), isReview = (b: any) => !!b.schema?.properties?.meets;

test("the phone makes, checks and saves a page with the same Mission Control", async () => {
  const p = phone(b => isPlan(b) ? plan : isReview(b) ? good : say([{ tool: "write_file", path: "index.html", text: html }]));
  await p.missions.control.initialize();
  const m = await p.missions.control.ended(p.missions.control.start("Make a page for a bakery").id);
  assert.equal(m.state, "COMPLETED", m.failure); assert.match(p.calls[0].prompt, /one self-contained \.html/); assert.match(p.calls[0].prompt, /no commands, no desktop apps/);
  assert.ok(!JSON.stringify(p.calls.map(c => c.schema)).match(/"maxLength":\d/));
  assert.match(p.missions.save(m.id), /Downloads\/FRIDAY/); assert.deepEqual(p.saved[0].files, [{ name: "index.html", text: html }]);
  // It is still there after the app was closed.
  const again = phone(() => undefined, p.box); await again.missions.control.initialize(); assert.equal(again.missions.control.get(m.id).state, "COMPLETED"); again.missions.save(m.id); assert.equal(again.saved.length, 1);
});

test("commands are refused on the phone and deleting waits for a yes", async () => {
  let turn = 0;
  const p = phone(b => isPlan(b) ? plan : isReview(b) ? good : turn++ ? say([]) : { actions: [{ tool: "write_file", path: "index.html", text: html }, { tool: "run_command", command: "ls" }, { tool: "write_file", path: "old.txt", text: "x" }, { tool: "delete_file", path: "old.txt" }], done: false, success: false, summary: "" });
  await p.missions.control.initialize(); const id = p.missions.control.start("Make a page for a bakery").id, end = p.missions.control.ended(id);
  for (let i = 0; i < 400 && !p.missions.asks.length; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(p.missions.control.get(id).state, "WAITING_APPROVAL"); assert.equal(p.missions.asks.length, 1); p.missions.asks[0].answer(false);
  const m = await end; assert.equal(m.state, "COMPLETED", m.failure); assert.ok(JSON.parse(p.box.getItem(`friday.mission.files.${id}`)!)["old.txt"]);
  assert.ok(p.calls.some(c => /not available|not allowed|cannot|no commands/i.test(c.prompt) && /run_command/.test(c.prompt)));
});

test("no key ends the mission at once with the real reason, and Stop cancels the running call", async () => {
  const p = phone(() => ({ raw: { ok: false, fatal: true, message: "Add your Google key in Settings first." } })); await p.missions.control.initialize();
  const m = await p.missions.control.ended(p.missions.control.start("Make a page for a bakery").id); assert.equal(m.state, "FAILED"); assert.match(m.failure!, /Google key/); assert.equal(p.calls.length, 1);
  const q = phone(() => undefined); await q.missions.control.initialize(); const id = q.missions.control.start("Make a page for a bakery").id;
  for (let i = 0; i < 200 && !q.calls.length; i++) await new Promise(r => setTimeout(r, 5));
  const end = q.missions.control.ended(id); q.missions.control.cancel(id); assert.equal((await end).state, "CANCELLED"); assert.equal(q.cancelled.length, 1);
});

test("the phone's folder stays closed and small, and code is only compiled", async () => {
  const w = new PhoneWorkspace(new Box(), "x"); await assert.rejects(w.write("../a.txt", "x")); await assert.rejects(w.write("a.txt", "x".repeat(1_600_000)), /too big/);
  await w.write("a.txt", "one"); const [a] = await w.list(); await w.write("a.txt", "two"); assert.notEqual((await w.list())[0].hash, a.hash);
  assert.equal(await w.syntax("a.js", "globalThis.ran = 1"), null); assert.equal((globalThis as any).ran, undefined); assert.match(String(await w.syntax("a.js", "let = = 1")), /SyntaxError/);
});

test("the voice can start a mission, and Android and the page agree", () => {
  assert.ok(JSON.stringify(MOBILE_TOOL).includes("start_mission"));
  const java = (f: string) => fs.readFileSync(new URL(`../android/app/src/main/java/com/myraa/mobile/${f}.java`, import.meta.url), "utf8"), main = java("MainActivity"), link = java("PcLink"), page = fs.readFileSync(new URL("../src/mobile/mission.ts", import.meta.url), "utf8");
  for (const n of ["missionCall", "missionCancel", "missionSave", "pcMission"]) { assert.match(main, new RegExp(`JavascriptInterface public \\w+ ${n}\\(`)); assert.ok(page.includes(n)); }
  assert.match(link, /"missionActs"/); assert.match(link, /optJSONArray\("missions"\)/); assert.match(java("MissionPhone"), /"type","mission"/);
});

test("spoken words start a mission, in Roman, Urdu and Hindi letters", () => {
  for (const said of ["Friday, mission shuru karo, chai ki dukaan ki website banao", "ek mission start karo chai ki dukaan ki website banao", "PC par mission shuru karo chai ki dukaan ki website banao"]) assert.equal(missionGoal(said), "chai ki dukaan ki website banao");
  assert.equal(missionGoal(romanise("مشن شروع کرو، چائے کی website بناؤ")), "چائے کی website بناؤ"); assert.equal(missionGoal(romanise("मिशन शुरू करो चाय की website")), "चाय की website");
  assert.equal(missionGoal("mission shuru karo"), ""); for (const no of ["mission shuru karo mat", "mission kaisa chal raha hai", "mission start hua", "Mission Impossible chalao"]) assert.equal(missionGoal(no), null, no);
});

test("by voice: start, answer, stop, continue and save, and never a guess between two questions", async () => {
  const did: string[] = [], act = { start: async (g: string, w: string) => { did.push(`start ${w} ${g}`); }, does: (v: any, c: string, ask?: string) => { did.push(`${c} ${ask ?? v.id}`); } };
  const v = (id: string, o = {}) => ({ id, where: "phone" as const, objective: id, state: "RUNNING", progress: 10, report: "", canContinue: false, asks: [], ...o }), ask = (id: string) => ({ id, title: "Delete a file", text: "Delete a.txt?", detail: "" });
  const say = (args: object, list: any[] = []) => missionByVoice(args, list, act).then(r => r.status);
  assert.equal(await say({ mission_goal: "a tea shop page" }), "started"); assert.equal(await say({ mission_goal: "a tea shop page", mission_on: "pc" }), "started"); assert.equal(await say({}), "needs_details");
  assert.equal(await say({ mission_command: "approve" }, [v("a")]), "nothing"); assert.equal(await say({ mission_command: "approve" }, [v("a", { asks: [ask("q1")] }), v("b", { asks: [ask("q2")] })]), "choose");
  assert.equal(await say({ mission_command: "approve" }, [v("a", { asks: [ask("q1")] })]), "done"); assert.equal(await say({ mission_command: "stop" }, [v("a"), v("old", { state: "FAILED" })]), "done");
  assert.equal(await say({ mission_command: "continue" }, [v("x", { state: "FAILED", canContinue: true })]), "done"); assert.equal(await say({ mission_command: "save" }, [v("n", { state: "COMPLETED" }), v("o", { state: "COMPLETED" })]), "done");
  assert.deepEqual(did, ["start phone a tea shop page", "start pc a tea shop page", "approve q1", "stop a", "continue x", "save n"]);
});

test("a yes to a mission's question is refused until the user has spoken after it", async () => {
  let ran = 0; const o = new Orchestrator(async () => { ran++; return { status: "done" }; }), yes = { action: "start_mission", mission_command: "approve" };
  o.phonePrompted(); assert.equal((await o.dispatch("mobile_action", yes)).status, "needs_user"); assert.equal(ran, 0);
  await new Promise(r => setTimeout(r, 5)); o.userSpoke(); assert.equal((await o.dispatch("mobile_action", yes)).status, "done");
});

test("the phone makes a skill in the same isolated room, keeps it, and uses it again after a restart", async () => {
  const skill = { name: "Number total", does: "Adds numbers.", input: '{"type":"object"}', output: '{"type":"object"}', code: "function run(i){return {total:i.numbers.reduce((a,b)=>a+b,0)}}", tests: [{ name: "a", input: '{"numbers":[1,2]}', expect: '{"total":3}' }, { name: "b", input: '{"numbers":[]}', expect: '{"total":0}' }] };
  const answer = (b: any) => isPlan(b) ? { summary: "Sum", tasks: [{ ...plan.tasks[0], writes: ["sum.json"] }], needs: [{ id: "a", what: "Exact total", use: b.prompt.includes("skill:number-total") ? "skill:number-total" : "" }] }
    : b.schema?.properties?.decisions ? { decisions: [{ id: "need-1", action: "build", build: "Add numbers" }] } : b.schema?.properties?.code ? skill : isReview(b) ? good : say([{ tool: "use_skill", skill: "number-total", input: '{"numbers":[2,5]}', path: "sum.json" }]);
  const p = phone(answer); await p.missions.control.initialize();
  const m = await p.missions.control.ended(p.missions.control.start("Add up my prices").id); assert.equal(m.state, "COMPLETED", m.failure);
  assert.deepEqual(JSON.parse(JSON.parse(p.box.getItem(`friday.mission.files.${m.id}`)!)["sum.json"]), { total: 7 });
  const q = phone(answer, p.box); await q.missions.control.initialize(); assert.equal(q.missions.control.skillList().length, 1);
  const n = await q.missions.control.ended(q.missions.control.start("Add up my costs").id); assert.equal(n.state, "COMPLETED", n.failure); assert.ok(!q.calls.some(c => c.schema?.properties?.code));
  const csp = fs.readFileSync(new URL("../android/app/src/main/java/com/myraa/mobile/BundledAssets.java", import.meta.url), "utf8"); assert.match(csp, /'wasm-unsafe-eval'/); assert.doesNotMatch(csp, /'unsafe-eval'/);
});
