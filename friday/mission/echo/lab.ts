/** The testing laboratory: every run in the isolated room, counted and written down as it happens. Nothing here is estimated. */
import { runIsolated, SANDBOX_LIMITS, type RoomUse } from "../sandbox";

export interface LabRun { at: string; skill: string; why: string; ok: boolean; ms: number; kb?: number; error?: string }
export interface LabView { active: Array<{ skill: string; why: string; since: string }>; runs: number; failed: number; stopped: number; maxKb: number; recent: LabRun[]; limits: { ms: number; memoryMb: number; files: string; network: string } }

export class Lab {
  private readonly now = new Map<number, { skill: string; why: string; since: string }>();
  private n = 0; private runs = 0; private failed = 0; private stopped = 0; private maxKb = 0; private recent: LabRun[] = [];

  async run(skill: string, why: string, code: string, input: unknown, data: unknown): Promise<unknown> {
    const id = ++this.n, use: RoomUse = {}, at = new Date().toISOString(); this.now.set(id, { skill, why, since: at }); let error: string | undefined;
    try { return await runIsolated(code, input, data, {}, use); }
    catch (e) { error = e instanceof Error ? e.message : String(e); throw e; }
    finally {
      this.now.delete(id); this.runs += 1; if (error) { this.failed += 1; if (/was stopped|memory/i.test(error)) this.stopped += 1; }
      this.maxKb = Math.max(this.maxKb, use.kb || 0);
      this.recent = [{ at, skill, why, ok: !error, ms: use.ms || 0, ...(use.kb ? { kb: use.kb } : {}), ...(error ? { error: error.slice(0, 200) } : {}) }, ...this.recent].slice(0, 40);
    }
  }
  view(): LabView { return { active: [...this.now.values()], runs: this.runs, failed: this.failed, stopped: this.stopped, maxKb: this.maxKb, recent: this.recent.slice(0, 20), limits: { ms: SANDBOX_LIMITS.ms, memoryMb: 64, files: "none", network: "none" } }; }
}
