/** The golden home's data: the shared day, the phone and this PC, asked for every few seconds while the window is open. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DayItem } from '../../link/dayStore';
import type { FileMove } from '../../link/phoneFiles';
import type { SkillView } from '../../mission/skills';
import type { MissionView } from '../../mission/types';
import type { Candle } from '../mobile/trading/indicators';
import { readCandles, type Timeframe } from '../mobile/trading/market';

export interface PhoneView { paired: boolean; online: boolean; name: string; seen: number; battery: number | null; charging: boolean; front: boolean; files: FileMove[]; code: { text: string; until: number } | null }
export interface HubData { missions?: MissionView[]; skills?: SkillView[]; items: DayItem[]; phone: PhoneView; pc: { name: string; cpu: number; memory: number; uptime: number } }

export async function send<T>(url: string, body?: unknown, signal?: AbortSignal, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const r = await fetch(url, { method, signal, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const out = await r.json().catch(() => null);
  if (!r.ok) throw new Error(out?.error || `Friday could not do this (${r.status}).`);
  return out as T;
}
export async function candles(code: string, tf: Timeframe, count: number): Promise<{ closed: Candle[]; forming: Candle | null }> {
  const r = await send<{ ok: boolean; rows?: unknown; message?: string }>(`/api/market/candles?code=${encodeURIComponent(code)}&frame=${tf}&count=${count}`);
  if (!r.ok) throw new Error(r.message || 'Prices are not available right now.');
  return readCandles(r.rows, tf);
}

export const busyMission = (m: MissionView) => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(m.state);

export function useHub(golden: boolean) {
  const [data, setData] = useState<HubData | null>(null), alive = useRef(true);
  const refresh = useCallback(async () => { try { const d = await send<HubData>('/api/jarvis?tabs=1'); if (alive.current) setData(d); } catch { /* the backend is starting or restarting; the last data stays */ } }, []);
  useEffect(() => {
    alive.current = true; if (!golden) return;
    void refresh(); const t = setInterval(() => void refresh(), 4000);
    return () => { alive.current = false; clearInterval(t); };
  }, [golden, refresh]);
  const moving = !!data?.phone.files.some(f => f.state === 'waiting' || f.state === 'moving');
  useEffect(() => { if (!moving) return; const t = setInterval(() => void refresh(), 700); return () => clearInterval(t); }, [moving, refresh]);
  const mission = !!data?.missions?.some(busyMission);
  useEffect(() => { if (!mission) return; const t = setInterval(() => void refresh(), 1200); return () => clearInterval(t); }, [mission, refresh]);
  return { data, refresh };
}

const two = (n: number) => String(n).padStart(2, '0');
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** Monday to Sunday of this week, as YYYY-MM-DD. */
export const thisWeek = (now = new Date()) => Array.from({ length: 7 }, (_, i) => dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7 + i)));
/** Today's plan, plus what was left undone in the last week. */
export const todayPlan = (items: DayItem[], now = new Date()) => {
  const today = dayOf(now), from = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7));
  return items.filter(i => i.kind === 'plan' && (i.day === today || (!i.done && i.day < today && i.day >= from)));
};
