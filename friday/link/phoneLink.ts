/**
 * The PC's side of the phone link. It listens on the home network only while a phone is paired or a code is on the
 * screen, and answers nobody but that phone. The phone calls every few seconds while FRIDAY runs there: it brings its
 * state, edits, results and requests, and takes edits, commands and answers back.
 */
import net from 'node:net';
import dgram from 'node:dgram';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { readJsonFile, writeJsonFile } from '../shared/jsonFile';
import type { DayStore } from './dayStore';
import { PhoneFiles } from './phoneFiles';
import { LINK_PORT, makeCode, MAX_LINE, MAX_SEALED, open, Pairing, same, seal } from './wire';

export type PhoneCommandKind = 'ring' | 'stop_ring' | 'call' | 'open_app' | 'play_youtube' | 'torch' | 'say' | 'copy' | 'file';
export interface PhoneCommand { id: string; kind: PhoneCommandKind; text: string; on: boolean; file?: { id: string; name: string; size: number } }
export interface PhoneResult { ok: boolean; message: string }
interface Waiting { command: PhoneCommand; until: number; resolve(r: PhoneResult): void; longer(): void }
interface Secrets { get(name: string): string | undefined; set(name: string, value: string): void; delete(name: string): void }
export interface PhoneLinkOptions {
  dataDir: string; secrets: Secrets; items: DayStore;
  /** Does what the phone asked of this PC; the PC's own permission questions still appear on the PC. */
  runAsk(text: string): Promise<string>;
  /** Zero Gravity missions of this PC: what the phone shows, and what was pressed there. */
  missions?: { forPhone(): unknown[]; fromPhone(act: unknown): void; echoForPhone?(): unknown; swapSkills?(m: unknown): unknown };
  /** Cyber Arsenal of this PC, in the same way. */
  arsenal?: { forPhone(ask: unknown): unknown; fromPhone(act: unknown): boolean };
  /** Where files from the phone go. */
  inbox?(): string;
  changed?(): void; port?: number; address?(): string | Promise<string>; codeMs?: number; commandMs?: number; log?(line: string): void;
}
const SECRET = 'link:phone', ONLINE_MS = 75_000, NEEDS_TEXT: PhoneCommandKind[] = ['call', 'open_app', 'play_youtube', 'say', 'copy'];
const KINDS: PhoneCommandKind[] = ['ring', 'stop_ring', 'torch', ...NEEDS_TEXT];

/** The address other devices on the Wi-Fi reach this PC at. Connecting a UDP socket sends nothing; it only picks the route. */
export function homeAddress(): Promise<string> {
  const first = () => Object.values(os.networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))?.address || '';
  return new Promise(resolve => {
    const s = dgram.createSocket('udp4'); const done = (a: string) => { try { s.close(); } catch { /* closed */ } resolve(a); };
    s.once('error', () => done(first()));
    s.connect(53, '1.1.1.1', () => { const a = s.address().address; done(a && a !== '0.0.0.0' ? a : first()); });
  });
}

export class PhoneLink {
  private server: net.Server | null = null;
  private finder: dgram.Socket | null = null;
  private starting: Promise<void> | null = null;
  private phone: { id: string; name: string } | null = null;
  private code: { secret: string; text: string; until: number; tries: number } | null = null;
  private codeTimer: NodeJS.Timeout | null = null;
  private seen = 0;
  private status: { battery?: number; charging?: boolean; front?: boolean } = {};
  private waiting = new Map<string, Waiting>();
  private asks = new Map<string, { text: string; answer?: string; at: number }>();
  private open = new Set<net.Socket>();
  readonly files: PhoneFiles;
  private sending: Promise<unknown> = Promise.resolve();
  private readonly file: string;
  constructor(private readonly o: PhoneLinkOptions) {
    this.file = path.join(o.dataDir, 'phone-link.json'); this.files = new PhoneFiles(o.inbox ?? (() => path.join(os.homedir(), 'Downloads', 'Friday')));
    this.files.onMove = id => { for (const w of this.waiting.values()) if (w.command.file?.id === id) w.longer(); };
  }

  async initialize() {
    const saved = await readJsonFile<{ id?: string; name?: string }>(this.file, {});
    if (saved.id && this.key()) { this.phone = { id: saved.id, name: String(saved.name || 'Phone') }; await this.listen().catch(e => this.o.log?.(`phone link: ${e.message}`)); }
  }
  private key(): Buffer | null { try { const k = Buffer.from(this.o.secrets.get(SECRET) || '', 'base64'); return k.length === 32 ? k : null; } catch { return null; } }

  state() {
    const online = !!this.phone && Date.now() - this.seen < ONLINE_MS;
    return { paired: !!this.phone, online, name: this.phone?.name || '', seen: this.seen, battery: online ? this.status.battery ?? null : null, charging: online && !!this.status.charging, front: online && !!this.status.front,
      files: this.files.list(), code: this.code && this.code.until > Date.now() ? { text: this.code.text, until: this.code.until } : null };
  }
  private tell() { this.o.changed?.(); }

  // ---- pairing

  async startPairing() {
    const ip = await (this.o.address || homeAddress)(); if (!ip) throw new Error('This PC is not on a network. Connect it to your Wi-Fi first.');
    await this.listen();
    const { code, secret } = makeCode(ip), ms = this.o.codeMs ?? 5 * 60_000;
    this.code = { secret, text: code, until: Date.now() + ms, tries: 0 };
    if (this.codeTimer) clearTimeout(this.codeTimer);
    this.codeTimer = setTimeout(() => this.stopPairing(), ms); this.codeTimer.unref?.(); this.tell(); return this.state();
  }
  stopPairing() { this.code = null; if (this.codeTimer) clearTimeout(this.codeTimer); this.codeTimer = null; if (!this.phone) this.close(); this.tell(); return this.state(); }
  async unpair() {
    this.phone = null; this.seen = 0; this.status = {}; this.asks.clear(); this.o.secrets.delete(SECRET); this.files.stopAll('Your phone is no longer connected.');
    for (const w of this.waiting.values()) w.resolve({ ok: false, message: 'Your phone is no longer connected.' });
    this.waiting.clear(); if (!this.code) this.close(); await writeJsonFile(this.file, {}); this.tell(); return this.state();
  }

  // ---- commands for the phone

  private away(): PhoneResult { return { ok: false, message: this.phone ? 'Your phone is not answering. Open Friday on it and keep both on the same Wi-Fi.' : 'No phone is connected. Open Phone and press Connect phone.' }; }

  /** Waits until the phone did it, refused it, or did not come in time. */
  command(kind: string, text = '', on = true): Promise<PhoneResult> {
    const k = kind as PhoneCommandKind, t = String(text ?? '').trim().slice(0, 500);
    if (!KINDS.includes(k)) return Promise.resolve({ ok: false, message: 'The phone does not know this action.' });
    if (NEEDS_TEXT.includes(k) && !t) return Promise.resolve({ ok: false, message: 'Say what, or who.' });
    if (!this.state().online) return Promise.resolve(this.away());
    return this.give({ id: randomUUID(), kind: k, text: t, on });
  }
  /** Sends one file after the other. Ends when the phone has saved it, or says what went wrong. */
  async sendFile(file: string): Promise<PhoneResult> {
    if (!this.state().online) return this.away();
    let offer; try { offer = this.files.offer(file); } catch (e) { return { ok: false, message: e instanceof Error ? e.message : String(e) }; }
    const { id, name, size } = offer, turn = this.sending.then(() => this.give({ id: randomUUID(), kind: 'file', text: name, on: true, file: { id, name, size } })); this.sending = turn;
    const r = await turn; this.files.end(id, r.ok, r.message); this.tell(); return r;
  }
  private give(command: PhoneCommand): Promise<PhoneResult> {
    if (this.waiting.size >= 10) return Promise.resolve({ ok: false, message: 'Your phone is still busy with earlier requests.' });
    const ms = this.o.commandMs ?? 75_000;
    return new Promise(resolve => {
      const late = () => { this.waiting.delete(command.id); resolve({ ok: false, message: 'Your phone did not answer in time.' }); }; let timer = setTimeout(late, ms); timer.unref?.();
      this.waiting.set(command.id, { command, until: Date.now() + ms, longer() { clearTimeout(timer); timer = setTimeout(late, ms); timer.unref?.(); this.until = Date.now() + ms; }, resolve: r => { clearTimeout(timer); this.waiting.delete(command.id); resolve(r); } });
    });
  }

  // ---- the network side

  private listen(): Promise<void> {
    if (this.server?.listening) return Promise.resolve();
    const port = this.o.port ?? LINK_PORT;
    return this.starting ??= new Promise<void>((resolve, reject) => {
      const s = net.createServer(c => this.serve(c)); s.maxConnections = 20;
      s.once('error', (e: NodeJS.ErrnoException) => reject(new Error(e.code === 'EADDRINUSE' ? `Another program is using port ${port}. Restart the PC and try again.` : e.message)));
      s.listen(port, '0.0.0.0', () => { this.server = s; s.on('error', () => {}); if (port) this.answerFinder(port); resolve(); });
    }).finally(() => { this.starting = null; });
  }
  get port() { const a = this.server?.address(); return a && typeof a === 'object' ? a.port : 0; }
  /** The router may give this PC a new address; the paired phone asks the whole Wi-Fi for it by id. */
  private answerFinder(port: number) {
    const u = dgram.createSocket({ type: 'udp4', reuseAddr: true }); u.on('error', () => { try { u.close(); } catch { /* closed */ } });
    u.on('message', (m, from) => { if (m.length < 200 && this.phone && m.toString('utf8') === `friday-find|${this.phone.id}`) u.send(`friday-here|${this.phone.id}`, from.port, from.address); });
    u.bind(port); u.unref(); this.finder = u;
  }
  private close() { this.server?.close(); this.server = null; try { this.finder?.close(); } catch { /* closed */ } this.finder = null; for (const c of this.open) c.destroy(); }
  dispose() { if (this.codeTimer) clearTimeout(this.codeTimer); this.close(); }

  private serve(c: net.Socket) {
    this.open.add(c); c.on('close', () => this.open.delete(c)); c.on('error', () => c.destroy());
    const limit = setTimeout(() => c.destroy(), 20_000); c.on('close', () => clearTimeout(limit));
    let buffer = '', most = MAX_LINE, step: (line: any) => any = first => this.hello(first, next => { step = next; if (first?.t === 'hi') most = MAX_SEALED; });
    c.setEncoding('utf8');
    c.on('data', (chunk: string) => {
      buffer += chunk; if (buffer.length > most) { c.destroy(); return; }
      let end: number;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
        try { const answer = step(JSON.parse(line)); c.write(JSON.stringify(answer) + '\n'); if (answer.end) c.end(); }
        catch { c.destroy(); return; }
      }
    });
  }
  /** The first line says what this is; `next` handles the second and last one. Anything unexpected ends the connection. */
  private hello(first: any, next: (step: (line: any) => any) => void): any {
    const over = () => { throw new Error('over'); };
    if (first?.t === 'pair') {
      const code = this.code; if (!code || code.until < Date.now()) return { error: 'no-code', end: true };
      // Counted before the proof, so breaking off can't buy extra guesses.
      if (++code.tries > 5) { this.stopPairing(); return { error: 'no-code', end: true }; }
      const mine = new Pairing(), salt = randomBytes(16).toString('base64'), other = String(first.pub);
      next(line => {
        next(over); if (this.code !== code) return { error: 'no-code', end: true };
        const name = String(line.name || 'Phone').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40) || 'Phone', f = mine.finish('pc', other, code.secret, salt, String(line.name || ''));
        if (!same(line.proof, f.phone)) return { error: 'wrong-code', end: true };
        this.o.secrets.set(SECRET, f.key.toString('base64')); this.phone = { id: randomUUID(), name }; this.seen = Date.now(); this.status = {}; this.asks.clear();
        void writeJsonFile(this.file, this.phone); this.stopPairing(); this.o.log?.('phone link: paired');
        return { proof: f.pc.toString('base64'), id: this.phone.id, pc: os.hostname().slice(0, 40), end: true };
      });
      return { pub: mine.pub, salt };
    }
    const key = this.key(); if (first?.t !== 'hi' || !this.phone || first.id !== this.phone.id || !key) return { error: 'unknown', end: true };
    const fresh = randomBytes(16).toString('base64');
    next(line => { next(over); const m = open(key, `phone|${fresh}`, line.c); return { c: seal(key, `pc|${fresh}`, m?.get ? this.piece(() => this.files.give(m)) : m?.put ? this.piece(() => this.files.take(m)) : this.exchange(m)), end: true }; });
    return { ch: fresh };
  }
  private piece(f: () => object) { this.seen = Date.now(); const r = f(); this.tell(); return r; }
  private exchange(m: any) {
    this.seen = Date.now(); const b = Number(m?.status?.battery);
    this.status = { battery: b >= 0 && b <= 100 ? Math.round(b) : undefined, charging: m?.status?.charging === true, front: m?.status?.front === true };
    if (Array.isArray(m.items) && m.items.length) this.o.items.merge(m.items);
    for (const r of Array.isArray(m.results) ? m.results.slice(0, 20) : []) this.waiting.get(String(r?.id))?.resolve({ ok: r.ok === true, message: String(r.message || '').slice(0, 600) });
    const asks = (Array.isArray(m.asks) ? m.asks.slice(0, 5) : []).filter((a: any) => /^[A-Za-z0-9-]{6,64}$/.test(String(a?.id)) && String(a?.text || '').trim());
    for (const a of asks) if (!this.asks.has(a.id)) this.start(a.id, String(a.text).trim().slice(0, 1000));
    for (const [id, a] of this.asks) if (Date.now() - a.at > 3_600_000) this.asks.delete(id);
    for (const a of Array.isArray(m.missionActs) ? m.missionActs.slice(0, 10) : []) if (!this.o.arsenal?.fromPhone(a)) this.o.missions?.fromPhone(a);
    this.tell(); const day = this.o.items.since(Number(m.rev) || 0);
    return { ...day, commands: [...this.waiting.values()].filter(w => w.until > Date.now()).map(w => w.command), answers: asks.map((a: any) => ({ id: a.id, text: this.asks.get(a.id)?.answer })).filter((a: any) => a.text), missions: this.o.missions?.forPhone() ?? [], echo: this.o.missions?.echoForPhone?.(), arsenal: this.o.arsenal?.forPhone(m.arsenal), ...(m.skills ? { skills: this.o.missions?.swapSkills?.(m.skills) } : {}), pc: os.hostname().slice(0, 40) };
  }
  private start(id: string, text: string) {
    const entry: { text: string; answer?: string; at: number } = { text, at: Date.now() }; this.asks.set(id, entry);
    this.o.runAsk(text).then(r => { entry.answer = r.slice(0, 1500) || 'Done.'; }, e => { entry.answer = `The PC could not do this: ${String(e?.message || e).slice(0, 300)}`; });
  }
}
