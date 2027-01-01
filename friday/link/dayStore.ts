/**
 * The day's plan, goals and notes that the PC and the phone share. Both sides keep a full copy; the newest edit of an
 * item wins (`at`, in ms). A deleted item stays as an empty marker for a while, so the other side deletes it too.
 */
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readJsonFile, writeJsonFile } from '../shared/jsonFile';

export type ItemKind = 'plan' | 'goal' | 'note';
export interface DayItem {
  id: string; kind: ItemKind; text: string;
  /** plan: YYYY-MM-DD, and HH:MM or "" when it has no time. */
  day: string; time: string; done: boolean;
  /** goal: the days on which it was done. */
  days: string[];
  at: number; gone: boolean;
}
type Stored = DayItem & { rev: number };

export const MAX_ITEMS = 1500;
const KEEP_GONE_MS = 60 * 86_400_000, MAX_SKEW_MS = 5 * 60_000;
const DAY = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/, TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** A clean item, or null when it is not one. Everything from the phone passes here. */
export function cleanItem(raw: any, now = Date.now()): DayItem | null {
  if (!raw || typeof raw !== 'object' || !/^[A-Za-z0-9-]{6,64}$/.test(String(raw.id)) || !['plan', 'goal', 'note'].includes(raw.kind)) return null;
  const at = Number(raw.at); if (!Number.isFinite(at) || at <= 0) return null;
  const gone = raw.gone === true, text = String(raw.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
  if (!gone && !text) return null;
  const day = DAY.test(raw.day) ? raw.day : ''; if (!gone && raw.kind === 'plan' && !day) return null;
  const days = raw.kind === 'goal' && Array.isArray(raw.days) ? [...new Set<string>(raw.days.filter((d: unknown) => typeof d === 'string' && DAY.test(d)))].sort().slice(-120) : [];
  // A clock that runs ahead must not make an edit unbeatable.
  return { id: String(raw.id), kind: raw.kind, text: gone ? '' : text, day: gone ? '' : day, time: !gone && TIME.test(raw.time) ? raw.time : '', done: raw.done === true, days: gone ? [] : days, at: Math.min(Math.round(at), now + MAX_SKEW_MS), gone };
}

export class DayStore {
  private items = new Map<string, Stored>();
  private rev = 0;
  private readonly file: string;
  constructor(dataDir: string, private readonly changed: () => void = () => {}, private readonly now: () => number = Date.now) { this.file = path.join(dataDir, 'day-items.json'); }

  async initialize() {
    const saved = await readJsonFile<{ rev?: number; items?: unknown[] }>(this.file, {});
    for (const raw of Array.isArray(saved.items) ? saved.items : []) { const item = cleanItem(raw, Number.MAX_SAFE_INTEGER - MAX_SKEW_MS); if (item) this.items.set(item.id, { ...item, rev: Number((raw as Stored).rev) || 0 }); }
    this.rev = Math.max(Number(saved.rev) || 0, ...[...this.items.values()].map(i => i.rev));
  }
  list(): DayItem[] { return [...this.items.values()].filter(i => !i.gone).map(({ rev: _, ...i }) => i).sort((a, b) => (a.day + (a.time || '99')).localeCompare(b.day + (b.time || '99')) || a.at - b.at); }
  since(rev: number): { rev: number; items: DayItem[] } {
    // A phone that knows a later number than this PC has (the PC was reset) gets everything again.
    const from = rev > this.rev ? 0 : rev;
    return { rev: this.rev, items: [...this.items.values()].filter(i => i.rev > from).map(({ rev: _, ...i }) => i) };
  }
  /** Takes edits from either side; older ones than the saved copy are ignored. Returns how many were taken. */
  merge(raws: unknown[]): number {
    let taken = 0;
    for (const raw of raws.slice(0, MAX_ITEMS)) {
      const item = cleanItem(raw, this.now()); if (!item) continue;
      const old = this.items.get(item.id); if (old ? old.at >= item.at : this.items.size >= MAX_ITEMS) continue;
      this.items.set(item.id, { ...item, rev: ++this.rev }); taken++;
    }
    if (taken) { for (const [id, i] of this.items) if (i.gone && this.now() - i.at > KEEP_GONE_MS) this.items.delete(id); void writeJsonFile(this.file, { rev: this.rev, items: [...this.items.values()] }).catch(() => {}); this.changed(); }
    return taken;
  }
  /** An edit made on this PC: a new item without an id, or a change to a saved one. */
  save(input: any): DayItem {
    const old = input?.id ? this.items.get(String(input.id)) : undefined;
    if (input?.id && !old) throw new Error('This is no longer in the list.');
    const item = cleanItem({ ...(old || { kind: input?.kind, done: false, days: [], day: '', time: '' }), ...input, id: old?.id || randomUUID(), kind: old?.kind || input?.kind, at: Math.max(this.now(), (old?.at || 0) + 1) }, this.now() + 1);
    if (!item) throw new Error('Write something first. A plan also needs a day.');
    if (!this.merge([item])) throw new Error('The list is full. Remove old items and try again.');
    return item;
  }
  get size() { return this.items.size; }
}
