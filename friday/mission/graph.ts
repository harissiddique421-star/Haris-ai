/** Dependency graph and queue rules for mission tasks. */
import { validateTaskGraph } from "../cognition/taskGraph";
import { cleanPath } from "./security";
import { WORKER_AGENTS, type MissionTask } from "./types";

const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

/** Turn a planner's answer into tasks, or throw with words the planner can act on. */
export function buildTasks(raw: unknown, maxTasks: number): MissionTask[] {
  const list = Array.isArray(raw) ? raw as Array<Record<string, unknown>> : [];
  if (!list.length) throw new Error("The plan has no tasks.");
  if (list.length > maxTasks) throw new Error(`The plan has ${list.length} tasks. Use ${maxTasks} or fewer.`);
  const tasks = list.map((t): MissionTask => {
    const agent = clip(t.agent, 20) as MissionTask["agent"];
    if (!WORKER_AGENTS.includes(agent)) throw new Error(`Task "${clip(t.id, 40)}" names an unknown agent "${agent}". Use ${WORKER_AGENTS.join(", ")}.`);
    const title = clip(t.title, 90), instructions = clip(t.instructions, 3000);
    if (!title || !instructions) throw new Error("Every task needs a title and instructions.");
    const writes = (Array.isArray(t.writes) ? t.writes : []).map((p) => cleanPath(String(p)));
    return { id: clip(t.id, 40), title, agent, instructions, dependsOn: [...new Set((Array.isArray(t.dependsOn) ? t.dependsOn : []).map(String))], writes: [...new Set(writes)], state: "pending", attempts: 0, changed: [] };
  });
  validateTaskGraph(tasks);
  return tasks;
}

const key = (path: string) => path.toLowerCase();

/** Would these two tasks touch the same file? */
export function conflict(a: MissionTask, b: MissionTask): boolean {
  const mine = new Set(a.writes.map(key));
  return b.writes.some((p) => mine.has(key(p)));
}

/** Pending tasks whose dependencies are done and whose files nobody running holds, in plan order. */
export function readyTasks(tasks: MissionTask[]): MissionTask[] {
  const done = new Set(tasks.filter((t) => t.state === "done").map((t) => t.id));
  const holding = tasks.filter((t) => t.state === "running");
  const picked: MissionTask[] = [];
  for (const t of tasks) {
    if (t.state !== "pending" || !t.dependsOn.every((d) => done.has(d))) continue;
    if ([...holding, ...picked].some((other) => conflict(t, other))) continue;
    picked.push(t);
  }
  return picked;
}

/** Everything that waits, directly or not, for this task. */
export function dependents(tasks: MissionTask[], id: string): MissionTask[] {
  const out = new Set<MissionTask>(), queue = [id];
  while (queue.length) {
    const next = queue.pop()!;
    for (const t of tasks) if (!out.has(t) && t.dependsOn.includes(next)) { out.add(t); queue.push(t.id); }
  }
  return [...out];
}
