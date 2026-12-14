/**
 * FRIDAY's VRM avatar: a 3D anime character in the open VRM format (glTF + humanoid rig + face
 * expressions + spring-bone hair), rendered with three.js and @pixiv/three-vrm.
 *
 * It offers the same calls the mobile app already makes on the PMX CharacterSystem (setFrameInput,
 * playBehaviour, frameFullBody, ...), so the app can use either. The VRM path needs no licence-
 * restricted model: the bundled model is pixiv's sample, which its VRM licence lets anyone
 * redistribute and modify (see characters/vrm/LICENSE.md).
 *
 * Every frame:
 *   1. the current mood (from the app's emotion) eases the face and head tilt,
 *   2. gestures (wave, think, present, ...) blend over a relaxed rest pose,
 *   3. breathing, sway and per-activity body language are added on top,
 *   4. lip sync reads FRIDAY's real voice (an AnalyserNode) or a plain level,
 *   5. blinks, the gaze target and vrm.update() (expressions, spring bones) finish it.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { LipSync } from '../face/LipSync';
import {
  GESTURES, composePose, envelope, gestureFor, liveliness, moodFor, mouthFromLevel, visemesToVrm,
  type Activity, type FaceWeights, type GestureName,
} from './vrmPose';

export interface VrmFrameInput {
  activity: Activity;
  emotion: string;
  outputAnalyser: AnalyserNode | null;
  inputAnalyser: AnalyserNode | null;
  /** 0..1 voice level, used when there is no analyser (the floating companion). */
  level?: number;
}

export interface VrmAvatarOptions {
  canvas: HTMLCanvasElement;
  modelUrl: string;
  /** Keep the page see-through (floating companion) instead of drawing the dark backdrop. */
  transparent?: boolean;
  maxPixelRatio?: number;
  targetFps?: number;
  /** Draw the glowing floor ring and particles (the blueprint's holographic stage). */
  hud?: boolean;
  /** Start framed on her head and shoulders (floating companion) instead of the upper body. */
  bust?: boolean;
  onError?: (error: Error) => void;
}

type FaceKey = keyof FaceWeights;
const FACE_KEYS: FaceKey[] = ['happy', 'sad', 'surprised', 'relaxed', 'angry'];
const MOUTH = ['aa', 'ih', 'ou', 'ee', 'oh'] as const;

export class VrmAvatar {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
  /** The app calls stage.clearPan(); a VRM view has no pan, so it only resets the framing. */
  readonly stage = { clearPan: () => { this.framing = this.opts.bust ? 'bust' : 'portrait'; } };

  private vrm: VRM | null = null;
  private readonly lipSync = new LipSync({ attack: 0.42, release: 0.2, gain: 1.5, noiseFloor: 0.035, maxWeight: 0.92, visemeBlendRate: 0.3 });
  private readonly clock = new THREE.Clock(false);
  private readonly gazeTarget = new THREE.Object3D();
  private readonly hudGroup = new THREE.Group();
  private input: VrmFrameInput = { activity: 'idle', emotion: 'idle', outputAnalyser: null, inputAnalyser: null };
  private framing: 'portrait' | 'full' | 'bust';
  private running = false;
  private disposed = false;
  private raf = 0;
  private time = 0;
  private lastDraw = 0;
  private width = 1;
  private height = 1;
  private eyeTracking = true;
  private pointer: { x: number; y: number; at: number } | null = null;
  private readonly face: Record<FaceKey, number> = { happy: 0, sad: 0, surprised: 0, relaxed: 0, angry: 0 };
  private tilt = 0;
  private lookUp = 0;
  private gestures: { name: GestureName; start: number }[] = [];
  private lastEmotion = '';
  private readonly moodGestureAt: Partial<Record<GestureName, number>> = {};
  private nextBlink = 2;
  private blinkAt = -1;
  private heard = 0;
  private voice = 0;
  private nextIdleGesture = 14;
  private readonly inputData = new Uint8Array(128);
  private frames = 0;
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private camReady = false;

  constructor(private readonly opts: VrmAvatarOptions) {
    this.framing = opts.bust ? 'bust' : 'portrait';
    this.renderer = new THREE.WebGLRenderer({ canvas: opts.canvas, alpha: !!opts.transparent, antialias: true, powerPreference: 'low-power', premultipliedAlpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio ?? 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (opts.transparent) this.renderer.setClearColor(0x000000, 0);
    else this.scene.background = makeBackdrop();
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(0.6, 2.2, 2.4); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9a7bff, 1.1); rim.position.set(-1.6, 1.8, -1.8); this.scene.add(rim);
    const fill = new THREE.DirectionalLight(0x38b6ff, 0.45); fill.position.set(1.8, 0.8, -0.4); this.scene.add(fill);
    this.scene.add(this.gazeTarget);
    if (opts.hud !== false) { buildHud(this.hudGroup); this.scene.add(this.hudGroup); }
  }

  async load(): Promise<void> {
    const loader = new GLTFLoader();
    loader.register(parser => new VRMLoaderPlugin(parser));
    let gltf;
    try { gltf = await loader.loadAsync(this.opts.modelUrl); }
    catch (error) { throw new Error(`Failed to fetch model: ${String((error as Error)?.message || error)}`); }
    if (this.disposed) { VRMUtils.deepDispose(gltf.scene); return; }
    const vrm = gltf.userData.vrm as VRM | undefined;
    if (!vrm) throw new Error('This file is not a VRM model.');
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    vrm.scene.traverse(o => { o.frustumCulled = false; });
    if (vrm.lookAt) vrm.lookAt.target = this.gazeTarget;
    this.vrm = vrm;
    this.scene.add(vrm.scene);
    this.update(0);
    vrm.springBoneManager?.reset();
    this.render();
  }

  // ---- calls the app makes (same names as the PMX CharacterSystem) ----

  start(): void {
    if (this.running || this.disposed) return;
    this.running = true; this.clock.start();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const fps = this.opts.targetFps ?? 30;
      if (now - this.lastDraw < 1000 / fps - 2) return;
      this.lastDraw = now;
      this.update(Math.min(1 / 15, this.clock.getDelta()));
      this.render();
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void { this.running = false; cancelAnimationFrame(this.raf); this.clock.stop(); }

  dispose(): void {
    this.stop(); this.disposed = true;
    if (this.vrm) { this.scene.remove(this.vrm.scene); VRMUtils.deepDispose(this.vrm.scene); this.vrm = null; }
    this.hudGroup.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    (this.scene.background as THREE.Texture | null)?.dispose?.();
    this.renderer.dispose();
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width); this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height; this.camera.updateProjectionMatrix();
    this.camReady = false;
    if (!this.running && this.vrm) this.render();
  }

  setFrameInput(input: Partial<VrmFrameInput> & { activity?: string }): void {
    this.input = { ...this.input, ...input } as VrmFrameInput;
    const emotion = this.input.emotion;
    if (emotion !== this.lastEmotion) {
      this.lastEmotion = emotion;
      // A mood's gesture plays when the mood starts, at most once every 20 s so it never becomes a tic.
      const gesture = moodFor(emotion).gesture;
      if (gesture && this.time - (this.moodGestureAt[gesture] ?? -1e9) > 20) { this.moodGestureAt[gesture] = this.time; this.playBehaviour(gesture); }
    }
  }

  playBehaviour(name: string): boolean {
    const g = gestureFor(name);
    if (!g) return false;
    // Arm gestures replace each other; head-only ones (nod, wink) layer on top.
    const armless = (n: GestureName) => n === 'nod' || n === 'wink';
    this.gestures = this.gestures.filter(x => armless(x.name) !== armless(g) && x.name !== g);
    this.gestures.push({ name: g, start: this.time });
    return true;
  }

  stopBehaviour(): void { this.gestures = []; }
  setEyeTracking(on: boolean): void { this.eyeTracking = on; }
  setPointer(x: number, y: number): void { this.pointer = { x, y, at: this.time }; }
  frameFullBody(): void { this.framing = 'full'; }
  setCameraFocus(focus: unknown): void { if (focus == null) this.framing = this.opts.bust ? 'bust' : 'portrait'; }
  /** VRM has no seat props; sitting falls back to standing (the app only offers it as a button). */
  sit(_options?: unknown): boolean { return false; }
  stand(): void { /* already standing */ }

  get diagnostics(): Record<string, unknown> {
    return {
      kind: 'vrm', loaded: !!this.vrm, frames: this.frames, framing: this.framing,
      expressions: this.vrm?.expressionManager?.expressions.length ?? 0,
      springJoints: this.vrm?.springBoneManager?.joints.size ?? 0,
      gestures: this.gestures.map(g => g.name),
      renderer: { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles },
    };
  }

  /** Advance by `delta` seconds without the render loop (tests and still renders). */
  step(delta: number): void { this.update(delta); this.render(); }

  // ---- per frame ----

  private update(delta: number): void {
    const vrm = this.vrm; if (!vrm) return;
    this.time += delta; const t = this.time;
    const input = this.input;
    const activity: Activity = (['idle', 'thinking', 'talking', 'listening'] as const).includes(input.activity) ? input.activity : 'idle';
    const ease = (rate: number) => 1 - Math.exp(-delta * rate);

    // 1. mood: face and head tilt ease toward the emotion (listening/thinking add their own look).
    const mood = moodFor(activity === 'thinking' && (input.emotion === 'idle' || !input.emotion) ? 'thinking' : input.emotion);
    const listeningFace = activity === 'listening' ? moodFor('listening') : null;
    for (const k of FACE_KEYS) this.face[k] += ((listeningFace && mood.face[k] < listeningFace.face[k] ? listeningFace.face[k] : mood.face[k]) - this.face[k]) * ease(4);
    this.tilt += ((mood.tilt + (listeningFace?.tilt ?? 0) * 0.5) - this.tilt) * ease(3);
    this.lookUp += ((mood.lookUp || activity === 'thinking' ? 1 : 0) - this.lookUp) * ease(2.5);

    // Voice levels: FRIDAY's (for lip sync and talking beats) and the user's (for listening nods).
    const visemes = activity === 'talking' && input.outputAnalyser ? this.lipSync.update(input.outputAnalyser, delta) : this.lipSync.silence(delta);
    const levelMouth = !input.outputAnalyser && activity === 'talking' ? mouthFromLevel(input.level ?? 0, t) : null;
    const voiceNow = input.outputAnalyser ? visemes.openness : activity === 'talking' ? (input.level ?? 0) : 0;
    this.voice += (voiceNow - this.voice) * ease(8);
    let heardNow = 0;
    if (input.inputAnalyser && activity === 'listening') {
      const data = this.inputData.subarray(0, Math.min(this.inputData.length, input.inputAnalyser.frequencyBinCount));
      input.inputAnalyser.getByteFrequencyData(data); let sum = 0; for (const v of data) sum += v;
      heardNow = Math.min(1, (sum / (data.length * 255)) * 3);
    } else if (activity === 'listening') heardNow = input.level ?? 0;
    this.heard += (heardNow - this.heard) * ease(5);

    // Now and then while idle she does something small on her own.
    if (activity === 'idle' && t > this.nextIdleGesture && this.gestures.length === 0) {
      const pool: GestureName[] = this.face.happy > 0.3 ? ['wink', 'nod', 'shy'] : ['nod', 'wink', 'present'];
      this.playBehaviour(pool[Math.floor(Math.random() * pool.length)]);
      this.nextIdleGesture = t + 16 + Math.random() * 14;
    } else if (activity !== 'idle') this.nextIdleGesture = Math.max(this.nextIdleGesture, t + 10);

    // 2-3. body: gestures over the rest pose, then breathing and body language.
    this.gestures = this.gestures.filter(g => t - g.start < GESTURES[g.name].duration);
    const blends = this.gestures.map(g => ({ pose: GESTURES[g.name].pose(t - g.start), weight: envelope(t - g.start, GESTURES[g.name].duration) }));
    const tiltLayer = { head: [0, 0, this.tilt] as const, neck: [-0.04 * this.lookUp, 0, 0] as const };
    const pose = composePose(blends, [liveliness(t, activity, this.voice, this.heard), tiltLayer]);
    const humanoid = vrm.humanoid;
    for (const [bone, e] of Object.entries(pose)) {
      const node = humanoid.getNormalizedBoneNode(bone as Parameters<typeof humanoid.getNormalizedBoneNode>[0]);
      if (node) node.rotation.set(e[0], e[1], e[2]);
    }

    // 4-5. face: mood + gesture faces, mouth, blink.
    const em = vrm.expressionManager;
    if (em) {
      const extra: Partial<Record<string, number>> = {};
      for (const g of this.gestures) {
        const f = GESTURES[g.name].face; if (!f) continue;
        const w = envelope(t - g.start, GESTURES[g.name].duration, 0.15, 0.25);
        for (const [k, v] of Object.entries(f)) extra[k] = Math.max(extra[k] ?? 0, (v as number) * w);
      }
      const mouthOpen = visemes.openness + (levelMouth ? levelMouth.aa : 0);
      for (const k of FACE_KEYS) {
        // A big smile fights the mouth shapes; soften it while she is talking.
        const v = Math.max(this.face[k], extra[k] ?? 0) * (k === 'happy' ? 1 - 0.45 * Math.min(1, mouthOpen * 1.5) : 1);
        em.setValue(k, Math.min(1, v));
      }
      const mouth = levelMouth ?? visemesToVrm(visemes);
      for (const k of MOUTH) em.setValue(k, mouth[k]);
      // Blinks every few seconds (sometimes a double blink), skipped while the eyes smile shut.
      if (t > this.nextBlink) { this.blinkAt = t; this.nextBlink = t + 2.2 + Math.random() * 3.8 - (Math.random() < 0.15 ? 2 : 0); }
      const bt = t - this.blinkAt; const blink = this.blinkAt >= 0 && bt < 0.16 ? Math.sin(bt / 0.16 * Math.PI) : 0;
      const winkL = extra.blinkLeft ?? 0;
      em.setValue('blink', winkL > 0.05 ? 0 : blink * (1 - Math.min(1, this.face.happy)));
      em.setValue('blinkLeft', winkL);
    }

    // Gaze: the pointer if recent, otherwise the camera; glance up and aside while thinking.
    const head = humanoid.getNormalizedBoneNode('head');
    const headPos = head ? head.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.4, 0);
    const target = this.camera.position.clone();
    if (this.eyeTracking && this.pointer && t - this.pointer.at < 3) target.add(new THREE.Vector3(this.pointer.x * 0.6, this.pointer.y * 0.4, 0));
    target.lerp(headPos.clone().add(new THREE.Vector3(0.5, 0.45, 1)), this.lookUp * 0.7);
    this.gazeTarget.position.lerp(target, ease(6));

    vrm.update(delta);
    this.updateCamera(delta, headPos);
    if (this.hudGroup.children.length) animateHud(this.hudGroup, t, this.voice, this.heard);
  }

  private updateCamera(delta: number, headPos: THREE.Vector3): void {
    const vrm = this.vrm!;
    const hips = vrm.humanoid.getNormalizedBoneNode('hips')?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(0, 0.9, 0);
    const headY = headPos.y, top = headY + 0.16;
    const fovY = THREE.MathUtils.degToRad(this.camera.fov);
    let lookY: number, span: number;
    if (this.framing === 'full') { lookY = top / 2 - 0.1; span = top + 0.36; } // room below her feet for the app's buttons
    else if (this.framing === 'bust') { lookY = headY - 0.05; span = 0.68; }
    else { lookY = (top + hips.y) / 2 + 0.02; span = top - hips.y + 0.28; }
    // Fit the span vertically, or horizontally on very narrow views (arms out need room too).
    const needH = span / (2 * Math.tan(fovY / 2));
    const needW = (this.framing === 'full' ? 0.9 : this.framing === 'bust' ? span * 0.8 : 1.0) / (2 * Math.tan(fovY / 2) * this.camera.aspect);
    const dist = Math.max(needH, needW);
    const pos = new THREE.Vector3(0, lookY + 0.02, dist), look = new THREE.Vector3(0, lookY, 0);
    if (!this.camReady) { this.camPos.copy(pos); this.camLook.copy(look); this.camReady = true; }
    const k = 1 - Math.exp(-delta * 3);
    this.camPos.lerp(pos, k); this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook);
    this.hudGroup.visible = this.framing === 'full';
  }

  private render(): void { if (!this.vrm) return; this.renderer.render(this.scene, this.camera); this.frames++; }
}

/** Deep violet-to-navy gradient behind her, like the blueprint's HUD panels. */
function makeBackdrop(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d')!; const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0b0820'); grad.addColorStop(0.55, '#140f33'); grad.addColorStop(1, '#070611');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

/** Glowing rings on the floor under her feet (shown in full-body view). */
function buildHud(group: THREE.Group): void {
  const ring = (inner: number, outer: number, color: number, opacity: number) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 96), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.003; return m;
  };
  group.add(ring(0.34, 0.36, 0x8f6bff, 0.9), ring(0.44, 0.452, 0x38b6ff, 0.65), ring(0.55, 0.56, 0x8f6bff, 0.4));
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 64), new THREE.MeshBasicMaterial({ color: 0x5a3dff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.002; group.add(glow);
}

function animateHud(group: THREE.Group, t: number, voice: number, heard: number): void {
  const pulse = 1 + 0.04 * Math.sin(t * 2) + 0.12 * Math.max(voice, heard);
  group.children.forEach((child, i) => {
    child.rotation.z = (i % 2 ? -1 : 1) * t * (0.15 + i * 0.05);
    child.scale.setScalar(i === 3 ? pulse : 1 + (pulse - 1) * (0.5 + i * 0.25));
  });
}
