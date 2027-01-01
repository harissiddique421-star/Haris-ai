/** Markup and pure display rules of the holographic home screen. Everything shown comes from the phone; unknown values show a dash. */
const svg = (body: string, cls = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${body}</svg>`;
/** Gear outline from Lucide (ISC licence). */
const GEAR = svg('<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>');
export const hudIcon = {
  cpu: svg('<rect x="6" y="6" width="12" height="12" rx="1.5"/><rect x="9.5" y="9.5" width="5" height="5" class="fill"/><path d="M9 2.5V6M12 2.5V6M15 2.5V6M9 18v3.5M12 18v3.5M15 18v3.5M2.5 9H6M2.5 12H6M2.5 15H6M18 9h3.5M18 12h3.5M18 15h3.5"/>'),
  ram: svg('<rect x="2" y="7" width="20" height="10" rx="1.5"/><path d="M6 10v4M9.5 10v4M13 10v4M5 17v2M9 17v2M15 17v2M19 17v2"/><rect x="16" y="10" width="3" height="4" class="fill"/>'),
  battery: svg('<rect x="6.5" y="4" width="11" height="18" rx="1.5"/><path d="M10 2h4"/><path d="M12.8 8l-3 5.500h4.400l-3 5"/>'),
  temp: svg('<path d="M14 14V5a2 2 0 0 0-4 0v9a4.5 4.5 0 1 0 4 0z"/><circle cx="12" cy="18" r="1.8" class="fill"/><path d="M12 9v8"/>'),
  camera: svg('<path d="M3 7.500h4.500L9 5h6l1.5 2.500H21V19H3z"/><circle cx="12" cy="13" r="3.6"/>'),
  share: svg('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8.5 20h7M12 16v4M12 13V8M9.5 10L12 7.5 14.5 10"/>'),
  trading: svg('<path d="M4 20v-5h3v5zM10 20v-8h3v8zM16 20V9h3v11z" class="fill"/><path d="M3 11.500l6-4 4 2 7-6M16 3h4.500v4.5"/>'),
  vision: svg('<path d="M2 12s3.8-6.5 10-6.500S22 12 22 12s-3.8 6.5-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="1" class="fill"/>'),
  robot: svg('<rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 8V4.500M2.5 12v4M21.5 12v4M9.5 16h5"/><circle cx="9.2" cy="12.3" r="1.1" class="fill"/><circle cx="14.8" cy="12.3" r="1.1" class="fill"/>'),
  book: svg('<path d="M12 6.500C10 5 6.5 4.5 3 5v13.500c3.5-.5 7 0 9 1.5 2-1.5 5.5-2 9-1.500V5c-3.5-.5-7 0-9 1.500zM12 6.500V20"/>'),
  phone: svg('<rect x="6.5" y="2.5" width="11" height="19" rx="2"/><path d="M10.5 18.500h3M9.5 10l2 2 3.5-4"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5.500l3.5 2"/>'),
  cube: svg('<path d="M12 2.500l8.5 4.800v9.400L12 21.500l-8.5-4.800V7.300zM3.5 7.300L12 12l8.5-4.700M12 12v9.5"/>'),
  bolt: svg('<path d="M13 2.500L5 13.500h6l-1 8 8-11h-6z"/>'),
  gear: GEAR,
  message: svg('<path d="M4 5h16v11H9l-5 4z"/>'), music: svg('<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>'),
};
const EMBLEM = '<svg viewBox="0 0 120 120" class="emblem" aria-hidden="true"><circle cx="60" cy="60" r="56" stroke-width="1.5" opacity=".6"/><circle cx="60" cy="60" r="50" stroke-width="4" stroke-dasharray="120 14 60 14"/><circle cx="60" cy="60" r="42" stroke-width="1.5"/><path d="M28 38h64L60 92z" stroke-width="7" stroke="#dff5ff"/><path d="M46 49h28L60 73z" stroke-width="4"/></svg>';
const CREST = '<svg viewBox="0 0 100 100" class="crest" aria-hidden="true"><path d="M32 6h36l26 26v36L68 94H32L6 68V32z" stroke-width="3"/><path d="M36 16h28l20 20v28L64 84H36L16 64V36z" stroke-width="1.5" opacity=".7"/><path d="M36 28v44M64 28v44M36 50h28" stroke-width="8" stroke-linecap="square"/></svg>';
/** FRIDAY's own mark for the AI mode card. */
const MODE_MARK = '<svg viewBox="0 0 100 100" class="mode-mark" aria-hidden="true"><path d="M50 6l38 22v44L50 94 12 72V28z" stroke-width="4" stroke-dasharray="70 10"/><path d="M27 46l23-17 23 17M27 63l23-17 23 17M38 73l12-9 12 9" stroke-width="7" stroke-linejoin="miter"/></svg>';

const stat = (id: string, label: string, icon: string) => `<div class="stat" id="stat-${id}">${icon}<span>${label}</span><b>—</b><i><u></u></i></div>`;
const tool = (id: string, label: string, icon: string) => `<button data-quick="${id}">${icon}<span>${label}</span><em>→</em></button>`;

const quick = (id: string, label: string, icon: string, extra = '') => `<button data-quick="${id}" class="hud q-${id}"${extra}>${icon}<span>${label}</span></button>`;

export function topbarHtml(gear: string) {
  return `<header class="topbar"><div class="brand hud">${CREST}<div>HARIS AI<small>Advanced AI Assistant</small></div></div>${EMBLEM}
    <div class="online hud"><i class="dot"></i><div>FRIDAY<small id="status-line">Online</small></div><span id="connection-pill" hidden>Ready</span></div>
    <button id="settings" class="hud gear" aria-label="Open settings">${gear}</button></header>`;
}
export function homeHtml(stageUrl: string) {
  const wave = Array.from({ length: 41 }, (_, n) => { const d = Math.abs(Math.abs(n - 20) - 11); return `<i style="--h:${(Math.max(0.08, 1 - d / 5) * (0.55 + ((n * 7) % 10) / 22)).toFixed(2)};--d:${((n * 7) % 11) / 10}s"></i>`; }).join('');
  return `<section id="home-view" class="view active" aria-label="Home"><canvas id="neuron-canvas" aria-hidden="true"></canvas>
    <section class="portrait stage" id="stage" aria-label="FRIDAY">
      <img class="stage-bg" src="${stageUrl}" alt="">
      <button id="orb-tap" class="orb-tap" aria-label="Show Haris AI"><canvas id="orb-canvas"></canvas></button>
      <div id="avatar"></div><div class="avatar-status" id="avatar-status" role="status"></div>
      <div class="gestures" hidden><button id="wave">Wave</button><button id="sit">Sit</button><button id="stand">Stand</button><button id="happy">Smile</button><button id="view">Portrait</button><button id="show-orb">Orb</button></div>
      <button id="driving-pill" class="pill driving" hidden aria-label="Driving mode is on. Tap to turn it off.">Driving</button>
      <button class="hud listen-panel" id="listen-panel" aria-label="Talk to FRIDAY"><span id="presence">Here with you</span><div class="panel-wave" aria-hidden="true">${wave}</div><small id="wake-hint"></small></button>
      <video id="camera-preview" class="camera-preview" playsinline muted hidden title="Tap to switch camera"></video>
    </section>
  </section>`;
}
/** Everything that is not needed at first sight. It opens with More Tools, so the home screen stays calm. */
export function extrasHtml(i: Record<string, string>) {
  return `<div id="home-extras" class="extras"><section class="quick" aria-label="More actions"><div class="quick-grid">
      ${quick('whatsapp', 'WhatsApp', i.whatsapp)}${quick('youtube', 'YouTube', i.youtube)}${quick('calls', 'Calls', i.calls)}${quick('camera', 'Camera', hudIcon.camera)}
      ${quick('torch', 'Torch', i.torch, ' aria-pressed="false"')}${quick('share', 'Screen Share', hudIcon.share)}${quick('volume', 'Volume', i.volume)}${quick('trading', 'Trading', hudIcon.trading)}
    </div></section>
    <div class="cards">
      <button class="hud side left p-system" id="system-card" aria-label="Phone status"><h2>J.A.R.V.I.S. SYSTEM</h2>${stat('cpu', 'CPU', hudIcon.cpu)}${stat('ram', 'RAM', hudIcon.ram)}${stat('battery', 'BATTERY', hudIcon.battery)}${stat('temp', 'TEMP', hudIcon.temp)}</button>
      <button class="hud side right p-weather" id="weather-card" aria-label="Weather. Tap to change the city"><h2>WEATHER</h2><div id="weather-icon"></div><b id="weather-temp">—</b><span id="weather-city"></span><small id="weather-text">Loading…</small></button>
      <button class="hud side left p-log" id="log-card" aria-label="Status. Opens the Command Center"><h2>ACTIVITY LOG</h2><ul id="log-list"></ul></button>
      <button class="hud side right p-mode" id="mode-card" aria-label="AI mode. Opens the autonomy setting"><h2>AI MODE</h2><small id="mode-name"></small>${MODE_MARK}<span id="mode-level"></span></button>
    </div>
    <div class="lower">
      <section class="hud recent"><h2>${hudIcon.clock}<span>RECENT ACTIVITY</span><button id="recent-all">View All →</button></h2><ul id="recent-list"></ul></section>
      <section class="hud ai-tools"><h2>${hudIcon.cube}<span>AI TOOLS</span></h2>${tool('vision', 'AI Vision', hudIcon.vision)}${tool('automation', 'Automation', hudIcon.robot)}${tool('research', 'Research', hudIcon.book)}${tool('control', 'Phone Control', hudIcon.phone)}</section>
    </div>
  </div>`;
}
export function navHtml(i: Record<string, string>) {
  return `<nav class="bottom-nav" aria-label="Main"><button id="nav-chat" class="nav-item hud">${i.chat}<span>Chat</span></button><button id="voice" class="ai-button" aria-label="Talk to FRIDAY" aria-pressed="false">${i.mic}<span class="sr">AI</span></button><button id="nav-more" class="nav-item hud">${i.more}<span>More Tools</span></button>
    <div class="nav-foot"><p><b>FRIDAY</b>Your Personal AI Companion</p><p><em id="hello-name">Always Here For You</em></p></div></nav>`;
}

/** Tools without their own button on the home screen: each runs a phone action FRIDAY already has. */
export const TOOLS: { label: string; note: string; args: Record<string, unknown> }[] = [
  { label: 'Page scan', note: 'Camera se PDF banaye', args: { action: 'scan_document' } },
  { label: 'PDF / bill parho', note: 'File ka khulasa', args: { action: 'analyze_document' } },
  { label: 'Photos compare', note: '2 se 4 tasveeren', args: { action: 'compare_images' } },
  { label: 'Video samjho', note: 'Khulasa aur waqt', args: { action: 'analyze_video' } },
  { label: 'Gesture mode', note: 'Haath se control', args: { action: 'gesture_mode' } },
  { label: 'Namaz ke auqat', note: 'Aaj ke times', args: { action: 'prayer_times' } },
];
/** Example commands; tapping one puts it in the message box so it can be edited before sending. */
export const COMMANDS: { title: string; items: string[] }[] = [
  { title: 'CALLS AUR MESSAGES', items: ['Ali ko call karo', 'WhatsApp message to Ali: main 5 baje aaunga', 'Ali ko voice message bhejo: main raaste mein hoon', 'Ali ki voice suno', 'Read my notifications'] },
  { title: 'PHONE', items: ['Torch on karo', 'Alarm 7:00 am', 'Battery kitni hai?'] },
  { title: 'MUSIC AUR VIDEO', items: ['Play Atif Aslam', 'YouTube par cricket highlights chalao'] },
  { title: 'YAAD DASHT', items: ['Task: bijli ka bill bharna hai', 'Remind me in 30 minutes to namaz'] },
  { title: 'TRADING', items: ['BTC ka analysis', 'Gold mein trade loon ya nahi?', 'Gold backtest 4h', 'BTC chart', 'Chart par draw karo', 'Trading capital 500 dollar'] },
  { title: 'RESEARCH', items: ['Aaj ki bari khabrein batao', 'Karachi ka mausam kaisa hai?'] },
];

/** Open-Meteo's weather codes (WMO) in words, with the picture to show. */
export function weatherLook(code: number): { text: string; kind: 'clear' | 'partly' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm' } {
  if (code === 0) return { text: 'Clear', kind: 'clear' };
  if (code <= 2) return { text: 'Partly Cloudy', kind: 'partly' };
  if (code === 3) return { text: 'Cloudy', kind: 'cloud' };
  if (code === 45 || code === 48) return { text: 'Fog', kind: 'fog' };
  if (code >= 95) return { text: 'Thunderstorm', kind: 'storm' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { text: 'Snow', kind: 'snow' };
  if (code >= 51 && code <= 57) return { text: 'Drizzle', kind: 'rain' };
  return { text: 'Rain', kind: 'rain' };
}
export function weatherSvg(kind: ReturnType<typeof weatherLook>['kind'], day: boolean) {
  const sky = day ? '<circle cx="38" cy="34" r="17" fill="url(#w-sun)"/>' : '<path d="M46 12a22 22 0 1 0 12 32A20 20 0 0 1 46 12z" fill="url(#w-sun)"/>';
  const cloud = '<path d="M34 74a14 14 0 0 1 1-28 20 20 0 0 1 37-3 16 16 0 0 1 2 31z" fill="url(#w-cloud)"/>';
  const under = kind === 'rain' ? '<path d="M40 80l-4 10M54 80l-4 10M68 80l-4 10" stroke="#4cc4ff" stroke-width="4"/>' : kind === 'storm' ? '<path d="M56 74L46 88h9l-4 11 14-16h-9l5-9z" fill="#ffd54a"/>' : kind === 'snow' ? '<g fill="#e8f7ff"><circle cx="40" cy="86" r="3.5"/><circle cx="54" cy="90" r="3.5"/><circle cx="68" cy="86" r="3.5"/></g>' : kind === 'fog' ? '<path d="M28 84h50M36 93h36" stroke="#a9cdf0" stroke-width="4"/>' : '';
  return `<svg viewBox="8 6 84 ${under ? 94 : 72}" class="weather-svg" aria-hidden="true"><defs><linearGradient id="w-sun" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffe27a"/><stop offset="1" stop-color="#ff9d2e"/></linearGradient><linearGradient id="w-cloud" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f1f8ff"/><stop offset="1" stop-color="#4f95ea"/></linearGradient></defs>${kind === 'clear' || kind === 'partly' ? sky : ''}${kind === 'clear' ? '' : cloud}${under}</svg>`;
}
/** The city in the phone's time zone ("Asia/Karachi"), the starting point for the weather until the user picks one. */
export function zoneCity(zone: string) { return (zone.includes('/') ? zone.split('/').pop()! : 'Karachi').replace(/_/g, ' '); }

/** "3 min ago" for an activity entry; the phone keeps only its day ("24 Dec") and time ("16:05"). */
export function ago(entry: { day?: string; time?: string }, now = new Date()): string {
  const [h, m] = String(entry.time || '').split(':').map(Number); if (!Number.isFinite(h) || !Number.isFinite(m)) return '';
  const today = `${now.getDate()} ${now.toLocaleString('en', { month: 'short' })}`;
  if (entry.day && entry.day !== today) return entry.day;
  const minutes = now.getHours() * 60 + now.getMinutes() - h * 60 - m;
  return minutes < 0 ? entry.time! : minutes < 1 ? 'now' : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
}
/** What an activity entry says: done, or honestly that it was not. */
export function activityText(name: string, action: string, status: string) {
  const said: Record<string, string> = { sent: `${name} sent`, calling: 'Outgoing call', dialer_opened: 'Dialer opened', opened: `${name} opened`, draft_opened: `${name} draft`, needs_confirmation: `${name}: waiting for yes`, started: `${name} started`, playing: `${name} playing`, set: `${name} set`, done: name, saved: `${name} saved` };
  return action === 'call' && status === 'done' ? 'Outgoing call' : said[status] || `${name}: ${status ? status.replace(/_/g, ' ') : 'no result'}`;
}
const LEVELS: Record<string, [string, string]> = { maximum: ['Maximum', 'JARVIS Level'], balanced: ['Balanced', 'Smart Level'], assisted: ['Assisted', 'Safe Level'] };
export function modeLook(autonomy: any): [string, string] { return autonomy?.paused ? ['Paused', 'On hold'] : LEVELS[autonomy?.level] || LEVELS.balanced; }
