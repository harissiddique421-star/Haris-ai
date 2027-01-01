/** The phone's Java code against the PC's TypeScript code, over a real connection. Skipped where there is no Java. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { DayStore } from '../link/dayStore';
import { PhoneLink } from '../link/phoneLink';

const run = promisify(execFile), JSON_JAR = process.env.JSON_JAR || 'android/app/build/voice-tests/json-20240303.jar';
const ready = spawnSync('javac', ['-version']).status === 0 && existsSync(JSON_JAR);
test('the phone app and the PC understand each other', { skip: !ready && 'needs javac and org.json (scripts/test-voice-models.sh downloads it)' }, async t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'friday-wire-')), classes = path.join(dir, 'classes'); mkdirSync(classes); t.after(() => rmSync(dir, { recursive: true, force: true }));
  await run('javac', ['-encoding', 'UTF-8', '-nowarn', '-cp', JSON_JAR, '-d', classes, 'android/app/src/main/java/com/myraa/mobile/PcWire.java', 'android/tests/jvm/com/myraa/mobile/PcWireCheck.java']);
  const phone = async (...args: string[]) => JSON.parse((await run('java', ['-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-Dsun.jnu.encoding=UTF-8', '-cp', `${classes}${path.delimiter}${JSON_JAR}`, 'com.myraa.mobile.PcWireCheck', ...args], { env: { ...process.env, LC_ALL: 'C.UTF-8' } })).stdout);
  const saved = new Map<string, string>(), items = new DayStore(dir); await items.initialize();
  const pc = new PhoneLink({ dataDir: dir, items, secrets: { get: k => saved.get(k), set: (k, v) => { saved.set(k, v); }, delete: k => { saved.delete(k); } }, runAsk: async text => `did: ${text}`, port: 0, address: () => '127.0.0.1', inbox: () => path.join(dir, 'inbox') });
  t.after(() => pc.dispose());
  const code = (await pc.startPairing()).code!.text, wrong = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
  assert.equal((await phone('pair', String(pc.port), wrong)).code, 'wrong-code'); assert.equal(pc.state().paired, false);
  const p = await phone('pair', String(pc.port), code);
  assert.equal(p.key, saved.get('link:phone')); assert.equal(pc.state().name, 'Test فون 1');
  const note = items.save({ kind: 'note', text: 'دودھ لانا' }), ring = pc.command('ring');
  const ask = { id: 'ask-123456', text: 'open youtube' }, at = Date.now();
  const first = await phone('talk', String(pc.port), p.id, p.key, JSON.stringify({ rev: 0, items: [{ id: 'goal-12345', kind: 'goal', text: 'Walk', days: ['2026-12-31'], at }], results: [], asks: [ask], status: { battery: 61, charging: true, front: true } }));
  assert.equal(first.items.find((i: any) => i.id === note.id).text, 'دودھ لانا'); assert.equal(first.commands[0].kind, 'ring');
  assert.equal(pc.state().battery, 61); assert.ok(items.list().some(i => i.text === 'Walk'));
  const second = await phone('talk', String(pc.port), p.id, p.key, JSON.stringify({ rev: first.rev, items: [], results: [{ id: first.commands[0].id, ok: true, message: 'Ringing.' }], asks: [ask], status: {} }));
  assert.deepEqual(await ring, { ok: true, message: 'Ringing.' }); assert.equal(second.items.length, 0); assert.deepEqual(second.answers, [{ id: ask.id, text: 'did: open youtube' }]);
  assert.equal((await phone('talk', String(pc.port), 'someone-else', p.key, '{}')).code, 'unknown');

  // Files both ways: several pieces, one answer lost on the way, a name that is taken, and an empty file.
  const big = path.join(dir, 'میری فائل.bin'), bytes = randomBytes(2_300_000), got = path.join(dir, 'got.bin'); writeFileSync(big, bytes);
  const sent = pc.sendFile(big); await new Promise(r => setTimeout(r, 20));
  const offer = (await phone('talk', String(pc.port), p.id, p.key, '{"rev":0}')).commands.find((c: any) => c.kind === 'file'); assert.equal(offer.file.size, bytes.length);
  await phone('take', String(pc.port), p.id, p.key, offer.file.id, got, String(offer.file.size)); assert.ok(readFileSync(got).equals(bytes));
  await phone('talk', String(pc.port), p.id, p.key, JSON.stringify({ rev: 0, results: [{ id: offer.id, ok: true, message: 'Saved.' }] })); assert.deepEqual(await sent, { ok: true, message: 'Saved.' });
  for (const [id, name, want] of [['file-00001', '../../بل.pdf', 'بل.pdf'], ['file-00002', 'بل.pdf', 'بل (2).pdf']]) { assert.equal((await phone('bring', String(pc.port), p.id, p.key, id, got, name)).name, want); assert.ok(readFileSync(path.join(dir, 'inbox', want)).equals(bytes)); }
  writeFileSync(got, ''); assert.equal((await phone('bring', String(pc.port), p.id, p.key, 'file-00003', got, 'empty.txt')).name, 'empty.txt'); assert.deepEqual(readdirSync(path.join(dir, 'inbox')).length, 3);
  await pc.unpair();
});
