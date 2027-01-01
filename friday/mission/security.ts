/**
 * Mission security: path rules, command risk and a static scan of what was made.
 * It only adds limits. The final word on every capability stays with the
 * existing PermissionEngine and the person's answer on the approval card.
 */
import type { Capability } from "../permissions/types";
import type { Check } from "./types";

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/** One workspace-relative path with forward slashes, or an error. */
export function cleanPath(input: string): string {
  const path = input.trim().replace(/\\/g, "/").replace(/^(\.\/)+/, "");
  if (!path || path.length > 180) throw new Error("A file path is missing or too long.");
  if (path.startsWith("/") || /^[a-z]:/i.test(path) || path.includes("\0")) throw new Error(`"${path}" is outside the mission folder.`);
  const parts = path.split("/");
  for (const p of parts) {
    if (!p || p === "." || p === "..") throw new Error(`"${path}" is outside the mission folder.`);
    if (/[<>:"|?*\x00-\x1f]/.test(p) || /[. ]$/.test(p) || RESERVED.test(p)) throw new Error(`"${path}" is not a valid file name on Windows.`);
  }
  return parts.join("/");
}

const PRIVATE_FILE = /(^|\/)(\.env(\.(?!example$)[^/]*)?|\.git|\.ssh|\.npmrc|\.pypirc|id_(rsa|ed25519)[^/]*|[^/]*\.(pem|key|pfx|p12|kdbx))(\/|$)/i;
const LAUNCHES = /\.(bat|cmd|ps1|psm1|vbs|vbe|wsf|hta|lnk|url|reg|scr|msi|exe|dll|com|jar)$/i;
/** Secrets are never read into a prompt. */
export const isPrivateFile = (path: string) => PRIVATE_FILE.test(path);
/** Files that change settings or run on a double click need a yes even inside the workspace. */
export const needsYesToWrite = (path: string) => PRIVATE_FILE.test(path) || LAUNCHES.test(path);

export type Risk = "low" | "medium" | "high";

/** Which permission a command really is, so that an install is asked as an install. */
export function commandRisk(command: string): { capability: Capability; risk: Risk; why: string } {
  const c = command.toLowerCase();
  if (/\b(runas|sudo|reg(\.exe)?\s+(add|delete|import)|schtasks|sc(\.exe)?\s+(config|create|delete|stop)|net\s+(user|localgroup|stop)|setx|icacls|takeown|set-executionpolicy|gpupdate)\b/.test(c)) return { capability: "MODIFY_SYSTEM_SETTINGS", risk: "high", why: "It changes Windows settings or needs administrator rights." };
  if (/\b(npm|pnpm|yarn|bun)\s+(i|install|add|ci|create)\b|\bnpx\b|\bpip3?\s+install\b|\b(winget|choco|scoop)\s+install\b|\bmsiexec\b|\bgem\s+install\b|\bcargo\s+install\b/.test(c)) return { capability: "INSTALL_SOFTWARE", risk: "high", why: "It downloads and installs software." };
  if (/\b(del|erase|rd|rmdir|rm|remove-item)\b/.test(c)) return { capability: "DELETE_FILE", risk: "high", why: "It deletes files." };
  if (/\bgit\s+(push|remote)|\b(curl|wget|invoke-webrequest|invoke-restmethod|iwr|irm|ssh|scp|ftp)\b|\b(vercel|netlify|firebase|gh)\b/.test(c)) return { capability: "RUN_COMMAND", risk: "high", why: "It can send something to the internet." };
  return { capability: "RUN_COMMAND", risk: "medium", why: "It runs a program on this PC." };
}

const FINDINGS: Array<[RegExp, "fail" | "warn", string]> = [
  [/AIza[0-9A-Za-z_-]{30,}|\bsk-(?:ant-|proj-)?[0-9A-Za-z_-]{20,}|\bgh[pousr]_[0-9A-Za-z]{30,}|\bAKIA[0-9A-Z]{16}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/, "fail", "A secret key is written in the file."],
  [/\b(password|passwd|api_?key|secret)\b\s*[:=]\s*["'][^"'\s]{8,}["']/i, "warn", "This looks like a password or key in the code."],
  [/<script[^>]+src=["']http:\/\//i, "fail", "A script is loaded without https."],
  [/\beval\s*\(|new\s+Function\s*\(/, "warn", "Code is built from text at run time (eval)."],
  [/\bdocument\.write\s*\(/, "warn", "document.write can break the page or let text run as code."],
  [/\b(os\.system|subprocess\.[a-z_]+\([^)]*shell\s*=\s*True|child_process)/, "warn", "The code starts other programs."],
  [/<form[^>]+action=["']http:\/\//i, "fail", "A form sends what people type without https."],
];

/** Static scan. It finds known patterns only; the report says that, never "secure". */
export function scanFiles(files: Array<{ path: string; text: string }>): Check[] {
  const out: Check[] = [];
  for (const f of files) for (const [re, status, detail] of FINDINGS) if (re.test(f.text)) out.push({ name: "Security", target: f.path, status, detail, by: "tool" });
  if (!out.length && files.length) out.push({ name: "Security", target: `${files.length} ${files.length === 1 ? "file" : "files"}`, status: "pass", detail: "No known risky pattern found.", by: "tool" });
  return out;
}
