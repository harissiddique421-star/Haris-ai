/**
 * The ten agents of Project ECHO: who does what, and whether it is an AI model or fixed rules.
 * Judging, counting and keeping are rules on purpose: a model cannot declare its own work finished.
 * The models are called through the agents Mission Control already has (`as`), so there is no second team beside it.
 */
import type { AgentId } from "../types";

export const ECHO_TEAM = [
  { id: "architect", name: "Skill Architect", how: "AI", as: "discovery", does: "Decides between using a skill, improving one, making a new one, or saying exactly what is missing." },
  { id: "research", name: "Research", how: "Rules, and a web search when facts are needed", as: "research", does: "Looks through the library, the tools, the connected services and the catalogue of public services." },
  { id: "dependency", name: "Dependency", how: "Rules", does: "Connects skills that use each other, fixed to the version that was tested, and refuses circles." },
  { id: "code", name: "Code Generation", how: "AI", as: "builder", does: "Writes the skill with its tests." },
  { id: "testing", name: "Testing", how: "Isolated room, then AI", as: "testing", does: "Runs every test twice in the closed room; a second agent judges the real results." },
  { id: "security", name: "Security Audit", how: "Rules", does: "Stops code that tries to leave the room, hidden keys, private addresses and private information." },
  { id: "debugging", name: "Debugging", how: "Rules", does: "Names the kind of failure and says what to change; asks for another method when the same failure comes back." },
  { id: "optimization", name: "Optimization", how: "Rules, and the Code agent", does: "Compares the old and the new version on the same tests: what passes, and how long it takes." },
  { id: "docs", name: "Documentation", how: "Rules", does: "Writes the page of a skill from its tested facts." },
  { id: "registry", name: "Skill Registry", how: "Rules", does: "Keeps versions, runs, approvals and what the other device has." },
] as const satisfies ReadonlyArray<{ id: string; name: string; how: string; does: string; as?: AgentId }>;
export type EchoAgent = (typeof ECHO_TEAM)[number]["id"];

/** The debugging agent: what kind of failure this is and what helps. */
export function diagnose(problem: string): { kind: "unsafe" | "service" | "timeout" | "memory" | "code" | "form" | "result" | "review"; advice: string } {
  const is = (re: RegExp) => re.test(problem);
  if (is(/not allowed|break out|language itself|loads other programs|computer around|internet by itself|secret key|private network|never send private/)) return { kind: "unsafe", advice: "Write it with plain calculations on input and data only. There is no way around this rule." };
  if (is(/service answered|did not answer with JSON|fetch failed|ENOTFOUND|ECONN|timed? ?out.*service|cannot read web services|Services cannot|aborted due to timeout/i)) return { kind: "service", advice: "The service did not give usable data. Use another public address that you are sure of, or none if the work is possible without it." };
  if (is(/ran longer than/)) return { kind: "timeout", advice: "It never ended or was far too slow. Put a limit on every loop and use a simpler method." };
  if (is(/too much memory|out of memory|stack overflow|call stack/i)) return { kind: "memory", advice: "It used too much memory. Do not copy the data again and again; use a loop instead of recursion." };
  if (is(/SyntaxError|ReferenceError|TypeError|must define function run|not valid JSON|wrong form: \$|gave an answer in the wrong form/)) return { kind: "code", advice: "The code itself is wrong. Read the named error, use only plain JavaScript, and check for missing or empty values." };
  if (is(/result has the wrong form/)) return { kind: "form", advice: "The result does not fit the output schema. Make both say the same." };
  if (is(/different results/)) return { kind: "result", advice: "The same input must always give the same result. No random numbers and no current time." };
  if (is(/expected .* got/s)) return { kind: "result", advice: "Work the named case out by hand again and find out whether the code or the expected result is wrong." };
  return { kind: "review", advice: "Cover exactly the named case and add a test for it." };
}
