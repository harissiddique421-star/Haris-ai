/**
 * The living nerve net of the home screen: cells around the globe, joined to it and to each other, and fibres that run
 * down to the buttons. Small lights travel along them. One 2D canvas at about 30 frames a second; the net itself is
 * drawn once into a sprite, so a frame is one copy and a few dots. It stops with the orb when nobody can see it.
 */
type P = [number, number];
interface Path { at: P[]; speed: number; shift: number; lights: number }
/** Points of a soft curve from a to b that bends to one side. */
function curve(a: P, b: P, bend: number): P[] {
  const dx = b[0] - a[0], dy = b[1] - a[1], m: P = [(a[0] + b[0]) / 2 - dy * bend, (a[1] + b[1]) / 2 + dx * bend];
  return Array.from({ length: 17 }, (_, i) => { const t = i / 16, q = 1 - t; return [q * q * a[0] + 2 * q * t * m[0] + t * t * b[0], q * q * a[1] + 2 * q * t * m[1] + t * t * b[1]] as P; });
}
const far = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export interface Net { cells: P[]; paths: Path[] }
/** The same size always gives the same net. `keep` is the part the cells stay out of: the globe itself. */
export function makeNet(width: number, bottom: number, globe: { x: number; y: number; r: number }, targets: P[], from: P[]): Net {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, cells: P[] = [], paths: Path[] = [], c: P = [globe.x, globe.y];
  for (let n = 0; n < 900 && cells.length < 46; n++) {
    const p: P = [6 + rnd() * (width - 12), 8 + rnd() * (bottom - 8)];
    if (far(p, c) > globe.r * 1.62 && cells.every(x => far(x, p) > width * 0.085)) cells.push(p);
  }
  const add = (a: P, b: P, bend: number, lights: number) => paths.push({ at: curve(a, b, bend), speed: 0.1 + rnd() * 0.16, shift: rnd(), lights });
  cells.forEach((a, i) => cells.map((b, j) => ({ b, j, d: far(a, b) })).filter(x => x.j !== i && x.d < width * 0.26).sort((x, y) => x.d - y.d).slice(0, 3).forEach(x => { if (x.j > i || rnd() < 0.3) add(a, x.b, (rnd() - 0.5) * 0.3, rnd() < 0.4 ? 1 : 0); }));
  // The cells nearest to the globe are fed by it.
  [...cells].sort((a, b) => far(a, c) - far(b, c)).slice(0, 16).forEach(p => { const a = Math.atan2(p[1] - c[1], p[0] - c[0]); add([c[0] + Math.cos(a) * globe.r * 1.04, c[1] + Math.sin(a) * globe.r * 1.04], p, (rnd() - 0.5) * 0.5, 1); });
  targets.forEach((t, i) => { for (const k of [-1, 0, 1]) { const f = from[i]; add([f[0] + k * 9, f[1]], [t[0] + k * 2, t[1]], 0.16 * k + (t[0] < globe.x ? 0.1 : -0.1), k ? 1 : 2); } });
  return { cells, paths };
}

export class Neurons {
  private readonly c: CanvasRenderingContext2D; private net: Net | null = null; private still: HTMLCanvasElement | null = null;
  private key = ''; private frame = 0; private last = 0; private time = 0; private running = false;
  constructor(private readonly canvas: HTMLCanvasElement, private readonly home: HTMLElement) { this.c = canvas.getContext('2d')!; }
  start() {
    if (this.running) return;
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) { if (this.fit()) this.draw(); return; }
    this.running = true; this.last = 0;
    const tick = (now: number) => {
      if (!this.running) return; this.frame = requestAnimationFrame(tick); if (now - this.last < 30) return;
      this.time += this.last ? Math.min(0.1, (now - this.last) / 1000) : 0; this.last = now; if (this.fit()) this.draw();
    };
    this.frame = requestAnimationFrame(tick);
  }
  stop() { this.running = false; cancelAnimationFrame(this.frame); }

  /** Measures where the globe and the buttons are, and draws the net anew only when they moved. */
  private fit(): boolean {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return false;
    const orb = this.home.querySelector<HTMLElement>('#orb-tap')!, stage = this.home.querySelector<HTMLElement>('#stage')!, panel = this.home.querySelector<HTMLElement>('#listen-panel')!, q = Math.min(devicePixelRatio || 1, 2);
    if (stage.dataset.centre !== 'orb') { this.c.clearRect(0, 0, this.canvas.width, this.canvas.height); this.key = ''; return false; }
    const key = [w, h, q, stage.offsetTop, orb.offsetWidth].join(); if (key === this.key) return true; this.key = key;
    const o = this.canvas.getBoundingClientRect(), box = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; };
    const b = box(orb), p = box(panel), globe = { x: b.x + b.w * 208 / 450, y: b.y + b.w * 256 / 450, r: b.w * 126 / 450 };
    const tops = [...document.querySelectorAll('.bottom-nav button')].map(box), n = tops.length;
    this.net = makeNet(w, p.y - b.w * 0.24, globe, tops.map(t => [t.x + t.w / 2, t.y + 2] as P), tops.map((_, i) => [p.x + p.w * (i + 0.5) / n, p.y + p.h] as P));
    this.canvas.width = Math.round(w * q); this.canvas.height = Math.round(h * q);
    const s = this.still = document.createElement('canvas'); s.width = this.canvas.width; s.height = this.canvas.height; const c = s.getContext('2d')!; c.scale(q, q);
    for (const line of this.net.paths) {
      c.beginPath(); line.at.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
      c.strokeStyle = '#1e7ce833'; c.lineWidth = 3; c.stroke(); c.strokeStyle = line.lights ? '#4cb4ff99' : '#3a8fe06b'; c.lineWidth = 0.9; c.stroke();
    }
    for (const [x, y] of this.net.cells) { const g = c.createRadialGradient(x, y, 0, x, y, 8); g.addColorStop(0, '#bfe9ff'); g.addColorStop(0.25, '#4cb8ffaa'); g.addColorStop(1, '#1a7cff00'); c.fillStyle = g; c.fillRect(x - 8, y - 8, 16, 16); }
    return true;
  }
  private draw() {
    const c = this.c, q = this.canvas.width / this.canvas.clientWidth, t = this.time;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, this.canvas.width, this.canvas.height); c.drawImage(this.still!, 0, 0);
    c.setTransform(q, 0, 0, q, 0, 0); c.globalCompositeOperation = 'lighter';
    this.net!.cells.forEach(([x, y], i) => { const v = Math.max(0, Math.sin(t * 1.3 + i * 2.1)) ** 6; if (v < 0.05) return; c.globalAlpha = v; c.fillStyle = '#d8f3ff'; c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fill(); });
    for (const line of this.net!.paths) for (let k = 0; k < line.lights; k++) {
      const u = (t * line.speed * 1.6 + line.shift + k / line.lights) % 1;
      for (let tail = 0; tail < 4; tail++) { const v = u - tail * 0.035; if (v < 0) break; const f = v * 16, i = Math.min(15, Math.floor(f)), r = f - i, a = line.at[i], b = line.at[i + 1]; c.globalAlpha = Math.sin(Math.PI * u) * (1 - tail / 4); c.fillStyle = tail ? '#58c0ff' : '#f0fbff'; c.beginPath(); c.arc(a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r, tail ? 1.3 : 1.8, 0, 7); c.fill(); }
    }
  }
}
