/** The plain words for ECHO's states, the same on the PC and the phone. */
import type { SkillView } from "../skills";
import type { EchoJob, JobState } from "./echo";

export const JOB_WORDS: Record<JobState, string> = {
  QUEUED: "Waiting for its turn", ANALYZING: "Checking what is already here", RESEARCHING: "Looking up facts", WRITING: "Writing it", TESTING: "Testing it in the closed room", CHECKING: "A second agent checks it", WAITING_APPROVAL: "Needs your yes",
  REGISTERED: "Learned and tested", REUSED: "Was already here", READY: "Friday can do this already", NOT_POSSIBLE: "Not possible here", FAILED: "Not learned", CANCELLED: "Stopped",
};
export const JOB_OVER = new Set<JobState>(["WAITING_APPROVAL", "REGISTERED", "REUSED", "READY", "NOT_POSSIBLE", "FAILED", "CANCELLED"]);
export const SKILL_WORDS: Record<SkillView["status"], string> = { verified: "Tested, in use", waiting: "Needs your yes", disabled: "Switched off", failing: "Not used now" };
export const DEVICE_WORDS = { pc: "PC", phone: "phone" } as const;
export const isOver = (j: Pick<EchoJob, "state">) => JOB_OVER.has(j.state);
export const usedWords = (s: Pick<SkillView, "uses" | "failures" | "avgMs">) => s.uses ? `worked ${s.uses - s.failures} of ${s.uses} ${s.uses === 1 ? "time" : "times"}${s.avgMs !== null ? `, about ${s.avgMs < 1 ? "1" : Math.round(s.avgMs)} ms` : ""}` : "not used yet";
/** Version, where it was tested, and what it may reach. */
export const factWords = (s: SkillView) => [`Version ${s.rev}`, `${s.tests} tests`, s.devices.length ? `tested on ${s.devices.map((d) => DEVICE_WORDS[d]).join(" and ")}` : "not tested yet", s.host ? `reads from ${s.host}` : "needs no permission", ...(s.needs.length ? [`uses ${s.needs.join(", ")}`] : []), usedWords(s)].join(", ");
export const betterWords = (n: NonNullable<SkillView["next"]>) => `${/[.!?]$/.test(n.why) ? n.why : `${n.why}.`} On the same cases the version you have passes ${n.before.passed} of ${n.before.of}, the new one ${n.after.passed} of ${n.after.of} (${n.before.ms} ms before, ${n.after.ms} ms now).${n.host ? ` It reads from ${n.host}.` : ""}`;
