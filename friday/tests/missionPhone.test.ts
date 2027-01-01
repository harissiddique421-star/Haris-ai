import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { MOBILE_TOOL } from "../src/mobile/actions";
import { PhoneMissions, PhoneWorkspace, type MissionBridge } from "../src/mobile/mission";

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
