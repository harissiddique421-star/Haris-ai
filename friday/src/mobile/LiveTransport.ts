import type { AudioSocket } from '../lib/audio';
import { MOBILE_TOOL } from './actions';
import { audioMs, BACKLOG, HalfRate, HeldTurn, isSilence, LinkQuality, PICTURE_BACKLOG, SLOW_ANSWER_MS } from './link';

export interface MobileLiveBridge { startLive(id: string): void; endLive(): void; reconnectLive?(id: string): void; }

/**
 * Session resumption: Google sends a handle during the call; an automatic reconnect (session ending,
 * dropped connection) passes it back so the conversation carries on. A call the user starts is fresh.
 * Turned off for good if Google ever refuses the setting, so calls still start.
 */
/**
 * handoff: an automatic reconnect is replacing this connection, so closing it must not end the phone's
 * call service (which keeps FRIDAY running while she is in the background); the next connection reuses it.
 */
export const liveResume = { handle: '', resuming: false, /** Sample rate of the conversation a handle belongs to: resuming keeps it. */ rate: 0, handoff: false, off: (() => { try { return localStorage.getItem('friday.resumeOff') === '1'; } catch { return false; } })(),
  // Without context compression Google ends a Live session after about 2 minutes once screen or camera images are
  // sent (15 minutes for voice only). The sliding window lifts both limits, so a shared screen does not end the call.
  compressOff: (() => { try { return localStorage.getItem('friday.compressOff') === '1'; } catch { return false; } })() };
/**
 * Microphone mute for the Live call: while muted no microphone audio leaves the phone, and Google is
 * told the audio stream paused, so it does not wait for the rest of a sentence. Turned off with each new call.
 */
export const liveMic = { muted: false, ended: false };
/** How good the network is, and what the user said that is not answered yet. Both outlive one connection. */
export const liveLink = new LinkQuality(() => (navigator as any).connection);
export const heldTurn = new HeldTurn();
/** When a silent connection was last replaced, so room noise that Google rightly ignores cannot cause one reconnect after another. */
let replacedAt = 0;
/** Google closes a call after 120 s without anything from the phone; this is well before that. */
const KEEP_ALIVE_MS = 40_000;
/** Upload that does not move at all for this long is a dead connection (Wi-Fi to mobile data, a lift, a tunnel). */
const STUCK_MS = 7000;
/** After a real turn Google normally shows a sign of life within a second or two. */
const NO_ANSWER_MS = 10_000, REPLACE_EVERY_MS = 180_000, REAL_TURN_MS = 1000;
/** On a slow link one camera or screen picture per this long, and none while the user talks. */
const WEAK_PICTURE_MS = 10_000;
/** 64 ms of silence. */
const SILENCE = btoa('\0'.repeat(2048));
const AUDIO_END = '{"realtimeInput":{"audioStreamEnd":true}}';
/** How the audio engine frames a microphone chunk: {"audio":"<base64>"} (see sendAudio in lib/audio.ts). */
const AUDIO_PREFIX = '{"audio":"';
/** Live call end of turn: quiet time before Gemini answers, 400-1000 ms (default 500, the shortest Google recommends). */
function endMs(value: unknown) { const ms = Number(value); return Number.isFinite(ms) && ms > 0 ? Math.max(400, Math.min(1000, Math.round(ms))) : 500; }
/** Adapt the native short-lived token and Gemini Live protocol to the PC audio engine. */
export class MobileLiveTransport implements AudioSocket {
  readyState = 0;
  binaryType = 'blob';
  onopen: AudioSocket['onopen'] = null;
  onmessage: AudioSocket['onmessage'] = null;
  onerror: AudioSocket['onerror'] = null;
  onclose: AudioSocket['onclose'] = null;
  private socket: WebSocket | null = null;
  private ready = false;
  private model = '';
  private toolCalls = new Map<string, { id?: string; name: string }>();
  private id = crypto.randomUUID();
  private timeout: ReturnType<typeof setTimeout>;
  private receiveChain = Promise.resolve();
  // Microphone stream: paused between turns, so silence does not fill a slow link (or the model's memory).
  private paused = false; private quietMs = 0; private tailMs = 900; 
  /** Google ends the call (code 1007) when the sample rate changes, so the first sound of a connection decides it: null = 16 kHz. */
  private half: HalfRate | null | undefined; private resumed = false;
  private sentAt = 0; private sentBytes = 0; private moved = 0; private movedAt = 0; private pictureAt = 0;
  private turnMs = 0; private askedAt = 0; private heardAt = 0;
  private pulse: ReturnType<typeof setInterval> | null = null;
  constructor(private bridge: MobileLiveBridge) {
    window.addEventListener('myraa:mobile-live', this.nativeEvent);
    this.timeout = this.patience();
    if (liveResume.handoff && bridge.reconnectLive) bridge.reconnectLive(this.id); else bridge.startLive(this.id);
    liveResume.handoff = false;
  }
  /** 20 s for the key and, on a slow network, 20 s more for the call itself. */
  private patience() { return setTimeout(() => this.fail(navigator.onLine === false ? 'No internet connection. Connect to the internet and try again.' : 'Live voice timed out while connecting. Your network may be slow; check your connection and Live model access.'), 20000); }
  private packet(value: unknown) { if (this.readyState !== 3) this.onmessage?.({ data: JSON.stringify(value) }); }
  private fail(message: string) { this.packet({ type: 'error', error: message }); this.close(); }
  private nativeEvent = (event: Event) => {
    const value = (event as CustomEvent).detail;
    if (!value || value.id !== this.id || this.readyState === 3) return;
    if (value.type === 'live-error') { this.fail(value.message || 'Gemini Live could not start.'); return; }
    if (value.type !== 'live-token' || this.socket) return;
    if (typeof value.token !== 'string' || !value.token.startsWith('auth_tokens/') || !/^[A-Za-z0-9._-]{1,100}$/.test(value.model)) {
      this.fail('The Live session credential was invalid. Try connecting again.'); return;
    }
    this.model = value.model; this.tailMs = endMs(value.endMs) + 400;
    clearTimeout(this.timeout); this.timeout = this.patience();
    const socket = new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=' + encodeURIComponent(value.token));
    this.socket = socket;
    socket.onopen = () => {
      if (this.readyState === 3) { socket.close(); return; }
      this.readyState = 1; this.resumed = !liveResume.off && liveResume.resuming && !!liveResume.handle;
      socket.send(JSON.stringify({ setup: {
        model: 'models/' + value.model,
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: value.voice || 'Aoede' } } } },
        systemInstruction: { parts: [{ text: value.instruction || 'You are MYRAA. Speak warmly and naturally in the user’s language.' }] },
        // Hear normal and short commands right away (the phone already keeps FRIDAY's own voice and small noises
        // from interrupting her while she talks), and end the turn after the configured quiet time (default 0.5 s;
        // Google recommends 0.5 s or more so a brief pause doesn't split the sentence). The phone also
        // ends the turn itself (audioStreamEnd) as soon as it hears that the user stopped, whatever the room does.
        realtimeInputConfig: { automaticActivityDetection: { startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH', prefixPaddingMs: 200, silenceDurationMs: endMs(value.endMs) } },
        inputAudioTranscription: {}, outputAudioTranscription: {}, tools: [{ functionDeclarations: [MOBILE_TOOL] }, { googleSearch: {} }],
        ...(liveResume.compressOff ? {} : { contextWindowCompression: { slidingWindow: {} } }),
        ...(liveResume.off ? {} : { sessionResumption: liveResume.resuming && liveResume.handle ? { handle: liveResume.handle } : {} }),
      } }));
      this.onopen?.({});
    };
    socket.onmessage = event => {
      // Blob decoding must preserve arrival order, especially interruption vs audio.
      this.receiveChain = this.receiveChain.then(async () => {
        if (this.readyState === 3) return;
        const raw = typeof event.data === 'string' ? event.data : await (event.data as Blob).text();
        const data = JSON.parse(raw); this.alive();
        if (data.error) { this.fail('Gemini Live rejected the session. Check the key, quota and Live model access in Settings.'); return; }
        if (data.setupComplete) { this.ready = true; clearTimeout(this.timeout); this.startPulse(); this.sayAgain(); this.packet({ type: 'status', status: 'connected' }); }
        for (const call of data.toolCall?.functionCalls || []) {
          const callId = call.id || crypto.randomUUID();
          if (this.toolCalls.has(callId)) continue;
          if (this.toolCalls.size >= 128) { this.fail('Too many actions in this call. Reconnect to continue.'); return; }
          this.toolCalls.set(callId, { id: call.id, name: call.name });
          this.packet({ type: 'toolCall', callId, name: call.name, args: call.args || {} });
        }
        const content = data.serverContent;
        if (data.toolCall || content?.modelTurn || content?.outputTranscription?.text) heldTurn.answered();
        if (content?.interrupted) this.packet({ type: 'interrupted' });
        if (content?.inputTranscription?.text) this.packet({ type: 'transcription', role: 'user', text: content.inputTranscription.text });
        if (content?.outputTranscription?.text) this.packet({ type: 'transcription', role: 'model', text: content.outputTranscription.text });
        for (const part of content?.modelTurn?.parts || []) {
          if (part.inlineData?.mimeType?.startsWith('audio/pcm') && part.inlineData.data && part.inlineData.data.length > 8) this.packet({ type: 'audio', audio: part.inlineData.data });
        }
        if (content?.turnComplete) this.packet({ type: 'turnComplete' });
        const update = data.sessionResumptionUpdate;
        if (update?.resumable && typeof update.newHandle === 'string' && update.newHandle.length < 4096) liveResume.handle = update.newHandle;
        if (data.goAway) this.fail('This Live session is ending. Tap Talk to start a fresh call.');
      }).catch(() => this.fail('The Live audio connection returned an unreadable message. Reconnect to continue.'));
    };
    socket.onerror = () => this.fail(`The Live audio connection failed ${this.ready ? 'during the call' : 'while starting'}. Check your network and Gemini Live access.`);
    socket.onclose = event => {
      if (this.readyState === 3) return;
      if (event.code !== 1000) {
        // Show Google's own reason so a rejected setup, quota or model problem can be told apart.
        const reason = String(event.reason || '').replace(/\s+/g, ' ').slice(0, 160);
        const when = this.ready ? 'during the call' : 'while starting';
        // Google refused the resumption setting itself: stop asking for it so calls keep starting.
        if (!this.ready && !liveResume.off && (event.code === 1007 || event.code === 1008) && /resum/i.test(reason)) {
          liveResume.off = true; liveResume.handle = ''; try { localStorage.setItem('friday.resumeOff', '1'); } catch { /* private mode */ }
        }
        // Google refused context compression: start without it (calls with a shared screen then end after ~2 minutes).
        if (!this.ready && !liveResume.compressOff && (event.code === 1007 || event.code === 1008) && /compress|sliding/i.test(reason)) {
          liveResume.compressOff = true; try { localStorage.setItem('friday.compressOff', '1'); } catch { /* private mode */ }
        }
        this.fail(`Gemini Live disconnected ${when} (code ${event.code}${reason ? ': ' + reason : ''}). Check your key, quota and Live model in Settings.`);
      }
      else { this.packet({ type: 'status', status: 'session_closed' }); this.close(); }
    };
  };
  send(raw: string) {
    if (!this.ready || this.readyState !== 1 || this.socket?.readyState !== WebSocket.OPEN) return;
    // Hot path (many times a second): microphone audio arrives as {"audio":"<base64>"}. Base64 needs no JSON escaping,
    // so the chunk is passed straight through instead of being parsed and re-encoded every time.
    if (raw.startsWith(AUDIO_PREFIX) && raw.endsWith('"}') && raw.indexOf('"', AUDIO_PREFIX.length) === raw.length - 2) {
      this.microphone(raw.slice(AUDIO_PREFIX.length, -2)); return;
    }
    const data = JSON.parse(raw);
    if (data.audio) this.microphone(data.audio);
    // Voice ID: the owner's turn ended while other people may still be talking; Gemini answers now.
    else if (data.type === 'audioEnd') { if (!liveMic.muted) { this.put(AUDIO_END); this.turnOver(); } }
    else if (data.type === 'text' && data.text) this.put(JSON.stringify({ realtimeInput: { text: data.text } }));
    else if (data.type === 'video' && typeof data.video === 'string' && data.video.length > 0 && data.video.length < 600000) { if (this.pictureFits()) this.put(JSON.stringify({ realtimeInput: { video: { data: data.video, mimeType: 'image/jpeg' } } })); }
    else if (data.type === 'toolResponse') {
      const call = this.toolCalls.get(data.id);
      if (call && call.name === data.name) this.put(JSON.stringify({ toolResponse: { functionResponses: [{ ...(call.id ? { id: call.id } : {}), name: call.name, response: this.spokenNow(data.output) }] } }));
    }
    // Only audio, text, camera/screen JPEG frames and mobile_action results; no desktop tools.
  }
  private put(packet: string) { this.socket?.send(packet); this.sentAt = Date.now(); this.sentBytes += packet.length; }
  private get backlog() { return this.socket?.bufferedAmount || 0; }
  private microphone(b64: string) {
    if (liveMic.muted) { if (!liveMic.ended) { liveMic.ended = true; this.put(AUDIO_END); this.paused = true; heldTurn.end(); } return; }
    liveMic.ended = false;
    const ms = audioMs(b64);
    if (isSilence(b64)) {
      if (this.paused) return;
      // The quiet after a turn: enough for Google to hear that it ended, then the stream pauses (Google asks for
      // audioStreamEnd when it does) until the user talks again.
      this.quietMs += ms;
      if (this.quietMs > this.tailMs) { this.paused = true; this.put(AUDIO_END); if (heldTurn.open) this.turnOver(); return; }
      if (heldTurn.open) heldTurn.add(b64);
      this.voice(b64); return;
    }
    if (this.backlog > BACKLOG) liveLink.slow();
    if (!heldTurn.open) { this.turnMs = 0; this.askedAt = 0; }
    this.paused = false; this.quietMs = 0; this.turnMs += ms;
    heldTurn.add(b64); this.voice(b64);
  }
  /** Every sound of this connection goes through here, so all of it has the one rate. */
  private voice(b64: string) {
    if (this.half === undefined) {
      const rate = this.resumed && liveResume.rate ? liveResume.rate : liveLink.weak ? 8000 : 16000;
      liveResume.rate = rate; this.half = rate === 8000 ? new HalfRate() : null;
    }
    this.put('{"realtimeInput":{"audio":{"data":"' + (this.half ? this.half.process(b64) : b64) + '","mimeType":"audio/pcm;rate=' + (this.half ? 8000 : 16000) + '"}}}');
  }
  /** The user stopped: from now Google owes an answer. */
  private turnOver() { heldTurn.end(); this.quietMs = 0; if (this.turnMs >= REAL_TURN_MS) this.askedAt = Date.now(); this.turnMs = 0; }
  /** Anything from Google: the connection works. How long it took after the turn shows how slow the link is. */
  private alive() {
    this.heardAt = Date.now();
    if (this.askedAt) { if (this.heardAt - this.askedAt > SLOW_ANSWER_MS) liveLink.slow(); this.askedAt = 0; }
  }
  /** A picture is far bigger than speech; on a slow link it would hold up the user's words. */
  private pictureFits() {
    const now = Date.now();
    if (this.backlog > PICTURE_BACKLOG || (liveLink.weak && (heldTurn.open || now - this.pictureAt < WEAK_PICTURE_MS))) return false;
    this.pictureAt = now; return true;
  }
  /** The last connection broke before FRIDAY answered: say the user's own words again, so they need not repeat themselves. */
  private sayAgain() {
    const chunks = heldTurn.take(); if (!chunks.length) return;
    for (const c of chunks) { heldTurn.add(c); this.turnMs += audioMs(c); this.voice(c); }
    this.put(AUDIO_END); this.paused = true; this.turnOver();
  }
  private startPulse() { if (this.pulse) return; this.movedAt = this.sentAt = this.heardAt = Date.now(); this.pulse = setInterval(() => this.check(), 1000); }
  private check() {
    const now = Date.now();
    // The queue counts as moving when bytes left it, even while new ones are added.
    const gone = this.sentBytes - this.backlog;
    if (this.backlog === 0 || gone > this.moved) this.movedAt = now;
    this.moved = gone;
    const stuck = now - this.movedAt >= STUCK_MS && now - this.heardAt >= STUCK_MS;
    const silent = this.askedAt > 0 && heldTurn.waiting && now - this.askedAt >= NO_ANSWER_MS && now - replacedAt >= REPLACE_EVERY_MS;
    if (stuck || silent) { if (silent) replacedAt = now; liveLink.slow(); this.fail('The Live audio connection failed during the call. Check your network and Gemini Live access.'); return; }
    if (now - this.sentAt >= KEEP_ALIVE_MS && !heldTurn.open) { this.voice(SILENCE); this.put(AUDIO_END); this.paused = true; }
  }
  /**
   * Gemini 3.8 Live, 4 Live and Gemini Live 1 run functions in the background by default and may hold a result back until they have
   * finished talking. INTERRUPT makes them say the result as soon as the phone has it. Older models do not know the field.
   */
  private spokenNow(output: unknown) {
    return /^gemini-(?:3\.8-live|4-live|live-1$)/.test(this.model) && output && typeof output === 'object' ? { ...output, scheduling: 'INTERRUPT' } : output;
  }
  close() {
    if (this.readyState === 3) return;
    this.readyState = 3; this.ready = false; clearTimeout(this.timeout); if (this.pulse) { clearInterval(this.pulse); this.pulse = null; }
    window.removeEventListener('myraa:mobile-live', this.nativeEvent);
    if (this.socket) { this.socket.onopen = null; this.socket.onmessage = null; this.socket.onclose = null; this.socket.onerror = null; this.socket.close(); this.socket = null; }
    if (!liveResume.handoff) this.bridge.endLive();
  }
}
