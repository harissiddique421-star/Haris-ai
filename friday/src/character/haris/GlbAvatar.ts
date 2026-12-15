/**
 * Haris AI as a 3D model made from the owner's own artwork (one rigged .glb per outfit, see
 * characters/haris/README.md). The model has a simple body rig: root, hips, spine, chest, neck and head.
 *
 * It offers the same calls the mobile app makes on the VRM avatar (setFrameInput, playBehaviour,
 * frameFullBody, ...), so the app can use either. Every frame it adds, over the pose of the artwork:
 * breathing, a slow sway, head motion with the mood, little beats while she talks, nods while she
 * listens, the app's gestures as body and head motion, and a glance toward the user's finger.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { envelope, gestureFor, moodFor, type Activity, type GestureName } from '../vrm/vrmPose';
import { animateHud, buildHud, makeBackdrop } from '../stage3d';

export interface GlbFrameInput {
  activity: Activity;
  emotion: string;
  outputAnalyser: AnalyserNode | null;
  inputAnalyser: AnalyserNode | null;
  level?: number;
}

export interface GlbAvatarOptions {
  canvas: HTMLCanvasElement;
  modelUrl: string;
  transparent?: boolean;
  maxPixelRatio?: number;
  targetFps?: number;
  hud?: boolean;
  bust?: boolean;
}

const BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head'] as const;
type BoneName = typeof BONES[number];
type Euler3 = [number, number, number];

/** How long each app gesture lasts (seconds), played as body and head motion. */
const DURATION: Record<GestureName, number> = { wave: 2.6, explain: 2.4, present: 2.4, think: 3, confident: 2.4, nod: 1.4, cheer: 1.8, wink: 1.6, shy: 2.6 };

/** Body and head motion of one gesture at time t (seconds since it started). */
function gesturePose(name: GestureName, t: number): Partial<Record<BoneName, Euler3>> & { lift?: number } {
  switch (name) {
    case 'wave': return { chest: [0, 0, 0.05 * Math.sin(t * 5)], head: [0, 0, 0.1], lift: 0.012 * Math.abs(Math.sin(t * 5)) };
    case 'cheer': return { spine: [-0.04, 0, 0], head: [-0.06, 0, 0.05], lift: 0.03 * Math.abs(Math.sin(t * 7)) };
    case 'nod': return { head: [0.16 * Math.max(0, Math.sin(t * 9)), 0, 0], neck: [0.05 * Math.max(0, Math.sin(t * 9)), 0, 0] };
    case 'shy': return { head: [0.1, -0.12, 0.16], chest: [0.04, 0, 0.04] };
    case 'wink': return { head: [0, 0, 0.14], chest: [0, 0, 0.03] };
    case 'think': return { head: [-0.08, 0.12, 0.12], neck: [-0.03, 0, 0] };
    case 'confident': return { spine: [-0.04, 0, 0], chest: [-0.04, 0, 0], head: [-0.05, 0, -0.04] };
    case 'present': case 'explain': return { chest: [0, 0.08 * Math.sin(t * 2), 0], head: [0, 0.1 * Math.sin(t * 2), 0.04] };
  }
}

export class GlbAvatar {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
  readonly stage = { clearPan: () => { this.framing = this.opts.bust ? 'bust' : 'portrait'; } };

  private model: THREE.Object3D | null = null;
  private readonly bones: Partial<Record<BoneName, { node: THREE.Object3D; rest: THREE.Quaternion }>> = {};
  private headY = 1.45;
  private top = 1.6;
  private readonly clock = new THREE.Clock(false);
  private readonly hudGroup = new THREE.Group();
  private input: GlbFrameInput = { activity: 'idle', emotion: 'idle', outputAnalyser: null, inputAnalyser: null };
  private framing: 'portrait' | 'full' | 'bust';
  private running = false;
  private disposed = false;
  private raf = 0;
  private time = 0;
  private lastDraw = 0;
  private frames = 0;
  private tilt = 0;
  private lookUp = 0;
  private voice = 0;
  private heard = 0;
  private gestures: { name: GestureName; start: number }[] = [];
  private lastEmotion = '';
  private nextIdleGesture = 12;
  private eyeTracking = true;
  private pointer: { x: number; y: number; at: number } | null = null;
  private turn = 0;
  /** Her own inner life while nothing else is going on: a mood of her own, where she looks, a stretch now and then. */
  private selfMood = 'idle';
  private selfMoodUntil = 0;
  private nextSelfMood = 6;
  private glance = 0;
  private glanceTarget = 0;
  private glanceUp = 0;
  private glanceUpTarget = 0;
  private nextGlance = 3;
  private stretchAt = -100;
  private nextStretch = 40;
  private readonly audioData = new Uint8Array(128);
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private camReady = false;
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();

  constructor(private readonly opts: GlbAvatarOptions) {
    this.framing = opts.bust ? 'bust' : 'portrait';
    this.renderer = new THREE.WebGLRenderer({ canvas: opts.canvas, alpha: !!opts.transparent, antialias: true, powerPreference: 'low-power', premultipliedAlpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio ?? 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    if (opts.transparent) this.renderer.setClearColor(0x000000, 0);
    else this.scene.background = makeBackdrop();
    // The model's texture already holds the artwork's shading, so the light is soft and even, with a violet rim.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6a5a9a, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(0.5, 2, 3); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9a7bff, 1.4); rim.position.set(-1.6, 1.8, -1.8); this.scene.add(rim);
    if (opts.hud !== false) { buildHud(this.hudGroup); this.scene.add(this.hudGroup); }
  }

  async load(): Promise<void> {
    let gltf;
    try { gltf = await new GLTFLoader().loadAsync(this.opts.modelUrl); }
    catch (error) { throw new Error(`Failed to fetch model: ${String((error as Error)?.message || error)}`); }
    if (this.disposed) { disposeTree(gltf.scene); return; }
    const model = gltf.scene;
    model.traverse(o => {
      o.frustumCulled = false;
      const name = o.name.toLowerCase() as BoneName;
      if ((o as THREE.Bone).isBone && BONES.includes(name)) this.bones[name] = { node: o, rest: o.quaternion.clone() };
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
        const std = m as THREE.MeshStandardMaterial;
        if ('roughness' in std) { std.roughness = Math.max(std.roughness, 0.75); std.metalness = 0; }
      }
    });
    const box = new THREE.Box3().setFromObject(model);
    this.top = box.max.y; this.headY = box.max.y - 0.16;
    this.model = model;
    this.scene.add(model);
    this.update(0);
    this.render();
  }

  start(): void {
    if (this.running || this.disposed) return;
    this.running = true; this.clock.start();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      if (now - this.lastDraw < 1000 / (this.opts.targetFps ?? 30) - 2) return;
      this.lastDraw = now;
      this.update(Math.min(1 / 15, this.clock.getDelta()));
      this.render();
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void { this.running = false; cancelAnimationFrame(this.raf); this.clock.stop(); }

  dispose(): void {
    this.stop(); this.disposed = true;
    if (this.model) { this.scene.remove(this.model); disposeTree(this.model); this.model = null; }
    disposeTree(this.hudGroup);
    (this.scene.background as THREE.Texture | null)?.dispose?.();
    this.renderer.dispose();
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, width), h = Math.max(1, height);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.camReady = false;
    if (!this.running && this.model) this.render();
  }

  setFrameInput(input: Partial<GlbFrameInput> & { activity?: string }): void {
    this.input = { ...this.input, ...input } as GlbFrameInput;
    if (this.input.emotion !== this.lastEmotion) {
      this.lastEmotion = this.input.emotion;
      const gesture = moodFor(this.input.emotion).gesture;
      if (gesture) this.playBehaviour(gesture);
    }
  }

  playBehaviour(name: string): boolean {
    const g = gestureFor(name);
    if (!g) return false;
    this.gestures = this.gestures.filter(x => x.name !== g).slice(-1);
    this.gestures.push({ name: g, start: this.time });
    return true;
  }

  stopBehaviour(): void { this.gestures = []; }
  setEyeTracking(on: boolean): void { this.eyeTracking = on; }
  setPointer(x: number, y: number): void { this.pointer = { x, y, at: this.time }; }
  frameFullBody(): void { this.framing = 'full'; }
  setCameraFocus(focus: unknown): void { if (focus == null) this.framing = this.opts.bust ? 'bust' : 'portrait'; }
  sit(_options?: unknown): boolean { return false; }
  stand(): void { /* she stands in her artwork pose */ }

  get diagnostics(): Record<string, unknown> {
    return { kind: 'glb', loaded: !!this.model, selfMood: this.selfMood, frames: this.frames, framing: this.framing, bones: Object.keys(this.bones), gestures: this.gestures.map(g => g.name) };
  }

  /** Advance by `delta` seconds without the render loop (tests and still renders). */
  step(delta: number): void { this.update(delta); this.render(); }

  private level(analyser: AnalyserNode | null, fallback: number): number {
    if (!analyser) return fallback;
    const data = this.audioData.subarray(0, Math.min(this.audioData.length, analyser.frequencyBinCount));
    analyser.getByteFrequencyData(data); let sum = 0; for (const v of data) sum += v;
    return Math.min(1, (sum / (data.length * 255)) * 3);
  }

  private update(delta: number): void {
    if (!this.model) return;
    this.time += delta; const t = this.time;
    const input = this.input;
    const activity: Activity = (['idle', 'thinking', 'talking', 'listening'] as const).includes(input.activity) ? input.activity : 'idle';
    const ease = (rate: number) => 1 - Math.exp(-delta * rate);
    // Her own life: when the app gives no mood and she is idle, she picks small moods of her own,
    // looks around now and then, and sometimes stretches.
    const quiet = activity === 'idle' && (!input.emotion || input.emotion === 'idle' || input.emotion === 'neutral');
    if (quiet && t > this.nextSelfMood) {
      const pool = ['happy', 'curious', 'playful', 'embarrassed', 'thinking', 'idle', 'idle', 'proud'];
      this.selfMood = pool[Math.floor(Math.random() * pool.length)];
      this.selfMoodUntil = t + 4 + Math.random() * 5;
      this.nextSelfMood = this.selfMoodUntil + 5 + Math.random() * 9;
      const g = moodFor(this.selfMood).gesture; if (g && this.gestures.length === 0) this.playBehaviour(g);
    }
    if (!quiet || t > this.selfMoodUntil) this.selfMood = 'idle';
    if (t > this.nextGlance) {
      const r = Math.random();
      this.glanceTarget = quiet ? (r < 0.35 ? 0 : (Math.random() * 2 - 1) * 0.45) : (Math.random() * 2 - 1) * 0.12;
      this.glanceUpTarget = quiet && Math.random() < 0.3 ? (Math.random() * 2 - 1) * 0.12 : 0;
      this.nextGlance = t + 2.5 + Math.random() * 4;
    }
    this.glance += (this.glanceTarget - this.glance) * ease(2.2);
    this.glanceUp += (this.glanceUpTarget - this.glanceUp) * ease(2.2);
    if (quiet && t > this.nextStretch && this.gestures.length === 0) { this.stretchAt = t; this.nextStretch = t + 45 + Math.random() * 40; }
    const emotion = quiet ? this.selfMood : input.emotion;
    const mood = moodFor(activity === 'thinking' && (!emotion || emotion === 'idle') ? 'thinking' : emotion);
    this.tilt += (mood.tilt - this.tilt) * ease(3);
    this.lookUp += ((mood.lookUp || activity === 'thinking' ? 1 : 0) - this.lookUp) * ease(2.5);
    this.voice += ((activity === 'talking' ? this.level(input.outputAnalyser, input.level ?? 0) : 0) - this.voice) * ease(8);
    this.heard += ((activity === 'listening' ? this.level(input.inputAnalyser, input.level ?? 0) : 0) - this.heard) * ease(5);

    if (activity === 'idle' && t > this.nextIdleGesture && this.gestures.length === 0) {
      const pool: GestureName[] = ['nod', 'shy', 'wink', 'present'];
      this.playBehaviour(pool[Math.floor(Math.random() * pool.length)]);
      this.nextIdleGesture = t + 14 + Math.random() * 12;
    } else if (activity !== 'idle') this.nextIdleGesture = Math.max(this.nextIdleGesture, t + 10);

    // Always-on life: breathing, a slow sway from the feet, small head drift.
    const breathe = Math.sin(t * Math.PI * 2 / 3.8), sway = Math.sin(t * Math.PI * 2 / 7.3);
    const pose: Record<BoneName, Euler3> = {
      root: [0, 0.035 * Math.sin(t * 0.21), 0.016 * sway],
      hips: [0, 0.025 * sway, -0.014 * sway],
      spine: [0.012 * breathe, 0.015 * sway, 0.008 * sway],
      chest: [0.02 * breathe, 0, 0],
      neck: [0, 0.03 * Math.sin(t * 0.37), 0],
      head: [0.02 * Math.sin(t * 0.61) - 0.07 * this.lookUp, 0.05 * Math.sin(t * 0.23) + 0.1 * this.lookUp, this.tilt + 0.015 * Math.sin(t * 0.41)],
    };
    if (activity === 'talking') {
      pose.head[0] += 0.05 * this.voice * Math.sin(t * 7.5);
      pose.head[1] += 0.05 * this.voice * Math.sin(t * 1.9);
      pose.chest[1] += 0.03 * this.voice * Math.sin(t * 2.3);
    }
    if (activity === 'listening') { pose.spine[0] += 0.04; pose.head[0] += 0.07 * this.heard * Math.max(0, Math.sin(t * 6)); }
    // Looking around on her own, and a slow stretch (lean back, head up) now and then.
    pose.head[1] += this.glance * 0.65; pose.neck[1] += this.glance * 0.35; pose.chest[1] += this.glance * 0.12;
    pose.head[0] += this.glanceUp;
    const st = envelope(t - this.stretchAt, 3.2, 0.9, 1.1);
    if (st > 0) { pose.spine[0] -= 0.08 * st; pose.chest[0] -= 0.06 * st; pose.head[0] -= 0.12 * st; pose.root[2] += 0.02 * st; }
    // She turns her head toward the user's finger for a moment.
    const want = this.eyeTracking && this.pointer && t - this.pointer.at < 3 ? this.pointer.x * 0.35 : 0;
    this.turn += (want - this.turn) * ease(4);
    pose.head[1] += this.turn * 0.7; pose.neck[1] += this.turn * 0.3;

    let lift = 0;
    this.gestures = this.gestures.filter(g => t - g.start < DURATION[g.name]);
    for (const g of this.gestures) {
      const w = envelope(t - g.start, DURATION[g.name]);
      const p = gesturePose(g.name, t - g.start);
      for (const b of BONES) { const e = p[b]; if (e) for (let i = 0; i < 3; i++) pose[b][i] += e[i] * w; }
      lift += (p.lift ?? 0) * w;
    }

    for (const b of BONES) {
      const bone = this.bones[b]; if (!bone) continue;
      const [x, y, z] = pose[b];
      // Bones point along +Y: x nods, y turns, z tilts.
      this.q.setFromEuler(this.e.set(x, y, z, 'XYZ'));
      bone.node.quaternion.copy(bone.rest).multiply(this.q);
    }
    this.model.position.y = lift + 0.006 * (1 + breathe) * 0.5;

    this.updateCamera(delta);
    if (this.hudGroup.children.length) animateHud(this.hudGroup, t, this.voice, this.heard);
  }

  private updateCamera(delta: number): void {
    const top = this.top, headY = this.headY, hipsY = top * 0.5;
    const fovY = THREE.MathUtils.degToRad(this.camera.fov);
    let lookY: number, span: number;
    if (this.framing === 'full') { lookY = top / 2 - 0.1; span = top + 0.36; }
    else if (this.framing === 'bust') { lookY = headY - 0.12; span = 0.82; }
    else { lookY = (top + hipsY) / 2 + 0.02; span = top - hipsY + 0.3; }
    const needH = span / (2 * Math.tan(fovY / 2));
    const needW = (this.framing === 'full' ? 0.95 : this.framing === 'bust' ? span * 0.8 : 1.0) / (2 * Math.tan(fovY / 2) * this.camera.aspect);
    const dist = Math.max(needH, needW);
    const pos = new THREE.Vector3(0, lookY + 0.02, dist), look = new THREE.Vector3(0, lookY, 0);
    if (!this.camReady) { this.camPos.copy(pos); this.camLook.copy(look); this.camReady = true; }
    const k = 1 - Math.exp(-delta * 3);
    this.camPos.lerp(pos, k); this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook);
    this.hudGroup.visible = this.framing === 'full';
  }

  private render(): void { if (!this.model) return; this.renderer.render(this.scene, this.camera); this.frames++; }
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse(o => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose?.();
    for (const mat of ([] as (THREE.Material | undefined)[]).concat(m.material)) {
      if (!mat) continue;
      for (const v of Object.values(mat)) if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
      mat.dispose();
    }
  });
}
