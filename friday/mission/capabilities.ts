/**
 * What FRIDAY can do on this device right now, and how serious each step is.
 * The list is made from the parts that are really connected, never from a wish.
 */
import type { Capability } from "../permissions/types";
import type { SkillLibrary } from "./skills";
import type { MissionPorts } from "./types";

export interface Ability { id: string; kind: "tool" | "skill" | "service" | "workflow"; name: string; does: string }

export function abilities(p: MissionPorts, skills: SkillLibrary): Ability[] {
  const tool = (id: string, name: string, does: string): Ability => ({ id: `tool:${id}`, kind: "tool", name, does });
  return [
    tool("files", "Files", "Makes, reads, changes and checks text files: websites, code, documents (.md, .html, .txt), tables (.csv, .json), SVG pictures"),
    tool("security", "Defensive check", "Looks for exposed keys and known risky patterns in the mission's own files"),
    ...(p.search ? [tool("search", "Web search", "Finds current facts with sources")] : []),
    ...(p.openPage ? [tool("page", "Web pages", "Reads the text of a public page")] : []),
    ...(p.run ? [tool("command", "Commands", "Runs a program or test on this PC after the person's yes")] : []),
    ...(p.desktop ? [tool("desktop", "Desktop apps", "Opens and works in the apps of this PC")] : []),
    ...skills.data().filter((s) => skills.ready(s)).slice(0, 40).map((s): Ability => ({ id: `skill:${s.id}`, kind: "skill", name: s.name, does: s.uses ? `${s.does} (worked ${s.uses - s.failures} of ${s.uses} times)` : s.does })),
    ...(p.services?.list() || []).slice(0, 30).map((s): Ability => ({ id: `service:${s.id}`, kind: "service", name: s.name, does: s.does })),
    ...(p.workflows?.() || []).slice(0, 20).map((w): Ability => ({ id: `workflow:${w.name}`, kind: "workflow", name: w.name, does: w.does })),
  ];
}

/** 1 = runs by itself, 2 = follows the permission that is set for it, 3 = asks the person every time. */
export type Level = 1 | 2 | 3;
const ALWAYS_ASK = new Set<Capability>(["DELETE_FILE", "SEND_MESSAGE", "PURCHASE", "MODIFY_SYSTEM_SETTINGS", "INSTALL_SOFTWARE", "ACCOUNT_CHANGE", "POWER_CONTROL", "EXECUTE_DOWNLOAD"]);
const OWN_ROOM = new Set<Capability>(["READ_FILE", "WRITE_FILE"]);
export const levelOf = (c: Capability, details: Record<string, unknown> = {}): Level => ALWAYS_ASK.has(c) || details.risk === "high" ? 3 : OWN_ROOM.has(c) ? 1 : 2;
