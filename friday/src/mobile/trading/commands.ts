import type { MobileAction } from '../actions';
import { parseTimeframe, resolveMarket } from './market';

const FRAME = /\b(?:(?:5|15|60)\s*(?:m|min|minutes?)|[14]\s*(?:h|hr|hours?|ghant[aey])|h[14]|m15|m5|d1|1d|daily)\b/i;
const FILLER = /\b(?:friday|please|zara|mujhe|mujhay|aaj|abhi|is ?waqt|ka|ki|ke|ko|kay|mein|me|main|par|pe|the|of|for|on|full|poora|pura|market|chart|trade|trading|karo|kar do|karein|do|dikhao|batao|kholo|open|show|time ?frame)\b/gi;

/** Typed trading requests in English and Roman Urdu. Anything unclear returns null and goes to the chat as before. */
export function parseTrade(plain: string): MobileAction | null {
  const t = plain.trim().replace(/[.!?؟]+$/, '').trim();
  if (t.length > 90) return null;
  let m = /^(?:mera |my )?(?:trading )?capital (?:is )?\$?\s*([\d,]+(?:\.\d+)?)\s*(?:dollars?|usd|\$)?(?: hai| set karo)?$/i.exec(t);
  if (m) return { action: 'trade', trade_command: 'risk', capital: Number(m[1].replace(/,/g, '')) };
  m = /^(?:trading |trade |har trade (?:par|pe) )?risk (?:is )?(\d+(?:\.\d+)?)\s*(?:%|percent|fisad)(?: (?:hai|rakho|karo|set karo))?$/i.exec(t);
  if (m) return { action: 'trade', trade_command: 'risk', risk_percent: Number(m[1]) };
  if (/^(?:chart (?:se |ki )?lines? (?:hatao|hata do|saaf karo)|chart saaf karo|(?:remove|clear|hide) (?:the )?(?:chart )?lines)$/i.test(t)) return { action: 'trade', trade_command: 'hide' };

  const command = /\bback ?test/i.test(t) ? 'backtest' as const
    : /\bdraw\b|\blines? (?:lagao|laga do|banao)\b/i.test(t) && /\bchart\b/i.test(t) ? 'draw' as const
    : /\bchart\b/i.test(t) ? 'chart' as const
    : /\banalysis\b|\banaly[sz]e\b|\bsupport\b.*\bresistance\b|\btrade (?:loon|lun|lena|leni|lein|suggest|setup|batao)\b|\bmarket (?:kaisi|kesi|kaise)\b/i.test(t) ? 'analyze' as const : null;
  if (!command) return null;
  const f = FRAME.exec(t), timeframe = f ? parseTimeframe(f[0]) ?? undefined : undefined;
  const rest = t.replace(FRAME, ' ').replace(/\bback ?test(?:ing)?\b|\banalysis\b|\banaly[sz]e\b|\bdraw\b|\blines?\b|\blagao\b|\blaga\b|\bbanao\b|\bsupport\b|\bresistance\b|\baur\b|\band\b|\bor\b|\blevels?\b|\b(?:loon|lun|lena|leni|lein|suggest|setup|ya|nahi|nai)\b|\b(?:kaisi|kesi|kaise|chal|rahi|raha|hai|h|kya)\b/gi, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  const base = { action: 'trade' as const, ...(command === 'analyze' ? {} : { trade_command: command }), ...(timeframe ? { timeframe } : {}) };
  if (!rest) return base;
  // "Company ka analysis" and other things that are not a market stay with the chat. A bare ticker must be typed in capitals.
  const found = resolveMarket(rest, true).market;
  if (!found || (found.kind === 'stock' && rest !== rest.toUpperCase() && !/^(?:apple|tesla|nvidia|microsoft|amazon|google|nasdaq|s&p|sp500)$/i.test(rest))) return null;
  return { ...base, symbol: rest };
}
