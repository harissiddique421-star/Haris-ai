/**
 * Files between this PC and the phone, a piece at a time over the sealed link (phoneLink.ts). The phone always calls: it
 * takes pieces of a file this PC offers, and brings pieces of its own. A piece that was lost is simply asked for again.
 * Files from the phone go to Downloads/Friday under a name that is free; nothing is opened or replaced.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const PIECE = 1_000_000, MAX_FILE = 2_000_000_000;
export interface FileMove { id: string; way: 'to-phone' | 'to-pc'; name: string; size: number; moved: number; state: 'waiting' | 'moving' | 'done' | 'failed'; message: string; at: number }
interface Move extends FileMove { path: string; part?: string; stamp?: number; touched: number }

export function safeName(raw: string) {
  const n = String(raw || '').split(/[\\/]/).pop()!.normalize('NFC').replace(/[:*?"<>|\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^[. ]+|[. ]+$/g, ''), ext = path.extname(n).slice(0, 20);
  const base = (ext ? n.slice(0, -path.extname(n).length) : n).slice(0, 120).trim() || 'file';
  return (/^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? `${base}_` : base) + ext;
}

function place(from: string, to: string) { try { fs.linkSync(from, to); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw e; fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL); } }

export class PhoneFiles {
  private all = new Map<string, Move>();
  /** A piece moved; the one who waits for this file gives it more time. */
  onMove: (id: string) => void = () => {};
  constructor(private readonly folder: () => string, private readonly now: () => number = Date.now) {}

  list(): FileMove[] { return [...this.all.values()].slice(-8).map(({ path: _p, part: _q, stamp: _s, touched: _t, ...m }) => m); }
  where(id: string) { const m = this.all.get(id); return m?.state === 'done' ? m.path : ''; }
  private keep(m: Move) { this.all.set(m.id, m); for (const [id, x] of this.all) { if (this.all.size <= 30) break; if (x.state === 'done' || x.state === 'failed') this.all.delete(id); } return m; }

  /** Offers a file of this PC. Throws what is wrong in words for the owner. */
  offer(file: string): FileMove {
    const s = fs.statSync(file, { throwIfNoEntry: false }), name = path.basename(file);
    if (!s) throw new Error(`${name} is not there any more.`); if (s.isDirectory()) throw new Error(`${name} is a folder. Make it a zip file first, then send that.`);
    if (!s.isFile()) throw new Error(`${name} cannot be sent.`); if (s.size > MAX_FILE) throw new Error(`${name} is larger than 2 GB, which is too big for this.`);
    const at = this.now(); return this.keep({ id: randomUUID(), way: 'to-phone', name, size: s.size, moved: 0, state: 'waiting', message: '', at, path: file, stamp: s.mtimeMs, touched: at });
  }
  end(id: string, ok: boolean, message: string) { const m = this.all.get(id); if (m && m.state !== 'done') { m.state = ok ? 'done' : 'failed'; m.message = message; if (ok) m.moved = m.size; } }
  stopAll(message: string) { for (const m of this.all.values()) if (m.state === 'waiting' || m.state === 'moving') this.drop(m, message); }
  private drop(m: Move, message: string) { m.state = 'failed'; m.message = message; if (m.part) try { fs.rmSync(m.part, { force: true }); } catch { /* still open elsewhere */ } return { error: message }; }

  /** The phone asks for the piece at `at`. */
  give(r: any): object {
    const m = this.all.get(String(r.get)), at = Number(r.at); if (!m || m.way !== 'to-phone' || m.state === 'done' || m.state === 'failed') return { error: 'The PC no longer offers this file.' };
    if (!Number.isInteger(at) || at < 0 || at > m.size) return { error: 'The file could not be read.' };
    let f = -1;
    try {
      f = fs.openSync(m.path, 'r'); const s = fs.fstatSync(f); if (s.size !== m.size || s.mtimeMs !== m.stamp) return this.drop(m, 'The file was changed while it was being sent. Send it again.');
      const b = Buffer.alloc(Math.min(PIECE, m.size - at)); let got = 0; while (got < b.length) { const n = fs.readSync(f, b, got, b.length - got, at + got); if (!n) break; got += n; }
      if (got < b.length) throw new Error('short'); m.state = 'moving'; m.moved = at; m.touched = this.now(); this.onMove(m.id); return { data: b.toString('base64') };
    } catch { return this.drop(m, 'The PC could not read this file. Another program may be using it.'); } finally { if (f >= 0) fs.closeSync(f); }
  }
  /** The phone brings a piece. `at` in the answer is where the next one starts. */
  take(r: any): object {
    const id = String(r.put), at = Number(r.at), now = this.now(); if (!/^[A-Za-z0-9-]{6,64}$/.test(id)) return { error: 'The file could not be saved.' };
    for (const m of this.all.values()) if (m.way === 'to-pc' && m.state === 'moving' && now - m.touched > 600_000) this.drop(m, 'The phone stopped sending.');
    let m = this.all.get(id);
    try {
      if (!m) {
        if (at !== 0) return { error: 'The PC was restarted. Send the file again.' }; if (Number(r.size) > MAX_FILE) return { error: 'This file is larger than 2 GB, which is too big for this.' };
        const dir = this.folder(); fs.mkdirSync(dir, { recursive: true }); const name = safeName(r.name), part = path.join(dir, `${id}.part`); fs.writeFileSync(part, '', { flag: 'wx' });
        m = this.keep({ id, way: 'to-pc', name, size: Math.max(0, Math.round(Number(r.size) || 0)), moved: 0, state: 'moving', message: '', at: now, path: path.join(dir, name), part, touched: now });
      }
      if (m.way !== 'to-pc' || m.state === 'failed') return { error: m.message || 'The file could not be saved.' }; if (m.state === 'done') return { at: m.moved, done: true, name: path.basename(m.path) };
      m.touched = now; if (at !== m.moved) return { at: m.moved };
      const b = Buffer.from(String(r.data || ''), 'base64'); if (m.moved + b.length > MAX_FILE) return this.drop(m, 'This file is larger than 2 GB, which is too big for this.');
      fs.appendFileSync(m.part!, b); m.moved += b.length;
      if (r.last !== true) return { at: m.moved };
      const ext = path.extname(m.path), base = m.path.slice(0, m.path.length - ext.length); let to = m.path;
      // Both ways fail when the name is taken, so an older file is never replaced.
      for (let n = 2; ; n++) try { place(m.part!, to); break; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST' || n > 500) throw e; to = `${base} (${n})${ext}`; }
      fs.rmSync(m.part!, { force: true }); m.path = to; m.name = path.basename(to); m.size = m.moved; m.state = 'done'; m.message = 'Saved in Downloads, in the Friday folder.'; return { at: m.moved, done: true, name: m.name };
    } catch (e) { const why = (e as NodeJS.ErrnoException).code === 'ENOSPC' ? 'The PC has no free space left.' : 'The PC could not save this file.'; return m ? this.drop(m, why) : { error: why }; }
  }
}
