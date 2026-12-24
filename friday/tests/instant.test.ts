import test from 'node:test';
import assert from 'node:assert/strict';
import { InstantCommands, instantCommand, romanise } from '../src/mobile/instant';
import { parseMobileAction } from '../src/mobile/actions';
import { isYes, isNo } from '../src/mobile/confirmYes';

test('simple commands are understood from the transcript, in Roman, Urdu and Hindi script', () => {
  assert.deepEqual(instantCommand('Torch on karo.'), { action: 'torch', on: true });
  assert.deepEqual(instantCommand('torch jala do'), { action: 'torch', on: true });
  assert.deepEqual(instantCommand('torch band kar do'), { action: 'torch', on: false });
  assert.deepEqual(instantCommand('ٹارچ آن کرو'), { action: 'torch', on: true });
  assert.deepEqual(instantCommand('टॉर्च बंद करो।'), { action: 'torch', on: false });
  assert.deepEqual(instantCommand('volume kam karo'), { action: 'volume', direction: 'down' });
  assert.deepEqual(instantCommand('awaz barha do'), { action: 'volume', direction: 'up' });
  assert.deepEqual(instantCommand('آواز کم کرو'), { action: 'volume', direction: 'down' });
  assert.deepEqual(instantCommand('Friday, next song'), { action: 'media', command: 'next' });
  assert.deepEqual(instantCommand('YouTube kholo'), { action: 'open_app', app: 'YouTube' });
  assert.deepEqual(instantCommand('یوٹیوب کھولو'), { action: 'open_app', app: 'youtube' });
  assert.deepEqual(instantCommand('home jao'), { action: 'phone_control', control: 'home' });
});

test('anything unclear, risky or part of a longer request is left to the conversation', () => {
  for (const t of ['', 'ruko', 'stop', 'band karo', 'torch on karo aur Ali ko message karo', 'open YouTube and play Talha Anjum', 'Ali ko call karo', 'Ali ko WhatsApp message bhejo: hi', 'bye', 'emergency', 'reject the call', 'volume', 'torch ka bill kitna tha', 'kya tum torch on kar sakti ho agar light chali jaye', 'lock screen', 'screenshot lo'])
    assert.equal(instantCommand(t), null, t);
});

test('the phone and Gemini never both run the same spoken command', () => {
  const c = new InstantCommands(); const now = 1000;
  c.userStarted();
  assert.deepEqual(c.take('volume kam karo', now), { action: 'volume', direction: 'down' });
  assert.equal(c.take('volume kam karo', now + 50), null, 'once per sentence');
  const run = Promise.resolve({ status: 'done' }); c.ran({ action: 'volume', direction: 'down' }, run, now);
  assert.equal(c.already({ action: 'volume', direction: 'down', stream: 'media' }, now + 900), run, 'Gemini gets the phone result');
  assert.equal(c.already({ action: 'volume', direction: 'down' }, now + 1000), null, 'a second request in one answer is a new one');
});
test('a different request, a later sentence or an old result is run normally', () => {
  const c = new InstantCommands(); const run = Promise.resolve({ status: 'opened' });
  c.userStarted(); c.take('youtube kholo', 0); c.ran({ action: 'open_app', app: 'youtube' }, run, 0);
  assert.equal(c.already({ action: 'open_app', app: 'WhatsApp' }, 100), null);
  assert.equal(c.already({ action: 'open_app', app: 'YouTube' }, 9000), null, 'too old');
  c.take('youtube kholo', 0); c.ran({ action: 'open_app', app: 'youtube' }, run, 10_000); c.userStarted();
  assert.equal(c.already({ action: 'open_app', app: 'YouTube' }, 10_500), null, 'the user has spoken again');
});
test('when Gemini was first, the phone stays out of it', () => {
  const c = new InstantCommands(); c.userStarted(); c.modelActed();
  assert.equal(c.take('torch on karo', 0), null);
  c.userStarted(); assert.ok(c.take('torch on karo', 0));
});

test('yes and no in Urdu or Hindi script count like Roman ones', () => {
  assert.equal(isYes(romanise('ہاں')), true); assert.equal(isYes(romanise('جی بھیج دو')), true); assert.equal(isYes(romanise('हाँ भेज दो')), true);
  assert.equal(isNo(romanise('نہیں')), true); assert.equal(isYes(romanise('ہاں علی کو')), false);
});

test('WhatsApp voice commands typed or saved in a routine', () => {
  assert.deepEqual(parseMobileAction('Ali ko voice message bhejo: main 10 minute mein aa raha hoon'), { action: 'whatsapp_voice', recipient: 'Ali', message: 'main 10 minute mein aa raha hoon' });
  assert.deepEqual(parseMobileAction('Ali ko WhatsApp par voice note bhej do: kal milte hain'), { action: 'whatsapp_voice', recipient: 'Ali', message: 'kal milte hain' });
  assert.deepEqual(parseMobileAction('Ali ka voice note suno'), { action: 'voice_note', command: 'listen', recipient: 'Ali' });
  assert.deepEqual(parseMobileAction('Ali ki voice sunao'), { action: 'voice_note', command: 'play', recipient: 'Ali' });
  assert.deepEqual(parseMobileAction('voice note suno'), { action: 'voice_note', command: 'listen' });
  assert.deepEqual(parseMobileAction('Ali ki voice mein kya hai'), { action: 'voice_note', command: 'listen', recipient: 'Ali' });
});
