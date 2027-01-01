/**
 * The neural map: Friday's core in the middle, every found device (or every check) as a neuron, every open port as a bright
 * thread. It draws what it is given in `show` and adds nothing of its own; the faint branches are only the cell's shape.
 */
import type { Severity } from '../../arsenal/types';
import { SEVERITIES } from '../../arsenal/types';

export interface Neuron { id: string; label: string; sev: Severity | ''; /** Found or finished. Otherwise it is drawn dim. */ on: boolean; busy?: boolean; ports: Array<{ port: number; sev: Severity | '' }> }
export interface Scene { cells: Neuron[]; run: boolean; said: string; /** The title of a new finding and where it is. */ }
type V = [number, number, number]; type C3 = readonly number[];
type Limb = { pts: V[]; kids: Limb[]; w: number };
interface Cell { id: string; n: Neuron; seen: number; lit: number; to: V; pos: V; out: number; ax: number; r: () => number; base: Limb[]; ports: Map<number, { limb: Limb; born: number; tip?: number[] }>; strands: number[][]; size: number }
const C = { cy: [70, 225, 255], hi: [255, 38, 66], md: [255, 166, 40], wh: [225, 250, 255] } as const; type Key = keyof typeof C;
const rgb = (c: C3, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`, mix = (a: C3, b: C3, q: number) => a.map((v, i) => Math.round(v + (b[i] - v) * q));
const rnd = (s: number) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let q = Math.imul(s ^ s >>> 15, 1 | s); q = q + Math.imul(q ^ q >>> 7, 61 | q) ^ q; return ((q ^ q >>> 14) >>> 0) / 4294967296; };
const hash = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; };
const tint = (s: Severity | ''): Key => s === 'critical' || s === 'high' ? 'hi' : s === 'medium' || s === 'low' ? 'md' : 'cy';
const HEAD = '"Chakra Petch",sans-serif', MONO = '"JetBrains Mono",monospace';
let sprites: Record<Key, HTMLCanvasElement> | undefined;
const sprite = () => sprites ??= Object.fromEntries((Object.keys(C) as Key[]).map((k) => { const s = document.createElement('canvas'); s.width = s.height = 128; const q = s.getContext('2d')!, r = q.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, rgb(mix(C[k], [255, 255, 255], .75), 1)); r.addColorStop(.12, rgb(C[k], .75)); r.addColorStop(.4, rgb(C[k], .16)); r.addColorStop(1, rgb(C[k], 0)); q.fillStyle = r; q.fillRect(0, 0, 128, 128); return [k, s]; })) as Record<Key, HTMLCanvasElement>;
/** More than this would be a fog of dots. The caller says how many are not drawn. */
export const MOST_CELLS = 36;
/** The most important cells first, then in the order of arrival, so that a limit never hides a danger. */
export const choose = (cells: Neuron[]) => cells.length <= MOST_CELLS ? cells : cells.map((c, i) => [c, i] as const).sort((a, b) => (a[0].sev ? SEVERITIES.indexOf(a[0].sev) : 9) - (b[0].sev ? SEVERITIES.indexOf(b[0].sev) : 9) || a[1] - b[1]).slice(0, MOST_CELLS).sort((a, b) => a[1] - b[1]).map((x) => x[0]);

export class NeuralMap {
  pick = ''; onPick: (id: string) => void = () => {};
  private g: CanvasRenderingContext2D; private cells: Cell[] = []; private scene: Scene = { cells: [], run: false, said: '' };
  private W = 0; private H = 0; private CX = 0; private CY = 0; private half = 0; private SX = 0; private SY = 0; private U = 0; private small = false; private yaw = 0; private tilt = 0; private pz = [0, 0]; private drag: number[] | null = null; private moved = 0;
  private spots: Array<[number, number, string, number]> = []; private shock: Array<{ x: number; y: number; a: number; k: Key }> = []; private banner: { title: string; where: string; sev: Severity; a: number } | null = null; private heat = 0; private frame = 0; private prev = 0; private slow = 0; private plain = false;
  private rain = Array.from({ length: 26 }, (_, i) => { const r = rnd(i * 77 + 3); return { x: (i + r()) / 26, y: r(), v: .05 + r() * .11, o: Math.floor(r() * 2000), n: 9 + Math.floor(r() * 9) }; });
  private core: { p: number[][]; l: number[][] }; private calm = matchMedia('(prefers-reduced-motion:reduce)').matches; private watch: ResizeObserver; private off: Array<() => void> = [];

  /** `area` is the part of the canvas in which the cells stand; the darkness around it belongs to the canvas too. */
  constructor(private cv: HTMLCanvasElement, private area: HTMLElement) {
    this.g = cv.getContext('2d')!; const r = rnd(7), n = innerWidth < 700 ? 300 : 520, p: number[][] = [];
    while (p.length < n) { const u = r() * 2 - 1, a = r() * 6.283, k = Math.sqrt(1 - u * u), x = k * Math.cos(a), y = u, z = k * Math.sin(a), f = 1 + .09 * Math.sin(x * 9 + y * 5) * Math.cos(z * 8 - y * 6), d = r() < .75 ? 1 : .55 + r() * .4; if (y > .55 && r() < .5) continue; p.push([x * 1.12 * f * d, y * .82 * f * d + (x < -.3 && y > 0 ? .08 : 0), z * .84 * f * d + (z > 0 ? .07 : -.07), r()]); }
    const l: number[][] = []; p.forEach((a, i) => p.map((b, j) => [(a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, j]).sort((m, q) => m[0] - q[0]).slice(1, 4).forEach(([, j]) => { if (i < j) l.push([i, j]); })); this.core = { p, l };
    this.watch = new ResizeObserver(() => this.size()); this.watch.observe(area); this.watch.observe(cv.parentElement!); /* a neighbour that grows moves the map without changing its size */ for (const n of area.parentElement!.children) if (n !== cv && n !== area) this.watch.observe(n);
    const on = <K extends keyof HTMLElementEventMap>(t: HTMLElement | Window, k: K, f: (e: HTMLElementEventMap[K]) => void) => { t.addEventListener(k, f as EventListener); this.off.push(() => t.removeEventListener(k, f as EventListener)); };
    on(area, 'pointerdown', (e) => { this.drag = [e.clientX, e.clientY, this.yaw, this.tilt]; this.moved = 0; });
    on(window, 'pointermove', (e) => { if (!this.drag) return; const x = e.clientX - this.drag[0], y = e.clientY - this.drag[1]; this.moved = Math.max(this.moved, Math.hypot(x, y)); if (this.moved < 6) return; this.yaw = this.drag[2] + x * .007; this.tilt = Math.max(-.8, Math.min(.8, this.drag[3] - y * .006)); });
    const up = () => { if (this.drag && this.moved >= 6) this.pz = [this.yaw, this.tilt + .1]; this.drag = null; }; on(window, 'pointerup', up); on(window, 'pointercancel', up);
    on(area, 'click', (e) => { if (this.moved >= 6 || (e.target as HTMLElement).closest('button')) return; const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, h = this.spots.map((s) => [Math.hypot(s[0] - x, s[1] - y), s] as const).filter(([d, s]) => d < Math.max(26, s[3] * 1.8)).sort((m, q) => m[0] - q[0])[0]?.[1]; this.pick = h && this.pick !== h[2] ? h[2] : ''; this.onPick(this.pick); });
    this.size(); this.start();
  }
  start() { if (this.frame) return; this.prev = performance.now(); const go = (now: number) => { this.frame = requestAnimationFrame(go); if (this.cv.offsetParent === null || document.hidden) { this.prev = now; return; } const gap = now - this.prev; if (gap < (this.small ? 30 : 15)) return; this.prev = now; const t0 = performance.now(); this.draw(now, Math.min(.1, gap / 1000)); const cost = performance.now() - t0; this.slow = this.slow * .95 + cost * .05; if (this.slow > 22) this.plain = true; }; this.frame = requestAnimationFrame(go); }
  stop() { cancelAnimationFrame(this.frame); this.frame = 0; this.watch.disconnect(); for (const f of this.off) f(); this.off = []; }
  size() {
    const a = this.cv.parentElement!.getBoundingClientRect(), m = this.area.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (!m.width || !a.width) return;
    this.W = a.width; this.H = Math.min(a.height, a.width < 900 ? m.bottom - a.top + 60 : a.height); this.cv.style.height = `${this.H}px`; this.cv.width = this.W * d; this.cv.height = this.H * d; this.g.setTransform(d, 0, 0, d, 0, 0); this.small = m.width < 560; const low = m.height < 330, h = m.height - (low ? 46 : 0);
    this.CX = m.left - a.left + m.width / 2; this.CY = m.top - a.top + h / 2 - (low ? 0 : this.small ? 34 : 20); this.half = m.width / 2; this.SX = m.width * (this.small ? .345 : .36); this.SY = h * (this.small ? .275 : .285); this.U = Math.min(m.width * (this.small ? .29 : .24), h * (this.small ? .34 : .3));
  }
  /** A new finding, as it comes in. */
  hit(id: string, title: string, where: string, sev: Severity) { const s = this.spots.find((x) => x[2] === id); this.shock.push({ x: s?.[0] ?? this.CX, y: s?.[1] ?? this.CY, a: 0, k: tint(sev) }); this.banner = { title: title.length > 46 ? `${title.slice(0, 44)}…` : title, where, sev, a: 0 }; }
  show(scene: Scene) {
    this.scene = scene; const now = performance.now() / 1000, want = choose(scene.cells), old = new Map(this.cells.map((c) => [c.id, c]));
    this.cells = want.map((n, i) => {
      const N = want.length, ring = N <= 9 ? 0 : N <= 20 ? i % 2 : i % 3, size = N <= 6 ? 1 : N <= 9 ? .82 : N <= 20 ? .6 : .44, far = [1, .66, 1.28][N <= 20 && N > 9 ? (ring ? 2 : 0) : ring] * (N > 9 ? .86 : 1), a = -Math.PI / 2 + (i + .5) / N * 6.283;
      const to: V = N === 1 ? [.78, -.35, .2] : [Math.cos(a) * 1.02 * far, Math.sin(a) * .98 * far, (i % 2 ? -.34 : .34)]; let c = old.get(n.id);
      if (!c) { const r = rnd(hash(n.id)); c = { id: n.id, n, seen: now, lit: n.on ? now : 0, to, pos: to.map((v) => v * .35) as V, out: 0, ax: r() * 9, r, base: [], ports: new Map(), strands: Array.from({ length: 5 }, () => [(r() - .5) * .34, (r() - .5) * .34, (r() - .5) * .3, r() * 6]), size }; c.base = Array.from({ length: 9 }, (_, k) => this.grow(r, 0, 0, 0, k / 9 * 6.283 + r() * .4, (r() - .5) * .9, .3 + r() * .14, 6, 1, N > 9 ? 1 : 2)); if (this.calm) c.pos = to; }
      if (n.on && !c.lit) c.lit = now; if (!n.on) c.lit = 0; c.n = n; c.to = to; c.size = size; c.out = Math.atan2(to[1], to[0]);
      for (const k of c.ports.keys()) if (!n.ports.some((p) => p.port === k)) c.ports.delete(k);
      for (const p of n.ports) if (!c.ports.has(p.port) && c.ports.size < 16) { const q = c.ports.size, r = rnd(p.port * 7919 + hash(n.id)), step = Math.ceil(q / 2) * (q % 2 ? 1 : -1); c.ports.set(p.port, { limb: this.grow(r, 0, 0, 0, c.out + step * .5, (r() - .5) * .7, q > 8 ? .66 : .46 + r() * .1, 7, 1.7, 2), born: now }); }
      return c;
    });
    if (this.pick && !this.cells.some((c) => c.id === this.pick)) { this.pick = ''; this.onPick(''); }
  }
  private grow(r: () => number, x: number, y: number, z: number, dir: number, el: number, len: number, n: number, w: number, depth: number): Limb { const pts: V[] = [[x, y, z]], kids: Limb[] = []; for (let s = 0; s < n; s++) { dir += (r() - .5) * .62; el += (r() - .5) * .5; const q = len / n; x += Math.cos(dir) * Math.cos(el) * q; y += Math.sin(dir) * Math.cos(el) * q; z += Math.sin(el) * q; pts.push([x, y, z]); if (depth && s > 0 && r() < .72) kids.push(this.grow(r, x, y, z, dir + (r() < .5 ? -1 : 1) * (.5 + r() * .5), el, len * (.3 + r() * .22), 4, w * .5, depth - 1)); } return { pts, kids, w }; }
  private view(x: number, y: number, z: number, s?: number): number[] { const c = Math.cos(this.yaw), q = Math.sin(this.yaw), c2 = Math.cos(this.tilt), q2 = Math.sin(this.tilt), X = x * c + z * q; let Z = z * c - x * q; const Y = y * c2 - Z * q2; Z = Z * c2 + y * q2; const k = 2.9 / (2.9 - Z); return s ? [this.CX + X * s * k, this.CY + Y * s * k, k] : [this.CX + X * this.SX * k, this.CY + Y * this.SY * k, k]; }
  private glow(k: Key, x: number, y: number, r: number, a: number) { const g = this.g; g.globalAlpha = Math.max(0, Math.min(1, a)); g.drawImage(sprite()[k], x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; }
  private line(p: number[][], c: C3, a: number, w: number) { const g = this.g; g.strokeStyle = rgb(c, a); g.lineWidth = w; g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); const e = p[p.length - 1]; g.lineTo(e[0], e[1]); g.stroke(); }

  private draw(now: number, dt: number) {
    const { g, W, H, CX, CY, U, small, calm, scene, plain } = this, real = now / 1000, time = calm ? 0 : real, run = scene.run; if (!W) return;
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#020304'; g.fillRect(0, 0, W, H);
    if (!this.drag && !calm) { this.tilt += (-.1 + Math.sin(time * .31) * .07 + this.pz[1] - this.tilt) * .03; this.yaw += (Math.sin(time * .23) * .3 + this.pz[0] - this.yaw) * .03; }
    const worst = this.cells.filter((c) => tint(c.n.sev) === 'hi').length; this.heat += ((worst ? Math.min(1, .55 + worst * .15) : 0) - this.heat) * .04; const heat = this.heat;
    const bg = g.createRadialGradient(CX, CY, 10, CX, CY, Math.max(W, H) * .62); bg.addColorStop(0, `rgb(${8 + heat * 22 | 0},${17 - heat * 8 | 0},${24 - heat * 8 | 0})`); bg.addColorStop(1, '#020304'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // Falling letters: what the tools printed, never invented text.
    const said = scene.said; if (said && !plain) { g.font = `13px ${MONO}`; g.textAlign = 'center'; const N = small ? 11 : 26; for (let i = 0; i < N; i++) { const c = this.rain[i]; if (run && !calm) c.y = (c.y + c.v * dt) % 1.25; const x = c.x * W * (small ? 26 / 11 : 1) % W; for (let k = 0; k < c.n; k++) { const y = c.y * H - k * 16; if (y < 0 || y > H) continue; g.fillStyle = rgb(heat > .3 ? C.hi : C.cy, (1 - k / c.n) * (k ? .2 : .5)); g.fillText(said[(c.o + k + Math.floor(c.y * 40)) % said.length], x, y); } } }
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; this.spots = [];
    const many = this.cells.length > 9, at3 = new Map<Cell, { o: V; s: number[]; k: Key }>();
    for (const c of this.cells) {
      for (let i = 0; i < 3; i++) c.pos[i] += (c.to[i] - c.pos[i]) * (calm ? 1 : Math.min(1, dt * 4)); const h = c.n.on || c.n.busy, k = h ? tint(c.n.sev) : 'cy', o: V = [c.pos[0] + Math.sin(time * .7 + c.ax) * .025, c.pos[1] + Math.cos(time * .6 + c.ax) * .025, c.pos[2]], s = this.view(...o); at3.set(c, { o, s, k });
      const A = c.lit ? Math.min(1, (real - c.lit) / .5) : c.n.busy ? .5 : 0, n = many ? 9 : 14, strand = (m: number[]) => Array.from({ length: n + 1 }, (_, i) => { const q = .24 + .76 * i / n, b = Math.sin(q * Math.PI), w = Math.sin(q * 9 + m[3] + time * .9) * .018 * b; return this.view(o[0] * q + m[0] * b + w, o[1] * q + m[1] * b - w, o[2] * q + m[2] * b); });
      (many || plain ? c.strands.slice(0, 2) : c.strands).forEach((m, i) => {
        const p = strand(m); this.line(p, C[k], h ? .1 * A + .05 : .045, (i ? 1.1 : 5) * (small ? .8 : 1) * (many ? .6 : 1)); if (h) { const top = A * p.length | 0; if (top > 1) this.line(p.slice(0, top), C[k], i ? .34 : .1, i ? 1.15 : many ? 5 : 9); }
        // Pulses go out only while a tool really works, and only to a cell it works on.
        if (run && (c.n.busy || c.n.on && c.n.ports.length > 0 && !c.id.startsWith('#')) && !calm) { const q = (time * (.34 + i * .05) + m[3]) % 1, e = p[Math.min(p.length - 1, q * p.length | 0)]; this.glow(k === 'cy' ? 'wh' : k, e[0], e[1], small ? 6 : 8, .85); }
        if (h && c.n.sev && !calm) { const q = 1 - (time * .3 + i * .21) % 1, e = p[Math.min(p.length - 1, q * p.length | 0)]; this.glow(k, e[0], e[1], small ? 9 : 13, .5); }
      });
      for (const v of c.ports.values()) { const d = real - v.born; if (d < .9 && !calm) { const p = strand(c.strands[0]), e = p[Math.max(0, Math.min(p.length - 1, (1 - d / .9) * p.length | 0))]; this.glow('wh', e[0], e[1], small ? 17 : 24, 1); } }
    }
    { // Friday's core
      const a = time * .22, ca = Math.cos(a), sa = Math.sin(a), beat = 1 + (run ? .035 * Math.sin(time * 6) : .012 * Math.sin(time * 1.6)), q = this.core.p.map((p) => { const x = p[0] * ca + p[2] * sa, z = p[2] * ca - p[0] * sa; return [...this.view(x * beat, p[1] * beat, z * beat, U * .58), z, p[3]]; }), sets: number[][] = [[], [], []]; for (const [i, j] of this.core.l) { const z = (q[i][3] + q[j][3]) / 2; sets[z < -.2 ? 0 : z < .35 ? 1 : 2].push(i, j); }
      const base = mix(C.cy, C.hi, Math.min(.9, heat)); sets.forEach((b, n) => { g.strokeStyle = rgb(base, [.1, .22, .42][n]); g.lineWidth = [.7, .9, 1.1][n]; g.beginPath(); for (let i = 0; i < b.length; i += 2) { g.moveTo(q[b[i]][0], q[b[i]][1]); g.lineTo(q[b[i + 1]][0], q[b[i + 1]][1]); } g.stroke(); });
      this.glow(heat > .3 ? 'hi' : 'cy', CX, CY, U * 1.15, .34); g.fillStyle = rgb(C.wh, .85); for (const p of q) if (p[3] > 0) { const f = Math.sin(time * (run ? 5 : 1.4) + p[4] * 40); if (f > .82) this.glow(heat > .3 && p[4] < .6 ? 'hi' : 'cy', p[0], p[1], 7, (f - .82) * 5); else g.fillRect(p[0] - .6, p[1] - .6, 1.3, 1.3); }
    }
    for (const c of this.cells) {
      const { o, s, k } = at3.get(c)!, h = c.n.on || c.n.busy, r = U * 1.05 * c.size, col = C[k], A = c.lit ? Math.min(1, (real - c.lit) / .4) : 0, at = (p: V) => { const wob = Math.sin(time * 1.1 + c.ax + p[0] * 9) * .012; return this.view(o[0] + (p[0] + wob) * r / this.SX, o[1] + (p[1] - wob) * r / this.SY, o[2] + p[2] * .7 * c.size); };
      const limb = (l: Limb, cc: C3, a: number, w: number) => { this.line(l.pts.map(at), cc, a, w); for (const kid of l.kids) limb(kid, cc, a * .72, w * .6); };
      for (const l of plain && many ? c.base.slice(0, 5) : c.base) limb(l, h ? col : C.cy, h ? .2 + .1 * A : .07, 1.1);
      for (const p of c.n.ports) { const v = c.ports.get(p.port); if (!v) continue; const fk = tint(p.sev), q = Math.min(1, (real - v.born) / .35); limb(v.limb, C[fk], .16 * q, 7); limb(v.limb, mix(C[fk], C.wh, .35), .35 + .5 * q, 1.5); const e = at(v.limb.pts[v.limb.pts.length - 1]), pu = p.sev && !calm ? 1 + .35 * Math.sin(time * 5 + p.port) : 1; this.glow(fk, e[0], e[1], (small ? 13 : 19) * pu * (1 + (1 - q) * 2) * Math.max(.6, c.size), 1); v.tip = e; }
      const R = (small ? 17 : 25) * s[2] * Math.max(.5, c.size), pulse = (h && c.n.sev || c.n.busy) && !calm ? 1 + .12 * Math.sin(time * 5) : 1; this.glow(k, s[0], s[1], R * 3.1 * pulse, h ? .75 * Math.max(A, c.n.busy ? .6 : 0) + .1 : .13); this.glow(h ? 'wh' : k, s[0], s[1], R * 1.05 * pulse, h ? .8 : .18);
      const ring = (q: number, cc: C3) => { g.strokeStyle = rgb(cc, (1 - q) * .55); g.lineWidth = 1.5; g.beginPath(); g.arc(s[0], s[1], R + q * R * 3, 0, 7); g.stroke(); }; if (h && k === 'hi' && !calm) ring((time * .55 + c.ax) % 1, C.hi); else if (c.n.busy && run && !calm) ring((time * .8 + c.ax) % 1, C.cy);
      if (this.pick === c.id) { g.strokeStyle = rgb(C.wh, .9); g.lineWidth = 1.5; g.setLineDash([10, 7]); g.lineDashOffset = -time * 18; g.beginPath(); g.arc(s[0], s[1], R * 1.7, 0, 7); g.stroke(); g.setLineDash([]); }
      this.spots.push([s[0], s[1], c.id, R]);
    }
    this.shock = this.shock.filter((x) => (x.a += dt * 1.1) < 1); if (!calm) for (const x of this.shock) { const q = 1 - (1 - x.a) ** 3; for (let i = 0; i < 3; i++) { g.strokeStyle = rgb(C[x.k], (1 - x.a) * (.8 - i * .24)); g.lineWidth = 3 - i; g.beginPath(); g.arc(x.x, x.y, Math.max(0, q * U * 1.7 - i * 12), 0, 7); g.stroke(); } }
    // Words
    g.globalCompositeOperation = 'source-over'; g.textAlign = 'center'; g.textBaseline = 'middle'; const words = (t: string, x: number, y: number, f: string, c: string) => { g.font = f; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = 'rgba(2,3,4,.85)'; g.strokeText(t, x, y); g.fillStyle = c; g.fillText(t, x, y); };
    for (const c of this.cells) {
      const { s } = at3.get(c)!, h = c.n.on || c.n.busy, px = Math.max(12, (small ? 15 : 19) * (many ? .78 : 1)), long = c.n.label.length > 5; g.font = `600 ${px}px ${HEAD}`; const w = long ? g.measureText(c.n.label).width / 2 : 0, x = long ? Math.max(CX - this.half + w + 6, Math.min(CX + this.half - w - 6, s[0])) : s[0], R = this.spots.find((q) => q[2] === c.id)![3];
      words(c.n.label, x, s[1] + (long ? R + px * .9 : 1), `600 ${px}px ${HEAD}`, h ? '#fff' : '#7f97a1');
      if (many && this.pick !== c.id) continue; for (const p of c.n.ports) { const tip = c.ports.get(p.port)?.tip; if (!tip) continue; const a = Math.atan2(tip[1] - s[1], tip[0] - s[0]), fk = tint(p.sev); words(String(p.port), tip[0] + Math.cos(a) * (small ? 15 : 20), tip[1] + Math.sin(a) * (small ? 13 : 16), `500 ${small ? 12 : 13}px ${MONO}`, fk === 'hi' ? '#ff8f9f' : fk === 'md' ? '#ffd08a' : '#bdf3ff'); }
    }
    words('FRIDAY', CX, CY, `600 ${small ? 15 : 19}px ${HEAD}`, '#fff');
    const b = this.banner; if (b && (b.a += dt) < 1.5) {
      const a = b.a, j = a < .28 && !calm ? (Math.random() - .5) * 10 : 0, y = CY - U, hi = tint(b.sev) === 'hi', ft = `600 ${small ? 17 : 25}px ${HEAD}`; g.globalAlpha = Math.min(1, (1.5 - a) * 4); g.font = ft; let title = b.title; while (title.length > 8 && g.measureText(title).width > W - 70) title = `${title.slice(0, -4)}…`; const tw = g.measureText(title).width; g.font = `500 ${small ? 12 : 13}px ${MONO}`; const w = Math.min(W - 16, Math.max(tw, g.measureText(b.where).width) + 44), hh = small ? 44 : 58;
      g.fillStyle = hi ? 'rgba(60,2,12,.92)' : 'rgba(52,32,2,.92)'; g.fillRect(CX - w / 2 + j, y - hh / 2, w, hh); g.fillStyle = rgb(C[hi ? 'hi' : 'md'], 1); g.fillRect(CX - w / 2 + j, y - hh / 2, 4, hh); g.fillRect(CX + w / 2 + j - 4, y - hh / 2, 4, hh); g.font = ft; if (a < .28 && !calm) { g.fillStyle = rgb(C.cy, .7); g.fillText(title, CX - 4 + j, y - 8); }
      g.fillStyle = '#fff'; g.font = ft; g.fillText(title, CX + j, y - (small ? 7 : 9)); g.font = `500 ${small ? 12 : 13}px ${MONO}`; g.fillStyle = hi ? '#ffb3bd' : '#ffdca6'; g.fillText(b.where, CX + j, y + (small ? 11 : 14)); g.globalAlpha = 1;
    }
  }
}
