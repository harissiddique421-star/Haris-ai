/** Capability discovery: what is here, what the catalogue knows, and what to do about a need. Missions and ECHO decide in the same way. */
import { AGENTS, checked } from "../agents";
import type { Ability } from "../capabilities";
import type { MissionPorts } from "../types";

export interface Decision { id: string; action: "use" | "build" | "improve" | "missing"; use?: string; build?: string; limitation?: string; alternative?: string; research?: string }

export async function decide(ports: MissionPorts, have: Ability[], objective: string, needs: Array<{ id: string; what: string }>, think: (prompt: string) => Promise<unknown>): Promise<Decision[]> {
  const near = needs.flatMap((n) => (ports.services?.find(n.what) || []).slice(0, 4).map((s) => `- for ${n.id}: ${s.name}, ${s.does} (needs: ${s.needs}; ${s.url})`));
  const raw = await think(`OBJECTIVE: ${objective}\n\nNEEDS:\n${needs.map((n) => `- ${n.id}: ${n.what}`).join("\n")}\n\nWHAT FRIDAY HAS ON THIS DEVICE:\n${have.map((a) => `- ${a.id}: ${a.does}`).join("\n")}\n${near.length ? `\nPUBLIC SERVICES FROM THE CATALOGUE (not connected, information only):\n${near.join("\n")}\n` : ""}
For each need choose, in this order:
- "use" with "use": an id from the list that really covers it. Prefer what has worked reliably, needs no internet and costs nothing.
- "improve" with "use": a skill from the list that does almost this, and "build": what it should do in addition. Only when what it does now stays the same.
- "build" with "build": what a small new skill should do. Possible: exact calculation, checking, converting, sorting or summarising data${ports.getJson ? ", or reading one public service that needs no key" : ""}. A skill has no files, no programs, no accounts and no devices.${ports.search ? ' "research": one web search, only when the skill depends on facts that you are not sure of, like an official formula or the address of a public service.' : ""}
- "missing" when it needs an account, a key, a device, an app or a right that is not in the list. "limitation": exactly what is missing. "alternative": what the agents can make instead with what is here, or empty when nothing useful is possible.`);
  return checked<{ decisions: Decision[] }>(raw, AGENTS.discovery.output, "The tool discovery agent").decisions;
}
