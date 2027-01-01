/**
 * Command execution policy.
 *
 * - Allowlisted read-only diagnostics run without confirmation, and only
 *   when the line contains no shell metacharacters.
 * - Commands that would weaken OS security are refused outright.
 * - Everything else is RUN_COMMAND and needs the user's confirmation; it runs
 *   with a timeout and capped output.
 */
import { spawn } from "node:child_process";

export { classifyCommand, type ShellVerdict } from "./commandPolicy";

export async function runCommand(command: string, options: { signal?: AbortSignal; timeoutMs?: number; cwd?: string } = {}): Promise<{ exitCode: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return await new Promise((resolve, reject) => {
    const child = spawn("cmd.exe", ["/d", "/s", "/c", command], { cwd: options.cwd, windowsHide: true });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const cap = (current: string, chunk: Buffer) => (current.length > 20_000 ? current : current + chunk.toString("utf8"));
    child.stdout.on("data", (chunk: Buffer) => { stdout = cap(stdout, chunk); });
    child.stderr.on("data", (chunk: Buffer) => { stderr = cap(stderr, chunk); });
    // Ending cmd.exe alone would leave the program it started running.
    const stop = () => {
      if (process.platform === "win32" && child.pid) spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true }).on("error", () => child.kill());
      else child.kill();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, options.timeoutMs ?? 60_000);
    const onAbort = () => stop();
    options.signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      resolve({ exitCode: code, stdout: stdout.slice(0, 20_000), stderr: stderr.slice(0, 5_000), timedOut });
    });
  });
}
