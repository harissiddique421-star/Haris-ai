/** Everything the golden PC home needs from the backend: the shared day, the phone link, this PC's state and market candles. */
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { appEvents } from '../shared/appEvents';
import { DayStore } from './dayStore';
import { fileToPhone } from './fileWords';
import { findFiles, selectedFiles } from './findFile';
import { PhoneLink, type PhoneLinkOptions, type PhoneResult } from './phoneLink';
import { ARSENAL_TOOL, type ArsenalDesk } from '../arsenal/desk';
import { arsenalWords } from '../arsenal/words';
import type { MissionDesk } from '../mission/node/desk';
import { missionGoal, skillGoal } from '../mission/words';

export const PHONE_TOOL = 'phoneAction', DAY_TOOL = 'dayPlan', MISSION_TOOL = 'mission';
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export class JarvisHub {
  readonly day: DayStore; readonly phone: PhoneLink;
  private tabsSeen = 0;
  private last = os.cpus().map(c => c.times); private cpu = 0;
  constructor(private readonly o: Omit<PhoneLinkOptions, 'items' | 'missions' | 'arsenal'> & { missions?: MissionDesk; arsenal?: ArsenalDesk }, private readonly get: typeof fetch = fetch) {
    this.day = new DayStore(o.dataDir); this.phone = new PhoneLink({ ...o, items: this.day, runAsk: async text => {
      const f = fileToPhone(text, true); if (f !== null) return (await this.sendFile(f)).message;
      const want = o.missions ? skillGoal(text) : null;
      if (want !== null) { if (want.length < 4) return 'Say what the skill should do.'; o.missions!.control.echo.learn(want); return 'ECHO started on the PC. It is not learned yet; the Echo page shows how far it is.'; }
      const sec = o.arsenal ? arsenalWords(text) : null;
      if (sec && 'scan' in sec) try { const s = await o.arsenal!.startByWords(sec.scan, sec.profile, 'phone'); return `${s.name} started on the PC. You can watch it in Settings, Cyber Arsenal.`; } catch (e) { return e instanceof Error ? e.message : String(e); }
      const goal = o.missions ? missionGoal(text) : null; if (!goal) return o.runAsk(text);
      o.missions!.start(goal, 'phone'); return 'The mission started on the PC. You can follow it here.';
    } });
  }
  async initialize() {
    if (this.o.missions) this.o.missions.toPhone = paths => this.soon(this.sendFile('', paths));
    await this.day.initialize(); await this.phone.initialize(); }

  /** The golden home asks for its data every few seconds; a hidden window is slowed to about once a minute. */
  tabsOpen(now = Date.now()) { return now - this.tabsSeen < 90_000; }

  pc() {
    const now = os.cpus().map(c => c.times); let idle = 0, all = 0;
    now.forEach((t, i) => { const p = this.last[i]; if (!p) return; idle += t.idle - p.idle; all += Object.values(t).reduce((a, b) => a + b, 0) - Object.values(p).reduce((a, b) => a + b, 0); });
    if (all > 200) { this.cpu = Math.round(100 * (1 - idle / all)); this.last = now; }
    return { name: os.hostname(), cpu: this.cpu, memory: Math.round(100 * (1 - os.freemem() / os.totalmem())), uptime: Math.round(os.uptime()) };
  }

  /** Binance's public prices, oldest first, like the phone's TradeData.java. No key and no account. */
  async candles(code: string, frame: string, count = 5000) {
    const step = ({ '5m': 300_000, '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000 } as Record<string, number>)[frame];
    if (!step || !/^[A-Z0-9]{5,20}$/.test(code)) return { ok: false, message: 'That market or time frame is not valid.' };
    const now = Date.now(), rows: number[][] = []; let from = now - now % step - step * (Math.max(2, Math.min(5000, count || 5000)) - 1), last = -1;
    try {
      for (let page = 0; page < 5; page++) {
        const r = await this.get(`https://data-api.binance.vision/api/v3/klines?symbol=${code}&interval=${frame}&limit=1000&startTime=${from}`, { signal: AbortSignal.timeout(15_000) });
        if (!r.ok) return { ok: false, message: r.status === 400 ? `Binance has no market called ${code}.` : r.status === 429 || r.status === 418 ? 'Binance asks us to slow down. Try again in a minute.' : `Binance prices are not available right now (${r.status}).` };
        const got = await r.json() as any[][]; for (const x of got) if (x[0] > last) { last = x[0]; rows.push(x.slice(0, 6).map(Number)); }
        from = last + step; if (got.length < 1000 || from > now) break;
      }
      return { ok: true, rows };
    } catch { return { ok: false, message: 'Could not reach the market prices. Check the internet and try again.' }; }
  }

  /** Opens a tab on the golden home. False when that screen is not open. */
  openTab(payload: Record<string, unknown>): boolean { if (!this.tabsOpen()) return false; appEvents.publish('tab.open', payload); return true; }

  /** What the owner meant: the marked files when `words` is empty, a full path, or a name to look for. */
  async sendFile(words: string, paths?: string[]): Promise<PhoneResult> {
    let files = paths ?? [];
    if (!paths && !this.phone.state().online) return this.phone.sendFile('');
    if (!paths && path.isAbsolute(words)) files = [words];
    else if (!paths && !words) {
      const marked = await selectedFiles(); if (marked.length > 1) return { ok: false, message: 'Files are marked in more than one window. Mark them in one window only, or say the name of the file.' };
      files = marked[0] ?? []; if (!files.length) return { ok: false, message: 'Which file? Click it once in its folder so it is marked, or say its name.' };
    } else if (!paths) {
      files = await findFiles(words); if (!files.length) return { ok: false, message: `I found no file called ${words}. Say it another way, or mark it in its folder.` };
      if (files.length > 1) return { ok: false, message: `Several files fit: ${files.map(f => path.basename(f)).join(', ')}. Say the full name of one.` };
    }
    if (files.length > 30) return { ok: false, message: 'That is more than 30 files. Make them one zip file, then send that.' };
    const all = await Promise.all(files.map(f => this.phone.sendFile(f))), bad = all.filter(r => !r.ok);
    return all.length === 1 ? all[0] : bad.length ? { ok: false, message: `${all.length - bad.length} of ${all.length} files are on your phone. ${bad[0].message}` } : { ok: true, message: `All ${all.length} files are on your phone.` };
  }
  /** A big file takes a while: after some seconds the answer is that it is on its way. */
  private soon(work: Promise<PhoneResult>, ms = 20_000): Promise<PhoneResult> {
    let t: NodeJS.Timeout; return Promise.race([work, new Promise<PhoneResult>(r => { t = setTimeout(() => r({ ok: true, message: 'It is on its way. The tab shows how far it is.' }), ms); })]).finally(() => clearTimeout(t));
  }

  /** The voice tools of the PC call (voiceTools.ts). */
  async tool(name: string, a: Record<string, unknown>): Promise<{ ok: boolean; result?: unknown; error?: string }> {
    try {
      if (name === MISSION_TOOL && a.action === 'learn') this.openTab({ kind: 'echo' });
      if (name === MISSION_TOOL) return (['learn', 'skills', 'use_skill'].includes(String(a.action)) ? await this.o.missions?.echoVoice(a) : this.o.missions?.voice(a)) ?? { ok: false, error: 'Missions are not available.' };
      if (name === ARSENAL_TOOL) { if (a.action === 'open' || a.action === 'scan') this.openTab({ kind: 'arsenal' }); return a.action === 'open' ? { ok: true, result: 'Cyber Arsenal is open on the screen of FRIDAY.' } : await this.o.arsenal?.voice(a) ?? { ok: false, error: 'Cyber Arsenal is not available.' }; }
      if (name === 'openFridayTab') {
        const text = String(a.text || '').trim().slice(0, 12_000); if (!text && a.kind !== 'youtube') return { ok: false, error: 'Say what to open.' };
        return this.openTab({ kind: String(a.kind || ''), title: String(a.title || '').slice(0, 80), text }) ? { ok: true, result: 'Opened as a tab on the screen of FRIDAY.' } : { ok: false, error: "FRIDAY's tab screen is not open. Use openWebsite or a search tool instead." };
      }
      if (name === PHONE_TOOL) {
        if (a.action === 'status') return { ok: true, result: this.phone.state() };
        if (a.action === 'send_file') { const r = await this.soon(this.sendFile(String(a.text || '').trim())); return r.ok ? { ok: true, result: r.message } : { ok: false, error: r.message }; }
        const r = await this.phone.command(String(a.action || ''), String(a.text || ''), a.on !== false); return r.ok ? { ok: true, result: r.message } : { ok: false, error: r.message };
      }
      const list = this.day.list(), text = String(a.text || '').trim(), kind = ['plan', 'goal', 'note'].includes(String(a.kind)) ? String(a.kind) : 'plan';
      if (!a.command || a.command === 'list') return { ok: true, result: { today: localDay(), items: list.filter(i => i.kind !== 'plan' || i.day >= localDay()).slice(0, 80).map(({ at: _a, gone: _g, ...i }) => i) } };
      if (a.command === 'add') return { ok: true, result: this.day.save({ kind, text, day: kind === 'plan' ? String(a.day || localDay()) : '', time: String(a.time || '') }) };
      const q = text.toLowerCase(), hits = list.filter(i => i.kind === kind && (i.id === a.id || (q && i.text.toLowerCase().includes(q))) && (a.command !== 'done' || !i.done));
      if (hits.length !== 1) return { ok: false, error: hits.length ? `Several match: ${hits.slice(0, 5).map(i => `${i.text} (id ${i.id})`).join('; ')}. Ask which one.` : 'Nothing in the list matches.' };
      if (a.command === 'done') return { ok: true, result: this.day.save(kind === 'goal' ? { id: hits[0].id, days: [...hits[0].days, localDay()] } : { id: hits[0].id, done: true }) };
      if (a.command === 'delete') { this.day.save({ id: hits[0].id, gone: true }); return { ok: true, result: `Deleted "${hits[0].text}".` }; }
      return { ok: false, error: 'Unknown command.' };
    } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
  }

  registerRoutes(app: Express) {
    const wrap = (f: (req: Request) => unknown) => async (req: Request, res: Response) => { try { res.json(await f(req) ?? { ok: true }); } catch (e) { res.status(400).json({ error: e instanceof Error ? e.message : String(e) }); } };
    app.get('/api/jarvis', wrap(req => { if (req.query.tabs === '1') this.tabsSeen = Date.now(); return { items: this.day.list(), phone: this.phone.state(), pc: this.pc(), missions: this.o.missions?.control.list().slice(0, 12) ?? [], skills: this.o.missions?.control.skillList() ?? [] }; }));
    app.post('/api/day', wrap(req => this.day.save(req.body || {})));
    app.post('/api/phone/pair', wrap(() => this.phone.startPairing()));
    app.post('/api/phone/pair/cancel', wrap(() => this.phone.stopPairing()));
    app.post('/api/phone/unpair', wrap(() => this.phone.unpair()));
    app.post('/api/phone/command', wrap(req => this.phone.command(String(req.body?.kind || ''), String(req.body?.text || ''), req.body?.on !== false)));
    app.post('/api/phone/file', wrap(req => this.sendFile(String(req.body?.text || '').trim(), Array.isArray(req.body?.paths) ? req.body.paths.map(String).filter((p: string) => path.isAbsolute(p)) : undefined)));
    app.post('/api/phone/file/show', wrap(req => {
      const file = this.phone.files.where(String(req.body?.id || '')); if (!file) throw new Error('This file is not there any more.');
      if (process.platform === 'win32') spawn('explorer.exe', [`/select,"${file}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    }));
    app.get('/api/market/candles', wrap(req => this.candles(String(req.query.code || ''), String(req.query.frame || ''), Number(req.query.count) || 5000)));
  }
}
