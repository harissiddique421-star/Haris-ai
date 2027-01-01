/** The mission in short lines, the same on the PC and on the phone. Only what really happened; nothing is made up here. */
import { AGENTS } from "./agents";
import type { MissionView, Need } from "./types";

export const needWords = (n: Need): string => n.state === "ready" ? "Already here" : n.state === "built" ? "New skill made and tested" : n.state === "missing" ? "Not possible here" : "Looking for it";
export function missionNotes(m: MissionView): string[] {
  const good = m.checks.filter((c) => c.status === "pass").length, bad = m.checks.filter((c) => c.status === "fail").length, cut = (s: string) => s.slice(0, 160);
  return [
    ...m.needs.slice(0, 6).map((n) => cut(`${needWords(n)}: ${n.what}${n.state === "missing" ? `. ${n.limitation || ""}${n.alternative ? ` Instead: ${n.alternative}` : ""}` : ""}`)),
    ...m.recoveries.slice(-3).map((r) => cut(`Problem in "${r.task}": ${r.cause} ${r.action}${r.worked === true ? " It worked." : r.worked === false ? " It did not help." : ""}`)),
    ...m.approvals.slice(-3).map((a) => cut(`${a.approved ? "You said yes" : "You said no"}: ${a.what}`)),
    m.agents.length ? `Agents that worked: ${m.agents.map((a) => AGENTS[a.id].name).join(", ")}` : "",
    m.checks.length ? `${good} ${good === 1 ? "check" : "checks"} passed${bad ? `, ${bad} failed` : ""}` : "",
    m.deliverables.length ? cut(`Ready: ${m.deliverables.map((d) => d.path).join(", ")}`) : "",
  ].filter(Boolean);
}
