/** Sounds of the golden home: "shunggg", a rush of air that lands on ringing metal. Made here, no sound files. */
export type Tone = 'wake' | 'open' | 'shut' | 'done';
/** root: pitch of the ring. rush: seconds of air before it. ring: seconds it rings. down: falls instead of rising. */
export interface Shung { root: number; rush: number; ring: number; loud: number; down?: boolean }
export const SHUNG: Record<Tone, Shung> = {
  wake: { root: 196, rush: 0.55, ring: 2.8, loud: 0.5 },
  open: { root: 294, rush: 0.2, ring: 1.5, loud: 0.34 },
  shut: { root: 220, rush: 0.16, ring: 0.5, loud: 0.2, down: true },
  done: { root: 440, rush: 0.05, ring: 1.3, loud: 0.2 },
};
/** Struck metal: overtones that are not whole multiples, each with its loudness. */
const METAL = [[1, 0.5], [2.01, 0.42], [2.76, 0.34], [4.07, 0.26], [5.43, 0.2], [8.21, 0.1], [11.3, 0.05]];

function noise(audio: BaseAudioContext, seconds: number, shape: (t: number) => number) {
  const n = Math.ceil(audio.sampleRate * seconds), b = audio.createBuffer(2, n, audio.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * shape(i / n); }
  return b;
}
export function playShung(audio: BaseAudioContext, to: AudioNode, at: number, s: Shung) {
  const hit = at + s.rush, end = hit + s.ring, out = audio.createGain(); out.gain.value = s.loud;
  const room = audio.createConvolver(), wet = audio.createGain(); room.buffer = noise(audio, Math.min(2, s.ring), t => (1 - t) ** 3); wet.gain.value = 0.35;
  out.connect(to); out.connect(room).connect(wet).connect(to);
  const ramp = (p: AudioParam, points: [number, number][]) => points.forEach(([t, v], i) => i ? p.exponentialRampToValueAtTime(v, t) : p.setValueAtTime(v, t));

  const air = audio.createBufferSource(), band = audio.createBiquadFilter(), airGain = audio.createGain(), tail = Math.min(0.5, s.ring * 0.4);
  air.buffer = noise(audio, s.rush + tail, () => 1); band.type = 'bandpass'; band.Q.value = 1.6;
  ramp(band.frequency, s.down ? [[at, 5000], [hit + tail, 250]] : [[at, 300], [hit, 6500], [hit + tail, 2500]]);
  ramp(airGain.gain, [[at, 0.001], [hit, 0.9], [hit + tail, 0.001]]);
  air.connect(band).connect(airGain).connect(out); air.start(at);

  for (const [times, level] of METAL) for (const off of [-1, 1]) {
    const o = audio.createOscillator(), g = audio.createGain(), side = audio.createStereoPanner(), hz = s.root * times * (1 + off * 0.0025), long = s.ring / (1 + times * 0.16);
    o.type = 'sine'; side.pan.value = off * 0.5; ramp(o.frequency, s.down ? [[hit - 0.04, hz], [hit + long, hz * 0.6]] : [[hit - 0.06, hz * 0.8], [hit + 0.03, hz]]);
    ramp(g.gain, [[hit - 0.06, 0.0001], [hit + 0.012, level * 0.32], [hit + long, 0.0001]]);
    o.connect(g).connect(side).connect(out); o.start(hit - 0.06 < at ? at : hit - 0.06); o.stop(end);
  }
  return end;
}

let audio: AudioContext | null = null;
export function tone(kind: Tone) {
  try { audio ??= new AudioContext(); if (audio.state === 'suspended') void audio.resume(); playShung(audio, audio.destination, audio.currentTime + 0.07, SHUNG[kind]); } catch { /* no sound device */ }
}
