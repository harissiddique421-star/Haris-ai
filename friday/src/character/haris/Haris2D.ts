/**
 * Haris AI in 2D: the owner's own artwork of her (one cut-out picture per outfit), brought to life
 * without any 3D. She breathes, sways and floats a little, bobs with her voice while she talks, leans
 * in and nods while she listens, acts out the app's gestures (wave, nod, shy, cheer, ...), and does
 * small things on her own when nothing is happening. She blinks, winks, and moves her lips while she
 * talks (drawn over her face in each picture). A soft violet aura glows behind her.
 *
 * It offers the same calls the app makes on the 3D avatars (setFrameInput, playBehaviour,
 * frameFullBody, ...), so the app can use any of them. It is plain DOM and CSS transforms, so it
 * runs on every phone and costs almost nothing.
 */
import casual from './art/casual.png';
import elegant from './art/elegant.png';
import combat from './art/combat.png';
import school from './art/school.png';
import traditional from './art/traditional.png';
import relaxed from './art/relaxed.png';
import { envelope, gestureFor, moodFor, type Activity, type GestureName } from '../vrm/vrmPose';
import { HarisRig, RIGS } from './HarisRig';
import type { OutfitId } from '../../../shared/character/outfits';

export const OUTFIT_ART: Record<OutfitId, string> = { casual, elegant, combat, school, traditional, relaxed };

/**
 * Where her eyes and mouth are in each picture (in the picture's own pixels), so she can blink and
 * move her lips while she talks. Each eye: centre x, centre y, width, height, and the skin colour of
 * her eyelid. Mouth: centre x, centre y, width. In the casual picture she is already winking, so only
 * the open eye blinks.
 */
interface Face { eyes: [number, number, number, number, string][]; mouth: [number, number, number] }
export const FACES: Record<OutfitId, Face> = {
  casual: { eyes: [[126.3, 62.5, 10, 8, '#efb5c5']], mouth: [142, 76, 9] },
  elegant: { eyes: [[212, 64, 11, 9, '#f3bfc9'], [236, 60, 11, 9, '#eebfc9']], mouth: [225, 78, 8] },
  combat: { eyes: [[209.7, 64.2, 12, 10, '#eeb3bd'], [235.5, 59.2, 12, 9, '#f0c8cc']], mouth: [226, 78.7, 8] },
  school: { eyes: [[118.7, 58.3, 12, 10, '#ecb5bf'], [144.5, 47.5, 12, 10, '#ecafb8']], mouth: [137, 70.8, 8] },
  relaxed: { eyes: [[171.3, 80.8, 13, 9, '#ecb1c0'], [201.3, 67.5, 13, 8, '#f1afbd']], mouth: [192.8, 93.8, 11] },
  traditional: { eyes: [[154.7, 60, 12, 10, '#efb6bf'], [180.5, 55.8, 12, 10, '#eebec5']], mouth: [169.3, 74.2, 8] },
};
const SVG = 'http://www.w3.org/2000/svg';
const DRAW_FACE = false;

export interface Haris2DFrameInput {
  activity: Activity;
  emotion: string;
  outputAnalyser: AnalyserNode | null;
  inputAnalyser: AnalyserNode | null;
  level?: number;
}

export interface Haris2DOptions {
  /** The element she is drawn in (it is positioned; she fills it). */
  host: HTMLElement;
  outfit: OutfitId;
  /** Head and shoulders only (floating companion). */
  bust?: boolean;
  /** Glowing floor ring under her feet. */
  hud?: boolean;
  targetFps?: number;
}

/** One gesture as 2D motion: hop (px, up), tilt (deg), lean (px sideways), squash (scale change). */
interface Motion { hop?: number; tilt?: number; lean?: number; squash?: number }
const DURATION: Record<GestureName, number> = { wave: 2.4, explain: 2.2, present: 2.2, think: 3, confident: 2.2, nod: 1.3, cheer: 1.6, wink: 1.6, shy: 2.6 };
function gestureMotion(name: GestureName, t: number): Motion {
  switch (name) {
    case 'wave': return { tilt: 2.2 * Math.sin(t * 6), hop: 4 * Math.abs(Math.sin(t * 6)) };
    case 'cheer': return { hop: 16 * Math.abs(Math.sin(t * 7)), squash: 0.02 * Math.sin(t * 14) };
    case 'nod': return { hop: -5 * Math.max(0, Math.sin(t * 9)), squash: -0.012 * Math.max(0, Math.sin(t * 9)) };
    case 'shy': return { tilt: 3.5, lean: -6, squash: -0.015 };
    case 'wink': return { tilt: -3, hop: 3 };
    case 'think': return { tilt: 2.8, lean: 5 };
    case 'confident': return { hop: 5, squash: 0.012 };
    case 'present': case 'explain': return { tilt: 1.6 * Math.sin(t * 2.2), lean: 6 * Math.sin(t * 2.2) };
  }
}

export class Haris2D {
  readonly stage = { clearPan: () => { this.framing = this.opts.bust ? 'bust' : 'portrait'; this.layout(); } };
  private readonly root = document.createElement('div');
  private readonly aura = document.createElement('div');
  private readonly ring = document.createElement('div');
  private readonly figure = document.createElement('div');
  private readonly art = document.createElement('div');
  private readonly img = document.createElement('img');
  private readonly face = document.createElementNS(SVG, 'svg');
  private readonly faceG = document.createElementNS(SVG, 'g');
  private readonly rig = new HarisRig();
  private rigged = false;
  private lids: SVGGElement[] = [];
  private mouth: { g: SVGGElement; lips: SVGEllipseElement; tongue: SVGEllipseElement; x: number; y: number; w: number } | null = null;
  private outfit: OutfitId;
  private blinkAt = 2;
  private blinkTwice = false;
  private open = 0;
  private input: Haris2DFrameInput = { activity: 'idle', emotion: 'idle', outputAnalyser: null, inputAnalyser: null };
  private framing: 'portrait' | 'full' | 'bust';
  private running = false;
  private raf = 0;
  private last = 0;
  private lastDraw = 0;
  private time = 0;
  private frames = 0;
  private voice = 0;
  private heard = 0;
  private tilt = 0;
  private lean = 0;
  private gestures: { name: GestureName; start: number }[] = [];
  private lastEmotion = '';
  private selfMood = 'idle';
  private selfMoodUntil = 0;
  private nextSelfMood = 5;
  private nextIdleGesture = 9;
  private pointer: { x: number; at: number } | null = null;
  private eyeTracking = true;
  private readonly audio = new Uint8Array(128);

  constructor(private readonly opts: Haris2DOptions) {
    this.framing = opts.bust ? 'bust' : 'portrait';
    this.outfit = opts.outfit;
    this.root.className = 'haris2d';
    this.aura.className = 'haris2d-aura';
    this.ring.className = 'haris2d-ring';
    this.figure.className = 'haris2d-figure';
    this.img.alt = 'Haris AI'; this.img.draggable = false; this.img.decoding = 'async';
    this.art.className = 'haris2d-art';
    this.face.setAttribute('class', 'haris2d-face');
    this.face.setAttribute('aria-hidden', 'true');
    this.face.append(this.faceG);
    this.art.append(this.img);
    if (this.rig.ok) this.art.append(this.rig.canvas);
    this.art.append(this.face);
    this.figure.append(this.art);
    this.root.append(this.aura, this.ring, this.figure);
    this.ring.hidden = opts.hud === false;
  }

  /** Shows her (resolves once the picture is ready). */
  async load(): Promise<void> {
    this.img.src = OUTFIT_ART[this.opts.outfit] ?? OUTFIT_ART.casual;
    this.opts.host.append(this.root);
    await this.img.decode().catch(() => new Promise<void>((done, fail) => { this.img.onload = () => done(); this.img.onerror = () => fail(new Error('Failed to fetch model: picture')); }));
    this.centerOnHead();
    this.buildFace();
    this.layout();
    this.update(0);
  }

  /** Lines her head up with the middle of the box (the pictures are not all centred on her). */
  private centerOnHead(): void {
    try {
      const w = 64, h = Math.max(1, Math.round(64 * this.img.naturalHeight / Math.max(1, this.img.naturalWidth)));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true }); if (!g) return;
      g.drawImage(this.img, 0, 0, w, h);
      // Her head: the opaque pixels in the band just below the top of the picture.
      const y0 = Math.round(h * 0.04), y1 = Math.round(h * 0.13);
      const data = g.getImageData(0, y0, w, Math.max(1, y1 - y0)).data;
      let sum = 0, n = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 128) { sum += ((i - 3) / 4) % w; n++; }
      if (n > 10) this.root.style.setProperty('--head-x', `${((sum / n + 0.5) / w * 100).toFixed(1)}%`);
    } catch { /* keep the picture centred */ }
  }

  /** Draws her eyelids and lips over the picture, lined up with this outfit's face. */
  private buildFace(): void {
    const face = FACES[this.outfit] ?? FACES.casual;
    const w = this.img.naturalWidth || 300, h = this.img.naturalHeight || 600;
    this.face.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.faceG.replaceChildren();
    this.rigged = this.rig.ok && this.rig.setPicture(this.img, RIGS[this.outfit] ?? null);
    this.root.dataset.rigged = this.rigged ? '1' : '';
    if (this.rigged) requestAnimationFrame(() => this.rig.fit());
    // Drawn-on eyelids and lips looked out of place on a phone screen, so they are off for now.
    this.lids = []; this.mouth = null;
    if (!DRAW_FACE) return;
    const make = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: Element) => {
      const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); parent.append(n); return n;
    };
    this.lids = face.eyes.map(([x, y, ew, eh, skin]) => {
      const g = make('g', { opacity: 0 }, this.faceG);
      make('ellipse', { cx: x, cy: y - 0.3, rx: ew / 2 + 1.2, ry: eh / 2 + 1.2, fill: skin }, g);
      // Her closed eye: a dark lash line curving down, a little lower than the middle of the eye.
      make('path', { d: `M${x - ew / 2 - 1.2} ${y + eh * 0.05} Q${x} ${y + eh * 0.5} ${x + ew / 2 + 1.2} ${y}`, fill: 'none', stroke: '#2b1426', 'stroke-width': 1.4, 'stroke-linecap': 'round' }, g);
      return g;
    });
    const [mx, my, mw] = face.mouth;
    const g = make('g', { opacity: 0 }, this.faceG);
    const lips = make('ellipse', { cx: mx, cy: my, rx: mw / 2, ry: 0.5, fill: '#6a2138' }, g);
    const tongue = make('ellipse', { cx: mx, cy: my, rx: mw / 4, ry: 0.3, fill: '#e27d90' }, g);
    this.mouth = { g, lips, tongue, x: mx, y: my, w: mw };
  }

  /** Change her clothes in place, with a quick fade. */
  setOutfit(outfit: OutfitId): void {
    this.figure.style.opacity = '0';
    setTimeout(() => {
      this.outfit = outfit;
      this.img.src = OUTFIT_ART[outfit] ?? OUTFIT_ART.casual;
      void this.img.decode().catch(() => {}).then(() => { this.centerOnHead(); this.buildFace(); this.figure.style.opacity = '1'; this.playBehaviour('cheer'); });
    }, 220);
  }

  start(): void {
    if (this.running) return;
    this.running = true; this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      if (now - this.lastDraw < 1000 / (this.opts.targetFps ?? 30) - 2) return;
      this.lastDraw = now;
      const delta = Math.min(1 / 15, (now - this.last) / 1000); this.last = now;
      this.update(delta);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void { this.running = false; cancelAnimationFrame(this.raf); }
  dispose(): void { this.stop(); this.rig.dispose(); this.root.remove(); }
  resize(_width: number, _height: number): void { this.layout(); if (this.rigged) this.rig.fit(); }

  setFrameInput(input: Partial<Haris2DFrameInput> & { activity?: string }): void {
    this.input = { ...this.input, ...input } as Haris2DFrameInput;
    if (this.input.emotion !== this.lastEmotion) {
      this.lastEmotion = this.input.emotion;
      const g = moodFor(this.input.emotion).gesture; if (g) this.playBehaviour(g);
    }
  }

  playBehaviour(name: string): boolean {
    const g = gestureFor(name) ?? (name === 'dance' ? 'cheer' : null);
    if (!g) return false;
    this.gestures = this.gestures.filter(x => x.name !== g).slice(-1);
    this.gestures.push({ name: g, start: this.time });
    return true;
  }

  stopBehaviour(): void { this.gestures = []; }
  setEyeTracking(on: boolean): void { this.eyeTracking = on; }
  setPointer(x: number, _y: number): void { this.pointer = { x, at: this.time }; }
  frameFullBody(): void { this.framing = 'full'; this.layout(); }
  setCameraFocus(focus: unknown): void { if (focus == null) { this.framing = this.opts.bust ? 'bust' : 'portrait'; this.layout(); } }
  sit(_options?: unknown): boolean { return false; }
  stand(): void { /* she stands in her artwork pose */ }
  step(delta: number): void { this.update(delta); }

  get diagnostics(): Record<string, unknown> {
    return { kind: '2d', outfit: this.outfit, mouth: +this.open.toFixed(2), eyes: this.lids.length, frames: this.frames, framing: this.framing, selfMood: this.selfMood, gestures: this.gestures.map(g => g.name) };
  }

  /** Where she stands in the box: whole body, or zoomed on her head and shoulders. */
  private layout(): void {
    this.root.dataset.framing = this.framing;
    if (this.rigged) requestAnimationFrame(() => this.rig.fit());
  }

  private level(analyser: AnalyserNode | null, fallback: number | undefined, guess = 0): number {
    if (!analyser) return fallback ?? guess;
    const data = this.audio.subarray(0, Math.min(this.audio.length, analyser.frequencyBinCount));
    analyser.getByteFrequencyData(data); let sum = 0; for (const v of data) sum += v;
    return Math.min(1, (sum / (data.length * 255)) * 3);
  }

  private update(delta: number): void {
    this.time += delta; const t = this.time;
    const input = this.input;
    const activity: Activity = (['idle', 'thinking', 'talking', 'listening'] as const).includes(input.activity) ? input.activity : 'idle';
    const ease = (rate: number) => 1 - Math.exp(-delta * rate);
    this.voice += ((activity === 'talking' ? this.level(input.outputAnalyser, input.level, 0.5) : 0) - this.voice) * ease(10);
    this.heard += ((activity === 'listening' ? this.level(input.inputAnalyser, input.level) : 0) - this.heard) * ease(6);

    // Her own life: small moods and gestures of her own while nothing else is going on.
    const quiet = activity === 'idle' && (!input.emotion || input.emotion === 'idle' || input.emotion === 'neutral');
    if (quiet && t > this.nextSelfMood) {
      const pool = ['happy', 'curious', 'playful', 'embarrassed', 'thinking', 'idle', 'proud'];
      this.selfMood = pool[Math.floor(Math.random() * pool.length)];
      this.selfMoodUntil = t + 4 + Math.random() * 5; this.nextSelfMood = this.selfMoodUntil + 4 + Math.random() * 8;
    }
    if (!quiet || t > this.selfMoodUntil) this.selfMood = 'idle';
    if (quiet && t > this.nextIdleGesture && this.gestures.length === 0) {
      const pool: GestureName[] = ['wave', 'nod', 'shy', 'wink', 'think', 'present', 'cheer'];
      this.playBehaviour(pool[Math.floor(Math.random() * pool.length)]);
      this.nextIdleGesture = t + 7 + Math.random() * 9;
    } else if (!quiet) this.nextIdleGesture = Math.max(this.nextIdleGesture, t + 6);

    const mood = moodFor(quiet ? this.selfMood : activity === 'thinking' ? 'thinking' : input.emotion);
    const wantTilt = mood.tilt * 20 + (activity === 'listening' ? 1.5 : 0);
    const wantLean = this.eyeTracking && this.pointer && t - this.pointer.at < 3 ? this.pointer.x * 10 : 0;
    this.tilt += (wantTilt - this.tilt) * ease(3);
    this.lean += (wantLean - this.lean) * ease(3);

    // Always-on: breathing, a slow sway from her feet, a gentle float.
    const breathe = Math.sin(t * Math.PI * 2 / 3.6);
    const sway = Math.sin(t * Math.PI * 2 / 6.8);
    let hop = 3 * Math.sin(t * 0.9) + 1.5;
    let tilt = this.tilt + 1.1 * sway;
    let lean = this.lean + 2 * Math.sin(t * 0.31);
    let squash = 0.012 * breathe;
    if (activity === 'talking') { hop += 7 * this.voice * Math.abs(Math.sin(t * 7.5)); tilt += 1.2 * this.voice * Math.sin(t * 2.1); squash += 0.018 * this.voice * Math.sin(t * 15); }
    if (activity === 'listening') hop -= 4 * this.heard * Math.max(0, Math.sin(t * 6));
    let nod = 0;
    for (const g of this.gestures) {
      const w = envelope(t - g.start, DURATION[g.name], 0.25, 0.4);
      const m = gestureMotion(g.name, t - g.start);
      if (g.name === 'nod') nod += 2.4 * Math.max(0, Math.sin((t - g.start) * 9)) * w;
      hop += (m.hop ?? 0) * w; tilt += (m.tilt ?? 0) * w; lean += (m.lean ?? 0) * w; squash += (m.squash ?? 0) * w;
    }
    this.gestures = this.gestures.filter(g => t - g.start < DURATION[g.name]);

    if (this.rigged) {
      // Her head, hair and cloth move on their own, so the whole picture moves much less.
      const head = tilt * 0.9 + 2.2 * Math.sin(t * Math.PI * 2 / 5.3) + (activity === 'talking' ? 1.4 * this.voice * Math.sin(t * 2.6) : 0) + this.lean * 0.12;
      const headY = nod + (activity === 'talking' ? 0.9 * this.voice * Math.abs(Math.sin(t * 7.5)) : 0) + (activity === 'listening' ? 1.6 * this.heard * Math.max(0, Math.sin(t * 6)) : 0);
      const headX = this.lean * 0.1 + 0.5 * Math.sin(t * 0.7);
      const pose = { t, breathe, head, headX, headY, sway: 1 + 0.7 * this.voice + 0.4 * this.gestures.length };
      this.rig.draw(pose);
      const [nx, ny] = RIGS[this.outfit]!.neck;
      this.faceG.setAttribute('transform', `translate(${headX.toFixed(2)} ${headY.toFixed(2)}) rotate(${head.toFixed(2)} ${nx} ${ny})`);
      tilt *= 0.3; hop *= 0.45; lean *= 0.5; squash *= 0.4;
    }
    this.figure.style.transform = `translate(${lean.toFixed(1)}px, ${(-hop).toFixed(1)}px) rotate(${tilt.toFixed(2)}deg) scale(${(1 - squash * 0.35).toFixed(4)}, ${(1 + squash).toFixed(4)})`;
    const glow = 0.55 + 0.15 * Math.sin(t * 1.3) + 0.35 * Math.max(this.voice, this.heard);
    this.aura.style.opacity = Math.min(1, glow).toFixed(3);
    this.aura.style.transform = `scale(${(1 + 0.04 * Math.sin(t * 1.3) + 0.08 * this.voice).toFixed(3)})`;
    this.ring.style.transform = `translateX(-50%) scale(${(1 - hop * 0.006).toFixed(3)})`;
    this.animateFace(t, delta, activity);
    this.frames++;
  }

  /** She blinks every few seconds (sometimes twice), winks on a wink, and moves her lips with her voice. */
  private animateFace(t: number, delta: number, activity: Activity): void {
    if (t > this.blinkAt + 0.18) {
      if (this.blinkTwice) { this.blinkAt = t + 0.12; this.blinkTwice = false; }
      else { this.blinkAt = t + 2.2 + Math.random() * 3.8; this.blinkTwice = Math.random() < 0.2; }
    }
    const b = t >= this.blinkAt ? Math.max(0, 1 - Math.abs((t - this.blinkAt) / 0.09 - 1)) : 0;
    const wink = this.gestures.find(g => g.name === 'wink');
    const w = wink ? envelope(t - wink.start, 0.9, 0.08, 0.12) : 0;
    this.lids.forEach((lid, i) => {
      const shut = Math.min(1, Math.max(b, i === this.lids.length - 1 && this.lids.length > 1 ? w : 0));
      lid.setAttribute('opacity', (Math.min(1, shut * 1.6)).toFixed(2));
    });
    let want = 0;
    if (activity === 'talking' && this.voice > 0.03) {
      // Syllables: the mouth opens and closes several times a second, wider when she is louder.
      const syl = Math.abs(Math.sin(t * 9.3)) * (0.65 + 0.35 * Math.sin(t * 3.7));
      want = Math.min(1, this.voice * 1.8) * (0.25 + 0.75 * syl);
    }
    this.open += (want - this.open) * (1 - Math.exp(-delta * 28));
    const m = this.mouth; if (!m) return;
    const o = this.open;
    m.g.setAttribute('opacity', o > 0.04 ? Math.min(1, o * 4).toFixed(2) : '0');
    const ry = 0.6 + 3.2 * o, rx = m.w / 2 * (0.75 + 0.25 * o);
    m.lips.setAttribute('cy', (m.y + ry * 0.35).toFixed(2));
    m.lips.setAttribute('rx', rx.toFixed(2)); m.lips.setAttribute('ry', ry.toFixed(2));
    m.tongue.setAttribute('cy', (m.y + ry * 0.8).toFixed(2));
    m.tongue.setAttribute('rx', (rx * 0.55).toFixed(2)); m.tongue.setAttribute('ry', (ry * 0.4).toFixed(2));
  }
}
