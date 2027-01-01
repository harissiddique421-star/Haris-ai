/** Joins what several tools say about one thing, keeps the history, and asks public sources what a CVE means. */
import { createHash } from "node:crypto";
import type { Certainty, Finding, Intel, RawFinding, Severity } from "./types";

const RANK: Record<Certainty, number> = { unverified: 0, suspected: 1, confirmed: 2 }, SEV: Record<Severity, number> = { info: 0, low: 1, medium: 2, high: 3, critical: 4 }, BASE: Record<Severity, number> = { info: 0, low: 3, medium: 5.5, high: 8, critical: 9.5 };
export const bySeverity = (a: Finding, b: Finding) => b.risk - a.risk || SEV[b.severity] - SEV[a.severity] || a.title.localeCompare(b.title);
/** 0 to 10: how bad, how sure, and whether criminals use it now. */
export function riskOf(f: RawFinding & { intel?: Intel[] }): number { const score = Math.max(BASE[f.severity], f.cvss ?? 0, ...(f.intel ?? []).map((i) => i.cvss ?? 0)), sure = f.certainty === "confirmed" ? 1 : f.certainty === "suspected" ? .9 : .7, epss = Math.max(0, ...(f.intel ?? []).map((i) => i.epss ?? 0)); const r = score * sure + epss; return Math.round(Math.min(10, f.intel?.some((i) => i.kev) ? Math.max(9.5 * sure, r) : r) * 10) / 10; }
/** The same problem at the same place gets the same id, whoever reports it. */
export const findingId = (target: string, f: RawFinding) => { const line = /:\d+$/.test(f.place ?? "") && f.rule === "secret"; return createHash("sha256").update([target, f.asset.toLowerCase(), f.rule?.startsWith("dep-") || f.rule?.startsWith("leak") ? "" : line ? f.place : (f.place ?? "").replace(/\/$/, ""), (f.rule ?? f.cve?.[0] ?? f.title).toLowerCase()].join("|")).digest("hex").slice(0, 16); };
export function merge(list: Finding[], raw: RawFinding, target: string, tool: string, check: string, scan: string, at: string): { finding: Finding; fresh: boolean } {
  const id = findingId(target, raw), old = list.find((f) => f.id === id), source = { tool, check, scan, at, evidence: raw.evidence };
  if (!old) { const finding: Finding = { ...raw, id, target, risk: riskOf(raw), first: at, last: at, state: "open", sources: [source] }; list.push(finding); return { finding, fresh: true }; }
  if (RANK[raw.certainty] > RANK[old.certainty]) { old.certainty = raw.certainty; old.severity = raw.severity; old.evidence = raw.evidence; } else if (raw.certainty === old.certainty && SEV[raw.severity] > SEV[old.severity]) old.severity = raw.severity;
  old.cve = [...new Set([...(old.cve ?? []), ...(raw.cve ?? [])])]; old.cvss ??= raw.cvss; old.why ??= raw.why; old.fix ??= raw.fix; old.last = at; if (old.state === "gone" || old.state === "fixed") old.state = "open";
  old.sources = [source, ...old.sources.filter((s) => s.check !== check)].slice(0, 8); old.risk = riskOf(old); return { finding: old, fresh: false };
}

const DAY = 86400_000, CVE = /^CVE-(\d{4})-(\d{4,})$/;
interface Kev { cveID: string; dateAdded: string; dueDate: string; requiredAction: string }
export class CveIntel {
  private cache: Record<string, Intel & { got: number }> = {}; private kev: Map<string, Kev> | null = null; private kevAt = 0;
  constructor(private readonly net: typeof fetch, saved?: Record<string, Intel & { got: number }>) { this.cache = saved ?? {}; }
  dump() { return Object.fromEntries(Object.entries(this.cache).slice(-2000)); }
  private async json<T>(url: string, signal?: AbortSignal): Promise<T> { const r = await this.net(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000) }).catch((e: Error) => { throw new Error(`${new URL(url).hostname} could not be reached (${(e.cause as { code?: string } | undefined)?.code ?? e.message}).`); }); if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`); return await r.json() as T; }
  /** What is known about these numbers. Only the numbers leave this PC. Sources that do not answer are named in `gaps`. */
  async look(ids: string[], signal?: AbortSignal): Promise<{ found: Map<string, Intel>; gaps: string[] }> {
    const want = [...new Set(ids.filter((x) => CVE.test(x)))].slice(0, 120), found = new Map<string, Intel>(), gaps = new Set<string>(), todo = want.filter((id) => { const c = this.cache[id]; if (c && Date.now() - c.got < 2 * DAY) { found.set(id, c); return false; } return true; }); if (!todo.length) return { found, gaps: [] };
    if (!this.kev || Date.now() - this.kevAt > DAY) try { const d = await this.json<{ vulnerabilities: Kev[] }>("https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json", signal); this.kev = new Map(d.vulnerabilities.map((v) => [v.cveID, v])); this.kevAt = Date.now(); } catch (e) { gaps.add(`CISA KEV: ${(e as Error).message}`); }
    const epss = new Map<string, number>(); for (let i = 0; i < todo.length; i += 60) try { const d = await this.json<{ data: Array<{ cve: string; epss: string }> }>(`https://api.first.org/data/v1/epss?cve=${todo.slice(i, i + 60).join(",")}`, signal); for (const x of d.data) epss.set(x.cve, Number(x.epss)); } catch (e) { gaps.add(`EPSS: ${(e as Error).message}`); break; }
    const queue = [...todo]; await Promise.all(Array.from({ length: 5 }, async () => { for (let id = queue.shift(); id && !signal?.aborted; id = queue.shift()) try {
      const [, y, n] = CVE.exec(id)!, d = await this.json<any>(`https://raw.githubusercontent.com/CVEProject/cvelistV5/main/cves/${y}/${n.slice(0, -3)}xxx/${id}.json`, signal), cna = d.containers?.cna ?? {}, all = [cna, ...(d.containers?.adp ?? [])], m = all.flatMap((c: any) => c.metrics ?? []).map((x: any) => x.cvssV4_0 ?? x.cvssV3_1 ?? x.cvssV3_0).find(Boolean), k = this.kev?.get(id);
      const i: Intel = { cve: id, title: (cna.title ?? cna.descriptions?.find((x: any) => /^en/.test(x.lang))?.value ?? "").slice(0, 300), cvss: m?.baseScore, severity: m?.baseSeverity ? m.baseSeverity.toLowerCase().replace("none", "info") : undefined, ...(k ? { kev: { added: k.dateAdded, due: k.dueDate, action: k.requiredAction } } : {}), epss: epss.get(id), fix: cna.solutions?.[0]?.value?.slice(0, 300), links: (cna.references ?? []).map((r: any) => r.url).filter((u: string) => /^https:\/\//.test(u)).slice(0, 4), source: ["CVE list", ...(k ? ["CISA KEV"] : []), ...(epss.has(id) ? ["EPSS"] : [])].join(", "), at: new Date().toISOString() };
      found.set(id, i); if (!gaps.size) this.cache[id] = { ...i, got: Date.now() };
    } catch (e) { gaps.add(`CVE list: ${id}, ${(e as Error).message}`); } })); return { found, gaps: [...gaps] };
  }
  /** Asks NVD which problems a product version has. Only product and version are sent. */
  async byVersion(cpe: string, signal?: AbortSignal): Promise<Array<{ cve: string; title: string; cvss?: number; severity: Severity }>> {
    const d = await this.json<{ vulnerabilities: Array<{ cve: any }> }>(`https://services.nvd.nist.gov/rest/json/cves/2.0?isVulnerable&resultsPerPage=100&cpeName=${encodeURIComponent(cpe)}`, signal);
    return d.vulnerabilities.map(({ cve }) => { const m = [...(cve.metrics?.cvssMetricV40 ?? []), ...(cve.metrics?.cvssMetricV31 ?? []), ...(cve.metrics?.cvssMetricV30 ?? [])][0]?.cvssData, s = m?.baseScore as number | undefined; return { cve: cve.id as string, title: String(cve.descriptions?.find((x: any) => x.lang === "en")?.value ?? "").slice(0, 220), cvss: s, severity: (s === undefined ? "medium" : s >= 9 ? "critical" : s >= 7 ? "high" : s >= 4 ? "medium" : "low") as Severity }; }).sort((a, b) => (b.cvss ?? 0) - (a.cvss ?? 0));
  }
}
