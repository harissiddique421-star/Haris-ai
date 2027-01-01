/** When the person's own words ask for a mission: several agents, one checked result. Used by the PC screen and by what the phone sends. */
const THING = '(?:web ?site|web ?page|landing page|web ?app|online store|portfolio|dashboard|browser game|mini game)';
/** The objective, '' when a mission is asked for without one, or null for any other request. */
export function missionGoal(raw: string): string | null {
  const text = raw.replace(/\s+/g, ' ').trim().replace(/^(?:hey |ok )?friday[,:!]?\s+/i, '');
  let m = text.match(/^(?:please )?(?:start|begin|run|launch|new)(?: (?:a|an|the|new))*(?: zero[- ]gravity)? mission\b[:,]?\s*(?:to |for |that )?(.*)$/i) || text.match(/^mission\s*[:,]\s*(.+)$/i) || text.match(/^(.*?)\s*(?:ka |ke liye |k liye )?mission (?:shuru|start|chalao|banao)(?: karo| kro| kar do)?[.!]?$/i);
  if (m) return m[1].trim();
  m = text.match(new RegExp(`^(?:please )?(?:build|create|make|develop|design|code)(?: me| us)? .*\\b${THING}\\b`, 'i')) || text.match(new RegExp(`\\b${THING}\\b.* (?:bana ?do|banao|bnao|bana ?kar ?do|tayy?ar karo)\\b`, 'i')) || text.match(new RegExp(`\\b${THING}\\b (?:bana ?do|banao|bnao|tayy?ar karo)\\b`, 'i'));
  return m ? text : null;
}
