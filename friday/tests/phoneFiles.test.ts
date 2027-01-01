import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileToPhone } from '../link/fileWords';
import { findFiles, selectedFiles } from '../link/findFile';
import { PhoneFiles, safeName } from '../link/phoneFiles';
import { JarvisHub } from '../link/hub';
import { readOrder } from '../src/golden/commands';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'friday-files-'));

test('the words for sending a file, and words that are not', () => {
  for (const t of ['ya file Mera mobile m send krdo', 'ye file mere phone par bhej do', 'Send this file to my phone.', 'is photo ko mere phone pe transfer kar do']) assert.equal(fileToPhone(t), '', t);
  assert.equal(fileToPhone('meri CV mere mobile me bhejo'), 'CV'); assert.equal(fileToPhone('send report final.pdf to my mobile'), 'report final.pdf');
  for (const t of ['call Ali from my phone', 'send a message to my phone', 'open WhatsApp on my phone', 'YouTube kholo']) assert.equal(fileToPhone(t), null, t);
  assert.equal(fileToPhone('pc se meri cv bhejo', true), 'cv'); assert.equal(fileToPhone('YouTube kholo', true), null);
  assert.deepEqual(readOrder('ya file Mera mobile m send krdo'), { do: 'file', text: '' });
});
test('finds the file by name, kind and age, and says so when several fit', async () => {
  const d = temp(), put = (n: string, age: number) => { const f = path.join(d, n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, n); const t = Date.now() / 1000 - age; fs.utimesSync(f, t, t); return f; };
  const cv = put('work/My CV 2026.pdf', 500), old = put('beach.jpg', 900), fresh = put('IMG_20.PNG', 10); put('budget june.xlsx', 5); put('budget july.xlsx', 6); put('node_modules/CV.pdf', 1);
  assert.deepEqual(await findFiles('CV', [d]), [cv]); assert.deepEqual(await findFiles('latest photo', [d]), [fresh]); assert.deepEqual(await findFiles('beach photo', [d]), [old]);
  assert.equal((await findFiles('budget', [d])).length, 2); assert.deepEqual(await findFiles('passport', [d]), []); assert.deepEqual(await findFiles('the file', [d]), []);
});
test('files from the phone stay in their folder, never replace one, and pieces may repeat', () => {
  assert.equal(safeName('..\\..\\a<b>.txt'), 'a b.txt'); assert.equal(safeName('con.txt'), 'con_.txt'); assert.equal(safeName('///'), 'file');
  const d = temp(), f = new PhoneFiles(() => path.join(d, 'in')), put = (at: number, data: string, last = false, id = 'phone-1') => f.take({ put: id, name: 'a.txt', size: 4, at, last, data: Buffer.from(data).toString('base64') }) as any;
  assert.deepEqual(put(0, 'ab'), { at: 2 }); assert.deepEqual(put(0, 'ab'), { at: 2 }); assert.equal(f.where('phone-1'), '');
  assert.deepEqual(put(2, 'cd', true), { at: 4, done: true, name: 'a.txt' }); assert.deepEqual(put(2, 'cd', true), { at: 4, done: true, name: 'a.txt' });
  assert.equal(fs.readFileSync(path.join(d, 'in', 'a.txt'), 'utf8'), 'abcd'); assert.equal(put(0, 'x', true, 'phone-2').name, 'a (2).txt'); assert.deepEqual(fs.readdirSync(path.join(d, 'in')).sort(), ['a (2).txt', 'a.txt']);
  assert.ok(put(5, 'x', false, 'phone-3').error); assert.ok((f.take({ put: '../x', at: 0 }) as any).error);
});
test('a file that changes on the way is refused, and no phone is said plainly', async () => {
  const d = temp(), file = path.join(d, 'a.txt'); fs.writeFileSync(file, 'hello'); const f = new PhoneFiles(() => d), o = f.offer(file);
  assert.equal(Buffer.from((f.give({ get: o.id, at: 0 }) as any).data, 'base64').toString(), 'hello'); fs.writeFileSync(file, 'changed!'); assert.match((f.give({ get: o.id, at: 0 }) as any).error, /changed/); assert.equal(f.list()[0].state, 'failed');
  assert.throws(() => f.offer(d), /folder/);
  const hub = new JarvisHub({ dataDir: d, secrets: { get: () => undefined, set() {}, delete() {} }, runAsk: async () => '' });
  const r = await hub.tool('phoneAction', { action: 'send_file', text: file }); assert.equal(r.ok, false); assert.match(r.error!, /No phone is connected/);
});
test('"this file" is the one copied or marked in File Explorer', { skip: process.platform !== 'win32' && 'needs Windows' }, async () => {
  const d = fs.realpathSync.native(temp()), copied = path.join(d, 'copied بل.txt'), marked = path.join(d, 'marked file.txt'); fs.writeFileSync(copied, '1'); fs.writeFileSync(marked, '2');
  execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', 'Set-Clipboard -LiteralPath $env:COPIED'], { env: { ...process.env, COPIED: copied } });
  assert.deepEqual(await selectedFiles(), [[copied]]);
  const ps = (c: string) => execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', c], { env: { ...process.env, DIR: d, MARKED: marked }, encoding: 'utf8' });
  ps('(New-Object -ComObject Shell.Application).Open($env:DIR)');
  let got: string[][] = [];
  for (let n = 0; n < 12 && got[0]?.[0] !== marked; n++) {
    await new Promise(r => setTimeout(r, 1000)); ps('foreach($w in @((New-Object -ComObject Shell.Application).Windows())){$i=$w.Document.Folder.ParseName((Split-Path $env:MARKED -Leaf));if($i){$w.Document.SelectItem($i,29)}}'); got = await selectedFiles();
  }
  const seen = got[0]?.[0] === marked ? '' : ps('$s=New-Object -ComObject Shell.Application;"windows: $($s.Windows().Count)";foreach($w in $s.Windows()){"$($w.FullName) $($w.LocationURL) $($w.Document.SelectedItems().Count)"};$h=0;try{$d=$s.Windows().FindWindowSW(0,0,8,[ref]$h,1);"desktop: $($d.Document.Folder.Title)"}catch{"desktop: $_"};Get-Process explorer|%{"explorer $($_.SessionId) $($_.Id)"};"me $((Get-Process -Id $PID).SessionId)"');
  assert.deepEqual(got, [[marked]], seen);
});
