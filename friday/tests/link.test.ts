import test from 'node:test';
import assert from 'node:assert/strict';
import { HalfRate, HeldTurn, hintWeak, isSilence } from '../src/mobile/link';
import { PlaybackLead } from '../src/lib/audio';

const pcm = (f: (i: number) => number, n = 1024, from = 0) => { const b = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(f(i + from)), i * 2); return b.toString('base64'); };
const tone = (hz: number) => (i: number) => 10000 * Math.sin(2 * Math.PI * hz * i / 16000);
const voice = pcm(tone(300)), quiet = pcm(() => 0);

const listeners = new Map<string, (e: any) => void>();
(globalThis as any).window = { addEventListener: (n: string, f: any) => listeners.set(n, f), removeEventListener: (n: string) => listeners.delete(n) };
/** A connection whose upload moves only as fast as the test says: bytesPerMs, or frozen at 0. */
class Wire {
  static OPEN = 1; static last: Wire; readyState = 1; sent: any[] = []; sizes: number[] = []; bufferedAmount = 0; rate = Infinity;
  onopen: any; onmessage: any; onclose: any; onerror: any; constructor() { Wire.last = this; }
  send(s: string) { this.sent.push(JSON.parse(s)); this.sizes.push(s.length); if (this.rate !== Infinity) this.bufferedAmount += s.length; }
  pass(ms: number) { this.bufferedAmount = Math.max(0, this.bufferedAmount - ms * this.rate); }
  close() { this.readyState = 3; }
}
(globalThis as any).WebSocket = Wire;
const mod = await import('../src/mobile/LiveTransport');
async function settle() { for (let i = 0; i < 6; i++) await Promise.resolve(); }
async function open() {
  let id = ''; const got: any[] = [];
  const t = new mod.MobileLiveTransport({ startLive: i => { id = i; }, endLive() {} });
  t.onmessage = e => got.push(JSON.parse(String(e.data)));
  listeners.get('myraa:mobile-live')!({ detail: { type: 'live-token', id, token: 'auth_tokens/x', model: 'gemini-4-live' } });
  const s = Wire.last; s.onopen(); s.onmessage({ data: '{"setupComplete":{}}' }); await settle();
  s.sent.shift(); s.sizes.shift();
  const mic = (c: string) => t.send(JSON.stringify({ audio: c }));
  const google = async (m: any) => { s.onmessage({ data: JSON.stringify(m) }); await settle(); };
  return { t, s, got, mic, google, audio: () => s.sent.filter(m => m.realtimeInput?.audio), ends: () => s.sent.filter(m => m.realtimeInput?.audioStreamEnd).length };
}
const clock = (t: any) => t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 });
/** In steps, because one big mock tick shows every callback the end time. */
function pass(t: any, ms: number) { for (let i = 0; i < ms; i += 500) t.mock.timers.tick(500); }
const fresh = () => mod.heldTurn.clear();

test('silence between turns is not sent, and the next word starts the stream again', async t => {
  clock(t); fresh(); const c = await open();
  for (let i = 0; i < 300; i++) { c.mic(quiet); t.mock.timers.tick(64); }
  assert.ok(c.audio().length < 16, `${c.audio().length} silent pieces sent in 19 s`); assert.equal(c.ends(), 1);
  const before = c.audio().length; c.mic(voice); assert.equal(c.audio().length, before + 1); c.t.close();
});
test('a quiet call says something to Google well before its 120 s limit, also while muted', async t => {
  clock(t); fresh(); const c = await open(); mod.liveMic.muted = true; mod.liveMic.ended = false;
  let last = Date.now(), worst = 0, n = c.s.sent.length;
  for (let i = 0; i < 3000; i++) { c.mic(voice); t.mock.timers.tick(100); if (c.s.sent.length > n) { worst = Math.max(worst, Date.now() - last); last = Date.now(); n = c.s.sent.length; } }
  assert.ok(worst > 0 && worst < 60_000, String(worst));
  assert.ok(c.audio().every(m => isSilence(m.realtimeInput.audio.data)), 'no microphone sound leaves while muted');
  mod.liveMic.muted = false; c.t.close();
});
test('a turn Google never heard is said again on the next connection', async t => {
  clock(t); fresh(); const a = await open();
  for (let i = 0; i < 20; i++) a.mic(voice);
  a.t.send('{"type":"audioEnd"}');
  pass(t, 11_000); await settle();
  assert.match(a.got.at(-1).error, /^The Live audio connection failed during the call/);
  const b = await open();
  assert.equal(b.audio().length, 20 - 0); assert.equal(b.ends(), 1);
  await b.google({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: voice } }] } } });
  b.t.close(); const d = await open(); assert.equal(d.audio().length, 0, 'an answered turn is not repeated'); d.t.close();
});
test('room noise Google ignores does not cause one reconnect after another', async t => {
  clock(t); fresh(); pass(t, 400_000); let fails = 0;
  for (let k = 0; k < 6; k++) {
    const c = await open(); for (let i = 0; i < 20; i++) c.mic(voice); c.t.send('{"type":"audioEnd"}'); pass(t, 15_000); await settle();
    if (c.got.some(p => p.type === 'error')) fails++; else await c.google({ serverContent: { modelTurn: { parts: [] } } });
    c.t.close();
  }
  assert.equal(fails, 1);
});
test('a slow upload: pictures wait, the rate stays, the next new call goes at 8 kHz, and a frozen line is replaced', async t => {
  clock(t); fresh(); pass(t, 3_600_000); const c = await open(); c.s.rate = 20; // 160 kbit/s
  for (let i = 0; i < 40; i++) { c.mic(voice); t.mock.timers.tick(64); c.s.pass(64); }
  assert.ok(c.audio().every(m => /16000/.test(m.realtimeInput.audio.mimeType)), 'starts at 16 kHz');
  c.t.send('{"type":"audioEnd"}');
  c.t.send(JSON.stringify({ type: 'video', video: 'x'.repeat(100_000) })); assert.ok(!c.s.sent.some(m => m.realtimeInput?.video));
  await c.google({ serverContent: { outputTranscription: { text: 'ok' } } });
  c.mic(voice); for (let i = 0; i < 20; i++) c.mic(quiet); pass(t, 45_000); c.mic(voice);
  c.s.rate = 0; c.s.bufferedAmount = 50_000; pass(t, 9000); await settle();
  assert.match(c.got.at(-1).error, /failed during the call/);
  mod.liveResume.handle = 'h'; mod.liveResume.resuming = true;
  const r = await open(); r.mic(voice); assert.ok(r.audio().length > 1 && r.audio().every(m => /16000/.test(m.realtimeInput.audio.mimeType)), 'a resumed conversation keeps its rate'); r.t.close();
  mod.liveResume.handle = ''; mod.liveResume.resuming = false; fresh();
  const d = await open(); d.mic(voice); for (let i = 0; i < 20; i++) d.mic(quiet); pass(t, 200_000); d.mic(voice);
  assert.ok(d.audio().length > 20 && d.audio()[0].realtimeInput.audio.data.length <= voice.length / 2 + 4);
  // Google closes the call with 1007 when the rate changes, whatever the link does in between.
  for (const [call, rate] of [[c, 16000], [d, 8000]] as const) assert.deepEqual([...new Set(call.audio().map(m => m.realtimeInput.audio.mimeType))], ['audio/pcm;rate=' + rate]);
  d.t.close(); fresh();
});
test('half rate keeps the voice and removes what would fold back', () => {
  const run = (hz: number) => { const h = new HalfRate(); let out = Buffer.alloc(0); for (let k = 0; k < 8; k++) out = Buffer.concat([out, Buffer.from(h.process(pcm(tone(hz), 1023, k * 1023)), 'base64')]);
    let e = 0, n = 0; for (let i = 200; i < out.length / 2; i++, n++) e += out.readInt16LE(i * 2) ** 2; return { n: out.length / 2, rms: Math.sqrt(e / n) }; };
  assert.equal(run(500).n, 4092); assert.ok(Math.abs(run(500).rms - 7071) < 200); assert.ok(run(6000).rms < 100);
});
test('the weak network hint and the kept turn', () => {
  assert.ok(hintWeak({ effectiveType: '2g' }) && hintWeak({ effectiveType: '3g', downlink: 0.4 }) && hintWeak({ rtt: 900 }));
  assert.ok(!hintWeak(undefined) && !hintWeak({ effectiveType: '4g', downlink: 5, rtt: 100 }) && !hintWeak({ downlink: 0, rtt: 0 }));
  let now = 0; const h = new HeldTurn(() => now); for (let i = 0; i < 400; i++) h.add(voice); h.end(); assert.equal(h.waiting, false, 'over 20 s is not repeated');
  h.clear(); h.add(voice); h.end(); h.add(voice); assert.equal(h.take().length, 2); h.add(voice); now = 100_000; assert.equal(h.waiting, false);
});
test('her voice starts at once, waits longer after gaps, and comes back', () => {
  const p = new PlaybackLead(); assert.equal(p.start(), 0.15); const a = p.start(), b = p.start(); assert.ok(a >= 0.35 && b > a); for (let i = 0; i < 9; i++) p.start(); assert.equal(p.start(), 1.2);
  p.end(); for (let i = 0; i < 6; i++) { p.start(); p.end(); } assert.equal(p.start(), 0.15);
});
