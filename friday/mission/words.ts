/** When the person's own words ask for a mission: several agents, one checked result. Used by the PC screen and by what the phone sends. */
const THING = '(?:web ?site|web ?page|landing page|web ?app|online store|portfolio|dashboard|browser game|mini game)';
/** The objective, '' when a mission is asked for without one, or null for any other request. */
export function missionGoal(raw: string): string | null {
  const text = raw.replace(/\s+/g, ' ').trim().replace(/^(?:hey |ok )?friday[,:!]?\s+/i, '');
  let m = text.match(/^(?:please )?(?:start|begin|run|launch|new)(?: (?:a|an|the|new))*(?: zero[- ]gravity)? mission\b[:,]?\s*(?:to |for |that )?(.*)$/i) || text.match(/^mission\s*[:,]\s*(.+)$/i) || text.match(/^(.*?)\s*(?:ka |ke liye |k liye )?mission (?:shuru|start|chalao|banao)(?: karo| kro| kar do)?[.!]?$/i);
  // "mission shuru karo, chai ki dukaan ki website banao"
  const tail = m ? null : text.match(/^(?:(?:pc|laptop|computer) (?:par|pe|pr|mein|m) )?(?:ek |aik |naya |nayi )*mission (?:(?:shuru|start|launch) (?:karo|kro|kar ?do|kardo|karein|kijiye)|chalao|banao)[,.:]?\s+(?:ke |jis mein |jo )?(.+)$/i);
  m = m ?? tail;
  if (m) return /^(?:mat|nahi|nahin|na)\b/i.test(m[1].trim()) ? null : m[1].trim().replace(/^(?:ek|aik|naya|nayi)$/i, '');
  return websiteGoal(text);
}
/** "Learn to do this", in the person's own words. '' when they did not say what, null for anything else. */
export function skillGoal(raw: string): string | null {
  const text = raw.replace(/\s+/g, " ").trim().replace(/^(?:hey |ok )?friday[,:!]?\s+/i, "").replace(/[.!?؟۔]+$/, "");
  const m = text.match(/^(?:please )?echo[,:]?\s+(?:learn|make|create|build|seekho|banao)(?: (?:how )?to| (?:a|an)(?: new)? skill(?: (?:that|to|for|which))?)?\b\s*(.*)$/i) || text.match(/^(?:please )?learn (?:how )?to\s+(.+)$/i)
    || text.match(/^(?:please )?(?:make|create|build|write|add)(?: me)?(?: a| an)?(?: new)? skill\b(?: (?:that|to|for|which))?\s*(.*)$/i) || text.match(/^(?:(?:ek|aik) )?(?:naya |nayi )?skill (?:banao|bnao|seekho|bana ?do)[,:]?\s*(?:jo |ke |k )?(.*)$/i) || text.match(/^(.+?) (?:ka|ki|wala|wali) (?:naya |nayi )?skill (?:banao|bnao|seekho|bana ?do)$/i);
  return m ? m[1].trim() : null;
}
/** A website or app asked for without the word mission. */
function websiteGoal(text: string): string | null {
  const m = text.match(new RegExp(`^(?:please )?(?:build|create|make|develop|design|code)(?: me| us)? .*\\b${THING}\\b`, 'i')) || text.match(new RegExp(`\\b${THING}\\b.* (?:bana ?do|banao|bnao|bana ?kar ?do|tayy?ar karo)\\b`, 'i')) || text.match(new RegExp(`\\b${THING}\\b (?:bana ?do|banao|bnao|tayy?ar karo)\\b`, 'i'));
  return m ? text : null;
}
