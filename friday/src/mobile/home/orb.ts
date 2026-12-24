/**
 * The living orb on the home screen: a turning globe with FRIDAY's F, circling rings, a comet on its orbit and light
 * from the platform below. It reacts to the voice level. Drawn on one 2D canvas at about 30 frames a second; the
 * glows are drawn once into sprites, so a frame is only copies and thin lines. It stops when it can't be seen.
 */
/** Land on a 90 x 45 grid (4 degrees a cell), from Natural Earth's public-domain map: one hex row per latitude. */
const LAND = '00000000000000000000000 00000000080000000000000 000007ffff80e0000c00000 0001c78fff0000000f80000 0003ffe1ff000023fffbe00 7fffffffffff81c10000000 1ffffff8e183ffffffffffc 0f7ffc700003dffffffff70 000fff3c0019bfffffff0c0 0007fffe001fffffffff880 0003fffb000fffffffff000 0003fff8000ff1fffffe800 0003ffe000183ffffff8000 0001ffc0001f07ffffe9000 0000ff80001fa7ffffe0000 0000f880003fffffffe0000 00003800007ffff3ffe0000 00001a40007ffff1ef80000 00000f00007fffc18710000 00000110007fff808300000 0000007c003fffc00008000 0000007f0001ff800660000 0000007f8001ff0002f0000 0000007ff000fe000113800 0000007ff000fe000000c00 0000003ff000fe000002000 0000003fe000fec0000fc00 0000001fe000fc80003fc00 0000001fc0007c80007fe00 0000001f80007800007fe00 0000001f00007000003be00 0000001e000000000000e00 0000003c000000000000408 00000038000000000000010 00000030000000000000000 00000030000000000000000 00000000000000000000000 00000000000000000000000 00000000000000000000000 00000008000000fc7fffc00 0000081c003fffffffffff0 00fffff803fffffffffffc0 03ffffe0cffffffffffffc0 01fffffffffffffffffffe0 00000000000000000000000'.split(' ');
/** Drawing units: the design's own pixels. */
const W = 450, H = 474, CX = 208, CY = 256, R = 126, TAU = Math.PI * 2;
export type OrbMood = 'idle' | 'listening' | 'thinking' | 'speaking';
const SPEED: Record<OrbMood, number> = { idle: 1, listening: 1.6, thinking: 3.2, speaking: 2.2 };

/** Points of land on the unit sphere. Longitudes thin out toward the poles so the dots stay evenly spaced. */
export function landPoints(): Float32Array {
  const out: number[] = [];
  LAND.forEach((hex, row) => {
    const lat = (90 - (row + 0.5) * 4) * Math.PI / 180, keep = Math.max(0.12, Math.cos(lat)); let due = 0;
    for (let col = 0; col < 90; col++) {
      due += keep; if (due < 1) continue; due -= 1;
      if (!((parseInt(hex[col >> 2], 16) >> (3 - (col & 3))) & 1)) continue;
      const lon = (col * 4 - 178) * Math.PI / 180;
      out.push(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon));
    }
  });
  return new Float32Array(out);
}

export class Orb {
  private ctx: CanvasRenderingContext2D;
  private scale = 0; private frame = 0; private last = 0; private turn = 1.1; private time = 0; private level = 0;
  private running = false;
  private land = landPoints();
  private sprites: { rings: HTMLCanvasElement[]; rim: HTMLCanvasElement; logo: HTMLCanvasElement; halo: HTMLCanvasElement; beam: HTMLCanvasElement; spark: HTMLCanvasElement } | null = null;
  private motes = Array.from({ length: 22 }, (_, i) => ({ x: ((i * 61) % 100) / 100 - 0.5, y: ((i * 37) % 100) / 100, s: 0.5 + ((i * 17) % 10) / 14 }));
  mood: OrbMood = 'idle';
  /** Current voice level, 0 to 1. */
  source: () => number = () => 0;

  constructor(private canvas: HTMLCanvasElement) { this.ctx = canvas.getContext('2d')!; }

  start() {
    if (this.running) return;
    this.running = true; this.last = 0;
    // "Remove animations" in Android's settings: one still picture.
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) { this.running = false; if (this.fit()) this.draw(); return; }
    const tick = (now: number) => {
      if (!this.running) return;
      this.frame = requestAnimationFrame(tick);
      if (now - this.last < 30) return;
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0.033; this.last = now;
      if (this.fit()) { this.step(dt); this.draw(); }
    };
    this.frame = requestAnimationFrame(tick);
  }
  stop() { this.running = false; cancelAnimationFrame(this.frame); }

  private step(dt: number) {
    const speed = SPEED[this.mood];
    this.time += dt * speed; this.turn += dt * 0.32 * speed;
    this.level += (Math.min(1, Math.max(0, this.source())) - this.level) * Math.min(1, dt * 12);
    for (const m of this.motes) { m.y += dt * 0.16 * m.s * speed; if (m.y > 1) m.y -= 1; }
  }

  /** Matches the canvas to its box; the sprites are redrawn only when the size changes. */
  private fit(): boolean {
    const width = this.canvas.clientWidth; if (!width) return false;
    const px = Math.round(width * Math.min(devicePixelRatio || 1, 2)), scale = px / W;
    if (scale !== this.scale) { this.scale = scale; this.canvas.width = px; this.canvas.height = Math.round(H * scale); this.sprites = this.makeSprites(); }
    return true;
  }
  private sprite(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
    const s = document.createElement('canvas'); s.width = Math.ceil(w * this.scale); s.height = Math.ceil(h * this.scale);
    const c = s.getContext('2d')!; c.scale(this.scale, this.scale); paint(c); return s;
  }
  private makeSprites() {
    const k = this.scale;
    const glow = (c: CanvasRenderingContext2D, color: string, blur: number) => { c.shadowColor = color; c.shadowBlur = blur * k; };
    const ring = (radius: number, parts: [from: number, sweep: number, width: number, color: string, dash?: number[]][]) => this.sprite(radius * 2 + 30, radius * 2 + 30, c => {
      c.translate(radius + 15, radius + 15); glow(c, '#1e90ff', 6);
      for (const [from, sweep, width, color, dash] of parts) { c.beginPath(); c.lineWidth = width; c.strokeStyle = color; c.setLineDash(dash || []); c.arc(0, 0, radius, from, from + sweep); c.stroke(); }
    });
    return {
      rings: [
        ring(146, [[0.2, 1.5, 3, '#39b6ff'], [2.1, 0.8, 2, '#1c78d8'], [3.4, 1.9, 3.5, '#4cc4ff'], [5.6, 0.5, 2, '#1c78d8']]),
        ring(162, [[0, TAU, 1.2, '#1d6fc4aa', [2, 7]], [0.7, 0.9, 4, '#2aa5ff'], [3.9, 1.1, 4, '#2aa5ff']]),
        ring(180, [[0, 2.2, 1.4, '#2a8fe6'], [2.7, 0.6, 5, '#62d0ff'], [3.6, 1.3, 1.4, '#2a8fe6'], [5.3, 0.5, 5, '#2f9cff']]),
        ring(200, [[0, TAU, 5, '#1f62b066', [1.5, 9]], [4.95, 0.42, 9, '#8fc8ff'], [1.2, 0.8, 2, '#2f8fe0'], [2.9, 0.5, 6, '#3a8fe099', [3, 3]]]),
      ],
      rim: this.sprite(320, 320, c => {
        c.translate(160, 160);
        const body = c.createRadialGradient(0, 0, 20, 0, 0, R); body.addColorStop(0, '#020817f2'); body.addColorStop(0.72, '#04143af0'); body.addColorStop(1, '#0b4fb8ee');
        c.fillStyle = body; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fill();
        glow(c, '#1a8cff', 24); c.strokeStyle = '#49bcff'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke(); c.stroke();
        glow(c, '#9be4ff', 5); c.strokeStyle = '#d3f3ff'; c.lineWidth = 1.6; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke();
      }),
      logo: this.sprite(190, 170, c => {
        // FRIDAY's F, slanted like the design.
        const f = () => { c.beginPath(); for (const [i, [x, y]] of [[72, 30], [152, 30], [138, 51], [84, 51], [77, 70], [126, 70], [113, 90], [70, 90], [56, 124], [33, 138], [58, 62], [45, 62]].entries()) i ? c.lineTo(x, y) : c.moveTo(x, y); c.closePath(); };
        const fill = c.createLinearGradient(0, 30, 0, 138); fill.addColorStop(0, '#7fe0ff'); fill.addColorStop(0.5, '#33b4ff'); fill.addColorStop(1, '#5ad2ff');
        c.fillStyle = fill; glow(c, '#0d7dff', 22); f(); c.fill(); c.fill(); glow(c, '#7fdcff', 5); f(); c.fill();
      }),
      halo: this.sprite(420, 420, c => { const g = c.createRadialGradient(210, 210, 90, 210, 210, 210); g.addColorStop(0, '#1f8dff88'); g.addColorStop(0.35, '#1568e044'); g.addColorStop(1, '#0a3a9000'); c.fillStyle = g; c.fillRect(0, 0, 420, 420); }),
      beam: this.sprite(300, 130, c => {
        c.globalCompositeOperation = 'lighter';
        for (const [half, color] of [[130, '#1467d822'], [85, '#1f86ff33'], [40, '#5cc6ff44']] as const) {
          const g = c.createLinearGradient(0, 0, 0, 130); g.addColorStop(0, '#1f86ff00'); g.addColorStop(1, color); c.fillStyle = g;
          c.beginPath(); c.moveTo(150 - half, 0); c.lineTo(150 + half, 0); c.lineTo(150 + half * 0.35, 130); c.lineTo(150 - half * 0.35, 130); c.fill();
        }
        const s = c.createRadialGradient(150, 116, 0, 150, 116, 60); s.addColorStop(0, '#d8f6ff'); s.addColorStop(0.2, '#58c8ffbb'); s.addColorStop(1, '#1f86ff00'); c.fillStyle = s; c.fillRect(80, 50, 140, 80);
      }),
      spark: this.sprite(44, 44, c => { const g = c.createRadialGradient(22, 22, 0, 22, 22, 22); g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, '#a8e8ff'); g.addColorStop(0.5, '#2f9cff66'); g.addColorStop(1, '#1f86ff00'); c.fillStyle = g; c.fillRect(0, 0, 44, 44); }),
    };
  }

  /** The tilted orbit around the globe: a point at angle a; the lower half passes in front. */
  private orbit(a: number, grow = 0): [number, number] {
    const x = Math.cos(a) * (215 + grow), y = Math.sin(a) * (44 + grow * 0.6), t = -0.27;
    return [CX + 6 + x * Math.cos(t) - y * Math.sin(t), CY + 6 + x * Math.sin(t) + y * Math.cos(t)];
  }
  private orbitHalf(front: boolean) {
    const c = this.ctx, from = front ? 0 : Math.PI;
    for (const [grow, width, color] of [[0, 9, '#1a7cff33'], [0, 3.4, '#48bcff'], [-9, 1.4, '#2f8fe6'], [6, 1, '#2f8fe699']] as const) {
      c.beginPath(); c.lineWidth = width; c.strokeStyle = color;
      for (let i = 0; i <= 28; i++) { const [x, y] = this.orbit(from + Math.PI * i / 28, grow); i ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.stroke();
    }
    for (let i = 14; i >= 0; i--) {
      const a = (this.time * 0.9 - i * 0.045) % TAU, isFront = Math.sin(a) >= 0; if (isFront !== front) continue;
      const [x, y] = this.orbit(a), size = i ? 14 - i * 0.7 : 34; c.globalAlpha = i ? 0.55 * (1 - i / 15) : 1;
      c.drawImage(this.sprites!.spark, x - size / 2, y - size / 2, size, size);
    }
    c.globalAlpha = 1;
  }

  private draw() {
    const c = this.ctx, s = this.sprites!, k = this.scale, t = this.time, pulse = 0.5 + 0.5 * Math.sin(t * 1.9), lit = Math.min(1, this.level + pulse * 0.25);
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    const at = (img: HTMLCanvasElement, x: number, y: number, grow = 1) => { const w = img.width / k * grow, h = img.height / k * grow; c.drawImage(img, x - w / 2, y - h / 2, w, h); };
    c.globalAlpha = 0.55 + 0.45 * lit; at(s.halo, CX, CY, 1 + this.level * 0.12);
    c.globalAlpha = 0.6 + 0.4 * lit; c.drawImage(s.beam, CX - 150, H - 130, 300, 130); c.globalAlpha = 1;
    s.rings.forEach((ring, i) => {
      c.save(); c.translate(CX, CY); c.rotate(t * [0.34, -0.22, 0.13, -0.08][i]); c.globalAlpha = [0.95, 0.8, 0.75, 0.6][i]; at(ring, 0, 0, 1 + this.level * 0.05 * (i + 1) / 2); c.restore();
    });
    for (const m of this.motes) { c.globalAlpha = Math.sin(m.y * Math.PI) * 0.7; const size = 5 + m.s * 5; c.drawImage(s.spark, CX + m.x * (120 + m.y * 260) - size / 2, H - 20 - m.y * 330 - size / 2, size, size); }
    c.globalAlpha = 1; this.orbitHalf(false);

    c.globalCompositeOperation = 'source-over'; at(s.rim, CX, CY, 1 + this.level * 0.035); c.globalCompositeOperation = 'lighter';
    // Longitude and latitude lines, turning with the globe (tilted a little toward the viewer).
    const tilt = 0.32, ct = Math.cos(tilt), st = Math.sin(tilt), r = R - 4; c.lineWidth = 0.9; c.strokeStyle = '#3aa0ff66';
    c.beginPath();
    for (let m = 0; m < 12; m++) {
      const lon = this.turn + m * TAU / 12; let pen = false;
      for (let j = -9; j <= 9; j++) {
        const lat = j * Math.PI / 20, y = Math.sin(lat), z = Math.cos(lat) * Math.cos(lon), x = Math.cos(lat) * Math.sin(lon);
        if (y * st + z * ct < 0) { pen = false; continue; }
        const px = CX + x * r, py = CY - (y * ct - z * st) * r; pen ? c.lineTo(px, py) : c.moveTo(px, py); pen = true;
      }
    }
    for (let j = -3; j <= 3; j++) {
      const lat = j * Math.PI / 8, y = Math.sin(lat), q = Math.cos(lat); let pen = false;
      for (let i = 0; i <= 40; i++) {
        const lon = i * TAU / 40, z = q * Math.cos(lon); if (y * st + z * ct < 0) { pen = false; continue; }
        const px = CX + q * Math.sin(lon) * r, py = CY - (y * ct - z * st) * r; pen ? c.lineTo(px, py) : c.moveTo(px, py); pen = true;
      }
    }
    c.stroke();
    // Land: bright dots on the near side in two strengths, dimmer toward the edge.
    const sin = Math.sin(this.turn), cos = Math.cos(this.turn), pts = this.land;
    for (const near of [false, true]) {
      c.fillStyle = near ? '#a6e4ff' : '#3f9ff0'; c.globalAlpha = near ? 0.75 + 0.25 * lit : 0.7; c.beginPath();
      for (let i = 0; i < pts.length; i += 3) {
        const x = pts[i] * cos + pts[i + 2] * sin, z0 = pts[i + 2] * cos - pts[i] * sin, y = pts[i + 1], z = y * st + z0 * ct;
        if (z <= 0.04 || (z > 0.45) !== near) continue;
        const d = 1.6 + z * 2.6; c.rect(CX + x * r - d / 2, CY - (y * ct - z0 * st) * r - d / 2, d, d);
      }
      c.fill();
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    // A dark centre keeps the F easy to read over the continents.
    const dark = c.createRadialGradient(CX, CY, 10, CX, CY, 98); dark.addColorStop(0, '#020a1eb8'); dark.addColorStop(0.6, '#020a1e70'); dark.addColorStop(1, '#020a1e00'); c.fillStyle = dark; c.beginPath(); c.arc(CX, CY, 98, 0, TAU); c.fill();
    at(s.logo, CX + 3, CY + 3, 1 + this.level * 0.08 + pulse * 0.015);
    c.globalCompositeOperation = 'lighter'; this.orbitHalf(true); c.globalCompositeOperation = 'source-over';
  }
}
