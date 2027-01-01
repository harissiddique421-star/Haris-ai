/**
 * Skills that travel: a file the person saves, or the encrypted connection between their own PC and phone.
 * Nothing that arrives is believed. It is checked, tested again in this device's own room, and only then kept.
 * Permissions, runs and failed inputs never travel.
 */
import { validateJson } from "../../shared/jsonSchema";
import { draftOf, hostOf, inspect, markOf, seal, type Skill, type SkillDraft, type SkillLibrary } from "../skills";

export interface SkillPackage { id: string; draft: SkillDraft; seal: string; was: string[]; rev: number; why: string; updatedAt: string }
export interface SkillFile { format: "friday-skills"; version: 1; skills: SkillPackage[] }
export interface Taken { id: string; name: string; result: "added" | "updated" | "waiting" | "same" | "newer here" | "refused"; why: string }

const text = (maxLength: number) => ({ type: "string", maxLength } as const);
const PACKAGE = {
  type: "object", required: ["id", "draft", "seal"],
  properties: {
    id: text(60), seal: text(80), why: text(600), updatedAt: text(40), rev: { type: "integer", minimum: 1 }, was: { type: "array", maxItems: 30, items: text(80) },
    draft: {
      type: "object", required: ["name", "does", "input", "output", "code", "tests"],
      properties: {
        name: text(80), does: text(400), input: { type: "object" }, output: { type: "object" }, code: text(20_000), url: text(600), category: text(40),
        needs: { type: "array", maxItems: 6, items: { type: "object", required: ["id", "as", "seal"], properties: { id: text(60), as: text(80), seal: text(80) } } },
        tests: { type: "array", minItems: 1, maxItems: 16, items: { type: "object", required: ["name", "input"], properties: { name: text(200) } } },
      },
    },
  },
} as const;

/** What a skill is made of, together with the skills that it uses, those first. */
export function pack(library: SkillLibrary, skills: Skill[]): SkillPackage[] {
  const out = new Map<string, SkillPackage>();
  const add = (s: Skill, depth: number) => {
    if (out.has(s.id) || depth > 5) return;
    for (const n of s.needs || []) { const d = library.get(n.id); if (d) add(d, depth + 1); }
    out.set(s.id, { id: s.id, draft: draftOf(s), seal: s.seal, was: s.was || [], rev: s.rev || 1, why: s.why || "", updatedAt: s.updatedAt || s.madeAt });
  };
  for (const s of skills) add(s, 0);
  return [...out.values()];
}

/** Takes one skill in. `own` = from the person's other device; otherwise it came from a file and always waits for a yes. */
export async function take(raw: unknown, library: SkillLibrary, own: "pc" | "phone" | null, canRead: boolean, signal: AbortSignal): Promise<Taken> {
  const form = validateJson(raw, PACKAGE as never), p = raw as SkillPackage, name = String(p?.draft?.name || "A skill").slice(0, 80);
  const no = (why: string, result: Taken["result"] = "refused"): Taken => ({ id: String(p?.id || ""), name, result, why });
  if (!form.valid) return no(`It is not in the form of a skill: ${form.errors.slice(0, 2).join("; ")}`);
  const faults = inspect(p.draft); if (faults.length) return no(faults[0]);
  if (seal(p.draft) !== p.seal) return no("It was changed after it was tested.");
  const all = library.data(), mark = markOf(p), twin = all.find((s) => s.seal === p.seal);
  if (twin) { if (own && markOf(twin) !== mark) twin.was = [...new Set([...(twin.was || []), mark])].slice(-30); return { id: twin.id, name, result: "same", why: "It is here already." }; }
  const newer = all.find((s) => s.was?.includes(mark)); if (newer) return { id: newer.id, name, result: "newer here", why: "This device has a later version." };
  const d = draftOf(p.draft);
  if (d.needs?.length) {
    // The name inside the code stays; only where to find that skill is this device's business.
    const found = d.needs.map((n) => all.find((s) => s.seal === n.seal)); const gap = d.needs.find((_, i) => !found[i]); if (gap) return no(`It uses the skill "${gap.id}", which is not here in that version.`);
    d.needs = d.needs.map((n, i) => ({ ...n, id: found[i]!.id }));
  }
  if (d.url && !canRead) return no("It reads a web service, which this device cannot do.");
  // A service is not contacted before the person has said yes on this device.
  if (!d.url) { const t = await library.test(d, undefined, signal, own ? "from your other device" : "import"); if (!t.ok) return no(`It does not pass its tests here: ${t.runs.find((r) => r.error)?.error}`); }
  const old = all.find((s) => p.was?.includes(markOf(s))), origin = own || "imported", host = hostOf(d.url);
  if (old && own && !d.url && old.status !== "disabled" && old.status !== "waiting") {
    const trial = library.with(old.id, d); let broken = "";
    for (const u of trial.above(old.id)) if (!(await trial.test(u, undefined, signal, "from your other device")).ok) broken = u.name;
    if (!broken) { library.change(old, d, p.why || "Updated from your other device"); old.was = [...new Set([...(old.was || []), ...p.was])].slice(-30); old.rev = Math.max(old.rev || 1, p.rev || 1); return { id: old.id, name, result: "updated", why: `Version ${old.rev} from your other device passed its tests here.` }; }
  }
  const clash = library.get(p.id), waits = !own || !!d.url || !!clash;
  const why = !waits ? "" : host ? `It reads from ${host}. Approve it to allow that on this device.` : clash ? "A different skill with this name is here. Both are kept; choose which one you want." : "It came from a file. Approve it to use it.";
  const s = library.add(d, origin, { origin, was: (p.was || []).slice(-30), rev: p.rev || 1, ...(waits ? { status: "waiting" as const, why } : {}) });
  if (d.url) s.tested = {};
  return { id: s.id, name: s.name, result: waits ? "waiting" : "added", why: why || "It passed its tests here." };
}
