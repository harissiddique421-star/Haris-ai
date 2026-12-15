/**
 * Live2D-style movement for one flat picture of Haris: the picture is laid on a fine mesh and the
 * mesh is bent every frame, so parts of her move on their own instead of the whole picture moving
 * together. Her head turns and nods on her neck, her long hair and dupatta sway like cloth, her chest
 * rises as she breathes, her kurti's hem swings, and her hands move a little.
 *
 * It needs to know where her parts are in each picture (a RigMap, in the picture's own pixels).
 * Outfits without one keep using the plain picture. It draws with WebGL, one draw call per frame; if
 * WebGL is missing, the caller keeps the plain picture.
 */

/** A small part that drifts on its own, such as a hand: centre, radius, and how far it moves. */
export interface RigSpot { x: number; y: number; r: number; ax: number; ay: number; speed: number; phase: number }

export interface RigMap {
  /** Where her head turns: the base of her neck. */
  neck: [number, number];
  /** Rows where the head stops following the neck turn (fully above the first, not at all below the second). */
  headRows: [number, number];
  /** The middle of her body (x), and how far from it the free hair and cloth start and are fully free. */
  centerX: number;
  side: [number, number];
  /** Rows where the hair and dupatta hang from, and where they are longest. */
  hangRows: [number, number];
  /** Chest band (top, middle, bottom) for breathing. */
  chest: [number, number, number];
  /** Hem band (top, middle, bottom) that swings. */
  hem: [number, number, number];
  spots: RigSpot[];
}

export const RIGS: Partial<Record<string, RigMap>> = {
  traditional: {
    neck: [168, 96],
    headRows: [86, 108],
    centerX: 168,
    side: [36, 78],
    hangRows: [92, 470],
    chest: [104, 140, 205],
    hem: [325, 368, 410],
    spots: [
      // The hand at her face, playing with her hair.
      { x: 136, y: 84, r: 22, ax: 1.4, ay: 1.1, speed: 1.9, phase: 0 },
      // The hand at her side, holding the dupatta.
      { x: 252, y: 284, r: 20, ax: 0.8, ay: 1.4, speed: 1.15, phase: 1.3 },
    ],
  },
};

export interface RigPose {
  t: number;
  /** -1..1 breathing. */
  breathe: number;
  /** Head turn in degrees (positive leans her head to the right of the picture), and shift in picture pixels. */
  head: number;
  headX: number;
  headY: number;
  /** How lively the hair and cloth are (1 = calm idle). */
  sway: number;
}

const COLS = 24, ROWS = 48;
/** Room around the picture (as a share of its size) so swaying hair is not cut off. */
export const RIG_PAD = { x: 0.08, y: 0.03 };

const smooth = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const bump = (a: number, m: number, b: number, v: number) => v <= a || v >= b ? 0 : v < m ? smooth(a, m, v) : 1 - smooth(m, b, v);

export class HarisRig {
  readonly canvas = document.createElement('canvas');
  private gl: WebGLRenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private posBuf: WebGLBuffer | null = null;
  private tex: WebGLTexture | null = null;
  private count = 0;
  private base = new Float32Array(0);
  private uv = new Float32Array(0);
  private out = new Float32Array(0);
  private w = 1;
  private h = 1;
  private map: RigMap | null = null;
  private meshReady = false;

  constructor() {
    this.canvas.className = 'haris2d-rig';
    try { this.gl = this.canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false }) as WebGLRenderingContext | null; } catch { this.gl = null; }
    if (this.gl) this.setupGl(this.gl);
  }

  get ok(): boolean { return !!this.gl && !!this.prog; }

  /** Uses this picture and map (or none: then it draws nothing and the caller shows the plain picture). */
  setPicture(img: HTMLImageElement, map: RigMap | null): boolean {
    this.map = map;
    const gl = this.gl; if (!gl || !this.prog || !map) return false;
    this.w = img.naturalWidth || 1; this.h = img.naturalHeight || 1;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); } catch { return false; }
    this.buildMesh();
    return true;
  }

  /** Matches the canvas to its size on screen. */
  fit(): void {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(r.width * dpr)), ch = Math.max(1, Math.round(r.height * dpr));
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
  }

  /** Where a picture point moves to for this pose (also used to move her eyelids and lips with her head). */
  move(x: number, y: number, p: RigPose): [number, number] {
    const m = this.map; if (!m) return [x, y];
    let dx = 0, dy = 0;
    // Head on the neck.
    const wh = 1 - smooth(m.headRows[0], m.headRows[1], y);
    if (wh > 0) {
      const a = p.head * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      const rx = x - m.neck[0], ry = y - m.neck[1];
      dx += wh * (rx * c - ry * s - rx + p.headX);
      dy += wh * (rx * s + ry * c - ry + p.headY);
    }
    // Free hair and dupatta: sway more the further out and the lower they hang.
    const side = smooth(m.side[0], m.side[1], Math.abs(x - m.centerX));
    const hang = smooth(m.hangRows[0], m.hangRows[1], y);
    if (side > 0 && hang > 0) {
      const k = side * hang * p.sway;
      const dir = x < m.centerX ? -1 : 1;
      dx += k * (3.2 * Math.sin(p.t * 1.25 - y * 0.018) + 1.2 * Math.sin(p.t * 2.1 + y * 0.031 + dir));
      dy += k * 0.9 * Math.sin(p.t * 1.6 - y * 0.02 + dir);
    }
    // Breathing: the chest widens a little and lifts.
    const wb = bump(m.chest[0], m.chest[1], m.chest[2], y) * (1 - side);
    if (wb > 0) { dx += wb * (x - m.centerX) * 0.014 * p.breathe; dy -= wb * 1.1 * p.breathe; }
    // Hem swing.
    const wk = bump(m.hem[0], m.hem[1], m.hem[2], y) * (1 - side * 0.5);
    if (wk > 0) dx += wk * 1.1 * p.sway * Math.sin(p.t * 1.7 + x * 0.04);
    // Hands and other small parts.
    for (const s of m.spots) {
      const d2 = ((x - s.x) ** 2 + (y - s.y) ** 2) / (s.r * s.r);
      if (d2 >= 1) continue;
      const k = (1 - d2) ** 2;
      dx += k * s.ax * Math.sin(p.t * s.speed + s.phase);
      dy += k * s.ay * Math.sin(p.t * s.speed * 1.27 + s.phase + 1);
    }
    return [x + dx, y + dy];
  }

  draw(p: RigPose): void {
    const gl = this.gl; if (!gl || !this.prog || !this.map || !this.count) return;
    const n = this.base.length / 2;
    // Picture pixels -> clip space, with the padding around the picture.
    const sx = 2 / (this.w * (1 + 2 * RIG_PAD.x)), sy = 2 / (this.h * (1 + 2 * RIG_PAD.y));
    const ox = this.w * RIG_PAD.x, oy = this.h * RIG_PAD.y;
    for (let i = 0; i < n; i++) {
      const [x, y] = this.move(this.base[i * 2], this.base[i * 2 + 1], p);
      this.out[i * 2] = (x + ox) * sx - 1;
      this.out[i * 2 + 1] = 1 - (y + oy) * sy;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.out, gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
  }

  dispose(): void {
    const gl = this.gl; if (!gl) return;
    gl.deleteTexture(this.tex); gl.deleteBuffer(this.posBuf); gl.deleteProgram(this.prog);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null; this.canvas.remove();
  }

  private setupGl(gl: WebGLRenderingContext): void {
    const shader = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
    const vs = shader(gl.VERTEX_SHADER, 'attribute vec2 p;attribute vec2 u;varying vec2 v;void main(){v=u;gl_Position=vec4(p,0.,1.);}');
    const fs = shader(gl.FRAGMENT_SHADER, 'precision mediump float;uniform sampler2D t;varying vec2 v;void main(){gl_FragColor=texture2D(t,v);}');
    if (!vs || !fs) return;
    const prog = gl.createProgram()!; gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'p'); gl.bindAttribLocation(prog, 1, 'u'); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    this.prog = prog;
    this.posBuf = gl.createBuffer();
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
  }

  private buildMesh(): void {
    const gl = this.gl!;
    if (this.meshReady) { for (let i = 0; i < this.uv.length; i += 2) { this.base[i] = this.uv[i] * this.w; this.base[i + 1] = this.uv[i + 1] * this.h; } return; }
    this.meshReady = true;
    const n = (COLS + 1) * (ROWS + 1);
    this.base = new Float32Array(n * 2); this.uv = new Float32Array(n * 2); this.out = new Float32Array(n * 2);
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
      const i = r * (COLS + 1) + c;
      this.uv[i * 2] = c / COLS; this.uv[i * 2 + 1] = r / ROWS;
      this.base[i * 2] = c / COLS * this.w; this.base[i * 2 + 1] = r / ROWS * this.h;
    }
    const idx = new Uint16Array(COLS * ROWS * 6); let k = 0;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c, b = a + 1, d = a + COLS + 1, e = d + 1;
      idx.set([a, b, d, b, e, d], k); k += 6;
    }
    this.count = idx.length;
    const uvBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.bufferData(gl.ARRAY_BUFFER, this.uv, gl.STATIC_DRAW);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  }
}
