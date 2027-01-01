import { parseMobileAction, type MobileAction } from './actions';

/**
 * Instant commands: a short, clear, harmless request heard in the Live call ("torch on karo", "volume kam karo",
 * "YouTube kholo") is carried out by the phone as soon as its transcript is there, instead of waiting until Gemini
 * has decided to call the tool. Gemini still gets the turn and says the result; when it calls the same action it
 * receives what the phone already did, so nothing runs twice.
 *
 * Only whole sentences that can be undone at once are here. Messages, calls, deleting, locking and anything with a
 * second part always go through Gemini and the usual confirmation.
 */

/** Command words as Google writes them in Urdu or Hindi script, in the Roman spelling the parsers know. */
const ROMAN: Record<string, string> = {
  'ٹارچ': 'torch', 'لائٹ': 'light', 'آن': 'on', 'آف': 'off', 'بند': 'band', 'کرو': 'karo', 'کر': 'kar', 'کردو': 'kar do', 'دو': 'do', 'کریں': 'karo', 'جلاؤ': 'jalao', 'جلا': 'jala',
  'والیوم': 'volume', 'آواز': 'awaz', 'کم': 'kam', 'زیادہ': 'zyada', 'بڑھاؤ': 'barhao', 'بڑھا': 'barha', 'تیز': 'tez', 'کھولو': 'kholo', 'کھول': 'khol', 'اوپن': 'open',
  'یوٹیوب': 'youtube', 'واٹس': 'whats', 'واٹس ایپ': 'whatsapp', 'واٹساپ': 'whatsapp', 'ایپ': 'app', 'کیمرہ': 'camera', 'اگلا': 'agla', 'گانا': 'gaana', 'ہوم': 'home', 'بیک': 'back', 'جاؤ': 'jao', 'فرائیڈے': 'friday',
  'ہاں': 'haan', 'جی': 'ji', 'بھیجو': 'bhejo', 'بھیج': 'bhej', 'بھیجدو': 'bhej do', 'ٹھیک': 'theek', 'ہے': 'hai', 'بالکل': 'bilkul', 'ضرور': 'zaroor', 'اوکے': 'ok', 'نہیں': 'nahi', 'مت': 'mat', 'رکو': 'ruko', 'کینسل': 'cancel',
  'टॉर्च': 'torch', 'टोर्च': 'torch', 'लाइट': 'light', 'ऑन': 'on', 'ऑफ': 'off', 'बंद': 'band', 'करो': 'karo', 'कर': 'kar', 'दो': 'do', 'जलाओ': 'jalao', 'जला': 'jala', 'वॉल्यूम': 'volume', 'आवाज': 'awaz', 'आवाज़': 'awaz',
  'कम': 'kam', 'ज्यादा': 'zyada', 'ज़्यादा': 'zyada', 'बढ़ाओ': 'barhao', 'बढ़ा': 'barha', 'तेज': 'tez', 'तेज़': 'tez', 'खोलो': 'kholo', 'खोल': 'khol', 'ओपन': 'open', 'यूट्यूब': 'youtube', 'व्हाट्सएप': 'whatsapp', 'कैमरा': 'camera',
  'अगला': 'agla', 'गाना': 'gaana', 'होम': 'home', 'बैक': 'back', 'जाओ': 'jao', 'फ्राइडे': 'friday', 'हां': 'haan', 'हाँ': 'haan', 'जी': 'ji', 'भेजो': 'bhejo', 'भेज': 'bhej', 'ठीक': 'theek', 'है': 'hai', 'बिल्कुल': 'bilkul',
  'مشن': 'mission', 'شروع': 'shuru', 'اسٹارٹ': 'start', 'سٹارٹ': 'start', 'چلاؤ': 'chalao', 'ایک': 'ek', 'मिशन': 'mission', 'शुरू': 'shuru', 'शुरु': 'shuru', 'स्टार्ट': 'start', 'चलाओ': 'chalao', 'एक': 'ek',
  'ओके': 'ok', 'नहीं': 'nahi', 'मत': 'mat', 'रुको': 'ruko', 'कैंसल': 'cancel',
};
const KNOWN = new Map(Object.entries(ROMAN).map(([k, v]) => [k.normalize('NFC'), v]));
/** The same sentence with known Urdu and Hindi command words in Roman letters; other words are left as they are. */
export function romanise(text: string): string {
  return text.normalize('NFC').replace(/[۔،؟।]/g, ' ').replace(/واٹس ایپ/g, 'whatsapp').split(/\s+/).filter(Boolean).map(w => KNOWN.get(w) ?? w).join(' ');
}

const DO = '(?:\\s+(?:karo|kar do|kardo|kar dein|do))?';
const is = (pattern: string, text: string) => new RegExp(`^(?:${pattern})$`, 'i').test(text);
/** The harmless action this whole sentence asks for, or null. */
export function instantCommand(spoken: string): MobileAction | null {
  if (!spoken || spoken.length > 80) return null;
  const text = romanise(spoken).replace(/^(?:hey\s+)?friday[,\s]+/i, '').replace(/[.!?,]+$/g, '').trim();
  if (!text || text.split(' ').length > 6) return null;
  if (is(`(?:torch|flash ?light|light)\\s+(?:jala(?:o| do)|on${DO}|chalu${DO})`, text)) return { action: 'torch', on: true };
  if (is(`(?:torch|flash ?light|light)\\s+(?:bujha(?:o| do)|off${DO}|band${DO})`, text)) return { action: 'torch', on: false };
  if (is(`(?:volume|awaz|awaaz|aawaz)\\s+(?:thor[ai]\\s+)?(?:kam|down|dheemi|ahista)${DO}`, text)) return { action: 'volume', direction: 'down' };
  if (is(`(?:volume|awaz|awaaz|aawaz)\\s+(?:thor[ai]\\s+)?(?:(?:zyada|ziada|up|tez|oonchi)${DO}|bar?rha(?:o| do)|badha(?:o| do))`, text)) return { action: 'volume', direction: 'up' };
  const action = parseMobileAction(text);
  if (!action) return null;
  switch (action.action) {
    case 'torch': case 'volume': return action;
    // "ruko" and "stop" may be meant for FRIDAY's own voice.
    case 'media': return action.command === 'next' || action.command === 'previous' ? action : null;
    case 'phone_control': return action.control === 'home' || action.control === 'back' ? action : null;
    case 'open_app': return action.app.split(/\s+/).length <= 3 && !/\b(?:and|aur|phir|then)\b/i.test(action.app) ? action : null;
    default: return null;
  }
}

/** Gemini's own call for the same request comes within a few seconds. */
const SAME_REQUEST_MS = 8000;
const plain = (v: unknown) => String(v ?? '').toLowerCase().replace(/\s+/g, '');
/** Keeps the phone and Gemini from both running one spoken command. */
export class InstantCommands {
  private open = true;
  private last: { action: MobileAction; run: Promise<any>; at: number } | null = null;
  /** The user started a new sentence. */
  userStarted() { this.open = true; this.last = null; }
  /** Gemini already acted on this sentence. */
  modelActed() { this.open = false; }
  /** The command to run now, at most once per sentence. */
  take(text: string, _now = Date.now()): MobileAction | null {
    if (!this.open) return null;
    const action = instantCommand(text);
    if (action) this.open = false;
    return action;
  }
  ran(action: MobileAction, run: Promise<any>, now = Date.now()) { this.last = { action, run, at: now }; }
  /** The phone's result when Gemini asks for what the phone just did, once; otherwise null. */
  already(args: any, now = Date.now()): Promise<any> | null {
    const l = this.last;
    if (!l || now - l.at > SAME_REQUEST_MS || !args || args.action !== l.action.action) return null;
    for (const [key, value] of Object.entries(l.action)) if (plain(args[key]) !== plain(value)) return null;
    this.last = null;
    return l.run;
  }
}
