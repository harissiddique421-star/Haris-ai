/**
 * The Live call on a slow or unsteady network. Raw microphone audio needs about 350 kbit/s of upload, all the time.
 * When the link cannot carry that, the sound waits in a queue and FRIDAY hears (and answers) everything late. So:
 *  - silence is not sent: after the user's turn only a short tail goes out, then the stream is paused (see LiveTransport);
 *  - on a weak link the voice goes out at 8 kHz, half the data;
 *  - what the user said is kept until FRIDAY answers, so a dropped or frozen connection can say it again to Google.
 */

/** Base64 of 16-bit silence: only zero bytes. */
export function isSilence(b64: string): boolean { return /^A*={0,2}$/.test(b64); }
/** Length in ms of base64 16-bit mono audio at 16 kHz. */
export function audioMs(b64: string): number { return b64.length * 0.75 / 32; }

/** 16 kHz to 8 kHz with a low-pass in between, so sharp sounds do not fold back as noise. Keeps its state between chunks. */
export class HalfRate {
  /** Windowed-sinc low-pass at 3.4 kHz (of 16 kHz), 31 taps. */
  private static readonly TAPS = (() => {
    const n = 31, fc = 3400 / 16000, mid = (n - 1) / 2;
    const taps = Array.from({ length: n }, (_, i) => { const x = i - mid; const sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x); return sinc * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (n - 1))); });
    const sum = taps.reduce((a, b) => a + b, 0); return taps.map(t => t / sum);
  })();
  private tail = new Float32Array(HalfRate.TAPS.length - 1);
  /** An odd chunk leaves one sample of the pair for the next chunk. */
  private phase = 0;
  reset() { this.tail.fill(0); this.phase = 0; }
  process(b64: string): string {
    const raw = atob(b64), n = raw.length >> 1, taps = HalfRate.TAPS, keep = taps.length - 1;
    const x = new Float32Array(keep + n); x.set(this.tail);
    for (let i = 0; i < n; i++) x[keep + i] = ((raw.charCodeAt(2 * i) | raw.charCodeAt(2 * i + 1) << 8) << 16) >> 16;
    let out = '';
    let i = this.phase;
    for (; i < n; i += 2) {
      let y = 0; for (let k = 0; k <= keep; k++) y += taps[k] * x[i + k];
      const v = Math.max(-32768, Math.min(32767, Math.round(y)));
      out += String.fromCharCode(v & 255, (v >> 8) & 255);
    }
    this.phase = i - n; this.tail = x.slice(n);
    return btoa(out);
  }
}

/** The browser's own view of the network (Network Information API; missing on some phones). */
export interface NetworkHint { effectiveType?: string; downlink?: number; rtt?: number; }
export function hintWeak(c: NetworkHint | null | undefined): boolean {
  return !!c && (/2g$/.test(c.effectiveType || '') || (c.downlink !== undefined && c.downlink > 0 && c.downlink < 0.6) || (c.rtt !== undefined && c.rtt >= 700));
}
/** Upload waiting in the phone (bytes) that means the link is behind, and that means pictures must wait. */
export const BACKLOG = 24_000, PICTURE_BACKLOG = 48_000;
/** From the end of the user's turn to Google's first sign of life: longer than this is a slow link. */
export const SLOW_ANSWER_MS = 3500;
/** A link found slow is treated as slow for this long. */
export const WEAK_MS = 120_000;
/** Remembers, across reconnects, that the link is slow. */
export class LinkQuality {
  private weakUntil = 0;
  constructor(private hint: () => NetworkHint | null | undefined, private now: () => number = () => Date.now()) {}
  slow() { this.weakUntil = this.now() + WEAK_MS; }
  get weak() { return this.now() < this.weakUntil || hintWeak(this.hint()); }
}

/** Longest turn kept for saying it again (20 s). A longer one is not repeated: half a sentence would mislead. */
const HELD_MS = 20_000;
/** A turn older than this is not repeated after a reconnect. */
const HELD_FOR_MS = 90_000;
/** What the user said and FRIDAY has not answered yet. */
export class HeldTurn {
  private chunks: string[] = []; private ms = 0; private lost = false; private at = 0;
  open = false;
  constructor(private now: () => number = () => Date.now()) {}
  add(b64: string) {
    // Still unanswered words stay in front of the new ones ("... hello?").
    if (!this.open) { if (!this.waiting) { this.chunks = []; this.ms = 0; this.lost = false; } this.open = true; }
    this.at = this.now(); this.ms += audioMs(b64);
    if (this.ms > HELD_MS) { this.lost = true; this.chunks = []; }
    if (!this.lost) this.chunks.push(b64);
  }
  end() { this.open = false; }
  /** FRIDAY answered (or started a phone action). In the middle of the next turn its beginning is gone, so that one is not repeated. */
  answered() { if (this.open) this.lost = true; this.chunks = []; this.ms = 0; }
  clear() { this.chunks = []; this.ms = 0; this.open = false; this.lost = false; }
  get waiting() { return this.chunks.length > 0 && this.now() - this.at < HELD_FOR_MS; }
  take(): string[] { const c = this.waiting ? this.chunks : []; this.clear(); return c; }
}
