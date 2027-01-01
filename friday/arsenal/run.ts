/** Starts one real program at a time-limited leash: no shell, a clean environment, every line handed on as it comes, and the whole family of processes ends with it. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";

const WIN = process.platform === "win32";
export interface RunResult { exit: number | null; out: string; err: string; ms: number; timedOut: boolean; cancelled: boolean; cut: boolean }
export interface RunOptions { cwd?: string; timeoutMs: number; signal?: AbortSignal; onLine?(text: string, err: boolean): void; env?: Record<string, string>; input?: string }

/** Only what programs need to start. FRIDAY's own keys are never handed on. */
const KEEP = /^(PATH|PATHEXT|HOME|USER|LOGNAME|LANG|LC_\w+|TZ|TERM|TMPDIR|TEMP|TMP|SHELL|USERPROFILE|USERNAME|APPDATA|LOCALAPPDATA|PROGRAMDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|PROGRAMW6432|COMMONPROGRAMFILES|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|HOMEDRIVE|HOMEPATH|PROCESSOR_ARCHITECTURE|NUMBER_OF_PROCESSORS|JAVA_HOME|DOCKER_HOST|HTTPS?_PROXY|NO_PROXY|SSL_CERT_FILE|SSL_CERT_DIR|REQUESTS_CA_BUNDLE|PIP_CERT|XDG_\w+)$/i;
export const cleanEnv = (more: Record<string, string> = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k, v]) => v !== undefined && KEEP.test(k))) as Record<string, string>, NO_COLOR: "1", PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1", ...more });

function end(pid: number | undefined, kill: () => void) {
  if (!pid) return;
  if (WIN) { spawn("taskkill", ["/pid", String(pid), "/t", "/f"], { windowsHide: true }).on("error", kill); return; }
  try { process.kill(-pid, "SIGTERM"); } catch { kill(); }
  setTimeout(() => { try { process.kill(-pid, "SIGKILL"); } catch { /* it has ended */ } }, 2500).unref();
}

const MAX = 24_000_000;
export function runProgram(exe: string, args: string[], o: RunOptions): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (o.signal?.aborted) { resolve({ exit: null, out: "", err: "", ms: 0, timedOut: false, cancelled: true, cut: false }); return; }
    if (WIN && /\.(cmd|bat)$/i.test(exe)) { reject(new Error("This program starts with a script, which FRIDAY does not run.")); return; }
    const began = Date.now(), child = spawn(exe, args, { cwd: o.cwd, windowsHide: true, shell: false, detached: !WIN, env: cleanEnv(o.env) });
    const text = ["", ""], rest = ["", ""], dec = [new StringDecoder("utf8"), new StringDecoder("utf8")]; let timedOut = false, cancelled = false, cut = false;
    const take = (i: 0 | 1, s: string) => {
      if (text[i].length < MAX) text[i] += s; else cut = true;
      const parts = (rest[i] + s).split(/\r\n|\n|\r/); rest[i] = parts.pop()!; if (rest[i].length > 20_000) { parts.push(rest[i]); rest[i] = ""; }
      // eslint-disable-next-line no-control-regex
      for (const p of parts) { const line = p.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").trimEnd(); if (line) o.onLine?.(line.slice(0, 1200), i === 1); }
    };
    child.stdout.on("data", (b: Buffer) => take(0, dec[0].write(b))); child.stderr.on("data", (b: Buffer) => take(1, dec[1].write(b)));
    child.stdin.on("error", () => {}); child.stdin.end(o.input ?? "");
    const kill = () => { child.kill("SIGKILL"); }, stop = () => { cancelled = true; end(child.pid, kill); }, timer = setTimeout(() => { timedOut = true; end(child.pid, kill); }, o.timeoutMs);
    o.signal?.addEventListener("abort", stop, { once: true });
    const over = () => { clearTimeout(timer); o.signal?.removeEventListener("abort", stop); };
    child.on("error", (e) => { over(); reject(e); });
    child.on("close", (exit) => { over(); take(0, rest[0] ? "\n" : ""); take(1, rest[1] ? "\n" : ""); resolve({ exit, out: text[0], err: text[1], ms: Date.now() - began, timedOut, cancelled: cancelled && !timedOut, cut }); });
  });
}

/** Folders where installers of these tools put them; a program started earlier does not see a changed PATH. */
function known(): string[] {
  if (!WIN) return ["/usr/local/bin", "/opt/homebrew/bin", "/usr/bin", "/usr/sbin", "/sbin", "/bin", "/snap/bin"];
  const e = process.env, pf = [e.ProgramFiles, e["ProgramFiles(x86)"]].filter(Boolean) as string[];
  return [e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, "Microsoft", "WinGet", "Links"), e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, "Microsoft", "WindowsApps"), e.ProgramFiles && path.join(e.ProgramFiles, "WinGet", "Links"), ...pf.flatMap((p) => ["Nmap", "Wireshark", "ClamAV", "KeePassXC", "osquery", "YARA", "Angry IP Scanner", "ZAP\\Zed Attack Proxy", "Docker\\Docker\\resources\\bin", "Autopsy\\bin", "ExifTool", "Cutter"].map((n) => path.join(p, n))), e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, "Programs", "ExifTool"), e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, "Programs", "BurpSuiteCommunity")].filter(Boolean) as string[];
}
/** The full path of a program, or "". Relative entries of PATH are skipped, so a file in a project folder is never taken for a tool. */
export function findExe(names: string[], first: string[] = []): string {
  const dirs = [...first, ...(process.env.PATH || "").split(path.delimiter).filter((d) => path.isAbsolute(d)), ...known()], ends = WIN ? [".exe", ".cmd", ".bat"] : [""];
  for (const d of dirs) for (const n of names) for (const x of ends) {
    const f = path.join(d, WIN && /\.(exe|cmd|bat)$/i.test(n) ? n : n + x);
    try { const s = fs.statSync(f); if (s.isFile() && (WIN || s.mode & 0o111)) return f; } catch {
      // winget is an "app execution alias": it starts fine, but its file cannot be read like others. Only winget is taken this way, because Windows puts a false python.exe there too.
      if (WIN && n === "winget") try { fs.lstatSync(f); return f; } catch { /* not here */ }
    }
  }
  return "";
}
