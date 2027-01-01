/** "ya file mere mobile me send krdo", "send my CV to my phone": which file, "" for the one that is marked. Null when it is something else. */
const SEND = '(?:send|bhej|share|transfer|daal|dal)', TAIL = '(?:(?:na|o|do|dein|den|dena|de|kar|kr|karo|kro|krdo|kardo|kar?do|krna|please|plz)\\s*)*';
const PHONE = '(?:(?:mere|mera|meri|apne|my)\\s+)?(?:phone|mobile|cell)(?:\\s+(?:m|me|mein|main|par|pe|pr|p|ko))?';
const FORMS = [
  /^(?:please |friday,? )?(?:send|share|transfer|move|copy|put) (.+?) (?:to|on|onto|in) (?:my |the )?(?:phone|mobile|cell)(?: phone)?$/i,
  new RegExp(`^(?:friday,? )?(.+?)\\s+(?:ko\\s+)?${PHONE}\\s+${SEND}\\s*${TAIL}$`, 'i'), new RegExp(`^(?:friday,? )?${PHONE}\\s+(.+?)\\s+${SEND}\\s*${TAIL}$`, 'i'),
];
const FROM_PHONE = [/^(?:please )?(?:send|share|give) me (.*\b(?:file|files|pdf|photo|picture|video|document|cv|resume|song|screenshot)\b.*)$/i, new RegExp(`^(?:pc (?:se|sa) )?(.*\\b(?:file|pdf|photo|picture|video|document|cv|resume|song|screenshot)\\b.*?)\\s+(?:mujhe |mujha )?${SEND}\\s*${TAIL}$`, 'i')];
export function fileToPhone(raw: string, fromPhone = false): string | null {
  const text = raw.replace(/\s+/g, ' ').trim().replace(/[.!?؟۔]+$/, '');
  for (const f of fromPhone ? [...FORMS, ...FROM_PHONE] : FORMS) {
    const m = text.match(f); if (!m) continue;
    const what = m[1].replace(/\s+ko$/i, '').replace(/^["']|["']$/g, '').trim();
    if (/^(?:a |an )?(?:message|text|sms|notification|alarm|reminder|email)\b/i.test(what)) return null;
    return /^(?:this|that|these|it|ye|yeh|ya|yah|is|in|wo|woh|selected|marked)(?: (?:selected |marked )?(?:one|file|files|photo|photos|picture|document|video|folder|pdf))?$/i.test(what) ? '' : what.replace(/^(?:the|my|meri|mera|mere|apni|apna)\s+/i, '');
  }
  return null;
}
