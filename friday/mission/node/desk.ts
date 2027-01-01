/** Mission Control for the rest of the PC app: the routes, the voice tool and what the phone may see and press. */
import { spawn } from "node:child_process";
import path from "node:path";
import type { ConfirmationBroker } from "../../permissions/confirmations";
import { AGENTS } from "../agents";
import type { MissionControl } from "../control";
import { cleanPath } from "../security";
import type { Mission, MissionView } from "../types";

export interface MissionAsk { id: string; mission: string; title: string; text: string; detail: string }
/** A short copy for the phone: no folder path and no file contents. */
export interface PhoneMission { id: string; objective: string; state: string; progress: number; report: string; canContinue: boolean; tasks: Array<{ title: string; agent: string; state: string }>; asks: Array<Omit<MissionAsk, "mission">> }

export class MissionDesk {
  constructor(readonly control: MissionControl, private readonly confirmations: ConfirmationBroker) {}

  asks(): MissionAsk[] {
    return this.confirmations.list().filter((r) => typeof r.details.mission === "string").map((r) => ({
      id: r.id, mission: String(r.details.mission), title: r.title, text: r.description,
      detail: Object.entries(r.details).filter(([k, v]) => k !== "mission" && k !== "folder" && v).map(([k, v]) => `${k}: ${String(v)}`).join("\n").slice(0, 800),
    }));
  }

  forPhone(): PhoneMission[] {
    const asks = this.asks();
    return this.control.list().slice(0, 5).map((m) => ({
      id: m.id, objective: m.objective.slice(0, 200), state: m.state, progress: m.progress, report: m.report.slice(0, 600), canContinue: m.canContinue,
      tasks: m.tasks.slice(0, 14).map((t) => ({ title: t.title, agent: AGENTS[t.agent].name, state: t.state })),
      asks: asks.filter((a) => a.mission === m.id).map(({ mission: _m, ...a }) => a),
    }));
  }

  /** What the owner pressed on the paired phone. Repeats and old presses do nothing. */
  fromPhone(act: unknown): void {
    const a = act as { id?: unknown; act?: unknown }, id = String(a?.id || "");
    if (a?.act === "approve" || a?.act === "refuse") { if (this.asks().some((x) => x.id === id)) this.confirmations.resolve(id, { approved: a.act === "approve", via: "phone" }); return; }
    try { if (a?.act === "cancel") this.control.cancel(id); else if (a?.act === "continue") this.control.continue(id); } catch { /* already running or gone */ }
  }

  /** The live voice's tool. */
  voice(a: Record<string, unknown>): { ok: boolean; result?: unknown; error?: string } {
    try {
      const now = this.control.active(), last = this.control.list()[0];
      const brief = (m: MissionView) => ({ objective: m.objective, state: m.state, progress: m.progress, working: m.tasks.filter((t) => t.state === "running").map((t) => t.title), done: m.tasks.filter((t) => t.state === "done").length, tasks: m.tasks.length, report: m.report, waitingFor: this.asks().filter((x) => x.mission === m.id).map((x) => `${x.title}: ${x.text}`) });
      if (a.action === "start") return { ok: true, result: { started: brief(this.control.start(String(a.objective || ""), "voice")), say: "Say in one line that the agents started. It is not finished yet." } };
      if (a.action === "stop") return now && this.control.cancel(now.id) ? { ok: true, result: "The mission is stopping." } : { ok: false, error: "No mission is running." };
      if (a.action === "continue") { if (!last?.canContinue) return { ok: false, error: "There is no stopped mission to continue." }; return { ok: true, result: brief(this.control.continue(last.id)) }; }
      const m = now || last; return m ? { ok: true, result: brief(m) } : { ok: true, result: "There is no mission yet." };
    } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
  }

  start(objective: string, origin: Mission["origin"]): MissionView { return this.control.start(objective, origin); }

  /** Shows the folder, or opens a page or text that a finished mission made. Only on the owner's press. */
  open(id: string, file: string): { ok: boolean } {
    const m = this.control.get(id); if (!m.folder) throw new Error("This mission has no folder yet.");
    let target = m.folder;
    if (file) {
      const p = cleanPath(file); if (!m.files.includes(p) || !/\.(html?|md|txt|csv|json|svg|css)$/i.test(p)) throw new Error("This file is opened from its folder.");
      target = path.join(m.folder, ...p.split("/"));
    }
    if (process.platform === "win32") spawn("explorer.exe", [target], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
    return { ok: true };
  }
}
