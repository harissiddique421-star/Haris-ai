/**
 * Pure pose and face maths for FRIDAY's VRM avatar (no WebGL, so it is unit tested in Node).
 *
 * VRM "normalized" humanoid bones all have an identity rest rotation in a T-pose, with the model
 * facing +Z and its left hand on +X. That makes poses portable between any VRM model: a pose is
 * just a small table of Euler angles (radians, order XYZ) per humanoid bone.
 *
 * Arm poses are written once for the right arm and mirrored for the left (mirroring across the
 * body's centre plane keeps X and flips Y and Z).
 */

export type Euler3 = readonly [number, number, number];
export type Pose = Partial<Record<string, Euler3>>;

/** The app's activities (same names the PMX character uses). */
export type Activity = 'idle' | 'thinking' | 'talking' | 'listening';

/** VRM preset expressions this avatar drives. */
export interface FaceWeights {
  happy: number;
  sad: number;
  surprised: number;
  relaxed: number;
  angry: number;
}

/** What one app emotion looks like: a face, a head tilt and an optional gesture to play once. */
export interface Mood {
  face: FaceWeights;
  /** Head roll in radians (positive tilts toward her left shoulder). */
  tilt: number;
  /** Eyes glance up and aside, as when recalling something. */
  lookUp: boolean;
  /** Gesture played once when the mood starts. */
  gesture?: GestureName;
}

const face = (f: Partial<FaceWeights>): FaceWeights => ({ happy: 0, sad: 0, surprised: 0, relaxed: 0, angry: 0, ...f });

/**
 * App emotions (from AVATAR_EMOTION in the mobile app) to a mood. Unknown names fall back to neutral,
 * so a new emotion never breaks the avatar.
 */
export const MOODS: Record<string, Mood> = {
  idle: { face: face({ relaxed: 0.12 }), tilt: 0, lookUp: false },
  neutral: { face: face({}), tilt: 0, lookUp: false },
  happy: { face: face({ happy: 0.75 }), tilt: 0.05, lookUp: false },
  excited: { face: face({ happy: 1, surprised: 0.15 }), tilt: 0.03, lookUp: false, gesture: 'cheer' },
  playful: { face: face({ happy: 0.6 }), tilt: 0.1, lookUp: false, gesture: 'wink' },
  proud: { face: face({ happy: 0.45, relaxed: 0.2 }), tilt: -0.03, lookUp: false, gesture: 'confident' },
  curious: { face: face({ surprised: 0.25, relaxed: 0.1 }), tilt: 0.13, lookUp: false },
  thinking: { face: face({ relaxed: 0.25 }), tilt: 0.1, lookUp: true, gesture: 'think' },
  surprised: { face: face({ surprised: 0.85 }), tilt: -0.02, lookUp: false },
  sad: { face: face({ sad: 0.7 }), tilt: 0.08, lookUp: false },
  embarrassed: { face: face({ happy: 0.35, sad: 0.25 }), tilt: 0.12, lookUp: false },
  confused: { face: face({ sad: 0.2, surprised: 0.25 }), tilt: 0.16, lookUp: true },
  listening: { face: face({ relaxed: 0.2 }), tilt: 0.07, lookUp: false },
  angry: { face: face({ angry: 0.6 }), tilt: 0, lookUp: false },
};

export function moodFor(emotion: string | undefined | null): Mood {
  return MOODS[String(emotion || 'idle')] ?? MOODS.neutral;
}

/** Smooth 0..1..0 envelope for a gesture of `duration` seconds at time `t` (quick in, hold, ease out). */
export function envelope(t: number, duration: number, fadeIn = 0.35, fadeOut = 0.45): number {
  if (t <= 0 || t >= duration) return 0;
  const a = Math.min(1, t / fadeIn), b = Math.min(1, (duration - t) / fadeOut);
  const k = Math.min(a, b);
  return k * k * (3 - 2 * k);
}

export const mirror = (e: Euler3): Euler3 => [e[0], -e[1], -e[2]];

/** Relaxed standing pose: arms down by her sides, elbows a little bent. */
/** Softly curled fingers, so her hands never look like flat paddles. */
const FINGERS: Pose = (() => {
  const out: Record<string, Euler3> = {};
  for (const f of ['Index', 'Middle', 'Ring', 'Little']) {
    const spread = f === 'Index' ? 0.35 : f === 'Middle' ? 0.42 : f === 'Ring' ? 0.5 : 0.56;
    out[`right${f}Proximal`] = [0, 0, spread];
    out[`right${f}Intermediate`] = [0, 0, spread + 0.1];
    out[`right${f}Distal`] = [0, 0, spread * 0.6];
  }
  out.rightThumbProximal = [0, 0.25, 0.1];
  out.rightThumbDistal = [0, 0.3, 0];
  return out;
})();

/** Relaxed standing pose: arms down by her sides, elbows a little bent. */
export const REST: Pose = (() => {
  const right: Record<string, Euler3> = {
    rightUpperArm: [0, 0.1, 1.38],
    rightLowerArm: [0, 0.25, 0],
    rightHand: [0, 0.05, -0.05],
    ...(FINGERS as Record<string, Euler3>),
  };
  const out: Record<string, Euler3> = { rightUpperLeg: [0, 0, 0.02], leftUpperLeg: [0, 0, -0.02] };
  for (const [bone, e] of Object.entries(right)) { out[bone] = e; out['left' + bone.slice(5)] = mirror(e); }
  return out;
})();

export type GestureName = 'wave' | 'explain' | 'present' | 'think' | 'confident' | 'nod' | 'cheer' | 'wink' | 'shy';

export interface Gesture {
  duration: number;
  /** Full-body target at time t (seconds since start); blended over REST by the envelope. */
  pose: (t: number) => Pose;
  /** Face added while it plays (wink closes one eye). */
  face?: Partial<FaceWeights> & { blinkLeft?: number };
  /** Gesture names the app may send for this (the PMX character's names map onto these). */
  aliases?: string[];
}

const both = (right: Pose): Pose => {
  const out: Record<string, Euler3> = {};
  for (const [bone, e] of Object.entries(right)) {
    if (!e) continue;
    out[bone] = e;
    if (bone.startsWith('right')) out['left' + bone.slice(5)] = mirror(e);
  }
  return out;
};

export const GESTURES: Record<GestureName, Gesture> = {
  // Greeting: right hand up beside her face, palm out, waving from the elbow.
  wave: {
    duration: 3.2, aliases: ['greet', 'greeting', 'hello', 'hi'],
    pose: t => ({
      rightUpperArm: [0, 0.5, 1.02],
      rightLowerArm: [0, 0.3, -2.35 + 0.3 * Math.sin(t * 9)],
      rightHand: [0, 0, -0.1],
      head: [0, 0, -0.06],
      spine: [0, 0, 0.04],
    }),
    face: { happy: 0.6 },
  },
  // Explaining: one forearm forward, palm up, moving with the words.
  explain: {
    duration: 3.6, aliases: ['explaining', 'handGesture', 'talk'],
    pose: t => ({
      rightUpperArm: [-0.3, 0.3, 1.25],
      rightLowerArm: [0, 1.5 + 0.15 * Math.sin(t * 3.2), 0],
      rightHand: [0, 0, 0.1 + 0.12 * Math.sin(t * 3.2 + 1)],
      spine: [0, -0.05, 0],
      head: [0, -0.05, 0.04],
    }),
  },
  // Presenting: arm sweeps open toward the screen beside her.
  present: {
    duration: 3.4, aliases: ['presenting', 'show'],
    pose: () => ({
      rightUpperArm: [-0.2, 0.6, 0.72],
      rightLowerArm: [0, 0.5, 0],
      rightHand: [0, 0, 0.15],
      spine: [0, -0.12, 0],
      head: [0, -0.18, 0.05],
    }),
    face: { happy: 0.4 },
  },
  // Thinking: hand to her chin, head tilted, eyes up.
  think: {
    duration: 4.2, aliases: ['thinking', 'hmm'],
    pose: t => ({
      rightUpperArm: [-0.5, 0.3, 1.3],
      rightLowerArm: [0, 2.35, 0],
      rightHand: [0, 0.1, 0.3],
      leftUpperArm: mirror([0, 0.75, 1.25]),
      leftLowerArm: mirror([0, 1.45, 0]),
      head: [-0.06 + 0.02 * Math.sin(t * 1.5), 0.05, 0.12],
      neck: [0, 0, 0.04],
    }),
  },
  // Confident: hands on hips, chin up.
  confident: {
    duration: 4, aliases: ['proud', 'handsOnHips'],
    pose: () => ({
      ...both({
        rightUpperArm: [0.4, 0, 0.95],
        rightLowerArm: [0, 1.8, 0],
        rightHand: [0, 0.2, 0.2],
      }),
      head: [-0.06, 0, 0],
      spine: [-0.03, 0, 0],
    }),
    face: { happy: 0.35 },
  },
  nod: {
    duration: 1.4, aliases: ['yes'],
    pose: t => ({ head: [0.16 * Math.sin(t * Math.PI * 2 / 0.7), 0, 0] }),
  },
  // Happy: both fists up near her chest with a little bounce.
  cheer: {
    duration: 2.6, aliases: ['happy', 'giggle', 'dance', 'excited'],
    pose: t => ({
      ...both({
        rightUpperArm: [0, 0.55, 1.15],
        rightLowerArm: [0, 2.0 + 0.12 * Math.sin(t * 10), 0],
        rightHand: [0, 0, 0.2],
      }),
      spine: [0, 0, 0.05 * Math.sin(t * 5)],
      head: [0, 0, -0.08 * Math.sin(t * 5)],
    }),
    face: { happy: 0.9 },
  },
  wink: {
    duration: 1.6, aliases: ['smile'],
    pose: () => ({ head: [0, 0, 0.1] }),
    face: { happy: 0.55, blinkLeft: 1 },
  },
  shy: {
    duration: 3, aliases: ['embarrassed', 'fixHair'],
    pose: () => ({
      rightUpperArm: [0, 0.9, 1.15],
      rightLowerArm: [0, 2.2, 0],
      head: [0.12, 0.1, 0.12],
    }),
    face: { happy: 0.35 },
  },
};

/** The gesture for a name the app sends (its own names, the blueprint's, or the PMX character's). */
export function gestureFor(name: string): GestureName | null {
  if (name in GESTURES) return name as GestureName;
  for (const [key, g] of Object.entries(GESTURES)) if (g.aliases?.includes(name)) return key as GestureName;
  return null;
}

/**
 * Small always-on motion layered on top: breathing, a slow sway, and per-activity body language
 * (leaning in while listening, little beats with the voice while talking).
 */
export function liveliness(time: number, activity: Activity, voice: number, heard: number): Pose {
  const breathe = Math.sin(time * Math.PI * 2 / 3.8);
  const sway = Math.sin(time * Math.PI * 2 / 7.3);
  const out: Record<string, Euler3> = {
    spine: [0.012 * breathe, 0.02 * sway, 0.012 * sway],
    chest: [0.018 * breathe, 0, 0],
    hips: [0, 0.015 * sway, 0.01 * sway],
    neck: [0, 0.03 * Math.sin(time * 0.37), 0],
    head: [0.015 * Math.sin(time * 0.61), 0.05 * Math.sin(time * 0.23), 0.015 * Math.sin(time * 0.41)],
    rightUpperArm: [0, 0, -0.03 * breathe],
    leftUpperArm: [0, 0, 0.03 * breathe],
  };
  if (activity === 'listening') {
    out.spine = [out.spine![0] + 0.05, out.spine![1], out.spine![2]];
    // A small nod while the user's voice is actually heard.
    out.head = [out.head![0] + 0.06 * heard * Math.max(0, Math.sin(time * 6)), out.head![1], out.head![2]];
  }
  if (activity === 'talking') {
    const beat = voice * Math.sin(time * 7.5);
    out.head = [out.head![0] + 0.05 * beat, out.head![1] + 0.04 * Math.sin(time * 1.9) * voice, out.head![2]];
    out.rightLowerArm = [0, 0.25 * voice * Math.max(0, Math.sin(time * 3.1)), 0];
    out.leftLowerArm = [0, -0.2 * voice * Math.max(0, Math.sin(time * 2.7 + 1)), 0];
  }
  if (activity === 'thinking') out.head = [out.head![0] - 0.05, out.head![1] + 0.06, out.head![2] + 0.08];
  return out;
}

/** Blend: REST, then each gesture over it by weight, then additive layers. Returns the final table. */
export function composePose(gestures: { pose: Pose; weight: number }[], additive: Pose[]): Record<string, [number, number, number]> {
  const out: Record<string, [number, number, number]> = {};
  for (const [bone, e] of Object.entries(REST)) if (e) out[bone] = [e[0], e[1], e[2]];
  for (const { pose, weight } of gestures) {
    if (weight <= 0) continue;
    for (const [bone, e] of Object.entries(pose)) {
      if (!e) continue;
      const base = out[bone] ?? [0, 0, 0];
      out[bone] = [base[0] + (e[0] - base[0]) * weight, base[1] + (e[1] - base[1]) * weight, base[2] + (e[2] - base[2]) * weight];
    }
  }
  for (const layer of additive) for (const [bone, e] of Object.entries(layer)) {
    if (!e) continue;
    const base = out[bone] ?? [0, 0, 0];
    out[bone] = [base[0] + e[0], base[1] + e[1], base[2] + e[2]];
  }
  return out;
}

/** Viseme weights from the shared LipSync estimator to VRM's five mouth shapes. */
export function visemesToVrm(v: { a: number; i: number; u: number; e: number; o: number; talk: number; openness: number }): Record<'aa' | 'ih' | 'ou' | 'ee' | 'oh', number> {
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  return {
    aa: clamp(v.a + v.talk * 0.35),
    ih: clamp(v.i),
    ou: clamp(v.u),
    ee: clamp(v.e),
    oh: clamp(v.o),
  };
}

/**
 * Mouth from a plain 0..1 voice level (the floating companion only gets a level, not audio):
 * open on loud parts, rounder on quieter ones, wobbling a little so it does not look like a flap.
 */
export function mouthFromLevel(level: number, time: number): Record<'aa' | 'ih' | 'ou' | 'ee' | 'oh', number> {
  const l = Math.max(0, Math.min(1, level));
  const w = 0.5 + 0.5 * Math.sin(time * 17.3), x = 0.5 + 0.5 * Math.sin(time * 11.1 + 2);
  return { aa: l * (0.55 + 0.45 * w), ih: l * 0.25 * x, ou: l * 0.3 * (1 - w), ee: l * 0.2 * (1 - x), oh: l * 0.35 * x * (1 - w) };
}

/**
 * The floating companion's "state|emotion|level" (from the phone) as avatar input. The states are
 * the Live call's: connecting, listening, speaking, thinking, muted, error.
 */
export function companionFrame(raw: string): { activity: Activity; emotion: string; level: number; outputAnalyser: null; inputAnalyser: null } {
  const [state = 'listening', emotion = '', levelText = '0'] = String(raw).split('|');
  const level = Math.max(0, Math.min(1, Number(levelText) || 0));
  const activity: Activity = state === 'speaking' ? 'talking' : state === 'listening' ? 'listening' : state === 'thinking' || state === 'connecting' ? 'thinking' : 'idle';
  const mood = state === 'error' ? 'sad' : state === 'muted' ? 'idle' : emotion || (state === 'thinking' ? 'thinking' : 'idle');
  return { activity, emotion: mood, level: state === 'muted' ? 0 : level, outputAnalyser: null, inputAnalyser: null };
}
