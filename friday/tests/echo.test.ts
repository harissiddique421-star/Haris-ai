/** Project ECHO: the twelve scenarios and the parts around them. The model is simulated; the room, the tests, the checks, the library, the files and the encrypted link are real. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CancellationScope } from "../agent/cancellation";
import { MissionControl } from "../mission/control";
import { Echo, JOB_ENDED, type EchoLimits } from "../mission/echo/echo";
import { audit, isUnsafe } from "../mission/echo/audit";
import { diagnose, ECHO_TEAM } from "../mission/echo/team";
import { MissionDesk } from "../mission/node/desk";
import { MissionFiles } from "../mission/node/store";
import { FolderWorkspace, folderName } from "../mission/node/workspace";
import { inspect, seal, SkillLibrary, type Device, type SkillDraft } from "../mission/skills";
import { missionView, type MissionPorts, type ThinkRequest } from "../mission/types";
import { skillGoal } from "../mission/words";
import { ConfirmationBroker } from "../permissions/confirmations";
import { PhoneMissions } from "../src/mobile/mission";
import { SkillSync } from "../src/mobile/echo";
import { DayStore } from "../link/dayStore";
import { PhoneLink } from "../link/phoneLink";
import { open, Pairing, readCode, seal as lock } from "../link/wire";
import net from "node:net";

const alive = setInterval(() => {}, 1000);
test.after(() => clearInterval(alive));

const good = { meets: true, missing: [], summary: "Right." };
const obj = (p: Record<string, unknown>) => JSON.stringify({ type: "object", required: Object.keys(p), properties: p }), num = { type: "number" }, list = { type: "array", items: num };
const answer = (name: string, code: string, input: string, output: string, tests: Array<[unknown, unknown]>, extra = {}) => ({ name, does: `${name}: does it.`, code, input, output, category: "numbers", tests: tests.map(([i, e], n) => ({ name: `case ${n + 1}`, input: JSON.stringify(i), expect: e === undefined ? "" : JSON.stringify(e) })), ...extra });
const ADD = "function run(i){return {total:i.numbers.reduce((a,b)=>a+b,0)}}";
const total = (code = ADD, extra = {}) => answer("Number total", code, obj({ numbers: list }), obj({ total: num }), [[{ numbers: [1, 2, 3] }, { total: 6 }], [{ numbers: [] }, { total: 0 }]], extra);
const draft = (a: any): SkillDraft => ({ name: a.name, does: a.does, input: JSON.parse(a.input), output: JSON.parse(a.output), code: a.code, category: a.category, ...(a.url ? { url: a.url } : {}), tests: a.tests.map((t: any) => ({ name: t.name, input: JSON.parse(t.input), ...(t.expect ? { expect: JSON.parse(t.expect) } : {}) })) });

type Brain = (r: ThinkRequest, n: number) => unknown;
function make(brain: Brain = () => undefined, o: { ports?: Partial<MissionPorts>; limits?: Partial<EchoLimits>; device?: Device; yes?: boolean } = {}) {
  const calls: ThinkRequest[] = [], asked: any[] = [], saved = { n: 0 }, root = new CancellationScope("test"), busy = { on: false };
  const echo = new Echo({
    async think(r) { calls.push(r); const a = brain(r, calls.filter((c) => c.purpose === r.purpose).length); if (a instanceof Error) throw a; if (a !== undefined) return a; return /review/.test(r.purpose) ? good : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "build", build: "Add numbers" }] } : total(); },
    policy: (c) => c === "NETWORK_API" ? "allow" : "ask", async ask(r) { asked.push(r); return o.yes ?? false; }, workspace: async () => { throw new Error("none"); }, ...o.ports,
  }, new SkillLibrary(o.device ?? "pc"), root, () => busy.on, () => { saved.n++; }, o.limits);
  echo.load([], undefined);
  return { echo, lib: echo.library, calls, asked, busy, root, add: (a: any) => echo.library.add(draft(a), "test"), learn: async (w = "Add up a list of numbers") => echo.ended(echo.learn(w).id) };
}

test("scenario 1: an existing skill is tested again and used, not made twice", async () => {
  const s = make((r) => r.agent === "discovery" ? (assert.match(r.prompt, /skill:number-total/), { decisions: [{ id: "need-1", action: "use", use: "skill:number-total" }] }) : undefined); s.add(total());
  const j = await s.learn();
  assert.equal(j.state, "REUSED", j.report); assert.equal(j.skill, "number-total"); assert.match(j.report, /2 tests passed again/);
  assert.equal(s.lib.data().length, 1); assert.ok(!s.calls.some((c) => c.agent === "builder"));
  // A built-in tool is a good answer too, and is named as what it is.
  const t = make((r) => r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "use", use: "tool:files" }] } : undefined); assert.equal((await t.learn("Write a text file")).state, "READY");
});

test("scenarios 2 and 7: a new simple skill is made, tested, registered and can then be used", async () => {
  const s = make(), j = await s.learn();
  assert.equal(j.state, "REGISTERED", j.report); const v = s.lib.list()[0];
  assert.deepEqual([v.id, v.status, v.rev, v.devices, v.tests, v.category], ["number-total", "verified", 1, ["pc"], 2, "numbers"]);
  assert.deepEqual(await s.echo.use("number-total", { numbers: [4, 5] }), { total: 9 });
  const view = s.echo.view(); assert.equal(view.stats.uses, 1); assert.equal(view.counts.verified, 1); assert.ok(view.lab.runs >= 5, "every run in the room is counted"); assert.equal(view.lab.active.length, 0);
  assert.ok(j.steps.some((x) => x.agent === "security") && j.steps.some((x) => x.agent === "testing") && j.steps.some((x) => x.agent === "registry"));
  const page = s.echo.skill("number-total").page; assert.match(page, /# Number total/); assert.match(page, /"total": 6/); assert.match(page, /1 of 1 worked/);
  // Nothing is called registered before it is in the library.
  const bad = make((r) => r.agent === "builder" ? total("function run(i){return {total:1}}") : undefined), k = await bad.learn(); assert.equal(k.state, "FAILED"); assert.equal(bad.lib.data().length, 0);
});

const average = (extra = {}) => answer("Average", 'function run(i){const t=use("number-total",{numbers:i.numbers}).total;return {average:i.numbers.length?t/i.numbers.length:0}}', obj({ numbers: list }), obj({ average: num }), [[{ numbers: [2, 4] }, { average: 3 }], [{ numbers: [] }, { average: 0 }]], { uses: ["number-total"], ...extra });
test("scenario 3: a skill that uses another one is tied to the tested version of it", async () => {
  const s = make((r) => r.agent === "builder" ? (assert.match(r.prompt, /number-total/), average()) : undefined); s.add(total());
  const j = await s.learn("Average of numbers, from their total"); assert.equal(j.state, "REGISTERED", j.report);
  assert.deepEqual(await s.echo.use("average", { numbers: [1, 2, 6] }), { average: 3 });
  assert.throws(() => s.echo.remove("number-total"), /Average uses this skill/);
  s.echo.disable("number-total"); assert.equal(s.lib.view(s.lib.get("average")!).status, "failing"); await assert.rejects(s.echo.use("average", { numbers: [1] }), /not ready/); await s.echo.enable("number-total"); assert.deepEqual(await s.echo.use("average", { numbers: [5] }), { average: 5 });
  // Not there: refused with the reason, never pretended.
  const t = make((r) => r.agent === "builder" ? average() : undefined, { limits: { tries: 1 } }), k = await t.learn(); assert.equal(k.state, "FAILED"); assert.match(k.report, /not in the library/);
  // A circle cannot run.
  const a = s.lib.get("number-total")!, b = s.lib.get("average")!; a.needs = [{ id: "average", as: "average", seal: b.seal }]; a.code = 'function run(i){return use("average",i)}'; a.seal = seal(a); b.needs![0].seal = a.seal; b.seal = seal(b); a.needs[0].seal = b.seal; assert.equal(s.lib.ready(a), false); assert.throws(() => s.lib.bundle(a));
});

test("scenario 4: wrong, random and wrongly judged versions are found", async () => {
  const s = make((r, n) => r.agent === "builder" ? [total("function run(i){return {total:i.numbers.length}}"), total("function run(i){return {total:i.numbers.reduce((a,b)=>a+b,0)+Math.random()*1e-10}}"), total()][Math.min(n, 3) - 1] : undefined);
  const j = await s.learn(); assert.equal(j.state, "REGISTERED", j.report); assert.equal(j.tries, 3); assert.match(s.calls.filter((c) => c.agent === "builder")[1].prompt, /IT WAS REFUSED[\s\S]*expected[\s\S]*work|IT WAS REFUSED[\s\S]*Work the named case/i);
  // All tests pass, but the second agent sees that it does something else.
  const t = make((r) => /review/.test(r.purpose) ? { meets: false, missing: ["Negative numbers are ignored."], summary: "No" } : undefined), k = await t.learn(); assert.equal(k.state, "FAILED"); assert.match(k.report, /Negative numbers/); assert.equal(k.tries, 3);
});

test("scenario 5: a failure is named, repaired and tested again; the same failure twice asks for another method", async () => {
  const s = make((r, n) => r.agent === "builder" ? n < 3 ? total("function run(i){return {total:i.nmbers.reduce((a,b)=>a+b)}}") : total() : undefined), j = await s.learn();
  assert.equal(j.state, "REGISTERED", j.report); const p = s.calls.filter((c) => c.agent === "builder").map((c) => c.prompt);
  assert.match(p[1], /The code itself is wrong/); assert.doesNotMatch(p[1], /change the method/); assert.match(p[2], /change the method/);
  assert.equal(diagnose("The code ran longer than 700 ms and was stopped.").kind, "timeout"); assert.equal(diagnose("The service answered with 503.").kind, "service");
});

test("scenario 6: unsafe code never runs and is never kept", async () => {
  for (const code of ['function run(){return eval("1")}', "function run(){return [].constructor.constructor('return this')()}", "function run(i){i.__proto__.x=1;return i}", "function run(){return require('fs')}", "function run(){return fetch('https://x.example')}", "function run(){return process.env.KEY}", 'async function run(){return import("fs")}']) { const f = audit({ code }); assert.ok(f.length && f.some(isUnsafe), code); }
  for (const url of ["https://router.lan/x", "https://db.internal/x?q={q}", "https://api.example.com/x?p={password}", "http://api.example.com/", "https://127.0.0.1/"]) assert.ok(inspect({ ...draft(total()), url }).length, url);
  assert.deepEqual(audit({ code: ADD }), [], "ordinary code is not refused");
  const s = make((r) => r.agent === "builder" ? total("function run(i){return {total:eval('1')}}") : undefined), j = await s.learn();
  assert.equal(j.state, "FAILED"); assert.equal(s.lib.data().length, 0); assert.equal(s.echo.view().lab.runs, 0, "it was refused before the room"); assert.ok(j.steps.some((x) => x.agent === "security" && /Refused before it ran/.test(x.text)));
  // The room itself has nothing to take, whatever the text check missed.
  const t = make(); const k = t.add(answer("Look around", "function run(){return {n:[typeof globalThis['pro'+'cess'],typeof globalThis['fet'+'ch'],typeof globalThis['req'+'uire']].join()}}", obj({}), obj({ n: { type: "string" } }), [[{}, { n: "undefined,undefined,undefined" }], [{}, { n: "undefined,undefined,undefined" }]]));
  assert.ok((await t.lib.test(k, undefined, t.root.signal)).ok);
});

const safeTotal = "function run(i){return {total:i.numbers.reduce((a,b)=>a+(Number(b)||0),0)}}";
test("scenario 8 and improving: a better version waits for a yes, replaces the old one, and the old one can come back", async () => {
  const s = make((r) => r.agent === "builder" ? (assert.match(r.prompt, /Improve the skill below/), total(safeTotal, { name: "Another name" })) : undefined); s.add(total()); s.lib.add(draft({ ...average(), uses: undefined }), "x"); const avg = s.lib.get("average")!; avg.needs = [{ id: "number-total", as: "number-total", seal: s.lib.get("number-total")!.seal }]; avg.seal = seal(avg);
  const j = await s.echo.ended(s.echo.improve("number-total", "Ignore text").id); assert.equal(j.state, "WAITING_APPROVAL", j.report);
  const k = s.lib.get("number-total")!; assert.equal(k.code, ADD, "the working version stays until the yes"); assert.deepEqual([s.lib.view(k).next!.before.passed, s.lib.view(k).next!.after.passed], [2, 2]); assert.equal(s.echo.view().counts.waiting, 1);
  await s.echo.approve("number-total"); assert.equal(k.code, safeTotal); assert.deepEqual([k.rev, k.name, k.history!.length], [2, "Number total", 1]);
  assert.deepEqual(await s.echo.use("average", { numbers: [3] }), { average: 3 }, "skills that use it follow to the tested version");
  assert.match(await s.echo.restore("number-total", 1), /in use again, as version 3/); assert.equal(k.code, ADD); assert.deepEqual(s.lib.view(k).versions.map((v) => v.rev), [2, 1]); assert.deepEqual(await s.echo.use("average", { numbers: [4] }), { average: 4 });
  await assert.rejects(s.echo.restore("number-total", 9), /no longer kept/);
  // A no changes nothing.
  await s.echo.ended(s.echo.improve("number-total").id); await s.echo.refuse("number-total"); assert.equal(k.rev, 3); assert.equal(k.next, undefined);
});

test("improving: a version that breaks an old test or another skill is not even proposed", async () => {
  const s = make((r) => r.agent === "builder" ? total("function run(i){return {total:i.numbers.length>2?6:1}}", { tests: [{ name: "only mine", input: '{"numbers":[1,2,3]}', expect: '{"total":6}' }, { name: "mine too", input: '{"numbers":[1]}', expect: '{"total":1}' }] }) : undefined); s.add(total());
  const j = await s.echo.ended(s.echo.improve("number-total").id); assert.equal(j.state, "FAILED"); assert.match(j.report, /case 2.*has to get right too/s); assert.equal(s.lib.get("number-total")!.next, undefined); assert.ok(s.lib.ready(s.lib.get("number-total")!));
});

test("self-improvement starts after the same real failure twice, once per version, a few times a day, and can be switched off", async () => {
  const fragile = () => total("function run(i){return {total:i.numbers.reduce((a,b)=>a+b)}}", { tests: [{ name: "a", input: '{"numbers":[1]}', expect: '{"total":1}' }] });
  const s = make((r) => r.agent === "builder" ? (assert.match(r.prompt, /WHAT FAILED IN REAL USE/), total()) : undefined); s.add(fragile()); const k = s.lib.get("number-total")!, fail = () => assert.rejects(s.echo.use(k.id, { numbers: [] }));
  await assert.rejects(s.echo.use(k.id, { wrong: 1 })); assert.equal(k.failures, 0, "a wrong input is not the skill's fault");
  s.busy.on = true; await fail(); await fail(); assert.equal(s.echo.view().jobs.length, 0, "never while a mission runs"); s.busy.on = false; s.echo.lookAfter();
  const j = await s.echo.ended(s.echo.view().jobs[0].id); assert.equal(j.by, "echo"); assert.equal(j.state, "WAITING_APPROVAL", j.report); assert.ok(k.next!.before.passed < k.next!.before.of && k.next!.after.passed === k.next!.after.of, "the real failure is one of the cases");
  await s.echo.refuse(k.id); s.echo.lookAfter(); assert.equal(s.echo.view().jobs.length, 1, "not again for the same version");
  const t = make(); t.add(fragile()); t.echo.setAuto(false); for (let i = 0; i < 2; i++) await assert.rejects(t.echo.use("number-total", { numbers: [] })); assert.equal(t.echo.view().jobs.length, 0);
});

test("a newer version that keeps failing goes back to the last one that worked", async () => {
  const s = make(); const k = s.add(total()); for (let i = 0; i < 2; i++) await s.echo.use(k.id, { numbers: [1] });
  s.lib.change(k, draft(total("function run(i){if(i.numbers.length===1)throw new Error('no');return {total:i.numbers.reduce((a,b)=>a+b,0)}}")), "worse"); for (let i = 0; i < 2; i++) await assert.rejects(s.echo.use(k.id, { numbers: [1] }));
  for (let i = 0; i < 50 && k.rev !== 3; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(k.rev, 3); assert.equal(k.code, ADD); assert.match(k.why!, /Version 1 restored/); assert.equal(s.echo.view().jobs.length, 0);
});

test("scenario 9: a device is only named when the tests passed there, and a service skill is not offered to the phone", async () => {
  const pc = make(() => undefined, { ports: { getJson: async () => ({ rate: 280 }) } }), phone = make(() => undefined, { device: "phone" }); const signal = pc.root.signal;
  const fx = pc.lib.add({ name: "Rate", does: "Today's rate", url: "https://fx.example.com/r?c={c}", input: JSON.parse(obj({ c: { type: "string" } })), output: JSON.parse(obj({ rate: num })), code: "function run(i,d){return {rate:d.rate}}", tests: [{ name: "one", input: { c: "USD" } }] }, "x"); pc.add(total());
  assert.deepEqual(await pc.echo.use(fx.id, { c: "USD" }), { rate: 280 });
  const sent = pc.echo.offer([]).send; assert.deepEqual(sent.map((x) => x.id), ["number-total"]);
  const r = await phone.echo.import(pc.echo.export()); assert.deepEqual(r.map((x) => [x.name, x.result]).sort(), [["Number total", "waiting"], ["Rate", "refused"]]); assert.match(r.find((x) => x.name === "Rate")!.why, /this device cannot do/);
  const k = phone.add(total(ADD, { name: "Other" })); k.tested = { pc: "2027-01-01" }; assert.equal(phone.lib.ready(k), false); assert.equal(phone.lib.view(k).status, "failing"); assert.deepEqual(phone.lib.view(k).devices, ["pc"]); assert.ok((await phone.echo.test(k.id)).ok); assert.deepEqual(phone.lib.view(k).devices, ["pc", "phone"]); assert.ok(phone.lib.ready(k)); assert.ok(!signal.aborted);
});

test("scenario 10: a mission hands a need to ECHO, gets the real outcome and uses the skill", async () => {
  const data = await fs.mkdtemp(path.join(os.tmpdir(), "friday-echo-")), root = new CancellationScope("t"), asked: any[] = [];
  const open = async (brain: Brain) => {
    const control = new MissionControl({ async think(r) { const a = brain(r, 0); return a ?? (/review/.test(r.purpose) ? good : total()); }, policy: () => "allow", async ask(r) { asked.push(r); return true; }, workspace: async (m) => FolderWorkspace.open(m.folder || path.join(data, folderName(m.objective, m.id))) }, new MissionFiles(data), root, { taskMs: 20_000 }); await control.initialize();
    return { control, go: async () => missionView(await control.ended(control.start("Report the total of my sales").id)) };
  };
  const plan = { summary: "Plan", domain: "data and reports", criteria: ["Right"], needs: [{ id: "a", what: "Exact total of a list", tasks: ["sum"] }], tasks: [{ id: "sum", title: "Do sum", agent: "execution", instructions: "Add", dependsOn: [], writes: ["sum.json"] }] };
  const use = { actions: [{ tool: "use_skill", skill: "number-total", input: '{"numbers":[10,20]}', path: "sum.json" }], done: true, success: true, summary: "Done." };
  const first = await open((r) => r.agent === "planning" ? plan : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "build", build: "Add numbers" }] } : r.agent === "execution" ? use : undefined), m = await first.go();
  assert.equal(m.state, "COMPLETED", m.failure); assert.equal(m.needs[0].state, "built"); const j = first.control.echo.view().jobs[0]; assert.deepEqual([j.by, j.state, j.skill], ["mission", "REGISTERED", "number-total"]); assert.equal(first.control.skills.get("number-total")!.runs!.length, 1);
  await first.control.flush();
  // After a restart everything is still there, and a mission may ask for a better version, which the person has to allow.
  const next = await open((r) => r.agent === "planning" ? plan : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "improve", use: "skill:number-total", build: "Ignore text" }] } : r.agent === "builder" ? total(safeTotal) : r.agent === "execution" ? use : undefined);
  assert.equal(next.control.echo.view().jobs[0].state, "REGISTERED"); const n = await next.go(); assert.equal(n.state, "COMPLETED", n.failure); assert.equal(next.control.skills.get("number-total")!.rev, 2); assert.ok(asked.some((a) => /better version/.test(a.title)));
  // The need that ECHO could not fill stays missing, with the reason.
  const last = await open((r) => r.agent === "planning" ? { ...plan, needs: [{ id: "a", what: "Something else", tasks: ["sum"] }] } : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "build", build: "Else", alternative: "Write it by hand" }] } : r.agent === "builder" ? { ...total("function run(){return {total:-1}}"), name: "Else" } : r.agent === "execution" ? { actions: [{ tool: "write_file", path: "sum.json", text: '{"total":30}' }], done: true, success: true, summary: "By hand." } : undefined), o = await last.go();
  assert.equal(o.needs[0].state, "missing"); assert.match(o.needs[0].limitation!, /No working skill after 3 tries/); await last.control.flush();
});

test("scenario 11: endless and greedy code is stopped, and the room is clean afterwards", async () => {
  const s = make((r, n) => r.agent === "builder" ? n === 1 ? total("function run(){for(;;){}}") : total("function run(){const a=[];for(;;)a.push(new Array(1e5).fill(1))}") : undefined, { limits: { tries: 2 } }), j = await s.learn();
  assert.equal(j.state, "FAILED"); assert.match(s.calls.filter((c) => c.agent === "builder")[1].prompt, /limit on every loop/); const lab = s.echo.view().lab; assert.ok(lab.stopped >= 1); assert.equal(lab.active.length, 0);
  const ok = s.add(total()); assert.deepEqual(await s.echo.use(ok.id, { numbers: [2] }), { total: 2 });
  // A model that never answers ends at the time limit; stopping works at once.
  const slow = make(() => new Promise(() => {}), { limits: { jobMs: 60 } }); assert.match((await slow.learn()).report, /Nothing was registered/);
  const stop = make(() => new Promise(() => {})), k = stop.echo.learn("Add numbers please"); stop.echo.cancel(k.id); assert.equal((await stop.echo.ended(k.id)).state, "CANCELLED");
  const many = make(undefined, { limits: { calls: 1 } }); assert.match((await many.learn()).report, /1 AI calls/);
});

test("scenario 12: an unavailable service ends the work early and is said as it is", async () => {
  const web = () => answer("Rate", "function run(i,d){return {rate:d.rate}}", obj({ c: { type: "string" } }), obj({ rate: num }), [[{ c: "USD" }, undefined]], { url: "https://fx.example.com/r?c={c}" }); let down = true;
  const s = make((r) => r.agent === "builder" ? web() : undefined, { yes: true, ports: { getJson: async () => { if (down) throw new Error("The service answered with 503."); return { rate: 280 }; } } });
  const j = await s.learn("Today's dollar rate"); assert.equal(j.state, "FAILED"); assert.match(j.report, /service did not give usable data 2 times[\s\S]*503/); assert.equal(j.tries, 2); assert.equal(s.asked.length, 1, "the service is asked about once");
  down = false; assert.equal((await s.learn("Today's dollar rate")).state, "REGISTERED"); down = true; await assert.rejects(s.echo.use("rate", { c: "USD" }), /503/);
  const k = s.lib.get("rate")!; assert.equal(k.runs!.at(-1)!.kind, "service"); await assert.rejects(s.echo.use("rate", { c: "USD" })); assert.equal(s.echo.view().jobs.filter((x) => x.by === "echo").length, 0, "the skill is not rewritten because a service is away");
  const no = make((r) => r.agent === "builder" ? web() : undefined, { yes: false, ports: { getJson: async () => assert.fail("not without a yes") } }); assert.match((await no.learn()).report, /did not allow contact with fx\.example\.com/);
  const key = make((r) => r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "missing", limitation: "It needs a bank account.", alternative: "A table you fill in" }] } : undefined), n = await key.learn("Pay my bill"); assert.equal(n.state, "NOT_POSSIBLE"); assert.match(n.report, /bank account.*Instead: A table/);
});

/** Both directions until nothing moves, like the phone and the PC do. Returns how many rounds carried something. */
async function swap(pc: Echo, phone: Echo) { let moved = 0; for (let i = 0; i < 8; i++) { const a = phone.offer(pc.offer(undefined).have), b = pc.offer(a.have); await Promise.all([pc.receive(a.send, "phone"), phone.receive(b.send, "pc")]); if (!a.send.length && !b.send.length) return moved; moved++; } assert.fail("the devices never agree"); }
test("skills travel between the PC and the phone: new ones, updates, going back, conflicts and removals", async () => {
  const pc = make(), phone = make(undefined, { device: "phone" }); pc.add(total()); const a = pc.lib.add(draft(average()), "x"); a.needs = [{ id: "number-total", as: "number-total", seal: pc.lib.get("number-total")!.seal }]; a.seal = seal(a); phone.add(total(ADD.replace("total:", "total:0+"), { name: "Phone made" }));
  await swap(pc.echo, phone.echo); const ids = (l: SkillLibrary) => l.list().filter((s) => s.ready).map((s) => s.id).sort(); assert.deepEqual(ids(phone.lib), ["average", "number-total", "phone-made"]); assert.deepEqual(ids(pc.lib), ids(phone.lib)); assert.deepEqual(await phone.echo.use("average", { numbers: [2, 4] }), { average: 3 });
  assert.equal(phone.lib.view(phone.lib.get("number-total")!).origin, "pc"); assert.deepEqual(phone.lib.view(phone.lib.get("number-total")!).devices, ["phone"]); assert.equal(await swap(pc.echo, phone.echo), 0, "nothing is sent twice");
  // An update, then the way back. Both arrive, and the skill that uses it goes along.
  pc.lib.change(pc.lib.get("number-total")!, draft(total(safeTotal)), "Ignores text"); await swap(pc.echo, phone.echo); assert.equal(phone.lib.get("number-total")!.code, safeTotal); assert.deepEqual(await phone.echo.use("average", { numbers: [6] }), { average: 6 }); assert.equal(phone.lib.data().length, 3);
  await pc.echo.restore("number-total", 1); await swap(pc.echo, phone.echo); assert.equal(phone.lib.get("number-total")!.code, ADD); assert.equal(phone.lib.data().length, 3);
  // Changed on both sides: both are kept, and the person decides.
  pc.lib.change(pc.lib.get("number-total")!, draft(total(safeTotal)), "pc"); phone.lib.change(phone.lib.get("number-total")!, draft(total(ADD.replace("0)", "0)*1"))), "phone"); await swap(pc.echo, phone.echo);
  const other = phone.lib.get("number-total-2")!; assert.equal(other.status, "waiting"); assert.match(phone.lib.view(other).why, /different skill with this name/); assert.ok(pc.lib.get("number-total-2")); await phone.echo.refuse("number-total-2"); await swap(pc.echo, phone.echo); assert.equal(phone.lib.get("number-total-2"), undefined, "a refused one does not come back");
  phone.echo.remove("phone-made"); await swap(pc.echo, phone.echo); assert.equal(phone.lib.get("phone-made"), undefined);
});

test("nothing that arrives is believed: changed, unsafe, failing or malformed skills are refused, and a file waits for a yes", async () => {
  const from = make(), to = make(); from.add(total()); const file = JSON.parse(JSON.stringify(from.echo.export())); assert.ok(!JSON.stringify(file).includes('"runs"'));
  const bent = (f: (p: any) => void, fix = true) => { const x = structuredClone(file); f(x.skills[0]); if (fix) x.skills[0].seal = seal(x.skills[0].draft); return x; };
  for (const [x, why] of [[bent((p) => { p.draft.code = safeTotal; }, false), /changed after it was tested/], [bent((p) => { p.draft.code = "function run(){return eval('1')}"; }), /eval/], [bent((p) => { p.draft.code = "function run(){return {total:7}}"; }), /does not pass its tests here/], [bent((p) => { p.draft.tests = []; }), /at least two tests/], [bent((p) => { p.draft.needs = [{ id: "x", as: "x", seal: "nope" }]; }), /not here in that version/]] as const) { const r = await to.echo.import(x); assert.equal(r[0].result, "refused"); assert.match(r[0].why, why); }
  assert.equal(to.lib.data().length, 0); await assert.rejects(to.echo.import({ hello: 1 }), /not a file with FRIDAY skills/);
  assert.equal((await to.echo.import(file))[0].result, "waiting"); assert.equal(to.lib.ready(to.lib.get("number-total")!), false); await assert.rejects(to.echo.use("number-total", { numbers: [1] }), /not ready/); await to.echo.approve("number-total"); assert.deepEqual(await to.echo.use("number-total", { numbers: [1] }), { total: 1 }); assert.equal((await to.echo.import(file))[0].result, "same");
});

test("libraries from before ECHO load unchanged, and a request that was open at a restart is not called finished", () => {
  const d = { ...draft(total()) }; delete d.category; const old = { version: 1, id: "number-total", ...d, seal: seal(d), madeFor: "m-1", madeAt: "2026-12-30T00:00:00.000Z", uses: 4, failures: 1 }, s = make();
  s.echo.load([old], { jobs: [{ id: "e-1", kind: "learn", by: "person", want: "x", state: "TESTING", at: "", calls: 1, tries: 1, report: "", steps: [] }] });
  const v = s.lib.list()[0]; assert.deepEqual([v.ready, v.rev, v.status, v.category, v.devices], [true, 1, "verified", "data", ["pc"]]); const j = s.echo.view().jobs[0]; assert.equal(j.state, "FAILED"); assert.ok(JOB_ENDED.has(j.state)); assert.match(j.report, /Nothing was registered/);
  assert.equal(seal(d).split("-")[2], String(JSON.stringify([d.code, "", d.input, d.output, d.tests]).length), "the fingerprint of old skills did not change");
});

test("the words, the voice tool and the phone", async () => {
  const want: Array<[string, string | null]> = [["Learn to add up numbers", "add up numbers"], ["friday, make a skill that sorts names", "sorts names"], ["Echo, learn to check a CNIC number", "check a CNIC number"], ["naya skill banao jo udhaar ka hisaab kare", "udhaar ka hisaab kare"], ["tareekh badalne ka skill banao", "tareekh badalne"], ["create a new skill", ""], ["learn about black holes", null], ["open youtube", null], ["website banao", null], ["what skills do I need for a job", null]]; for (const [t, w] of want) assert.equal(skillGoal(t), w, t);
  assert.equal(ECHO_TEAM.length, 10);
  const root = new CancellationScope("t"), data = await fs.mkdtemp(path.join(os.tmpdir(), "friday-echo-")), control = new MissionControl({ think: async (r) => /review/.test(r.purpose) ? good : r.agent === "discovery" ? { decisions: [{ id: "need-1", action: "build", build: "Add" }] } : total(), policy: () => "allow", ask: async () => false, workspace: async () => { throw new Error("none"); } }, new MissionFiles(data), root), desk = new MissionDesk(control, new ConfirmationBroker()); await control.initialize();
  const r = await desk.echoVoice({ action: "learn", objective: "Add up numbers" }); assert.match(JSON.stringify(r), /NOT learned yet/); await control.echo.ended(control.echo.view().jobs[0].id);
  assert.match(JSON.stringify(await desk.echoVoice({ action: "skills" })), /REGISTERED/); assert.match(JSON.stringify(await desk.echoVoice({ action: "use_skill", skill: "number-total", input: '{"numbers":[1,1]}' })), /total\\\\?":2|total\\":2/); assert.equal((await desk.echoVoice({ action: "use_skill", skill: "nothing" })).ok, false);
  const swapd = desk.swapSkills({ have: [], send: [] })!; assert.equal(swapd.send.length, 1); assert.equal(desk.swapSkills(undefined), undefined, "an older phone app is left alone"); assert.equal(desk.echoForPhone().counts.verified, 1);
  const m = new Map<string, string>(), box = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; let p: PhoneMissions;
  const bridge = { missionCall(id: string, json: string) { const b = JSON.parse(json), a = b.schema?.properties?.meets ? good : b.schema?.properties?.decisions ? { decisions: [{ id: "need-1", action: "build", build: "Add" }] } : total(); setTimeout(() => p.event({ id, ok: true, text: JSON.stringify(a) }), 1); } }; p = new PhoneMissions(bridge, box, () => {}); await p.control.initialize();
  const j = await p.control.echo.ended(p.control.echo.learn("Add up numbers").id); assert.equal(j.state, "REGISTERED", j.report); assert.deepEqual(p.control.skillList()[0].devices, ["phone"]);
  const again = new PhoneMissions(bridge, box, () => {}); await again.control.initialize(); assert.equal(again.control.echo.view().jobs[0].state, "REGISTERED"); assert.ok(again.control.skillList()[0].ready); await control.flush();
});

test("the encrypted link carries skills both ways, with the real page code and the real PC side", async () => {
  const data = await fs.mkdtemp(path.join(os.tmpdir(), "friday-echo-link-")), none = { think: async () => { throw new Error("no model here"); }, policy: () => "ask" as const, ask: async () => false, workspace: async () => { throw new Error("none"); } };
  const control = new MissionControl(none, new MissionFiles(data), new CancellationScope("t")); await control.initialize(); const desk = new MissionDesk(control, new ConfirmationBroker());
  control.echo.library.add(draft(total()), "test");
  const keys = new Map<string, string>(), items = new DayStore(data); await items.initialize();
  const link = new PhoneLink({ dataDir: data, secrets: { get: (k: string) => keys.get(k), set: (k: string, v: string) => void keys.set(k, v), delete: (k: string) => void keys.delete(k) }, items, port: 0, address: () => "192.168.1.23", runAsk: async () => "", missions: desk } as any); await link.initialize();
  const talk = (o: unknown[], next?: (first: any) => unknown) => new Promise<any[]>((done, no) => { const c = net.connect(link.port, "127.0.0.1"), got: any[] = []; let buf = ""; c.setEncoding("utf8"); c.on("error", no); c.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { got.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); if (got.length === 1 && next) c.write(JSON.stringify(next(got[0])) + "\n"); else { c.destroy(); done(got); } } }); c.write(JSON.stringify(o[0]) + "\n"); });
  try {
    const code = (await link.startPairing()).code!.text, me = new Pairing(); let fin: any;
    const [, paired] = await talk([{ t: "pair", pub: me.pub }], (a) => { fin = me.finish("phone", a.pub, readCode(code)!.secret, a.salt, "Phone"); return { name: "Phone", proof: fin.phone.toString("base64") }; });
    // What PcLink.java does between the page and the PC.
    const box = new Map<string, string>(), phone = new PhoneMissions({}, { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } as any, () => {}); await phone.control.initialize();
    phone.control.echo.library.add(draft(total(ADD.replace("total:", "total:0+"), { name: "Phone made" })), "test");
    let out: string | null = null, came = "", no = 0, echo: any; const told: string[] = [];
    const sync = new SkillSync({ pcSkills: (j) => { out = j; }, pcSkillsTake: () => came }, phone, (n) => told.push(...n));
    const round = async () => { let ch = ""; const sent = out, [, b] = await talk([{ t: "hi", id: paired.id }], (a) => { ch = a.ch; return { c: lock(fin.key, `phone|${a.ch}`, { rev: 0, ...(sent ? { skills: JSON.parse(sent) } : {}) }) }; }), m: any = open(fin.key, `pc|${ch}`, b.c); if (sent === out) out = null; echo = m.echo; if (m.skills) { came = JSON.stringify(m.skills); no++; } await sync.turn({ paired: true, online: true, echo, skillsNo: no }); };
    for (let n = 0; n < 12 && !(control.echo.library.get("phone-made")?.status === "verified" && phone.control.echo.library.get("number-total")?.status === "verified"); n++) { await round(); await new Promise((r) => setTimeout(r, 60)); }
    assert.deepEqual(await phone.control.echo.use("number-total", { numbers: [1, 2] }), { total: 3 }); assert.deepEqual(await control.echo.use("phone-made", { numbers: [4] }), { total: 4 }); assert.deepEqual(told, ["Number total"]);
    for (let n = 0; n < 4; n++) { await round(); await new Promise((r) => setTimeout(r, 40)); } assert.equal(out, null, "a settled pair has nothing more to say"); assert.equal(phone.control.echo.view().counts.total, 2); assert.equal(echo.counts.total, 2);
  } finally { link.dispose(); await control.flush(); }
});
