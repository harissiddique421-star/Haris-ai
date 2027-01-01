/** What the owner's words mean on the golden home: a dashboard, something for the phone, or work that opens its own tab. */
import { fileToPhone } from '../../link/fileWords';
import { arsenalWords } from '../../arsenal/words';
import { missionGoal, skillGoal } from '../../mission/words';

export type PhoneKind = 'ring' | 'call' | 'open_app' | 'play_youtube' | 'torch';
export type NewTab =
  | { kind: 'web'; title: string; url: string }
  | { kind: 'timer'; title: string; minutes: number; utility?: string }
  | { kind: 'chart'; title: string; market: string }
  /** Answered by FRIDAY; when it turns out to be PC work she starts a task and the tab follows it. */
  | { kind: 'chat'; title: string; text: string }
  | { kind: 'paper'; title: string; text: string };
export type Order =
  | { do: 'show'; view: number } | { do: 'sleep' }
  | { do: 'phone'; kind: PhoneKind; text: string; on: boolean }
  | { do: 'file'; text: string }
  /** Several agents build one result; an empty text means the goal is still to be asked. */
  | { do: 'mission'; text: string }
  /** Echo's page, and what Friday should learn when that was said. */
  | { do: 'echo'; text: string }
  /** Cyber Arsenal, and what to scan when that was said. */
  | { do: 'arsenal'; scan?: string; profile?: string }
  | { do: 'save'; kind: 'note' | 'plan'; text: string; time: string }
  | { do: 'tab'; tab: NewTab };

export const VIEWS = ['Plan', 'Phone', 'Memory', 'Goals', 'PC', 'Trading'] as const;
const SITES: Record<string, [string, string]> = {
  youtube: ['YouTube', 'https://www.youtube.com/'], google: ['Google', 'https://www.google.com/'], gmail: ['Gmail', 'https://mail.google.com/'],
  facebook: ['Facebook', 'https://www.facebook.com/'], instagram: ['Instagram', 'https://www.instagram.com/'], whatsapp: ['WhatsApp', 'https://web.whatsapp.com/'],
  tiktok: ['TikTok', 'https://www.tiktok.com/'], twitter: ['X', 'https://x.com/'], linkedin: ['LinkedIn', 'https://www.linkedin.com/'], github: ['GitHub', 'https://github.com/'],
  chatgpt: ['ChatGPT', 'https://chatgpt.com/'], wikipedia: ['Wikipedia', 'https://www.wikipedia.org/'], maps: ['Maps', 'https://www.google.com/maps'], 'google maps': ['Maps', 'https://www.google.com/maps'],
  tradingview: ['TradingView', 'https://www.tradingview.com/'], daraz: ['Daraz', 'https://www.daraz.pk/'], netflix: ['Netflix', 'https://www.netflix.com/'], spotify: ['Spotify', 'https://open.spotify.com/'],
};
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const short = (s: string) => cap(s.length > 42 ? `${s.slice(0, 40).trimEnd()}…` : s);
const google = (q: string): NewTab => ({ kind: 'web', title: short(q), url: `https://www.google.com/search?q=${encodeURIComponent(q)}` });
export const youtube = (q: string): NewTab => q ? { kind: 'web', title: short(q), url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` } : { kind: 'web', title: 'YouTube', url: SITES.youtube[1] };

/** A site name or an address, as a tab. Null when it is neither; then it may be a program on the PC. */
export function siteTab(raw: string): NewTab | null {
  const name = raw.trim().toLowerCase().replace(/^(?:the|my)\s+/, '').replace(/\s+(?:website|site|web)$/, ''), known = SITES[name];
  if (known) return { kind: 'web', title: known[0], url: known[1] };
  if (/^https?:\/\/\S+$/i.test(raw.trim())) try { const u = new URL(raw.trim()); return { kind: 'web', title: u.host.replace(/^www\./, ''), url: u.href }; } catch { return null; }
  const address = raw.trim().match(/^((?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?(?:[/?#]\S*)?$/i);
  return address ? { kind: 'web', title: address[1].replace(/^www\./i, ''), url: `https://${raw.trim()}` } : null;
}

export function readOrder(raw: string): Order | null {
  const text = raw.replace(/\s+/g, ' ').trim().replace(/[.!?؟۔]+$/, ''), q = text.toLowerCase(), chat = (): Order => ({ do: 'tab', tab: { kind: 'chat', title: short(text), text: raw.trim() } });
  if (!text) return null;
  let m: RegExpMatchArray | null;
  if (/^(?:(?:go to )?sleep|so ja(?:o|ao)?)$/.test(q)) return { do: 'sleep' };
  if (/^(?:show )?(?:all |my )*(?:dashboards?|home)$|^go home$/.test(q)) return { do: 'show', view: -1 };
  if (/^(?:show |open )?(?:my |the )?(?:(?:today'?s )?plan|tasks|today)$|what(?:'s| is) (?:left|my plan)(?: for)? today|^what is left$/.test(q)) return { do: 'show', view: 0 };
  if (/^(?:show |open )?(?:my )?(?:goals?|this week|habits)$/.test(q)) return { do: 'show', view: 3 };
  if (/^(?:show |open )?(?:my )?(?:notes|memory)$/.test(q)) return { do: 'show', view: 2 };
  if (/^(?:show )?my phone$/.test(q)) return { do: 'show', view: 1 };
  if (/^(?:where(?:'s| is)|find|ring) my phone$|^(?:mera )?phone (?:kahan|kidhar) hai$|^(?:mera )?phone (?:dhoondo|bajao)$/.test(q)) return { do: 'phone', kind: 'ring', text: '', on: true };
  if (/^(?:show |open )?(?:me )?(?:my |the )?(?:echo|skills|friday'?s skills)(?: kholo| dikhao)?$/.test(q)) return { do: 'echo', text: '' };
  const sec = arsenalWords(raw); if (sec) return 'open' in sec ? { do: 'arsenal' } : { do: 'arsenal', scan: sec.scan, profile: sec.profile };
  const want = skillGoal(raw); if (want !== null) return { do: 'echo', text: want.length < 4 ? '' : want };
  const goal = missionGoal(raw); if (goal !== null) return { do: 'mission', text: goal };
  const file = fileToPhone(text); if (file !== null) return { do: 'file', text: file };
  if ((m = q.match(/^(?:turn |switch )?(?:the |my )?(?:phone(?:'s)? )?(?:torch|flashlight)(?: (on|off|chalao|jalao|band)(?: karo)?)?$|^(?:turn|switch) (on|off) (?:the |my )?(?:phone(?:'s)? )?(?:torch|flashlight)$/))) return { do: 'phone', kind: 'torch', text: '', on: !/off|band/.test(m[1] || m[2] || 'on') };
  if ((m = text.match(/^(?:please )?call (?!me\b)(.{2,60})$/i)) || (m = text.match(/^(.{2,60}?) ko (?:call|phone) (?:karo|milao|lagao)$/i))) return { do: 'phone', kind: 'call', text: m[1].trim(), on: true };
  if ((m = text.match(/^open (.{2,40}) on (?:my |the )?phone$/i))) return { do: 'phone', kind: 'open_app', text: m[1], on: true };
  if ((m = text.match(/^play (.{2,120}) on (?:my |the )?phone$/i))) return { do: 'phone', kind: 'play_youtube', text: m[1], on: true };
  if ((m = text.match(/^(?:please )?(?:remember|note)(?: that|:| down)? (.+)$/i)) || (m = text.match(/^yaad rakh(?:o|na)(?: (?:ke|k))? (.+)$/i))) return { do: 'save', kind: 'note', text: m[1], time: '' };
  if ((m = text.match(/^add (.+?)(?: at (\d{1,2})(?::(\d{2}))? ?(am|pm)?)? to (?:my |the |today'?s )*(?:plan|tasks?|today|list)(?: at (\d{1,2})(?::(\d{2}))? ?(am|pm)?)?$/i))) return { do: 'save', kind: 'plan', text: m[1], time: clock(m[2] || m[5], m[3] || m[6], m[4] || m[7]) };
  if (/\btimer\b/.test(q) && (m = q.match(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|ghant[ae]|seconds?|secs?|min(?:ute)?s?)?/))) {
    const minutes = Number(m[1]) * (/^(?:h|ghant)/.test(m[2] || '') ? 60 : /^sec/.test(m[2] || '') ? 1 / 60 : 1);
    if (minutes > 0 && minutes <= 1440) return { do: 'tab', tab: { kind: 'timer', title: 'Timer', minutes } };
  }
  if ((m = q.match(/^(?:show |open |check )?(?:me )?(?:the )?([a-z&/ ]{2,20}?)(?: ka| price)? chart(?: dikhao| kholo)?$/)) || (m = q.match(/^(bitcoin|btc|gold|sona|ethereum|eth|eur\/?usd|solana|sol)(?: price| trade| ka rate)?$/))) return { do: 'tab', tab: { kind: 'chart', title: `${cap(m[1])} chart`, market: m[1] } };
  if ((m = text.match(/^(?:search |find |play )(?:for )?(.+?) (?:on|in) youtube$/i)) || (m = text.match(/^(?:search )?youtube (?:for |par |pe )(.+?)(?: (?:chalao|dikhao|search karo|lagao))?$/i)) || (m = text.match(/^play (.+)$/i))) return { do: 'tab', tab: youtube(m[1]) };
  if ((m = text.match(/^(?:google|search)(?: (?:the web|google|online))?(?: for)? (.+)$/i)) || (m = text.match(/^(.+) search karo$/i))) return { do: 'tab', tab: google(m[1]) };
  if (/^(?:what(?:'s| is) the |how is the |show (?:me )?the |aaj ka )?(?:weather|mausam)\b/.test(q)) return { do: 'tab', tab: google(text) };
  const site = (m = text.match(/^(?:open|go to|show)(?: me)? (.+)$/i)) || (m = text.match(/^(.+?) (?:kholo|khol do|open karo|open kro)$/i)) ? siteTab(m[1]) : siteTab(text);
  if (site) return { do: 'tab', tab: site };
  return chat();
}
function clock(h?: string, min?: string, half?: string): string {
  let n = Number(h); if (!h || n > 23) return '';
  if (half && /pm/i.test(half) && n < 12) n += 12; if (half && /am/i.test(half) && n === 12) n = 0;
  return `${String(n).padStart(2, '0')}:${min && Number(min) < 60 ? min : '00'}`;
}

/** What FRIDAY's voice asked to open (the openFridayTab tool). */
export function voiceTab(p: { kind?: unknown; title?: unknown; text?: unknown; id?: unknown }): NewTab | null {
  if (p.kind === 'timer' && p.id) return { kind: 'timer', title: 'Timer', minutes: 0, utility: String(p.id) };
  const text = String(p.text ?? '').trim(), title = String(p.title ?? '').trim(); if (!text && p.kind !== 'youtube') return null;
  switch (p.kind) {
    case 'website': return siteTab(text) ?? google(text);
    case 'youtube': return youtube(text);
    case 'search': return google(text);
    case 'chart': return { kind: 'chart', title: `${cap(text)} chart`, market: text };
    case 'writing': return { kind: 'paper', title: short(title || 'Writing'), text };
    default: return null;
  }
}
