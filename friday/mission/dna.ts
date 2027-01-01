/**
 * Mission DNA: what earlier missions looked like, which plans worked and which
 * mistakes were fixed. It is shown to the planner as experience to adapt. It is
 * never replayed step by step, and no AI model is trained with it.
 */
import { redactText } from "../shared/redact";
import type { AgentId, AgentStats, Mission } from "./types";

export interface MissionDna {
  missionId: string; objective: string; words: string[]; outcome: "COMPLETED" | "FAILED" | "CANCELLED"; at: string; ms: number;
  plan: Array<{ title: string; agent: AgentId; dependsOn: string[]; writes: string[] }>;
  /** Order in which tasks really finished. */
  sequence: string[];
  agents: Partial<Record<AgentId, AgentStats>>;
  errors: Array<{ task: string; error: string; fix: string }>;
  reused: number;
  domain?: string; tools?: string[]; skills?: string[]; missing?: string[]; approvals?: string[]; recoveries?: Array<{ error: string; action: string; worked: boolean }>; deliverables?: string[];
}

/** Words that say nothing about what is made. */
export const STOP = new Set("the a an and or for to of in on with my me is it make build create write please friday banao bana do kr karo kar ka ki ke ko aur or ek mera meri liye full complete professional new want need".split(" "));
export function words(text: string): string[] {
  return [...new Set((text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []).filter((w) => !STOP.has(w)).map((w) => w.length > 4 ? w.replace(/(ing|es|s)$/, "") : w))].slice(0, 60);
}

export function toDna(m: Mission): MissionDna {
  const safe = (s: string, n: number) => redactText(s, n);
  return {
    missionId: m.id, objective: safe(m.objective, 400), words: words(safe(m.objective, 2000)), outcome: m.state as MissionDna["outcome"], at: m.finishedAt || m.updatedAt,
    ms: Date.parse(m.finishedAt || m.updatedAt) - Date.parse(m.createdAt),
    plan: m.tasks.filter((t) => !t.repair).map((t) => ({ title: safe(t.title, 90), agent: t.agent, dependsOn: t.dependsOn, writes: t.writes })),
    sequence: m.tasks.filter((t) => t.state === "done").sort((a, b) => (a.finishedAt || "").localeCompare(b.finishedAt || "")).map((t) => t.id),
    agents: m.agents, errors: m.errors.slice(-12).map((e) => ({ task: safe(e.task, 90), error: safe(e.error, 240), fix: safe(e.fix, 240) })), reused: 0,
    domain: m.brief?.domain, tools: Object.keys(m.tools || {}), skills: (m.needs || []).filter((n) => n.use && n.state !== "missing").map((n) => n.use!), missing: (m.needs || []).filter((n) => n.state === "missing").map((n) => safe(`${n.what}: ${n.limitation || ""}`, 240)),
    approvals: m.approvals.map((a) => `${a.approved ? "yes" : "no"}: ${safe(a.what, 120)}`).slice(-8), recoveries: (m.recoveries || []).slice(-8).map((r) => ({ error: safe(r.error, 200), action: safe(r.action, 200), worked: !!r.worked })), deliverables: (m.deliverables || []).map((d) => d.path),
  };
}

/** Earlier missions like this one, best first. Work that was verified counts more than work that failed. */
export function similar(all: MissionDna[], objective: string, limit = 3): Array<{ dna: MissionDna; score: number }> {
  const mine = new Set(words(objective));
  if (!mine.size) return [];
  return all.map((dna) => {
    const both = dna.words.filter((w) => mine.has(w)).length, score = both / (mine.size + dna.words.length - both || 1);
    return { dna, score: score * (dna.outcome === "COMPLETED" ? 1 : 0.6) };
  }).filter((x) => x.score >= 0.15).sort((a, b) => b.score - a.score || b.dna.at.localeCompare(a.dna.at)).slice(0, limit);
}

export function experience(found: Array<{ dna: MissionDna }>): string {
  if (!found.length) return "";
  return "EARLIER MISSIONS LIKE THIS (experience only. Adapt it to the new objective; do not copy a plan that does not fit):\n" + found.map(({ dna: d }) =>
    `- "${d.objective}" ended ${d.outcome} in ${Math.round(d.ms / 60_000)} min. Tasks: ${d.plan.map((p) => `${p.title} [${p.agent}]`).join("; ")}.${d.errors.length ? ` Problems met: ${d.errors.map((e) => `${e.error} (fixed by: ${e.fix || "not fixed"})`).join("; ")}` : ""}${d.skills?.length ? ` Used: ${d.skills.join(", ")}.` : ""}${d.missing?.length ? ` Was missing: ${d.missing.join("; ")}.` : ""}`).join("\n");
}
