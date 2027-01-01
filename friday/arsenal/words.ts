/** "scan my computer", "mera network check karo", "open cyber arsenal". Null when the words mean something else. */
export function arsenalWords(text: string): { open: true } | { scan: string; profile: string } | null {
  const q = text.trim().toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ").replace(/^(?:hey |ok )?(?:friday|myraa)[, ]+/, "");
  if (/^(?:(?:open|show|start) )?(?:me )?(?:the |my )?(?:cyber ?(?:arsenal|security)|arsenal|security (?:center|centre|arsenal))(?: kholo| dikhao| khol do| open karo)?$/.test(q)) return { open: true };
  const m = /^(?:run |start |do )?(?:a |an )?(?:(quick|standard|deep|full|web|network|code|malware|cloud) )?(?:security )?(?:scan|audit)(?: of| on| for)? (.{2,80})$/.exec(q) ?? /^()(.{2,60}?) (?:ko |ka |ki )?(?:security )?(?:scan|audit) (?:karo|kar do|kro|krdo)$/.exec(q); if (!m || /\b(document|qr|receipt|page|paper|barcode)\b/.test(m[2])) return null;
  return { scan: m[2].replace(/^(?:my|the|mera|meri|mere) /, ""), profile: m[1] === "full" ? "deep" : m[1] || "quick" };
}

