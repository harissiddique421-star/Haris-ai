/**
 * FRIDAY Zero Gravity: shared mission contracts.
 *
 * Nothing in `mission/*.ts` imports Node: the same Mission Control runs in the
 * PC server (ports in `mission/node/`) and inside the phone app
 * (`src/mobile/mission.ts`). Everything that touches the outside world, files,
 * models, the web, commands, permissions, comes in through `MissionPorts`.
 */
import type { Capability, Decision, PermissionContext } from "../permissions/types";

export const MISSION_STATES = ["CREATED", "ANALYZING", "PLANNING", "DISCOVERING_CAPABILITIES", "BUILDING_CAPABILITY", "WAITING_APPROVAL", "RUNNING", "VERIFYING", "RECOVERING", "COMPLETED", "FAILED", "CANCELLED"] as const;
export type MissionState = (typeof MISSION_STATES)[number];
export const MISSION_ENDED: ReadonlySet<MissionState> = new Set<MissionState>(["COMPLETED", "FAILED", "CANCELLED"]);

export const AGENT_IDS = ["planning", "research", "discovery", "builder", "coding", "execution", "testing", "security", "recovery", "verification", "delivery"] as const;
export type AgentId = (typeof AGENT_IDS)[number];
/** Agents a plan can give a task to. The others are called by Mission Control itself. */
export const WORKER_AGENTS: readonly AgentId[] = ["research", "coding", "execution", "testing", "security"];

export type TaskState = "pending" | "running" | "done" | "failed" | "skipped" | "cancelled";

export interface MissionTask {
  id: string;
  title: string;
  agent: AgentId;
  instructions: string;
  dependsOn: string[];
  /** Workspace files this task promises to make or change. Two tasks never hold the same file at once. */
  writes: string[];
  state: TaskState;
  attempts: number;
  /** What the last recovery said to do differently. */
  hint?: string;
  startedAt?: string;
  finishedAt?: string;
  summary?: string;
  error?: string;
  /** Files it really changed, from the workspace, not from the agent's word. */
  changed: string[];
  sources?: Source[];
  /** Added by Mission Control to repair a failed check. */
  repair?: boolean;
}

export interface Source { title: string; url: string }
export interface AgentNote { from: AgentId; to: AgentId | "all"; text: string }

export type CheckStatus = "pass" | "fail" | "warn" | "not_checked";
export interface Check {
  name: string;
  target: string;
  status: CheckStatus;
  detail: string;
  /** "tool" = measured by code; "review" = an AI model's judgement. */
  by: "tool" | "review";
}

export type MissionEventKind =
  | "mission.created" | "mission.state" | "mission.plan" | "agent.assigned" | "task.started" | "task.completed" | "task.failed"
  | "capability.needed" | "capability.ready" | "capability.built" | "capability.missing" | "delivery.ready" | "task.retry" | "task.skipped" | "tool.used" | "approval.required" | "approval.answered" | "verification.completed" | "mission.finished";
export interface MissionEvent { at: string; missionId: string; kind: MissionEventKind; text: string; taskId?: string; agent?: AgentId }

export interface AgentStats { tasks: number; failures: number; calls: number; ms: number }

/** Something the mission needs: where it came from, or why it is not there. */
export interface Need {
  id: string; what: string;
  /** Tasks that need it; empty = the whole mission. */
  tasks: string[];
  state: "open" | "ready" | "built" | "missing";
  /** Ability id, like "skill:csv-total" or "tool:search". */
  use?: string;
  /** The exact reason it is missing, and what is done instead. */
  limitation?: string; alternative?: string;
}
export interface Recovery { at: string; task: string; error: string; cause: string; action: string; worked?: boolean }
export interface Deliverable { path: string; size: number; hash: string }

export interface MissionLimits {
  concurrency: number;
  maxTasks: number;
  attemptsPerTask: number;
  repairRounds: number;
  turnsPerTask: number;
  modelCalls: number;
  taskMs: number;
  missionMs: number;
  /** New skills in one mission, and tries for each. */
  builds: number; buildTries: number;
}
export const DEFAULT_LIMITS: MissionLimits = { concurrency: 3, maxTasks: 10, attemptsPerTask: 3, repairRounds: 2, turnsPerTask: 10, modelCalls: 70, taskMs: 8 * 60_000, missionMs: 60 * 60_000, builds: 3, buildTries: 3 };

export interface Mission {
  version: 1;
  id: string;
  objective: string;
  origin: "voice" | "text" | "phone";
  state: MissionState;
  createdAt: string;
  updatedAt: string;
  finishedAt?: string;
  /** Where its files are, as the person would read it. */
  folder: string;
  planSummary: string;
  tasks: MissionTask[];
  notes: AgentNote[];
  checks: Check[];
  approvals: Array<{ at: string; what: string; approved: boolean; level?: 1 | 2 | 3 }>;
  agents: Partial<Record<AgentId, AgentStats>>;
  errors: Array<{ task: string; error: string; fix: string }>;
  modelCalls: number;
  repairs: number;
  learnedFrom: string[];
  // Since Project Godmode. Missing in older records.
  /** What kind of work it is and how the person will see that it is right. */
  brief?: { domain: string; criteria: string[] };
  needs?: Need[];
  tools?: Record<string, { uses: number; failures: number }>;
  recoveries?: Recovery[];
  /** Files handed over, read again from the folder after the last check. */
  deliverables?: Deliverable[];
  /** One plain paragraph: what happened and what was not checked. */
  report: string;
  failure?: string;
  interrupted?: boolean;
  log: MissionEvent[];
}

export interface FileInfo { path: string; size: number; hash: string }

/** The one folder a mission may touch. Paths are relative with forward slashes; the port refuses anything else. */
export interface Workspace {
  folder: string;
  list(): Promise<FileInfo[]>;
  read(path: string): Promise<string>;
  write(path: string, text: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** null = fine, text = the syntax error, undefined = cannot be checked here. */
  syntax?(path: string, text: string): Promise<string | null | undefined>;
}

export interface ThinkRequest { agent: AgentId; purpose: string; system: string; prompt: string; schema: Record<string, unknown> }

export interface SystemLoad { freeMemoryMb: number; totalMemoryMb: number; appMemoryMb: number; cpus: number; uptimeSec: number; platform: string }

export interface ApprovalRequest { missionId: string; capability: Capability; title: string; description: string; details: Record<string, unknown> }

export interface MissionPorts {
  /** What the planner must know about this device. */
  note?: string;
  /** One structured model call. Throws MissionFault for problems that retrying cannot fix. */
  think(request: ThinkRequest, signal: AbortSignal): Promise<unknown>;
  search?(query: string, signal: AbortSignal): Promise<{ text: string; sources: Source[] }>;
  openPage?(url: string, signal: AbortSignal): Promise<string>;
  run?(command: string, folder: string, signal: AbortSignal): Promise<{ exitCode: number | null; output: string; timedOut: boolean }>;
  /** Hand work in real apps to the existing desktop task agent, with all of its own checks. */
  desktop?(goal: string, signal: AbortSignal): Promise<{ ok: boolean; summary: string }>;
  /** Reads JSON from one public https address. Without it, skills cannot use services. */
  getJson?(url: string, signal: AbortSignal): Promise<unknown>;
  /** Connected public services, and a catalogue to look for more. */
  services?: {
    list(): Array<{ id: string; name: string; does: string }>;
    call(id: string, input: Record<string, unknown>, signal: AbortSignal): Promise<unknown>;
    find(text: string): Array<{ name: string; does: string; needs: string; url: string }>;
  };
  /** Workflows the person taught FRIDAY earlier (the existing SkillManager). */
  workflows?(): Array<{ name: string; does: string; steps: string[] }>;
  policy(capability: Capability, context: PermissionContext): Decision;
  ask(request: ApprovalRequest, signal: AbortSignal): Promise<boolean>;
  workspace(mission: Mission): Promise<Workspace>;
  load?(): SystemLoad;
  audit?(missionId: string, kind: "task.started" | "task.finished" | "action" | "error" | "recovery" | "permission" | "file", summary: string): void;
}

/** A problem another try will not fix: no key, no quota left, or the person said no. */
export class MissionFault extends Error {
  constructor(message: string) { super(message); this.name = "MissionFault"; }
}

/** What windows and the phone see. */
export interface MissionView {
  id: string; objective: string; state: MissionState; folder: string; createdAt: string; finishedAt?: string;
  plan: string; report: string; failure?: string; canContinue: boolean; progress: number;
  tasks: Array<{ id: string; title: string; agent: AgentId; state: TaskState; attempts: number; dependsOn: string[]; summary?: string; error?: string }>;
  checks: Check[]; files: string[]; log: MissionEvent[];
  brief?: Mission["brief"]; needs: Need[]; tools: Array<{ name: string; uses: number; failures: number }>; approvals: Mission["approvals"]; recoveries: Recovery[]; deliverables: Deliverable[];
  agents: Array<{ id: AgentId } & AgentStats>; modelCalls: number; learnedFrom: number;
}

export function missionView(m: Mission): MissionView {
  const done = m.tasks.filter((t) => t.state === "done").length;
  return {
    id: m.id, objective: m.objective, state: m.state, folder: m.folder, createdAt: m.createdAt, finishedAt: m.finishedAt,
    plan: m.planSummary, report: m.report, failure: m.failure,
    canContinue: m.state === "FAILED" || m.state === "CANCELLED",
    progress: m.state === "COMPLETED" ? 100 : m.tasks.length ? Math.min(95, Math.round((done / m.tasks.length) * 90)) : 0,
    tasks: m.tasks.map(({ id, title, agent, state, attempts, dependsOn, summary, error }) => ({ id, title, agent, state, attempts, dependsOn, summary, error })),
    checks: m.checks, files: [...new Set(m.tasks.flatMap((t) => t.changed))].sort(), log: m.log.slice(-40),
    brief: m.brief, needs: m.needs || [], tools: Object.entries(m.tools || {}).map(([name, t]) => ({ name, ...t })), approvals: m.approvals, recoveries: m.recoveries || [], deliverables: m.deliverables || [],
    agents: AGENT_IDS.filter((id) => m.agents[id]).map((id) => ({ id, ...m.agents[id]! })), modelCalls: m.modelCalls, learnedFrom: m.learnedFrom.length,
  };
}
