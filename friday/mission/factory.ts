/**
 * Capability Factory: turns "this is missing" into a tested skill.
 *
 * write -> read the code -> run its tests in the isolated room -> repair -> run
 * them again -> a second agent judges the real results -> ask the person if it
 * needs a new permission -> keep it in the library. It stops after a few tries.
 */
import { checked, AGENTS, REVIEW_SCHEMA } from "./agents";
import { hostOf, inspect, testSkill, type GetJson, type Skill, type SkillDraft, type SkillLibrary, type TestRun } from "./skills";
import { isCancelledError } from "../agent/cancellation";
import { MissionFault, type AgentId } from "./types";

export interface BuildOrder { what: string; objective: string; madeFor: string; tries: number }
export interface FactoryPorts {
  think(agent: AgentId, prompt: string, review?: boolean): Promise<unknown>;
  getJson?: GetJson;
  /** Asks for a new permission: contact with a service this app has not used before. */
  allow(host: string, skill: SkillDraft): Promise<boolean>;
  tell(text: string): void;
  failed(error: string, fix: string): void;
}

const json = (text: string, what: string): any => { try { return JSON.parse(text); } catch { throw new Error(`${what} is not valid JSON.`); } };

/** The model writes schemas and examples as JSON text, because their shape is different for every skill. */
export function draftFrom(raw: unknown): SkillDraft {
  const a = checked<{ name: string; does: string; input: string; output: string; code: string; url?: string; tests: Array<{ name: string; input: string; expect?: string }> }>(raw, AGENTS.builder.output, "The builder agent");
  const url = a.url?.trim();
  return { name: a.name, does: a.does, input: json(a.input, "The input schema"), output: json(a.output, "The output schema"), code: a.code, ...(url ? { url } : {}), tests: a.tests.map((t) => ({ name: t.name, input: json(t.input, `The input of test "${t.name}"`), ...(!url || t.expect ? { expect: json(t.expect || "", `The expected result of test "${t.name}"`) } : {}) })) };
}

const shown = (runs: TestRun[]) => runs.map((r) => `- ${r.name}: input ${JSON.stringify(r.input).slice(0, 500)} -> ${r.error ? `PROBLEM: ${r.error}` : JSON.stringify(r.result).slice(0, 700)}`).join("\n");

export async function buildSkill(o: BuildOrder, library: SkillLibrary, p: FactoryPorts, signal: AbortSignal): Promise<Skill> {
  const base = `NEEDED: ${o.what}\nFOR THE MISSION: ${o.objective}\n
Write one small reusable skill in plain JavaScript (ES2020).
- "code" defines function run(input, data) and returns the result directly. No async, no imports, no files, no network, no timers, no current date unless it is in the input: the code runs in a closed room.
- "input" and "output" are JSON Schemas written as JSON text. "input" is an object.
- "tests": 2 to 5 small cases, one of them an edge case. "input" and "expect" are JSON text. Work out "expect" by hand with care; it must be exactly what run returns.
- ${p.getJson ? 'Only if it needs live data from a public service: "url" is one https address without a key that answers with JSON, like https://host/path?x={x}, with {x} taken from the input. The app reads it and gives the answer as "data". Then leave "expect" empty. Use only an address you are sure of.' : 'Leave "url" empty: this device cannot read services.'}
- General, not tied to this one mission. Say in "does" in one sentence what goes in and what comes out.`;
  const allowed = new Set<string>(); let problem = "", last = "";
  for (let n = 1; n <= o.tries; n++) {
    signal.throwIfAborted();
    let d: SkillDraft;
    try { d = draftFrom(await p.think("builder", `${base}${problem ? `\n\nYOUR LAST VERSION:\n${last}\n\nIT WAS REFUSED:\n${problem}\nRepair the cause. Change an expected result only if it was worked out wrongly.` : ""}`)); }
    catch (e) { if (e instanceof MissionFault || isCancelledError(e) || signal.aborted) throw e; problem = e instanceof Error ? e.message : String(e); p.failed(problem, n < o.tries ? "Asked for a corrected skill" : ""); continue; }
    last = JSON.stringify(d).slice(0, 24_000);
    const faults = inspect(d);
    if (!faults.length && d.url) {
      if (!p.getJson) faults.push("Services cannot be used on this device.");
      else if (!allowed.has(hostOf(d.url))) { if (!(await p.allow(hostOf(d.url), d))) throw new MissionFault(`The person did not allow contact with ${hostOf(d.url)}.`); allowed.add(hostOf(d.url)); }
    }
    if (!faults.length) {
      p.tell(`Testing "${d.name}" in the isolated room (try ${n}).`);
      const t = await testSkill(d, p.getJson, signal);
      if (!t.ok) faults.push(`Tests:\n${shown(t.runs)}`);
      else {
        // The writer's own tests can share the writer's mistake, so somebody else reads the real results.
        const r = checked<{ meets: boolean; missing: string[]; summary: string }>(await p.think("testing", `A new skill was made. Judge only from its real results.\nNEEDED: ${o.what}\nIT SAYS IT DOES: ${d.does}\nCODE:\n${d.code}\nREAL RESULTS:\n${shown(t.runs)}\n\n"meets": true when the results are right and the code does what is needed. "missing": each concrete wrong result or missing case. Do not list style.`, true), REVIEW_SCHEMA, "The testing agent");
        if (r.meets && !r.missing.length) return library.add(d, o.madeFor);
        faults.push(`The testing agent found: ${r.missing.join(" ") || r.summary}`);
      }
    }
    problem = faults.join("\n").slice(0, 4000);
    p.failed(problem.slice(0, 400), n < o.tries ? "Repair and test again" : "");
  }
  throw new Error(`No working skill after ${o.tries} tries. ${problem.slice(0, 300)}`);
}
