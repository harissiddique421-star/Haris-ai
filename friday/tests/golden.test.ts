import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readOrder, siteTab, voiceTab } from '../src/golden/commands';
import { thisWeek, todayPlan } from '../src/golden/useHub';

const tab = (t: string) => { const o = readOrder(t); assert.equal(o?.do, 'tab', `${t}: ${JSON.stringify(o)}`); return (o as any).tab; };

test('dashboards, phone and saving', () => {
  for (const [q, want] of Object.entries({
    'home': { do: 'show', view: -1 }, 'What is left today?': { do: 'show', view: 0 }, 'open my plan': { do: 'show', view: 0 }, 'my goals': { do: 'show', view: 3 }, 'sleep': { do: 'sleep' }, 'so jao': { do: 'sleep' },
    'Where is my phone?': { do: 'phone', kind: 'ring', text: '', on: true }, 'mera phone kahan hai': { do: 'phone', kind: 'ring', text: '', on: true },
    'Call Ali': { do: 'phone', kind: 'call', text: 'Ali', on: true }, 'Ali ko call karo': { do: 'phone', kind: 'call', text: 'Ali', on: true },
    'turn off the torch': { do: 'phone', kind: 'torch', text: '', on: false }, 'torch on': { do: 'phone', kind: 'torch', text: '', on: true },
    'open WhatsApp on my phone': { do: 'phone', kind: 'open_app', text: 'WhatsApp', on: true }, 'remember that the bill is due': { do: 'save', kind: 'note', text: 'the bill is due', time: '' },
    'add buy milk at 5 pm to my plan': { do: 'save', kind: 'plan', text: 'buy milk', time: '17:00' }, 'add gym to my plan at 7:30': { do: 'save', kind: 'plan', text: 'gym', time: '07:30' },
  })) assert.deepEqual(readOrder(q), want, q);
  assert.equal(readOrder('   '), null);
});

test('work opens the right kind of tab', () => {
  assert.equal(tab('Open YouTube').url, 'https://www.youtube.com/');
  assert.equal(tab('youtube kholo').url, 'https://www.youtube.com/');
  assert.match(tab('play calm music').url, /youtube\.com\/results\?search_query=calm%20music/);
  assert.match(tab('search for cheap laptops').url, /google\.com\/search\?q=cheap%20laptops/);
  assert.equal(tab('open daraz.pk').url, 'https://daraz.pk');
  assert.deepEqual(tab('Set a 10 minute timer'), { kind: 'timer', title: 'Timer', minutes: 10 });
  assert.equal(tab('timer 30 seconds').minutes, 0.5);
  assert.deepEqual(tab('show the gold chart'), { kind: 'chart', title: 'Gold chart', market: 'gold' });
  assert.equal(tab('bitcoin').market, 'bitcoin');
  // Programs, files and questions are for FRIDAY, who decides between answering and doing it on the PC.
  for (const q of ['Write a letter to Ali', 'open Notepad', 'Open my Downloads folder', 'why is the sky blue?', 'call me Ali']) assert.equal(tab(q).kind, 'chat', q);
});

test('only web addresses become pages', () => {
  for (const q of ['javascript:alert(1)', 'file:///c:/windows', 'readme', 'my documents']) assert.equal(siteTab(q), null, q);
  assert.equal(voiceTab({ kind: 'website', text: 'youtube' })?.title, 'YouTube');
  assert.match((voiceTab({ kind: 'website', text: 'javascript:alert(1)' }) as any).url, /^https:\/\/www\.google\.com\/search/);
  assert.equal(voiceTab({ kind: 'nothing', text: 'x' }), null);
});

test('the week starts on Monday, and a missed task stays for a week', () => {
  const now = new Date(2027, 0, 3, 12); // a Sunday
  assert.deepEqual([thisWeek(now)[0], thisWeek(now)[6]], ['2026-12-28', '2027-01-03']);
  const i = (day: string, done = false) => ({ id: day + done, kind: 'plan' as const, text: 'x', day, time: '', done, days: [], at: 1, gone: false });
  assert.deepEqual(todayPlan([i('2027-01-03', true), i('2027-01-01'), i('2027-01-02', true), i('2026-12-20'), i('2027-01-04')], now).map(x => x.day), ['2027-01-03', '2027-01-01']);
});

test('web tabs cannot reach FRIDAY or get more rights', () => {
  const { guardWebview, isThisComputer, PARTITION } = createRequire(import.meta.url)('../electron/friday-tabs.cjs');
  for (const u of ['http://127.0.0.1:47130/api/tasks', 'http://localhost:3000', 'http://[::1]:3000/', 'http://2130706433/', 'http://0.0.0.0', 'ws://a.localhost', 'nonsense']) assert.equal(isThisComputer(u), true, u);
  assert.equal(isThisComputer('https://www.youtube.com/'), false);
  const prefs: any = { preload: '/x.js', nodeIntegration: true, sandbox: false };
  assert.equal(guardWebview(prefs, { partition: PARTITION, src: 'https://x.com' }), true);
  assert.deepEqual([prefs.preload, prefs.nodeIntegration, prefs.sandbox, prefs.contextIsolation], [undefined, false, true, true]);
  for (const bad of [{ partition: '', src: 'https://x.com' }, { partition: PARTITION, src: 'file:///etc/passwd' }, { partition: PARTITION, src: 'http://127.0.0.1:47130' }]) assert.equal(guardWebview({}, bad), false);
});

test('Echo opens by its name, and a request to learn goes to Echo and not to a mission', () => {
  for (const q of ['echo', 'open echo', 'show my skills', 'echo kholo']) assert.deepEqual(readOrder(q), { do: 'echo', text: '' }, q);
  const o: any = readOrder('learn to work out the profit from cost and sale price'); assert.equal(o.do, 'echo'); assert.match(o.text, /profit from cost/);
  assert.equal(readOrder('start a mission: build a website for my bakery')?.do, 'mission'); assert.notEqual(readOrder('open youtube')?.do, 'echo');
});
