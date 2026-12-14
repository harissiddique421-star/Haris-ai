import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {
  GESTURES, MOODS, REST, companionFrame, composePose, envelope, gestureFor, liveliness, mirror, moodFor, mouthFromLevel, visemesToVrm,
} from '../src/character/vrm/vrmPose';
import { AVATAR_EMOTION } from '../src/mobile/emotion';

test('every emotion the app sends has a mood (none falls back silently)', () => {
  for (const name of new Set(Object.values(AVATAR_EMOTION))) assert.ok(MOODS[name], `missing mood for ${name}`);
  assert.equal(moodFor('no-such-emotion'), MOODS.neutral);
  assert.equal(moodFor(undefined), MOODS.idle);
});

test('the blueprint expressions are all covered', () => {
  for (const name of ['idle', 'listening', 'happy', 'thinking', 'surprised', 'sad']) assert.ok(MOODS[name]);
  assert.equal(GESTURES.wink.face?.blinkLeft, 1);
  assert.ok(MOODS.happy.face.happy > 0.5 && MOODS.sad.face.sad > 0.5 && MOODS.surprised.face.surprised > 0.5);
});

test('gesture names from the app, the blueprint and the PMX character all resolve', () => {
  for (const [name, want] of [['wave', 'wave'], ['greeting', 'wave'], ['dance', 'cheer'], ['handGesture', 'explain'], ['presenting', 'present'], ['thinking', 'think'], ['proud', 'confident'], ['nod', 'nod'], ['wink', 'wink']] as const) {
    assert.equal(gestureFor(name), want, name);
  }
  assert.equal(gestureFor('backflip'), null);
});

test('envelope eases in and out and is zero outside the gesture', () => {
  assert.equal(envelope(-1, 3), 0); assert.equal(envelope(3, 3), 0); assert.equal(envelope(1.5, 3), 1);
  assert.ok(envelope(0.1, 3) > 0 && envelope(0.1, 3) < 1);
  for (let t = 0; t < 3; t += 0.05) assert.ok(envelope(t, 3) >= 0 && envelope(t, 3) <= 1);
});

test('rest pose is symmetric and arms hang down', () => {
  assert.deepEqual(REST.leftUpperArm, mirror(REST.rightUpperArm!));
  assert.ok(REST.rightUpperArm![2] > 1.2, 'right arm rotated down toward her side');
  assert.ok(REST.leftUpperArm![2] < -1.2, 'left arm mirrored');
});

test('composing blends gestures over rest by weight and adds layers', () => {
  const none = composePose([], []);
  assert.deepEqual(none.rightUpperArm, [...REST.rightUpperArm!]);
  const pose = GESTURES.wave.pose(0.5);
  const full = composePose([{ pose, weight: 1 }], []);
  assert.deepEqual(full.rightUpperArm, [...pose.rightUpperArm!]);
  const half = composePose([{ pose, weight: 0.5 }], []);
  assert.ok(Math.abs(half.rightUpperArm![2] - (REST.rightUpperArm![2] + pose.rightUpperArm![2]) / 2) < 1e-9);
  const added = composePose([], [{ head: [0.1, 0, 0] }]);
  assert.equal(added.head![0], 0.1);
});

test('every gesture produces finite angles for its whole duration', () => {
  for (const [name, g] of Object.entries(GESTURES)) for (let t = 0; t <= g.duration; t += 0.1) {
    for (const e of Object.values(g.pose(t))) assert.ok(e!.every(Number.isFinite), name);
  }
  for (const activity of ['idle', 'listening', 'talking', 'thinking'] as const) {
    for (const e of Object.values(liveliness(12.3, activity, 0.8, 0.6))) assert.ok(e!.every(Number.isFinite));
  }
});

test('mouth shapes stay in 0..1 and close in silence', () => {
  const silent = visemesToVrm({ a: 0, i: 0, u: 0, e: 0, o: 0, talk: 0, openness: 0 });
  assert.ok(Object.values(silent).every(v => v === 0));
  const loud = visemesToVrm({ a: 1, i: 1, u: 1, e: 1, o: 1, talk: 1, openness: 1 });
  assert.ok(Object.values(loud).every(v => v >= 0 && v <= 1));
  for (let t = 0; t < 2; t += 0.07) {
    assert.ok(Object.values(mouthFromLevel(0, t)).every(v => v === 0));
    assert.ok(Object.values(mouthFromLevel(1, t)).every(v => v >= 0 && v <= 1));
  }
});

test('the floating companion maps the call state to activity and mood', () => {
  assert.deepEqual(companionFrame('speaking|happy|0.5'), { activity: 'talking', emotion: 'happy', level: 0.5, outputAnalyser: null, inputAnalyser: null });
  assert.equal(companionFrame('listening||0.2').activity, 'listening');
  assert.equal(companionFrame('thinking||0').emotion, 'thinking');
  assert.equal(companionFrame('connecting||0').activity, 'thinking');
  assert.equal(companionFrame('muted||0.9').level, 0);
  assert.equal(companionFrame('error||0').emotion, 'sad');
  assert.equal(companionFrame('speaking|surprised|9').level, 1);
  assert.equal(companionFrame('garbage').activity, 'idle');
});

test('the bundled VRM is a redistributable VRM 1.0 model with the expressions the avatar drives', () => {
  const bytes = fs.readFileSync(new URL('../characters/vrm/friday.vrm', import.meta.url));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
  const vrm = gltf.extensions.VRMC_vrm;
  assert.equal(vrm.meta.allowRedistribution, true);
  assert.equal(vrm.meta.modification, 'allowModificationRedistribution');
  const presets = Object.keys(vrm.expressions.preset);
  for (const name of ['happy', 'sad', 'surprised', 'relaxed', 'blink', 'blinkLeft', 'aa', 'ih', 'ou', 'ee', 'oh']) assert.ok(presets.includes(name), name);
  for (const bone of ['hips', 'spine', 'chest', 'neck', 'head', 'rightUpperArm', 'rightLowerArm', 'rightHand', 'leftUpperArm']) assert.ok(vrm.humanoid.humanBones[bone], bone);
  assert.ok(bytes.length < 8 * 1024 * 1024, 'kept small for the APK');
});
