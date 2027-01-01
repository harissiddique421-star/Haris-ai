/**
 * Ghost Engine: a light digital twin of the mission's folder.
 *
 * It knows the files (size, hash), which file uses which, and the app's memory
 * and CPU figures. Before a change it works out what the folder would look like
 * and which links would break; afterwards it compares what really happened.
 * It is a model of one folder. It does not simulate Windows, other apps or the
 * effect of running a program, and never says it does.
 */
import type { Check, FileInfo, SystemLoad, Workspace } from "./types";

const TEXT = /\.(html?|css|m?js|cjs|jsx|tsx?|json|md|txt|py|svg|xml|ya?ml|toml|csv|sql|java|kt|cs|cpp|c|h|go|rs|php|rb|sh|env\.example|gitignore)$/i;
export const isText = (path: string) => TEXT.test(path);

export interface TwinFile extends FileInfo { uses: string[]; text?: string }
export interface Twin { files: Map<string, TwinFile>; load?: SystemLoad; takenAt: string }
export type Operation = { kind: "write"; path: string; text: string } | { kind: "remove"; path: string };
export interface Prediction { twin: Twin; breaks: Array<{ file: string; missing: string }>; replaces: string[]; usedBy: string[] }

function join(from: string, ref: string): string | null {
  const parts = ref.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const p of ref.replace(/^\//, "").split("/")) {
    if (!p || p === ".") continue;
    if (p === "..") { if (!parts.length) return null; parts.pop(); } else parts.push(p);
  }
  return parts.join("/");
}

/** Local files that this file points at. Internet addresses, anchors and packages are left out. */
export function references(path: string, text: string): string[] {
  const found = new Set<string>();
  const add = (raw: string | undefined, script = false) => {
    let ref = (raw || "").trim().split(/[?#]/)[0];
    if (!ref || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(ref) || /[{}$]/.test(ref)) return;
    if (script && !/^[./]/.test(ref)) return;
    try { ref = decodeURIComponent(ref); } catch { /* keep as written */ }
    const target = join(path, ref);
    if (target) found.add(ref.endsWith("/") ? `${target}/index.html` : target);
  };
  const all = (re: RegExp, script = false) => { for (const m of text.matchAll(re)) add(m[1], script); };
  if (/\.html?$/i.test(path)) {
    const plain = text.replace(/<!--[\s\S]*?-->/g, "");
    for (const m of plain.matchAll(/<[a-z][^>]*?\s(?:href|src|poster)\s*=\s*["']([^"']*)["']/gi)) add(m[1]);
    for (const m of plain.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) add(m[1]);
  } else if (/\.css$/i.test(path)) { all(/url\(\s*["']?([^"')]+)["']?\s*\)/gi); all(/@import\s+["']([^"']+)["']/gi); }
  else if (/\.(m?js|cjs|jsx|tsx?)$/i.test(path)) { all(/\b(?:import|export)\b[^"'`;]*?\bfrom\s*["']([^"']+)["']/g, true); all(/\bimport\s*\(?\s*["']([^"']+)["']/g, true); all(/\brequire\s*\(\s*["']([^"']+)["']/g, true); }
  return [...found];
}

const TRY = ["", ".js", ".mjs", ".ts", ".tsx", ".jsx", ".json", "/index.js", "/index.ts", "/index.html"];
const lookup = (files: Map<string, unknown>, ref: string) => TRY.map((e) => ref + e).find((p) => files.has(p));

export async function readTwin(ws: Workspace, load?: SystemLoad, maxBytes = 400_000): Promise<Twin> {
  const files = new Map<string, TwinFile>();
  for (const f of await ws.list()) {
    const text = isText(f.path) && f.size <= maxBytes ? await ws.read(f.path).catch(() => undefined) : undefined;
    files.set(f.path, { ...f, text, uses: text === undefined ? [] : references(f.path, text) });
  }
  return { files, load, takenAt: new Date().toISOString() };
}

/** Links to files that are not there. */
export function brokenLinks(twin: Twin): Array<{ file: string; missing: string }> {
  return [...twin.files.values()].flatMap((f) => f.uses.filter((u) => !lookup(twin.files, u)).map((missing) => ({ file: f.path, missing })));
}

/** What the folder would be after these changes, without making them. */
export function simulate(twin: Twin, operations: Operation[]): Prediction {
  const files = new Map(twin.files), replaces: string[] = [], usedBy = new Set<string>();
  for (const op of operations) {
    for (const f of twin.files.values()) if (f.path !== op.path && f.uses.some((u) => lookup(twin.files, u) === op.path)) usedBy.add(f.path);
    if (op.kind === "remove") { files.delete(op.path); continue; }
    if (files.has(op.path)) replaces.push(op.path);
    files.set(op.path, { path: op.path, size: op.text.length, hash: "", text: op.text, uses: references(op.path, op.text) });
  }
  const next = { ...twin, files }, before = new Set(brokenLinks(twin).map((b) => `${b.file}>${b.missing}`));
  return { twin: next, replaces, usedBy: [...usedBy], breaks: brokenLinks(next).filter((b) => !before.has(`${b.file}>${b.missing}`)) };
}

/** Two planned sets of files that would overwrite each other, even in different letter case. */
export function predictConflicts(tasks: Array<{ id: string; writes: string[]; dependsOn: string[] }>): Array<{ file: string; tasks: string[] }> {
  const by = new Map<string, string[]>();
  for (const t of tasks) for (const w of t.writes) by.set(w.toLowerCase(), [...(by.get(w.toLowerCase()) || []), t.id]);
  return [...by].filter(([, ids]) => ids.length > 1).map(([file, ids]) => ({ file, tasks: ids }));
}

/** Files that changed between two looks at the folder. */
export function difference(before: Twin, after: Twin): { added: string[]; changed: string[]; removed: string[] } {
  const added: string[] = [], changed: string[] = [];
  for (const [path, f] of after.files) { const old = before.files.get(path); if (!old) added.push(path); else if (old.hash !== f.hash) changed.push(path); }
  return { added, changed, removed: [...before.files.keys()].filter((p) => !after.files.has(p)) };
}

/** Did it turn out as planned, and did anything that worked before stop working? */
export function compare(before: Twin, expected: string[], after: Twin): Check[] {
  const out: Check[] = [];
  const names = new Map([...after.files.values()].map((f) => [f.path.toLowerCase(), f]));
  for (const path of expected) {
    const f = names.get(path.toLowerCase());
    out.push(f && f.size > 0 ? { name: "File made", target: path, status: "pass", detail: `${f.size} bytes`, by: "tool" } : { name: "File made", target: path, status: "fail", detail: f ? "The file is empty." : "The file is missing.", by: "tool" });
  }
  const old = new Set(brokenLinks(before).map((b) => `${b.file}>${b.missing}`));
  for (const b of brokenLinks(after)) out.push({ name: "Links", target: b.file, status: old.has(`${b.file}>${b.missing}`) ? "warn" : "fail", detail: `Points to ${b.missing}, which does not exist.`, by: "tool" });
  return out;
}
