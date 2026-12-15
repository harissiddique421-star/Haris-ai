/**
 * Haris AI's outfits. Each outfit is its own 3D model, made from the owner's artwork, and the user switches
 * between them by voice or text ("school dress pehno", "casual", "desi kapre"). Pure code, unit tested in Node.
 */
export type OutfitId = 'casual' | 'elegant' | 'combat' | 'school' | 'traditional' | 'relaxed';

export interface Outfit {
  id: OutfitId;
  /** Name shown and spoken back to the user. */
  label: string;
  /** Words that pick this outfit (Roman Urdu, English and Hindi/Urdu script). */
  words: string[];
}

export const OUTFITS: Outfit[] = [
  { id: 'casual', label: 'Casual hoodie', words: ['casual', 'hoodie', 'hudi', 'hoody', 'everyday', 'normal', 'कैजुअल', 'ہوڈی', 'کیژول'] },
  { id: 'elegant', label: 'Elegant black dress', words: ['elegant', 'gown', 'black dress', 'royal', 'party', 'kala dress', 'kali dress'] },
  { id: 'combat', label: 'Combat suit', words: ['combat', 'tactical', 'fighter', 'action', 'army'] },
  { id: 'school', label: 'School uniform', words: ['school', 'uniform', 'student', 'college', 'स्कूल'] },
  { id: 'traditional', label: 'Traditional desi', words: ['traditional', 'desi', 'deshi', 'kurta', 'kurti', 'kurte', 'kurtay', 'shalwar', 'kameez', 'eastern', 'purple', 'देसी', 'कुर्ता', 'कुर्ती', 'دیسی', 'کرتا', 'کرتی', 'شلوار'] },
  { id: 'relaxed', label: 'Relaxed pajama', words: ['relaxed', 'pajama', 'pyjama', 'night dress', 'ghar wale', 'sleep'] },
];

/** Where the bundled model of an outfit lives in the app. */
export const outfitModelUrl = (id: OutfitId) => `/assets/characters/haris/${id}.glb`;

const CHANGE = /(dress|kapr[ae]|kapd[ae]|outfit|style|look|libas|wali|wala|पहन|ड्रेस|कपड़े|pehn|pahan|pehen|badl|change|wear|put on|lagao|kar ?lo|kro|karo|ban jao|ao|aao|لباس|کپڑے|ڈریس|پہن|بدل)/u;

/**
 * The outfit a message asks for, or null. A bare outfit word ("casual", "school uniform") is enough; inside a longer
 * sentence it must come with a change word ("school wala dress pehno"), so ordinary talk about school never changes
 * her clothes.
 */
export function parseOutfitCommand(input: string): OutfitId | null {
  // A voice transcript can hold several sentences: the last one or two decide.
  const parts = input.split(/[.!?।۔\n]+/u).map(p => p.trim()).filter(Boolean).slice(-2).reverse();
  for (const part of parts) { const hit = parseOne(part, input); if (hit) return hit; }
  return null;
}

function parseOne(input: string, whole: string): OutfitId | null {
  const text = input.toLowerCase().trim()
    .replace(/^(?:hey\s+)?(?:friday|haris(?: ai)?|myraa|myra)[,\s:]+/u, '')
    .replace(/[.!?।,]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 90) return null;
  const hit = OUTFITS.find(o => o.words.some(w => new RegExp(`(^|\\s)${w}(\\s|$)`, 'u').test(text)));
  if (!hit) return null;
  const bare = text.split(' ').length <= 2 && !whole.trim().endsWith('?');
  return bare || CHANGE.test(text) ? hit.id : null;
}

export const outfitById = (id: string | null | undefined): Outfit | undefined => OUTFITS.find(o => o.id === id);
