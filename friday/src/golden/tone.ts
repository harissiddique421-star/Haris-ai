/** Soft sounds of the golden home: a tab opens (rising), closes (falling), or its work is done (one small bell). */
export type Tone = 'open' | 'shut' | 'done';
const NOTES: Record<Tone, [number, number][]> = { open: [[523, 0], [784, 0.09], [1047, 0.18]], shut: [[659, 0], [440, 0.09]], done: [[1175, 0], [1568, 0.07]] };
let audio: AudioContext | null = null;
export function tone(kind: Tone) {
  try {
    audio ??= new AudioContext(); if (audio.state === 'suspended') void audio.resume();
    const at = audio.currentTime + 0.01;
    for (const [hz, wait] of NOTES[kind]) {
      const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, at + wait); g.gain.exponentialRampToValueAtTime(0.06, at + wait + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + wait + 0.5);
      o.connect(g).connect(audio.destination); o.start(at + wait); o.stop(at + wait + 0.55);
    }
  } catch { /* no sound device */ }
}
