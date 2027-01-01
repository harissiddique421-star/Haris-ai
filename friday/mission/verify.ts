/** Checks made by code, not by a model. What cannot be checked here is reported as not checked. */
import type { Twin } from "./ghost";
import { compare } from "./ghost";
import { scanFiles } from "./security";
import type { Check, Workspace } from "./types";

const inlineScripts = (html: string) => [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) => !/type\s*=\s*["'](?!module|text\/javascript|application\/javascript)/i.test(m[1]) && m[2].trim()).map((m) => ({ module: /type\s*=\s*["']module/i.test(m[1]), code: m[2] }));

export async function verifyFiles(before: Twin, expected: string[], after: Twin, ws: Workspace): Promise<Check[]> {
  const out = compare(before, expected, after);
  const touched = [...after.files.values()].filter((f) => before.files.get(f.path)?.hash !== f.hash);
  const add = (name: string, target: string, status: Check["status"], detail: string) => out.push({ name, target, status, detail, by: "tool" });
  for (const f of touched) {
    const text = f.text;
    if (text === undefined) { if (!/\.(png|jpe?g|gif|webp|ico|woff2?|ttf|mp[34]|pdf)$/i.test(f.path)) add("Content", f.path, "not_checked", "This kind of file is not checked."); continue; }
    if (/\.html?$/i.test(f.path)) {
      const faults = [!/<!doctype html/i.test(text) && "no doctype", !/<title>[^<]+<\/title>/i.test(text) && "no title", !/<\/html>/i.test(text) && "the page is cut off"].filter(Boolean);
      add("Page", f.path, faults.length ? "fail" : "pass", faults.length ? `Problem: ${faults.join(", ")}.` : "The page is complete.");
      const ids = [...text.matchAll(/\sid\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
      for (const m of new Set([...text.matchAll(/\shref\s*=\s*["']#([\w-]+)["']/gi)].map((x) => x[1]))) if (!ids.includes(m) && m !== "top") add("Links", f.path, "fail", `A menu link goes to #${m}, which is not on the page.`);
      for (const s of inlineScripts(text)) await script(f.path, s.code, s.module ? "inline.mjs" : "inline.js");
    } else if (/\.json$/i.test(f.path)) { try { JSON.parse(text); add("JSON", f.path, "pass", "Valid JSON."); } catch (e) { add("JSON", f.path, "fail", e instanceof Error ? e.message : "Invalid JSON."); } }
    else if (/\.css$/i.test(f.path)) { const c = text.replace(/\/\*[\s\S]*?\*\/|"[^"\n]*"|'[^'\n]*'/g, ""); const ok = (c.match(/{/g) || []).length === (c.match(/}/g) || []).length; add("CSS", f.path, ok ? "pass" : "fail", ok ? "Every block is closed." : "A { or } is missing."); }
    else if (/\.(m?js|cjs|py)$/i.test(f.path)) await script(f.path, text, f.path);
    else if (/\.(tsx?|jsx|java|kt|cs|cpp|c|go|rs|php|rb|sh|sql)$/i.test(f.path)) add("Code", f.path, "not_checked", "This language is not checked for mistakes here.");
    if (/lorem ipsum|\bTODO\b|\bFIXME\b|your (company|name) here/i.test(text)) add("Placeholder", f.path, "warn", "Placeholder text is still in the file.");
  }
  async function script(target: string, code: string, as: string) {
    const r = ws.syntax ? await ws.syntax(as, code).catch(() => undefined) : undefined;
    if (r === undefined) add("Code", target, "not_checked", "The code could not be checked here.");
    else add("Code", target, r === null ? "pass" : "fail", r === null ? "No syntax mistakes." : r.slice(0, 300));
  }
  out.push(...scanFiles(touched.filter((f) => f.text !== undefined).map((f) => ({ path: f.path, text: f.text! }))));
  return out;
}

export const failures = (checks: Check[]) => checks.filter((c) => c.status === "fail");
