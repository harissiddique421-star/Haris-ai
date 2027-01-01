/** The mission's own folder on the PC. Nothing outside it can be read or written, also not through a link. */
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { STOP } from "../dna";
import { cleanPath } from "../security";
import type { FileInfo, Workspace } from "../types";

const SKIP = new Set(["node_modules", ".git", "__pycache__", ".venv", "venv"]);

export function folderName(objective: string, id: string): string {
  const name = objective.normalize("NFKD").replace(/[^\p{L}\p{N} ]+/gu, " ").trim().split(/\s+/).filter((w) => !STOP.has(w.toLowerCase())).slice(0, 6).join(" ").slice(0, 48).trim() || "Mission";
  return `${name} ${id.slice(-5)}`;
}

export class FolderWorkspace implements Workspace {
  private constructor(readonly folder: string) {}

  static async open(folder: string): Promise<FolderWorkspace> {
    await fs.mkdir(folder, { recursive: true });
    return new FolderWorkspace(await fs.realpath(folder));
  }

  /** Full path, after making sure that no part of it is a link to another place. */
  private async at(relative: string): Promise<string> {
    const full = path.join(this.folder, ...cleanPath(relative).split("/"));
    let near = full;
    for (;;) {
      const real = await fs.realpath(near).catch((e: NodeJS.ErrnoException) => { if (e.code === "ENOENT" || e.code === "ENOTDIR") return null; throw e; });
      if (real) {
        if (real !== this.folder && !real.startsWith(this.folder + path.sep)) throw new Error(`"${relative}" is outside the mission folder.`);
        // A link whose target does not exist yet has no real path, but writing to it would still leave the folder.
        for (let p = full; p !== near; p = path.dirname(p)) if ((await fs.lstat(p).catch(() => null))?.isSymbolicLink()) throw new Error(`"${relative}" is a link, so it is not used.`);
        return full;
      }
      const up = path.dirname(near);
      if (up === near) throw new Error("The mission folder is gone.");
      near = up;
    }
  }

  async list(): Promise<FileInfo[]> {
    const out: FileInfo[] = [];
    const walk = async (dir: string, prefix: string) => {
      for (const e of (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
        if (out.length >= 2000) return;
        const rel = prefix + e.name;
        if (e.isDirectory()) { if (!SKIP.has(e.name)) await walk(path.join(dir, e.name), `${rel}/`); continue; }
        if (!e.isFile()) continue;
        try {
          const full = path.join(dir, e.name), stat = await fs.stat(full);
          out.push({ path: rel, size: stat.size, hash: stat.size <= 5_000_000 ? createHash("sha256").update(await fs.readFile(full)).digest("hex").slice(0, 32) : `${stat.size}:${stat.mtimeMs}` });
        } catch (err) { if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err; }
      }
    };
    await walk(this.folder, "");
    return out;
  }

  async read(p: string): Promise<string> { return fs.readFile(await this.at(p), "utf8"); }

  async write(p: string, text: string): Promise<void> {
    const full = await this.at(p);
    await fs.mkdir(path.dirname(full), { recursive: true });
    const temp = `${full}.${randomUUID().slice(0, 8)}.tmp`;
    try { await fs.writeFile(temp, text, "utf8"); await fs.rename(temp, full); } catch (e) { await fs.rm(temp, { force: true }); throw e; }
  }

  async remove(p: string): Promise<void> { await fs.rm(await this.at(p), { force: true }); }

  /** Reads the code without running it. */
  async syntax(p: string, text: string): Promise<string | null | undefined> {
    if (/\.py$/i.test(p)) return check("python", ["-I", "-c", "import ast,sys\nast.parse(sys.stdin.buffer.read().decode('utf-8-sig'))"], text);
    if (!/\.(m?js|cjs)$/i.test(p)) return undefined;
    const module = /\.mjs$/i.test(p) || (!/\.cjs$/i.test(p) && /^\s*(import\s*[\w*{"']|export\s)/m.test(text));
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "friday-check-"));
    try {
      const file = path.join(dir, module ? "code.mjs" : "code.cjs");
      await fs.writeFile(file, text);
      return await check(process.execPath, ["--check", file], "");
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
  }
}

function check(program: string, args: string[], input: string): Promise<string | null | undefined> {
  return new Promise((done) => {
    const child = spawn(program, args, { windowsHide: true, timeout: 20_000, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", NODE_OPTIONS: "" } });
    let err = "";
    child.stderr.on("data", (d) => { if (err.length < 8000) err += d; });
    child.stdin.on("error", () => {}); child.stdin.end(input);
    child.on("error", () => done(undefined));
    child.on("close", (code) => {
      if (code === 0) return done(null);
      const line = err.split(/\r?\n/).find((l) => /^\s*(SyntaxError|IndentationError|TabError)\b/.test(l));
      done(line ? line.trim() : undefined);
    });
  });
}
