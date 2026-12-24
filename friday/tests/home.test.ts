import test from 'node:test';
import assert from 'node:assert/strict';
import { ago, activityText, modeLook, weatherLook, zoneCity, COMMANDS } from '../src/mobile/home/hud';
import { landPoints } from '../src/mobile/home/orb';
import { parseMobileAction } from '../src/mobile/actions';

test('recent activity shows how long ago, and the day for older entries', () => {
  const now = new Date(2026, 11, 24, 16, 5);
  assert.equal(ago({ day: '24 Dec', time: '16:05' }, now), 'now');
  assert.equal(ago({ day: '24 Dec', time: '16:02' }, now), '3 min ago');
  assert.equal(ago({ day: '24 Dec', time: '13:30' }, now), '2 h ago');
  assert.equal(ago({ day: '23 Dec', time: '16:02' }, now), '23 Dec');
  assert.equal(ago({}, now), '');
});
test('an action that did not finish is never shown as done', () => {
  assert.equal(activityText('WhatsApp', 'whatsapp_message', 'sent'), 'WhatsApp sent');
  assert.equal(activityText('WhatsApp', 'whatsapp_message', 'needs_confirmation'), 'WhatsApp: waiting for yes');
  assert.equal(activityText('Torch', 'torch', 'permission_denied'), 'Torch: permission denied');
});
test('AI mode follows the autonomy setting', () => {
  assert.equal(modeLook({ level: 'maximum' })[0], 'Maximum');
  assert.equal(modeLook({ level: 'maximum', paused: true })[0], 'Paused');
  assert.equal(modeLook(undefined)[0], 'Balanced');
});
test('weather codes and the starting city', () => {
  assert.equal(weatherLook(0).kind, 'clear'); assert.equal(weatherLook(2).text, 'Partly Cloudy');
  assert.equal(weatherLook(63).kind, 'rain'); assert.equal(weatherLook(75).kind, 'snow'); assert.equal(weatherLook(82).kind, 'rain'); assert.equal(weatherLook(95).kind, 'storm');
  assert.equal(zoneCity('Asia/Karachi'), 'Karachi'); assert.equal(zoneCity('America/New_York'), 'New York'); assert.equal(zoneCity('UTC'), 'Karachi');
});
test('globe land points lie on the unit sphere', () => {
  const p = landPoints(); assert.ok(p.length / 3 > 400);
  for (let i = 0; i < p.length; i += 3) assert.ok(Math.abs(Math.hypot(p[i], p[i + 1], p[i + 2]) - 1) < 1e-5);
});
test('example commands that act on the phone are understood when typed', () => {
  const research = new Set(COMMANDS.find(g => g.title === 'RESEARCH')!.items);
  for (const g of COMMANDS) for (const text of g.items) if (!research.has(text)) assert.ok(parseMobileAction(text), text);
});
