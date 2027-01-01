/** Connects Mission Control to the parts FRIDAY already has: models, permissions, confirmations, audit, web, shell and the desktop agent. */
import os from "node:os";
import path from "node:path";
import type { TaskManager } from "../../agent/loop";
import type { AuditLog } from "../../agent/audit";
import type { AgentCall } from "../../agent/perception/engine";
import { runCommand } from "../../agent/shell";
import { TERMINAL_STATES, type TaskStore } from "../../agent/taskSession";
import { fetchPage } from "../../agent/webFetch";
import type { ModelRouter } from "../../models/router";
import { ModelError, type ModelTask } from "../../models/types";
import type { ConfirmationBroker } from "../../permissions/confirmations";
import type { PermissionEngine } from "../../permissions/engine";
import { safeFetch } from "../../shared/netSafety";
import { MissionFault, type AgentId, type MissionPorts, type SystemLoad } from "../types";
import { FolderWorkspace, folderName } from "./workspace";

const TASK: Record<AgentId, ModelTask> = { planning: "planning", research: "summarization", coding: "coding", testing: "planning", security: "coding", recovery: "planning", discovery: "planning", builder: "coding", execution: "coding", verification: "planning", delivery: "planning" };

/** Providers reject some length rules; our own check of the answer still applies them. */
export function wireSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(wireSchema);
  if (!s || typeof s !== "object") return s;
  return Object.fromEntries(Object.entries(s).filter(([k, v]) => !(["maxLength", "minLength", "maxItems"].includes(k) && typeof v === "number")).map(([k, v]) => [k, wireSchema(v)]));
}

/** Another try cannot help when the key, the quota or the internet is the problem. */
function fault(e: unknown): never {
  if (e instanceof ModelError && ["AUTH", "NOT_CONFIGURED", "RATE_LIMIT", "NETWORK", "SAFETY", "UNAVAILABLE", "NOT_FOUND"].includes(e.code)) throw new MissionFault(e.userMessage);
  throw e;
}

/** One public JSON address, without a key or cookies. It may not send us on to another address, because the person allowed this one. */
export async function getJson(url: string, signal: AbortSignal, get: typeof safeFetch = safeFetch): Promise<unknown> {
  const r = await get(url, { maxRedirects: 0, headers: { accept: "application/json", "user-agent": "FRIDAY" }, signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) });
  if (!r.ok) { await r.body?.cancel().catch(() => {}); throw new Error(`The service answered with ${r.status}.`); }
  const parts: Uint8Array[] = []; let size = 0;
  for (const reader = r.body!.getReader(); ;) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.length; if (size > 2_000_000) { await reader.cancel().catch(() => {}); throw new Error("The service sent more than 2 MB."); }
    parts.push(value);
  }
  try { return JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { throw new Error("The service did not answer with JSON."); }
}

export function systemLoad(): SystemLoad {
  const mb = (n: number) => Math.round(n / 1_048_576);
  return { freeMemoryMb: mb(os.freemem()), totalMemoryMb: mb(os.totalmem()), appMemoryMb: mb(process.memoryUsage().rss), cpus: os.cpus().length, uptimeSec: Math.round(os.uptime()), platform: process.platform };
}

export function nodePorts(o: {
  router: ModelRouter; permissions: PermissionEngine; confirmations: ConfirmationBroker; audit: AuditLog; manager: TaskManager; tasks: TaskStore; callAgent: AgentCall; dataDir: string;
  services?: MissionPorts["services"]; workflows?: MissionPorts["workflows"];
}): MissionPorts {
  const home = async () => {
    const r = await o.callAgent("knownFolder", { name: "documents" }).catch(() => null);
    const found = (r?.result as { path?: string } | undefined)?.path;
    return path.join(r?.ok && found ? found : path.join(process.env.USERPROFILE || os.homedir(), "Documents"), "FRIDAY Missions");
  };
  return {
    async think(r, signal) {
      try {
        const answer = await o.router.generate(TASK[r.agent], { purpose: r.purpose, system: r.system, messages: [{ role: "user", parts: [{ type: "text", text: r.prompt }] }], responseSchema: wireSchema(r.schema) as Record<string, unknown> }, { signal, timeoutMs: 240_000, maxQuotaWaitMs: 65_000 });
        return answer.json;
      } catch (e) { return fault(e); }
    },
    async search(query, signal) {
      try {
        const r = await o.router.generate("summarization", { purpose: "mission.search", webSearch: true, messages: [{ role: "user", parts: [{ type: "text", text: `Search the web and answer with concrete facts, numbers and dates, naming the source of each: ${query}` }] }] }, { signal, timeoutMs: 120_000, maxQuotaWaitMs: 65_000 });
        return { text: r.text, sources: (r.sources || []).slice(0, 12) };
      } catch (e) {
        // Search has its own smaller quota. Without it the agent can still open pages it knows.
        if (e instanceof ModelError && e.code === "RATE_LIMIT") throw new Error("Google Search has no quota left right now.");
        return fault(e);
      }
    },
    async openPage(url, signal) { const p = await fetchPage(url, signal); return `${p.title}\n${p.text}`; },
    async run(command, folder, signal) {
      const r = await runCommand(command, { cwd: folder, signal, timeoutMs: 180_000 });
      return { exitCode: r.exitCode, output: [r.stdout, r.stderr].filter(Boolean).join("\n"), timedOut: r.timedOut };
    },
    async desktop(goal, signal) {
      const session = o.manager.start(goal, "text");
      const stop = () => o.manager.stop(session.id);
      signal.addEventListener("abort", stop, { once: true });
      try {
        return await new Promise((done) => {
          const look = (s: typeof session) => { if (s.id !== session.id || !TERMINAL_STATES.has(s.state)) return; off(); done({ ok: s.state === "completed", summary: s.result?.summary || s.error || s.state }); };
          const off = o.tasks.subscribe((s) => look(s));
          look(session);
        });
      } finally { signal.removeEventListener("abort", stop); }
    },
    getJson: (url, signal) => getJson(url, signal),
    services: o.services, workflows: o.workflows,
    policy: (capability, context) => o.permissions.check(capability, context).decision,
    async ask(r, signal) {
      const { answer } = o.confirmations.request({ taskId: null, capability: r.capability, title: r.title, description: r.description, details: { ...r.details, mission: r.missionId }, allowRemember: false }, { signal, timeoutMs: 15 * 60_000 });
      return (await answer).approved;
    },
    async workspace(m) { return FolderWorkspace.open(m.folder || path.join(await home(), folderName(m.objective, m.id))); },
    load: systemLoad,
    audit: (id, kind, summary) => o.audit.record(id, kind, summary),
  };
}
