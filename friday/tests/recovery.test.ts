import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveRecovery, reconnectDelay, SESSION_ENDING, MAX_RECONNECTS, type RecoveryState } from '../src/mobile/recovery';

const ok: RecoveryState = { fallbacks: 0, reconnects: 0, online: true, visible: true, resuming: false };
const drop = (code: number, when = 'during the call', reason = '') => `Gemini Live disconnected ${when} (code ${code}${reason ? ': ' + reason : ''}). Check your key, quota and Live model in Settings.`;

test('quota refusal switches to the next Live model, at most three times', () => {
  assert.equal(liveRecovery(drop(1011, 'while starting', 'Quota exceeded'), ok), 'switch_model');
  assert.equal(liveRecovery(drop(1011, 'during the call', 'RESOURCE_EXHAUSTED'), ok), 'switch_model');
  assert.equal(liveRecovery(drop(1011, 'while starting', 'Quota exceeded'), { ...ok, fallbacks: 3 }), 'none');
});

test('a model the key cannot use switches model while starting', () => {
  assert.equal(liveRecovery(drop(1008, 'while starting', 'models/x is not found for API version v1beta'), ok), 'switch_model');
  assert.equal(liveRecovery(drop(1008, 'while starting', 'API key not valid'), ok), 'none');
});

test('session ending and dropped calls reconnect, with a limit', () => {
  assert.equal(liveRecovery(SESSION_ENDING + ' Tap Talk to start a fresh call.', ok), 'reconnect');
  assert.equal(liveRecovery(drop(1006), ok), 'reconnect');
  assert.equal(liveRecovery(drop(1011, 'during the call', 'Internal error'), ok), 'reconnect');
  assert.equal(liveRecovery(drop(1006), { ...ok, reconnects: MAX_RECONNECTS - 1 }), 'reconnect');
  assert.equal(liveRecovery(drop(1006), { ...ok, reconnects: MAX_RECONNECTS }), 'none');
});

test('a sound format Google refuses during a call starts a clean connection', () => {
  assert.equal(liveRecovery(drop(1007, 'during the call', 'Sample rate changed from previously 16000 to 8000, which is not supported. After the first audio input the sample rate must'), ok), 'reconnect');
});

test('no reconnect when hidden, or the key is refused', () => {
  assert.equal(liveRecovery(drop(1006), { ...ok, visible: false }), 'none');
  assert.equal(liveRecovery(drop(1007, 'while starting', 'API key not valid'), ok), 'none');
  assert.equal(liveRecovery('No internet connection. Connect to the internet and try again.', ok), 'none');
});

test('a refused resume starts a fresh call', () => {
  assert.equal(liveRecovery(drop(1008, 'while starting', 'invalid session handle'), { ...ok, resuming: true }), 'reconnect');
  assert.equal(liveRecovery(drop(1007, 'while starting', 'Unknown name "sessionResumption"'), ok), 'reconnect');
});

test('a refused context compression setting starts the call again without it', () => {
  assert.equal(liveRecovery(drop(1007, 'while starting', 'Unknown name "contextWindowCompression"'), ok), 'reconnect');
  assert.equal(liveRecovery(drop(1007, 'while starting', 'Invalid slidingWindow'), ok), 'reconnect');
});

test('a call that loses the network waits for it instead of ending', () => {
  const offline = { ...ok, online: false };
  assert.equal(liveRecovery(drop(1006), offline), 'wait_online');
  assert.equal(liveRecovery(SESSION_ENDING + ' Tap Talk to start a fresh call.', offline), 'wait_online');
  assert.equal(liveRecovery('The Live audio connection failed during the call. Check your network and Gemini Live access.', offline), 'wait_online');
  assert.equal(liveRecovery('No internet connection. Connect to the internet and try again.', { ...offline, resuming: true }), 'wait_online');
  // Starting a call with no network is not a drop.
  assert.equal(liveRecovery('No internet connection. Connect to the internet and try again.', offline), 'none');
  assert.equal(liveRecovery(drop(1006), { ...offline, reconnects: MAX_RECONNECTS }), 'none');
});

test('a socket error or slow resume during a running call reconnects', () => {
  assert.equal(liveRecovery('The Live audio connection failed during the call. Check your network and Gemini Live access.', ok), 'reconnect');
  assert.equal(liveRecovery('The Live audio connection returned an unreadable message. Reconnect to continue.', ok), 'reconnect');
  assert.equal(liveRecovery('Live voice timed out while connecting. Your network may be slow; check your connection and Live model access.', { ...ok, resuming: true }), 'reconnect');
  // A first connection that fails or times out is not retried on its own.
  assert.equal(liveRecovery('The Live audio connection failed while starting. Check your network and Gemini Live access.', ok), 'none');
  assert.equal(liveRecovery('Live voice timed out while connecting. Your network may be slow; check your connection and Live model access.', ok), 'none');
});

test('reconnects back off', () => {
  assert.deepEqual([0, 1, 2, 3, 9].map(reconnectDelay), [400, 2000, 4000, 8000, 8000]);
});
