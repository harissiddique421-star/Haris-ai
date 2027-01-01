/** The phone's Java code against the PC's TypeScript code, over a real connection. Skipped where there is no Java. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DayStore } from '../link/dayStore';
import { PhoneLink } from '../link/phoneLink';

const run = promisify(execFile), JSON_JAR = process.env.JSON_JAR || 'android/app/build/voice-tests/json-20240303.jar';
const ready = spawnSync('javac', ['-version']).status === 0 && existsSync(JSON_JAR);
test('the phone app and the PC understand each other', { skip: !ready && 'needs javac and org.json (scripts/test-voice-models.sh downloads it)' }, async t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'friday-wire-')), classes = path.join(dir, 'classes'); mkdirSync(classes); t.after(() => rmSync(dir, { recursive: true, force: true }));
  await run('javac', ['-encoding', 'UTF-8', '-nowarn', '-cp', JSON_JAR, '-d', classes, 'android/app/src/main/java/com/myraa/mobile/PcWire.java', 'android/tests/jvm/com/myraa/mobile/PcWireCheck.java']);
  const phone = async (...args: string[]) => JSON.parse((await run('java', ['-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-Dsun.jnu.encoding=UTF-8', '-cp', `${classes}${path.delimiter}${JSON_JAR}`, 'com.myraa.mobile.PcWireCheck', ...args])).stdout);
  const saved = new Map<string, string>(), items = new DayStore(dir); await items.initialize();
  const pc = new PhoneLink({ dataDir: dir, items, secrets: { get: k => saved.get(k), set: (k, v) => { saved.set(k, v); }, delete: k => { saved.delete(k); } }, runAsk: async text => `did: ${text}`, port: 0, address: () => '127.0.0.1' });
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
  await pc.unpair();
});
