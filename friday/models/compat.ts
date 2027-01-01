/** Which model FRIDAY would use for each kind of work right now, what stands in for it, and what is known about it. Read from the router itself, so it never differs from what really happens. */
import os from "node:os";
import type { ModelRouter } from "./router";
import type { ModelDefinition, ModelTask } from "./types";

const WORK: Array<[ModelTask, string]> = [["conversation", "Talking"], ["planning", "Planning and deciding"], ["coding", "Writing skills and code"], ["summarization", "Research and summaries"], ["vision", "Looking at pictures"], ["live_voice", "Voice calls"]];

export function modelReport(router: ModelRouter) {
  const usage = router.usage.snapshot().models as Record<string, { calls: number; failures: number; avgLatencyMs: number | null; inputTokens?: number; outputTokens?: number }>, health = router.healthSnapshot() as Record<string, { recentFailures: number; coolingDown: boolean }>;
  const one = (m: ModelDefinition) => {
    const u = usage[m.id], h = health[m.id], tokens = u ? (u.inputTokens || 0) + (u.outputTokens || 0) : 0, { inputPerMTok: i, outputPerMTok: o } = m.cost;
    return {
      id: m.id, name: m.displayName, where: m.locality, tier: m.tier, context: m.contextLength, tools: m.capabilities.tools, json: m.capabilities.structuredOutput, calls: u?.calls || 0, failures: u?.failures || 0, avgMs: u?.avgLatencyMs ?? null, tokens,
      /** Only when the price is really known. */
      cost: u && i !== undefined && o !== undefined ? Math.round(((u.inputTokens || 0) * i + (u.outputTokens || 0) * o) / 10_000) / 100 : null,
      trouble: h?.coolingDown ? "Resting after errors" : h?.recentFailures ? `${h.recentFailures} errors in the last two minutes` : "",
    };
  };
  const work = WORK.map(([task, label]) => { let list: ModelDefinition[] = []; try { list = router.candidates(task); } catch { /* nothing can do it now */ } return { task, label, uses: list[0] ? one(list[0]) : null, instead: list.slice(1, 4).map((m) => m.displayName) }; });
  const local = router.registry.allModels().filter((m) => m.locality === "local");
  return {
    work, computer: { memoryGb: Math.round(os.totalmem() / 1e9), freeGb: Math.round(os.freemem() / 1e8) / 10, cpus: os.cpus().length },
    local: local.map((m) => ({ name: m.displayName, state: router.registry.availability(m) })),
    note: local.length ? "" : "No model runs on this PC itself. FRIDAY does not download one: whether it fits depends on this computer.",
  };
}
export type ModelReport = ReturnType<typeof modelReport>;
