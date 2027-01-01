import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { DayStore } from '../link/dayStore';
import { PhoneLink } from '../link/phoneLink';
import { JarvisHub } from '../link/hub';
import { appEvents } from '../shared/appEvents';
import { makeCode, open, Pairing, readCode, same, seal } from '../link/wire';

const temp = () => fs.mkdtemp(path.join(os.tmpdir(), 'friday-link-'));
const secrets = () => { const m = new Map<string, string>(); return { m, get: (k: string) => m.get(k), set: (k: string, v: string) => void m.set(k, v), delete: (k: string) => void m.delete(k) }; };

/** One connection: sends lines and gives back each answer. */
function dial(port: number) {
  const c = net.connect(port, '127.0.0.1'); let buf = ''; const lines: any[] = [], wait: ((v: any) => void)[] = []; let over = false;
  const give = (v: any) => { const w = wait.shift(); if (w) w(v); else lines.push(v); };
  c.setEncoding('utf8'); c.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { give(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  c.on('error', () => {}); c.on('close', () => { over = true; while (wait.length) wait.shift()!(null); });
  return { ask: (o: unknown) => new Promise<any>(r => { c.write(typeof o === 'string' ? o : JSON.stringify(o) + '\n'); if (lines.length) r(lines.shift()); else if (over) r(null); else wait.push(r); }), close: () => c.destroy() };
}
/** What PcLink.java does. */
async function pair(port: number, code: string, name = 'My phone') {
  const { secret } = readCode(code)!, me = new Pairing(), d = dial(port), a = await d.ask({ t: 'pair', pub: me.pub }); if (a.error) return { error: a.error };
  const f = me.finish('phone', a.pub, secret, a.salt, name), b = await d.ask({ name, proof: f.phone.toString('base64') }); if (b.error) return { error: b.error };
  assert.ok(same(b.proof, f.pc)); return { id: b.id as string, key: f.key };
}
async function talk(port: number, link: { id: string; key: Buffer }, body: unknown) {
  const d = dial(port), a = await d.ask({ t: 'hi', id: link.id }); if (!a?.ch) return a;
  const b = await d.ask({ c: seal(link.key, `phone|${a.ch}`, body) }); return b && open(link.key, `pc|${a.ch}`, b.c);
}
async function setup(extra: object = {}) {
  const dataDir = await temp(), s = secrets(), items = new DayStore(dataDir); await items.initialize();
  const link = new PhoneLink({ dataDir, secrets: s, items, port: 0, address: () => '192.168.1.23', runAsk: async t => `did ${t}`, ...extra }); await link.initialize();
  return { dataDir, s, items, link };
}

test('the code carries the address and refuses typing mistakes', () => {
  const { code, secret } = makeCode('192.168.1.23'); assert.match(code, /^[A-Z2-9]{5}-[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  assert.deepEqual(readCode(code.toLowerCase().replaceAll('-', ' ')), { ip: '192.168.1.23', secret });
  assert.equal(readCode(code.slice(1)), null); assert.equal(readCode('O' + code.slice(1)), null);
});

test('pairing, commands, requests and the shared day', async () => {
  const { link, items, s, dataDir } = await setup();
  try {
    const st = await link.startPairing(), me: any = await pair(link.port, st.code!.text);
    assert.ok(me.id); assert.equal(link.state().code, null); assert.equal(s.m.get('link:phone'), me.key.toString('base64'));
    const file = path.join(dataDir, 'phone-link.json'); for (let n = 0; n < 50 && !(await fs.stat(file).catch(() => null)); n++) await new Promise(r => setTimeout(r, 20));
    assert.ok(!(await fs.readFile(file, 'utf8')).includes(me.key.toString('base64')), 'the key is not in a plain file');
    items.save({ kind: 'note', text: 'from the pc' });
    const mine = { id: 'phone-item-1', kind: 'goal', text: 'Walk', days: ['2027-01-01'], at: Date.now() };
    const call = link.command('call', 'Ali'), one = await talk(link.port, me, { rev: 0, items: [mine], status: { battery: 78, charging: true }, asks: [{ id: 'ask-0001', text: 'open notepad' }] });
    assert.deepEqual(one.items.map((i: any) => i.text).sort(), ['Walk', 'from the pc']); assert.equal(one.commands[0].kind, 'call'); assert.equal(link.state().battery, 78);
    const two = await talk(link.port, me, { rev: one.rev, results: [{ id: one.commands[0].id, ok: true, message: 'Calling Ali.' }], asks: [{ id: 'ask-0001', text: 'open notepad' }] });
    assert.deepEqual(await call, { ok: true, message: 'Calling Ali.' }); assert.deepEqual(two.answers, [{ id: 'ask-0001', text: 'did open notepad' }]); assert.equal(two.commands.length, 0); assert.equal(two.items.length, 0);
    await link.unpair(); assert.equal(s.m.size, 0); assert.equal((await link.command('ring')).ok, false);
  } finally { link.dispose(); }
});

test('strangers, wrong codes, copied and broken messages get nothing', async () => {
  const { link } = await setup();
  try {
    const st = await link.startPairing(), real = st.code!.text, wrong = real.slice(0, -1) + (real.endsWith('A') ? 'B' : 'A');
    assert.equal((await pair(link.port, wrong)).error, 'wrong-code'); const me: any = await pair(link.port, real); assert.ok(me.id);
    assert.equal((await pair(link.port, real)).error, 'no-code', 'a code works once');
    assert.equal((await dial(link.port).ask({ t: 'hi', id: 'someone-else' })).error, 'unknown');
    const d = dial(link.port), a = await d.ask({ t: 'hi', id: me.id }), sealed = seal(me.key, `phone|${a.ch}`, { status: { battery: 5 } }); assert.ok((await d.ask({ c: sealed })).c);
    const e = dial(link.port); await e.ask({ t: 'hi', id: me.id }); assert.equal(await e.ask({ c: sealed }), null, 'a copied message is refused');
    assert.equal(await talk(link.port, { id: me.id, key: Buffer.alloc(32, 7) }, {}).catch(() => null), null); assert.equal(await dial(link.port).ask('not json\n'), null);
    await link.startPairing(); for (let i = 0; i < 5; i++) await pair(link.port, wrong); assert.equal((await pair(link.port, wrong)).error, 'no-code', 'five guesses end the code');
  } finally { link.dispose(); }
});

test('the newest edit wins, deletions travel, and bad items are refused', async () => {
  const dir = await temp(), a = new DayStore(dir); await a.initialize(); const i = a.save({ kind: 'plan', text: 'Call Ali', day: '2027-01-01', time: '11:30' });
  assert.equal(a.merge([{ ...i, text: 'older', at: i.at - 5 }]), 0); assert.equal(a.merge([{ ...i, done: true, at: i.at + 5 }]), 1); assert.equal(a.list()[0].done, true);
  const rev = a.since(0).rev; a.save({ id: i.id, gone: true }); assert.deepEqual(a.since(rev).items.map(x => x.gone), [true]); assert.equal(a.list().length, 0);
  assert.equal(a.merge([null, {}, { id: '../../x', kind: 'note', text: 'x', at: 1 }, { id: 'good-id-1', kind: 'plan', text: 'no day', at: 1 }]), 0);
  assert.throws(() => a.save({ kind: 'note', text: ' ' }), /Write something/);
});

test('the voice opens tabs only while that screen is open', async () => {
  const dataDir = await temp(), hub = new JarvisHub({ dataDir, secrets: secrets(), runAsk: async () => '' }), got: any[] = [], off = appEvents.subscribe(e => { if (e.type === 'tab.open') got.push(e.payload); });
  assert.match((await hub.tool('openFridayTab', { kind: 'website', text: 'youtube' })).error!, /openWebsite/);
  let route: any; const app: any = { get: (p: string, f: any) => { if (p === '/api/jarvis') route = f; }, post() {} }; hub.registerRoutes(app); let sent: any; await route({ query: { tabs: '1' } }, { json: (x: any) => { sent = x; } });
  assert.equal(sent.phone.paired, false); assert.equal((await hub.tool('openFridayTab', { kind: 'website', text: 'youtube' })).ok, true); assert.deepEqual(got, [{ kind: 'website', title: '', text: 'youtube' }]); off();
  assert.equal((await hub.tool('dayPlan', { command: 'add', kind: 'note', text: 'Blue pen' })).ok, true); assert.match(String((await hub.tool('dayPlan', { command: 'delete', kind: 'note', text: 'blue' })).result), /Deleted/);
  assert.equal((await hub.tool('phoneAction', { action: 'ring' })).ok, false);
});

test('Cyber Arsenal: the open page gets its answer, a press arrives, other presses go on to missions', async () => {
  const asked: unknown[] = [], arsenal: any[] = [], missions: any[] = [], { link } = await setup({ arsenal: { forPhone: (x: unknown) => { asked.push(x); return { asks: [{ id: 'q1' }] }; }, fromPhone: (a: any) => { if (!/^scan-/.test(a.act)) return false; arsenal.push(a); return true; } }, missions: { forPhone: () => [], fromPhone: (a: any) => missions.push(a) } });
  try {
    const st = await link.startPairing(), me: any = await pair(link.port, st.code!.text), r = await talk(link.port, me, { rev: 0, arsenal: { scan: 's1', after: 4 }, missionActs: [{ id: 't1', act: 'scan-quick' }, { id: 'm1', act: 'approve' }] });
    assert.deepEqual(r.arsenal, { asks: [{ id: 'q1' }] }); assert.deepEqual(asked, [{ scan: 's1', after: 4 }]); assert.deepEqual(arsenal, [{ id: 't1', act: 'scan-quick' }]); assert.deepEqual(missions.map((m: any) => m.id), ['m1']);
  } finally { link.dispose(); }
});
