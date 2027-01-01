/**
 * The security audit agent of Project ECHO: fixed rules, no AI model, so a text inside a skill cannot talk it round.
 * The isolated room is what really protects the device. This check stops code that tries to get out, before it runs.
 */
import { scanFiles } from "../security";
import type { SkillDraft } from "../skills";

const UNSAFE: Array<[RegExp, string]> = [
  [/\b(eval|Function)\s*\(/, "The code builds other code from text (eval), which is not allowed."],
  [/\.\s*constructor\s*(\.\s*constructor|\(|\[)|\[\s*["'`]constructor["'`]\s*\]/, "The code reaches for the builder of functions, a known way to break out of a closed room."],
  [/__proto__|\bsetPrototypeOf\b|\bprototype\s*(\.|\[)[^=;]{0,60}=[^=]/, "The code changes the language itself (prototypes)."],
  [/\bimport\s*(\(|["'{*])|\brequire\s*\(/, "The code loads other programs. Only skills from the library can be used."],
  [/\bprocess\s*\.\s*(env|exit|binding|mainModule|kill)|\bchild_process\b|\bglobalThis\b|\bWebAssembly\b/, "The code reaches for the computer around it."],
  [/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/, "The code tries to use the internet by itself. Only the app may read the one address of a skill."],
];

/** Findings that stop a skill. Empty = nothing known was found, which is not the same as "secure". */
export function audit(d: Pick<SkillDraft, "code" | "url">): string[] {
  const out = UNSAFE.filter(([re]) => re.test(d.code)).map(([, why]) => why);
  for (const c of scanFiles([{ path: "skill.js", text: `${d.code}\n${d.url || ""}` }])) if (c.status === "fail") out.push(c.detail);
  return out;
}
export const isUnsafe = (fault: string) => UNSAFE.some(([, why]) => why === fault) || /secret key|private network|never send private/.test(fault);
