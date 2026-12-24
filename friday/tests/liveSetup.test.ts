import test from 'node:test';
import assert from 'node:assert/strict';

/** A stand-in for the browser: enough to open one Live connection and read what is sent to Google. */
const listeners = new Map<string, (e: any) => void>();
(globalThis as any).window = { addEventListener: (n: string, f: any) => listeners.set(n, f), removeEventListener: (n: string) => listeners.delete(n) };
class FakeSocket { static OPEN = 1; static last: FakeSocket; readyState = 1; sent: any[] = []; onopen: any; onmessage: any; onclose: any; onerror: any; constructor() { FakeSocket.last = this; } send(s: string) { this.sent.push(JSON.parse(s)); } close() { this.readyState = 3; } }
(globalThis as any).WebSocket = FakeSocket;

async function open(model: string, extra = {}) {
  const { MobileLiveTransport } = await import('../src/mobile/LiveTransport');
  let id = ''; const got: any[] = [];
  const t = new MobileLiveTransport({ startLive: i => { id = i; }, endLive() {} });
  t.onmessage = e => got.push(JSON.parse(String(e.data)));
  listeners.get('myraa:mobile-live')!({ detail: { type: 'live-token', id, token: 'auth_tokens/x', model, ...extra } });
  const s = FakeSocket.last; s.onopen();
  await s.onmessage({ data: '{"setupComplete":{}}' }); await new Promise(r => setTimeout(r, 5));
  return { t, s, got };
}
test('the turn ends after 0.5 s of quiet by default, and a saved choice is kept', async () => {
  const quiet = (s: FakeSocket) => s.sent[0].setup.realtimeInputConfig.automaticActivityDetection.silenceDurationMs;
  const a = await open('gemini-3.8-live'); assert.equal(quiet(a.s), 500); a.t.close();
  const b = await open('gemini-3.8-live', { endMs: 800 }); assert.equal(quiet(b.s), 800); b.t.close();
});
test('a phone action result is spoken at once on the models that know scheduling only', async () => {
  for (const [model, scheduling] of [['gemini-3.8-live', 'INTERRUPT'], ['gemini-live-1', 'INTERRUPT'], ['gemini-2.5-flash-native-audio-preview-12-2025', undefined]] as const) {
    const { t, s, got } = await open(model);
    await s.onmessage({ data: JSON.stringify({ toolCall: { functionCalls: [{ id: 'c1', name: 'mobile_action', args: { action: 'torch', on: true } }] } }) }); await new Promise(r => setTimeout(r, 5));
    const call = got.find(p => p.type === 'toolCall'); assert.ok(call);
    t.send(JSON.stringify({ type: 'toolResponse', id: call.callId, name: 'mobile_action', output: { status: 'done' } }));
    const r = s.sent.at(-1).toolResponse.functionResponses[0].response;
    assert.equal(r.status, 'done'); assert.equal(r.scheduling, scheduling); t.close();
  }
});
