# MYRAA Mobile V1

Standalone Android application: native Java handles encrypted provider credentials,
HTTPS requests, local conversation history, Android speech recognition, TTS and
lifecycle. Bundled HTML/TypeScript runs the same Three.js/PMX character engine as
desktop, without a PC server or remote viewer. Chat requires the user's own Gemini
key and an available text model. No credentials are bundled.

Android 8.0/API 26 or later, Android System WebView 100 or later, and OpenGL ES 3
are required. Target API 35. Missing/outdated WebView shows a native recovery
message. Mobile presets cap
rendering at 30 fps and disable shadow maps and vertex clothing; spring-bone hair
and accessory simulation remains active. Native TTS provides speech timing;
mouth motion is procedural, not phoneme-accurate.

## Build (Windows)

Install Node dependencies with `npm ci`. Install JDK 21 and Android SDK platform
35/build-tools 35.0.0. No Android Studio, Gradle, Kotlin, NDK or Blender is needed.
From the repository root:

```powershell
pwsh -NoProfile -File scripts/build-android.ps1 -SdkRoot 'C:\path\to\android-sdk' -JavaRoot 'C:\path\to\jdk-21'
```

The script invokes Vite, javac, D8, AAPT2, zipalign and apksigner, checking every
exit code. Output: `artifacts/android/MYRAA-Mobile-1.0.0-rc.1-private.apk`.
Local debug signing material stays in ignored `android/local-debug.keystore`.
This is a development signature, not a public release identity.

## Per-phone activation

Every phone needs its own activation key before FRIDAY opens. On first launch the
app shows only an activation screen with this phone's **Device ID** (Android's
per-app device ID, which stays the same after reinstalling). A key is the owner's
ECDSA P-256 signature over that Device ID: it works on that one phone only, and
only the owner's private key can make one. The APK contains just the public key.

One-time setup (owner, on a PC with Node):

```powershell
node scripts/friday-activation.mjs init
```

This saves the **private key** to `%USERPROFILE%\.friday-activation\owner-private.pem`
(back it up; never commit or share it) and writes the public key to
`android/activation-public-key.txt`. Commit that public file; the build scripts
refuse to build without it. Then rebuild the APK.

Make a key for a phone (the person sends you the Device ID from its screen):

```powershell
node scripts/friday-activation.mjs key A1B2-C3D4-E5F6-0718 --name "Ammi ka phone"
```

Send the printed key back; they paste it and tap Activate. Issued keys are
logged in `.friday-activation\issued-keys.txt`.

From a phone instead of a PC: add the contents of `owner-private.pem` as the
repository secret `FRIDAY_ACTIVATION_PRIVATE_KEY`, then run the **FRIDAY
activation key** workflow from GitHub Actions with the Device ID. The key appears
in the run summary (safe: it works only on that phone).

If the private key is lost, no new phones can be activated: run `init --force`,
commit the new public key, rebuild, and give every phone a new key. Instrumented
tests launch `MainActivity`, so activate the test phone first.

## Installation and privacy

```powershell
adb install -r artifacts/android/MYRAA-Mobile-1.0.0-rc.1-private.apk
adb shell am start -n com.myraa.mobile/.MainActivity
```

Open Settings in the app to enter a Gemini key and model available to your Google
project. The key is AES-GCM encrypted with Android Keystore. It is never returned
to JavaScript. Chat sends the message and up to 20 recent turns directly to Google.
The shared personality is bundled; this app does not sync Windows memories.

Voice input opens an installed Android speech recognition activity. Review its
transcript and tap Send. The speech service manages microphone consent and may
use its own network service. TTS uses an installed engine and selected language;
missing services or languages produce a clear error. The microphone and screen
capture run in the background only during a call or wake listener you turned on
(see below).

The WebView serves only bundled assets at a fixed HTTPS origin; file/content URL
access, external pages, cookies, iframes and WebView permission requests are
disabled. Android app settings opens only this app's settings, after a button tap.

## Visual intelligence, phase 5: motion gestures

"Gesture mode on karo": `gesture_mode` opens FRIDAY's gesture screen. While it is open, hand motions in
front of the FRONT camera control music and volume: right swipe next, left swipe previous, up/down volume,
a hand held over the lens for about a second pause, waving play. Media goes through the same control as the
`media` action (the playing app's session, else a media key); volume through Android's own volume panel.

Everything is worked out on the phone: each frame is shrunk to a 32 x 24 grey grid and compared with the one
before; nothing is saved, uploaded or sent to any AI. To avoid accidental commands a motion counts only after a
calm moment, when it is clear enough for the chosen sensitivity (Normal, Zyada, Kam on the screen), when the
whole picture is not moving (the phone itself moving), never within 1.5 s of the last gesture, and cover must
be held. The camera runs only while the screen is open with a "Gesture mode ON" banner; leaving the screen
closes it, and it turns off by itself after 10 minutes.

Hand shapes (phase 5b): the Linux/CI build adds MediaPipe's on-device gesture recogniser (Apache-2.0; the library,
its Java dependencies and the model are fetched by `scripts/fetch-mediapipe.sh` and checked against the hashes in
`android/models/mediapipe.sha256`). In gesture mode a small upright copy of a frame goes to it about eight times a
second, on the phone only. A shape counts when it is held for about 0.6 s and fires once until the hand is lowered
or changed: open palm pause, thumbs up play, V sign next, finger pointing up louder, thumbs down quieter; a fist or
no hand does nothing. Its Java code is in `android/app/src/mediapipe` and is built only when the library is present,
so the Windows build and phones where it cannot load keep motion gestures only.

## Visual intelligence, phase 4: video and visual memory

"Is video mein kya ho raha hai", "video ka summary do": `analyze_video` opens the video picker (Android's
photo picker on Android 13+, so only the chosen video is shared). The phone looks at about thirty moments of
the video at small size, keeps up to twelve where the picture really changes (local fingerprints, no upload),
and sends only those stills with their times to the vision engine (Gemini, then the second provider). The
result is a summary, a timeline with times, the text that appears, objects and activities. The sound is not
used, people are described rather than identified, and the video is never uploaded, copied or kept.
Follow-up questions use `document_question`; `save_vision_report` saves the timeline as a PDF.

`visual_memory` keeps what FRIDAY looked at (a document, objects, a place, a screen, a video, a comparison)
only when the user asks ("ye yaad rakho") and then says yes to the needs_approval question. Only a short text
description with the time, a category and the user's own note is kept, never the picture, screenshot or
video. The list is stored in FRIDAY's private files, encrypted with AES-GCM under its own Android Keystore key,
holds at most 300 entries, and is never uploaded. "Maine wo bill kab dekha tha" searches it; the user can list
the newest, delete one entry, or delete everything (deleting asks for the user's own words, like notes).

## Visual intelligence, phase 3: screen understanding and step-by-step guide

"Ye screen samjhao", "is page par kya likha hai", "Wi-Fi password kaise badlun, guide karo":
`screen_vision` looks at the app in front through FRIDAY's phone control (accessibility) switch, and,
while the user is sharing the screen in a Live call, also at the shared picture (the same MediaProjection
consent as before; nothing new is captured).

- **explain**: what the screen is, the important buttons, switches and boxes, and the answer to a question.
- **guide** (the user's goal): the remaining steps from this screen and the one button to press next,
  framed in yellow over the app for a few seconds (needs "Display over other apps"; the frame cannot be
  touched and presses nothing). The button must really be on the screen: a made-up label is never used.
- **check**: after a step, whether it worked, whether the user went the wrong way, error or permission
  dialogs, and what is next. **stop** ends the guide.

FRIDAY presses a button only when the user asks, through the existing `tap` action with its usual
confirmation for risky buttons. FRIDAY's own screen is never read this way, and screen text is treated
as content, never as instructions.

## Visual intelligence, phase 2: camera objects and scene

"Camera se dekho", "objects pehchano", "mere aas paas kya hai": FRIDAY opens her own camera screen
(`camera_vision`). **Objects** names the things in front of the back camera with boxes, labels and
confidence; **Scene** describes the place, where things are, colours, shapes, readable text and
dangers (for someone who cannot see well); a typed or spoken question ("ye kis cheez ki bottle hai?")
is answered from the same look; **Awaz** speaks the answer. **Live** keeps looking while the view
changes: at most one frame every 1.5 seconds, only when the picture changed (fingerprints on the
phone) or 12 seconds passed, and it stops by itself after 3 minutes.

The camera runs only while this screen is open and in front: Close, Back, Home or locking the phone
closes it and stops the request. Frames are taken small from the preview, sent once through the shared
vision engine (Gemini, then the second provider) and never saved. When the screen closes, FRIDAY gets
a short note of what was seen last so the conversation can continue. In a Live call with the camera on,
FRIDAY still sees through the call as before; this screen is for when that is not running.

## Visual intelligence, phase 1: documents and picture comparison

"Ye PDF padho", "bill padh kar batao due date kya hai", "in dono photos mein kya farq hai":
FRIDAY opens Android's own file or photo picker and reads only what the user picks.

- **Documents** (`analyze_document`): a PDF (up to 18 MB) or up to 5 photos of pages, printed or
  handwritten, Urdu and English. FRIDAY gives the summary, headings, dates, amounts, tables and the
  full text, and answers the user's question. Follow-up questions (`document_question`) use the
  text already read, so nothing is sent again. Card numbers, PINs and OTPs are never read out in full.
- **Picture comparison** (`compare_images`): 2 to 4 photos or screenshots. The phone first measures
  how alike they are (picture fingerprints, no upload), then the AI lists what is the same, what
  changed and which words or numbers differ.
- `save_vision_report` saves the last reading or comparison as a PDF in Downloads/FRIDAY;
  `cancel_vision` stops a reading.

All visual features share one engine (`VisionEngine`): pictures are made upright and small before
sending, big photos are decoded at a reduced size, requests can be cancelled and identical requests
within ten minutes are answered from memory. It uses the Gemini key (the chosen model, then FRIDAY's
other Gemini models when one is busy or over quota) and falls back to the second AI provider from
Settings > AI providers (OpenRouter Auto picks a model that can see). Picked files are read once and
not copied or kept; the last document's text stays in memory only, for follow-up questions.

## Live call and screen sharing in other apps (rc.48)

A Live call you start keeps running while you use other apps. It runs in one
foreground service (`LiveVoiceService`, types microphone, mediaPlayback and,
while you share, mediaProjection) with an ongoing notification: Pause or Resume
listening, Stop sharing and Stop. The "Wake up FRIDAY" listener
(`WakeWordService`, microphone type) is a separate light service and pauses
while a call runs, so only one of them uses the microphone at a time.

Why sharing used to stop after you left FRIDAY:

1. Gemini Live ends a session after about 2 minutes once images are sent
   (15 minutes for voice only) unless context compression is on. The call then
   reconnected, but the reconnect also stopped the screen share, and Android 14+
   does not allow the same consent to be used twice. Now the call asks for
   sliding-window compression (with a fallback if Google refuses it), and a
   reconnect keeps the running share.
2. The page that runs the call is a separate WebView process, which Android may
   close as soon as FRIDAY is not visible, for example when YouTube needs memory.
   While a call runs, that process now keeps the call's importance.
3. On Android 14+ Android's prompt also offered "share one app". Sharing only
   FRIDAY shows FRIDAY nothing once you open another app, so FRIDAY now asks for
   the whole screen.
4. The notification kept only microphone types when it was updated during a
   share. It now keeps mediaProjection for as long as the share runs.

What Android still decides: locking the phone, tapping Stop in the status bar
or cast panel, or closing FRIDAY from Recents ends the share. FRIDAY then says
so and you tap Share screen again. Android shows its consent prompt every time,
and FRIDAY never starts a share or a call by itself. Some phone makers (Xiaomi,
Oppo, Vivo, Samsung "deep sleep") stop background apps more aggressively. Allow
FRIDAY to run unrestricted in battery settings for the best results.

## Holographic home screen (rc.65)

The home screen follows the owner's design: a moving orb over a platform, glass panels, ten quick actions, recent
activity and AI tools (`src/mobile/home`). Tap the orb to show Haris AI in 3D, and "Orb" to go back; the 3D model is
loaded only when she is chosen. The orb (one 2D canvas, about 30 fps) and the readings stop when the screen is hidden.

While a call connects, the call screen assembles the globe (rc.71): rings and land dots fly in for as long as the
connection takes, then snap together and the F stamps on when the call is up (`assembling` in `home/orb.ts`). It never
delays the call. With Android's "Remove animations" on, the orb stays a still picture.

- **System panel** (`HomeStats`): memory, battery and battery temperature come from Android. Android does not give
  apps the total processor load, so CPU is how fast the cores run between their slowest and fastest speed. A value
  the phone does not share shows a dash.
- **Weather**: Open-Meteo, for the city of the phone's time zone until you tap the card and choose one. Only the city
  name is sent, never the location. It refreshes at most every 30 minutes while the home screen is open.
- **Screen Share** starts a Live call first when none is running. **Trading** asks FRIDAY for market rates; she does
  not buy or sell anything.
- Tested in a desktop browser with a simulated phone bridge and with unit tests, not yet on a phone.

## Live model fallback (rc.69)

When Google refuses a Live model (quota, or not available to the key), FRIDAY tries the next one and
saves it: `gemini-4-live` (default since rc.79), `gemini-3.8-live`, `gemini-2.5-flash-native-audio-preview-12-2025`,
`gemini-live-1` (`LiveModels.java`), at most three switches per call. rc.66 and rc.67 had dropped the 2.5 model because
Google first announced its shutdown for 17 November 2026; that date moved to 31 March 2027, and on free
projects with a quota of 0 for 3.8 Live every call failed with code 1011. A model chosen in
Settings > Live voice model is no longer reset when the app starts.

## Trading analysis (rc.67)

"BTC ka analysis", "gold mein trade loon ya nahi", "chart par draw karo": the `trade` action, and the Trading button on the
home screen. FRIDAY only analyses: there is no code that can place an order or see a trading account.

- **Data** (`TradeData`): up to 5000 candles for 5m, 15m, 1h, 4h and 1d. Crypto, and gold as the PAXG token, come from
  Binance's public data address without a key. Forex, spot gold and US shares need the user's free Twelve Data key
  (Trading > Data key, encrypted like the other keys). PSX is not covered.
- **Decision** (`src/mobile/trading`): three textbook setups (trend pullback, breakout, range bounce) are replayed on every
  time frame with fees, entry at the next open, and the stop counted first when a candle touches both. BUY or SELL is
  given only when a setup is on the last closed candle and the same rules passed: at least 30 trades (8 recent), profit
  after costs in both the older 70% and the newest 30%, profit factor 1.1 and a t-value of 1.5. Otherwise WAIT, with the
  reason and, when a passed breakout is near, the price to wait for. The rules are not tuned to past prices.
- **Risk**: size from capital (US dollars) and risk per trade (default 1%, at most 5%), with a warning when the broker's
  smallest lot would risk more than that.
- **Drawing on another chart app**: one picture of the screen (Android 11+ through the phone control switch, else the
  picture shared in a call) goes to the vision engine to read the price scale. Lines are drawn only when at least three
  scale labels fit a straight or logarithmic scale and the chart's price is within 1% of FRIDAY's; they cannot be touched
  and leave after 40 seconds. After moving or zooming the chart they must be drawn again.

## Faster replies and WhatsApp voice messages (rc.66)

**Speed**

- **The turn ends sooner.** The default quiet time after the user stops is 500 ms instead of 600, the shortest Google
  recommends. Without Voice ID the phone now also tells Gemini that the turn is over (`audioStreamEnd`); before, in a
  noisy room, Gemini's own quiet time only started after the phone's, up to 0.6 s later.
- **Instant commands** (`src/mobile/instant.ts`). Torch, volume, next/previous song, home, back and "YouTube kholo" run on
  the phone about 0.15 s after their transcript arrives, without waiting for Gemini to call the tool. Roman Urdu, Urdu and
  Hindi script are understood. Only a whole sentence that can be undone counts; messages, calls and anything with a second
  part go the usual way. When Gemini asks for the same action it gets the phone's result, so nothing runs twice.
- **Results are spoken at once.** Gemini 3.8 Live runs functions in the background; the phone marks its results INTERRUPT.
- **Typed chat** asks for low thinking (Gemini 3 and newer), and quick commands are answered in a few words.
- **Older models**: rc.66 dropped the preview Live models and the 2.5 speech models; the 2.5 Live model came back in rc.69
  (see "Live model fallback"). Agentic mode's Gemini voice uses `gemini-3.8-flash-lite-tts`, then `gemini-3.8-flash-tts`.

**WhatsApp voice notes**

- **Hear one**: "Ali ki voice suno". WhatsApp keeps voice notes in storage no other app can read, so with the phone control
  switch (Accessibility) on, FRIDAY opens the chat, checks that its title is that contact, holds the newest voice note they
  sent, presses Share and picks herself. Gemini writes it down and she says what it was about. "Ali ki voice sunao" plays it
  aloud instead. Opening the chat shows the sender it was read. If a button is not found she stops and says so.
- **Send one**: "Ali ko voice message bhejo ke main raaste mein hoon". She reads back the name and words once, and after a yes
  speaks them (Gemini speech, FRIDAY's voice, up to 600 letters), saves a small .m4a and sends it through WhatsApp's share
  screen. WhatsApp shows it as an audio file, not with the microphone icon of a recording. The file is deleted after 15 minutes.
- Group chats are not supported. The labels follow WhatsApp in English, Urdu and Hindi.

**Checked**: unit tests, the Voice ID checks on recorded speech (a short command's turn ends 0.47 s after the last word, 0.54 s
with people talking behind), and a browser run with a simulated Live connection. **Not checked**: a real phone, a real WhatsApp
screen, or Google's servers with a key.

## Unlock by voice (rc.49)

"FRIDAY, unlock my phone and open YouTube" (also WhatsApp, Chrome, Maps,
Instagram, Gmail, Spotify, and Hindi/Urdu forms such as "phone unlock karo aur
WhatsApp kholo"). Voice never unlocks the phone:

1. The wake listener hears the whole sentence (on a locked phone only with
   "Also listen when the phone is locked" on) and queues one task (`UnlockTask`).
2. FRIDAY turns the screen on and asks Android for its own lock screen
   (`requestDismissKeyguard`). You unlock with fingerprint, face, PIN or pattern.
3. Only when Android reports success and the keyguard is really gone does FRIDAY
   open the app. A plain "unlock my phone" starts a normal Live call.

The task waits at most one minute and runs once. A cancelled or failed unlock
drops it. FRIDAY never asks for, sees, logs or stores your PIN or pattern, never
captures the lock screen and never enters anything on it. Turn it off in
Settings > Assistant > Wake word. Before rc.49 the wake on a locked phone showed
FRIDAY over the lock screen but never asked for the unlock; that is fixed too.

## Voice speed and accuracy audit (rc.63)

The whole voice path was audited (microphone → Silero VAD → Voice ID check → Gemini Live → reply), with the phone's share of the delay measured on the JVM harness (`VoiceLatencyBench`, real-time frames, voice checks slowed 8x to stand for a slow phone). Measured causes and fixes:

- **The voiceprint check was the bottleneck, and it ran at the wrong moments.** A short command with two small pauses inside it (as people speak) triggered an "early" voice check at each 96 ms pause, on 0.8 s of audio that is too short to recognise anyone (scores 0.59–0.64 against a 0.73 bar), and then the real check on the whole command. On a phone where one check takes about 0.85 s, the turn ended **2.4 s** after the last word instead of 0.6 s. Now a phone whose checks take longer than half the end-of-turn silence waits for a 256 ms pause before an early check, and audio that was already scored is never checked again at the end of the turn. Same scenario after the fix: **0.65–1.0 s** (fast phones unchanged at 0.58 s).
- **The voiceprint itself is 1.9x faster** on phones with 3 or more cores: the three LSTM layers run as a pipeline on separate threads (layer 2 works on time step t while layer 1 is on t+1), and on phones with 6 or more cores the partial windows of longer audio run side by side. The output is bit-identical to the one-thread version (checked in `VoiceGateCheck`), so acceptance is unchanged. Measured here: 1.5 s check 102 → 56 ms, 2.2 s 197 → 86 ms, 4 s 383 → 160 ms.
- **A warm-up check at call start** times this phone's check once (on silence), so the first real command does not pay for warming up and the gate knows from the start whether this phone is slow.
- **Diagnostics** now show the voiceprint thread count; the per-turn stage timings (heard, verified, stopped, end sent, transcript, reply, playing; milliseconds only, never audio) were already in Settings since rc.57.

What was measured and **not** changed: scoring the owner against each stored sample (nearest sample, top-3 mean, mixtures with the average print) instead of the average print gave no real gain on hard conditions (owner accepted 36–37 of 60 in all variants at 3–5 m, in noise and on 0.8–1.0 s clips; strangers 0 of 150 in all), so the scoring stays as it is. The limits are the model's: speech under about 1 s and distances over 3 m are not reliably recognised, and the honest fix remains **Add more samples** recorded where and how you usually speak. The threshold was not lowered anywhere. Nothing in this release was tested on a phone; all numbers are from the JVM harness on recorded speech.

## Camera, audio and emergency guidance (rc.62)

Stages 7, 12 and 14 (emergency half), as guidance to Gemini rather than new modules, because the abilities already exist in the Live call:

- **Camera (Stage 7):** the camera and screen share already send about one image a second to Gemini. The instructions now cover reading and translating printed or handwritten text (bills, labels, signs, prescriptions), naming objects and products, explaining screens and errors, describing surroundings, reading numbers and dates exactly as printed, saying when a shot is too blurry, never guessing medicine names or doses, and never reading out a card number, PIN, OTP or password it sees. There is no separate on-device OCR model; recognition quality is Gemini's.
- **Audio (Stage 12):** voice notes shared to FRIDAY were already understood (rc.55). For anything else that reaches the microphone during a call (a lecture, a meeting, a video nearby) she may summarise or translate what she actually heard, saying so. FRIDAY does not record calls or meetings and never claims to have heard audio that did not reach her. Speaker separation is not available.
- **Emergency (Stage 14):** the SOS flow is unchanged (trusted contacts, one confirmation, SMS with location, honest failure messages). Added: short calm lines, the real Pakistani emergency numbers (15, 1122, 16) with an offer to open the dialer, never claiming help was reached unless the SMS result says sent, and medical details kept only with your consent, read back only to you and never added to the SOS message.

**Not done, and why:** smart home and IoT control (Stage 13) needs accounts and vendor APIs the app does not have; FRIDAY can only open the Bluetooth and Wi-Fi settings pages. Cross-device sync (Stage 14) needs a server and sign-in that this project does not include. Both would be new systems, not guidance, and are left for a later decision.

## Routine suggestions (rc.62)

Stage 8. FRIDAY counts which kinds of things you ask for at which hour (only the action name and the hour: never message text, names or search words) and, when something has come up three or more times around the same hour on different days and not yet today, she can offer it: "Aap is waqt aksar Quran lagate hain, lagaun?" Ask "kuch suggest karo" or "ab kya karun", and the morning briefing mentions the strongest one. It is a guess from your own past requests, offered as a question; she never starts anything without your yes, says nothing when no routine stands out, and the counts fade so old habits drop out. Messages, calls, diagnostics and confirmations are never counted as habits. Unit-tested on the JVM only.

## Expense tracker and study help (rc.62)

Stage 11. Tell FRIDAY what you spent ("500 rupay petrol", "lunch pe 800 lage") and she records the amount, a category (food, transport, bills, shopping, health, education, family, charity or other, guessed from the words unless you name one) and a short note, on this phone only. Ask "is mahine kitna kharch hua?" or "aaj ka kharcha?" for a total by category (today, yesterday, week, month, year or all), "kharche dikhao" for the entries, "ghalat hai, delete karo" for the last one, or correct its category. Amounts understand 1,200, 1.5k, 2 hazaar and 3 lakh; "5 baje" is not money.

What it is not: FRIDAY only knows what you told her. She never reads bank apps, SMS, cards or JazzCash/Easypaisa, never pays or moves money, never stores card numbers or PINs, and her totals are not financial advice. Up to 2,000 entries are kept, oldest dropped first.

Study help is guidance to Gemini, not a new module: a day-by-day plan is saved as a note tagged study, quizzes happen in the conversation one question at a time, and a topic you miss twice is remembered as a weak topic for later revision. Both parts have unit tests only, no phone test yet.

## Language switching and research answers (rc.62)

Stage 10. Say "English mein baat karo" or "Urdu mein bolo" and FRIDAY calls set_language: the same Settings > Language choice (Urdu, Hindi or English) changes and the call reconnects in that language. If you switch language for one sentence (English, Arabic, Punjabi or any other) she answers that sentence in the same language without changing the setting, and she translates any sentence or any message, notification or screen text in another language when asked. Translator mode for two people is unchanged.

Research questions ("research karo", comparisons, anything that needs several sources) now follow a rule in her instructions: use more than one source, prefer recent and official ones, say the date for facts that change, point out when sources disagree instead of picking one silently, keep her own guess separate, and name the sources; a written report (make_document) ends with a Sources section. This is prompt guidance to Gemini with Google Search, not a separate research engine, so quality depends on the sources Google returns. Not tested on a phone.

## Link safety warnings (rc.62)

Ask "ye link safe hai?" or "is this message a scam?" and FRIDAY checks the text for common warning signs: a site that copies a known name (WhatsApp, JazzCash, Easypaisa, BISP, a bank) but is not its real address, look-alike letters, a bare number address, link shorteners, cheap scam-prone endings like .xyz, a login page without https, prize or "account blocked" pressure words, and requests for an OTP, PIN or password. Notifications read out by FRIDAY carry the same warning when a message contains such a link.

What it is not: the check looks at the text only. It never opens the link, sends it anywhere or keeps it, so it cannot know whether a normal-looking site is honest; "no common warning signs" is all FRIDAY will ever say, never "safe". The list of copied names is short and Pakistan-focused and can be extended. Tested with JVM unit checks only.

## Multi-step tasks (rc.62)

Ask for several things at once, for example "Ali ko message karo, phir 5 baje ka reminder lagao, phir Spotify chalao". FRIDAY (Gemini) plans the steps and starts a task; the phone keeps the plan and tells her which step is next. She does each step with the normal phone actions and reports it done or failed. A failed step waits until you say retry, skip or cancel; a step that fails three times stops the task. Only one task runs at a time, a repeated "done" for the same step cannot skip the next one, and Settings > Multi-step tasks shows the progress with a Cancel button.

What it does not do: the plan is not a new permission. Every step still goes through the master pause, the module switches, the autonomy level and the usual confirmations (a WhatsApp message still needs your yes). Planning quality depends on Gemini; the phone only records and enforces the order. Tested with unit tests only, not yet on a phone.

## Female and male voices (rc.62)

Settings > Voice now lists the 30 Gemini Live voices in two groups, Female voices and Male voices, each with its style, for example "Aoede, female, breezy" or "Charon, male, informative". The styles are the words Google publishes for its voices; female/male is how each voice is commonly heard. Each persona (FRIDAY, GF, Professional, Venom) keeps its own voice, and a change applies the next time a Live call starts. Nothing else about the call changed.

## Typed commands during a Live call, and old WhatsApp confirmations (rc.61)

Your screenshot showed two bugs:

- **"This request did not come from the user":** a message typed into the box during a Live call was not counted as you talking. If FRIDAY had just checked in, or a call or message notice had arrived, the security check then blocked the WhatsApp message you asked for. Typing now counts exactly like speaking. Check-ins and notices still cannot send anything on their own.
- **"That confirmation expired or was already used":** saying "Confirm" after the 2-minute window, or after the token was used, was a dead end. Now, when the request still has the recipient and the message, FRIDAY asks for a fresh confirmation right away. Nothing is sent without your new yes.
- Tested with the TypeScript tests (50 pass) and a compile of all Java sources. Not yet tested on a phone.

## Faster Voice ID checks in noise, and a tip when your voice is just under the limit (rc.60)

Your rc.59 diagnostics showed two problems. First, your own voice in calls scored 0.66 to 0.73 against a limit of 0.70. Second, each voice check took 1.5 to 3 seconds on your phone.

- The noise-removed copy is now scored only when that can change the answer: when the audio as recorded scored under the limit, but by no more than 0.20. A clear owner or a clear stranger costs one voiceprint again, not two, so noise removal no longer doubles the wait on a slow phone. The wake phrase (Voice Guardian) works the same way.
- When ignored speech keeps scoring within 0.05 of the limit, the Voice ID diagnostics line ends with a tip. If that was you, tap Add more samples in Voice ID and speak where and how you usually talk to FRIDAY: same distance, same room, same background. Registration in a quiet room close to the phone does not cover a call from across a noisy room.
- The limit itself is unchanged. Lowering it would also let other people's voices through (in the checks, one other speaker scored 0.66).
- Tested with the existing JVM voice checks, which all pass. Not yet tested on a phone.

## Voice ID in loud noise (rc.59)

Voice ID (the Live call) and Voice Guardian (the wake phrase) now also recognise you in loud steady noise: a fan, AC, traffic, a pressure cooker, or hiss.

- While nobody is speaking, the phone learns what the background noise sounds like. When you speak, your voice is checked twice: as recorded, and on a copy with that noise turned down. The better of the two counts. The cleaned copy's score is lowered a little (0.03), because without that, one other person's voice in the checks reached the threshold.
- This copy is only used for the voice check. Gemini still hears the microphone as before.
- Nothing changes in a quiet room: the noise removal stays off and no extra check runs.
- Settings diagnostics now show "noise removal on, helped N checks" or "off (quiet)".
- Measured on a JVM with recorded speech (LibriSpeech; one owner, 2 test sentences × 3 noise positions, at 20, 10, 5 and 0 dB signal-to-noise). The owner was accepted 94 of 96 times, up from 82 of 96. In hiss at 5 and 0 dB: 12 of 12, up from 0 of 12. Two friends and three TV voices stayed at 0.66 or below against a threshold of 0.71 in every noise tested.
- Limits: this removes steady noise, not other people's voices. A TV or people talking as loudly as you is still handled by the voiceprint alone (the owner was accepted 11 of 12 times at 0 dB in those tests). The tests used a recorded speaker, not your voice or your phone's microphone. If it still misses you, send the Voice ID diagnostics line from Settings.

## Second Brain notes (rc.58)

FRIDAY can now keep notes, ideas, tasks and decisions for you, in the same private database on the phone as her memories (database version 2; existing memories are kept as they are).

- Say "note down…", "idea: …", "task: …" or "decision: …", or type it. Add #tags to group things. FRIDAY guesses the kind when you don't say it.
- Ask "kya pending hai?" or "what is pending?" for open tasks, "find my notes about invoice" to search, and "invoice wala task ho gaya" to mark it done. When the words fit more than one note, FRIDAY reads the choices and asks which one.
- Open tasks and your latest decisions are shown to FRIDAY at the start of each conversation, so she can pick up where you left off. She mentions them only when it fits.
- Settings, Memory, Second Brain lists everything by kind, with search, done, edit and delete. Notes are included in the backup file and restored from it.
- Search matches words, word starts and one-letter typos. It is not a meaning-based (embedding) search, and FRIDAY says so if asked.
- Deleting a note by voice needs your own words, like forgetting a memory: a check-in or a notification can never delete one. Passwords, PINs, OTPs and card numbers are refused.
- Tested: the note rules and search on a plain JVM (NoteLogicCheck), the typed commands and the safety rules in the TypeScript tests. Not yet tested on a phone.

## Command Center (rc.57)

Stage 1 of the 15-stage plan, finishing the core layer that rc.56 started.

- **Settings > Command Center** shows the health of every part, from the phone's own state:
  - autonomy and pause
  - Gemini key and last error
  - second provider
  - Voice ID
  - wake word
  - notification access
  - accessibility
  - floating controls
  - each module's runs and failures this session

  Missing data shows as off or needing attention, never as fine.
- **Module switches:** Messages & calls, Media, Phone controls, Screen control, Memory & routines, Documents, Web search, and Reminders & calendar can each be switched off. FRIDAY then refuses that module's actions and says so. Status, autonomy and pause can never be switched off, so FRIDAY can always be resumed.
- **Recent activity:** the last 50 phone actions (day, time, action, result) are kept in a small private file and survive a restart. Message text and phone numbers are never stored there.
- Checked: 2 new orchestrator/Command Center tests (47 total pass). Not yet tested on a phone.

## AI providers, autonomy levels and master pause (rc.56)

Phase 1 of the master plan: providers and the central decision layer.

- **Second text provider** (Settings > AI providers): OpenRouter or any OpenAI-compatible API (`/chat/completions`). You choose how it is used:
  - Off: saved, never used.
  - Backup: only when Gemini fails, after Gemini's own retry and backup model.
  - Main: text chat goes there instead of Gemini.
- Nothing switches silently. Every reply from the second provider says which provider and model answered, and why. Live voice stays on Gemini.
- The key is encrypted with the Android Keystore, like the Gemini key. A custom address must be `https://` with no user or query.
- **Usage:** text chat requests, failures and tokens per provider, today and the last 7 days, are counted from the providers' own replies. Live voice is not counted. Money cost depends on each provider's prices and is not calculated.
- **Autonomy** (Settings > Autonomy, or by voice: "assisted mode", "maximum mode"):
  - Assisted: FRIDAY asks before every action that changes something. The phone enforces this with a one-time token for that exact request, valid 2 minutes, only after you speak.
  - Balanced: the default, same as before.
  - Maximum: low-risk steps run one after another without asking.
  - In every mode, messages, calls, SOS, replies and deletes keep their confirmation.
- **Master pause** ("FRIDAY pause ho jao" / "pause khatam karo", or the Settings switch): no phone action runs, and FRIDAY starts no topic, greeting, check-in or proactive alert until it is turned off. It is checked in both the screen code and the Android side.
- Checked: `TextProvidersCheck` (28 JVM checks) and 3 new orchestrator tests (pause, assisted approvals, maximum). Not yet tested on a phone, and no real OpenRouter request was made from here.

## WhatsApp voice notes (rc.55)

WhatsApp keeps voice notes in its own storage and encrypts them, so FRIDAY never opens them by itself.

- **Notification only:** with Notification access FRIDAY sees "🎤 Voice message (0:12)" and knows who sent a voice note and how long it is. She does not know what was said, and says so.
- **Share to FRIDAY:** in WhatsApp long-press the voice note, tap Share, choose "FRIDAY: explain voice note". The audio is sent once to Gemini with your own key. You get the language, the transcript (Urdu/Hindi/English/Roman Urdu/Hinglish, `[unclear]` where it is not clear), a Roman Urdu summary, questions, tasks, times, urgency and a suggested reply.
- The audio is not stored. Only the text result is kept in the app's private storage (last 20). The same audio shared twice is recognised by its SHA-256 and not sent again.
- Ask by voice: "Ali ke voice note mein kya kaha?", "koi voice note aaya?", "voice notes delete karo". Replies go through the normal WhatsApp send with one confirmation.
- Delete all results: Settings > WhatsApp voice notes.
- Checked on the JVM (`VoiceNotesCheck`): detection, parsing, storage, duplicates, delete. Not yet measured on a phone: transcription accuracy, time and cost.

## WhatsApp: one confirmation, no repeat loops, faster send check (rc.54)

Audit of the existing WhatsApp flow (kept as it is: `MobileActions` resolves the WhatsApp contact from the
rows WhatsApp syncs into Contacts, returns one `needs_confirmation` with a token, and `PhoneController`
presses Send once the chat shows exactly the approved text, then checks the box was cleared).

Root causes of the repeated questions and the slowness:
1. The Live prompt said "for risky actions still read back and confirm as before" and its multi-step example
   was "open WhatsApp, draft a message to Ali": Gemini often asked its own question, sometimes opened WhatsApp
   first, then asked again when the phone returned `needs_confirmation`. Each extra question is a full voice
   round trip.
2. When Gemini repeated the request after the user's yes (without the token), the phone made a new token and
   a new question.
3. The send check always waited a fixed 900 ms.

Fixes:
- New ONE CONFIRMATION rule in the Live prompt and the tool description: call the action at once with the
  recipient and the final words, read the phone's question back once, and after a yes call again with only
  the token, without asking about internal steps. The multi-step example no longer uses WhatsApp.
- `askConfirmation` and WhatsApp calls reuse the open token for exactly the same action, recipient and text,
  and tell Gemini to go ahead if the user already said yes; a changed recipient or text still gets a new
  question.
- The same message to the same person within 2 minutes is flagged in the question ("already sent N s ago").
- The send check polls every 150 ms for up to 2 s. The result says "sent from this phone"; delivered and read
  ticks are not claimed.

Unchanged: contact matching and the "which one?" question for several matches, draft fallback when
accessibility is off, the token expiry, and the shared single Send job (both accessibility switches use one
job, so Send is pressed once).

## Voice intelligence: low-confidence repeat, mic quality and last-call summary (rc.53)

Audit of the existing pipeline against the "next-generation voice intelligence" request. Already in place
before rc.53: on-phone speaker verification before Gemini hears anything (Silero VAD + GE2E voiceprint,
calibrated threshold, encrypted profile, 12 enrollment sentences in several styles plus room-echo copies,
outlier takes dropped, "Add more samples"), WebRTC echo cancellation / noise suppression / AGC / voice
isolation on the call microphone (the same chain registration uses since rc.51), an early voice check during
the end-of-turn silence, overlap ("unclear") detection, a turn watchdog and the self-development metrics.

Root cause of "FRIDAY just keeps listening": a refused voice was replaced by silence with no feedback, unless
the owner had already been accepted once in the call. rc.53:

- **Low confidence** (`VoiceGate.LOW` = 0.08): a voice rejected within 0.08 of the threshold is reported as
  `low`. Nothing is let through and nothing runs; FRIDAY asks once to repeat closer to the phone (at most every
  10 s, at most 3 times per call, since a near miss that repeats is more likely someone else).
- Every refusal shows a short note with the match and what was needed (at most every 8 s).
- **Mic quality** per call: background level (slow floor tracker, dBFS) and clipping (% of samples at full scale).
- **Last call summary** kept on the phone (counts, closest refused match, needed match, background level,
  clipping, check time; no audio or words), shown under Voice ID in Settings with a suggestion (Add more
  samples / Relaxed when it was close, Re-register when it was far, move the phone away when clipping).
- New JVM check: the owner's sentence just under the threshold is `low` with nothing let through; far under it
  is `unknown`. The rc.50 scenarios still pass (owner at simulated 1-3 m with room echo 18/18 accepted, other
  voices 0/60 on the recorded test set). These are simulated distances, not measurements on the user's phone.

Not done, on purpose: swapping GE2E for ECAPA-TDNN (no on-device test set from this user to show it is better),
RNNoise on top of WebRTC noise suppression (double suppression hurts voiceprints), and replay detection (no
validated on-device method; Voice ID is never used alone for security or payments).

## Diagnostics that survive a closed app, and a share that cannot close FRIDAY (rc.52)

A user reported that the Live call and screen share stopped as soon as they left FRIDAY. The diagnostics
showed FRIDAY had started again, but the in-memory log of the call was gone with the old process.

- The control log is also kept in a small private file (`control-log.txt`, at most 80 lines, same
  content rules: no message text, no numbers). After a restart the previous run's lines show in
  Settings > Advanced > Diagnostics marked `[last run]`, and diagnostics now shows the last 50 lines.
- A crash writes `CRASH: <error type> at <class.method:line>` to that log before the app closes.
- On Android 11+, each start logs why Android says the last run ended (crash, low memory, ANR,
  swiped away, ...), from `ApplicationExitInfo`.
- The call service no longer lets a refused foreground start (for example screen capture) close the
  app: the share is stopped with an explanation and the call keeps running. A screen frame that runs
  out of memory is skipped instead of closing FRIDAY.

## Voice ID in real calls: same microphone for registration and calls (rc.51)

Before rc.51, Voice ID registered and tested your voice through FRIDAY's own Android microphone
(AudioRecord, VOICE_RECOGNITION, platform noise suppressor), while the Live call hears you through the
WebView's microphone (WebRTC echo cancellation, noise suppression, gain control and voice isolation, then
an 85 Hz high-pass). The two chains colour a voice differently, so a profile that matched well in the
Settings test could score below the threshold in a call. The gate then sent silence and FRIDAY stayed on
"listening".

From rc.51, registration, "add samples" and the Settings test record through the very same chain as the
call (`LIVE_MIC_CONSTRAINTS` and `LIVE_MIC_HIGHPASS_HZ` in `src/lib/audio.ts`). The page streams 16 kHz
PCM to the app (`CallMicPcm`), which segments and embeds it on the phone exactly as before; no audio
leaves the phone and nothing raw is stored. **Re-register after installing rc.51**: a profile learned
through the old microphone path still carries its colouring.

Other people's voices still keep FRIDAY listening; that is by design, they are ignored.

## Voice ID 2.0: far-field and enrollment (rc.50)

Audit of why Voice ID missed the owner (all on the phone, Live call and wake word):

1. **Enrollment at one distance.** Registration used six sentences, all said
   close to the phone. A voice from across a room has room echo, so its
   voiceprint drifts. Measured on real recorded speech (LibriSpeech owner, with
   simulated distance and room echo): before, the owner was accepted close 6/6,
   at about 1 m 4/6, at 2 m 0/6 and at 3 m 0/6.
2. **Loudness gate.** After the owner had spoken once close to the phone, any
   speech more than 9 dB quieter was never even checked, so the same owner from
   across the room was silently ignored ("keeps listening, does nothing").

Changes:

- Registration is twelve sentences: close, arm's length, phone on a table one
  or two metres away, quietly, and with a little noise. Each one is also learned
  as heard across a room (`SpeakerProfile.roomEcho`, computed on the phone). A
  take that does not match the rest (someone else, a cough) is left out instead
  of failing the whole registration. **Add more samples** records four more
  (far, quiet, noisy) without starting over.
- The gate checks any speech up to 20 dB quieter than the owner by voiceprint;
  loudness still separates talkers inside a turn, and the turn watchdog stays.
- Measured with the same tests after the change: owner accepted close 6/6, 1 m
  6/6, 2 m 6/6, 3 m 6/6; other voices (a friend, TV speakers) accepted 0 of 60
  at all distances; a short command's turn still ends 0.54 s after the owner
  stops (0.60 s with people talking behind).

These are simulated distances on a small set of recorded voices, not phone
measurements. On a real phone, use **Test my voice** at different distances and
**Test someone else**; Settings shows the counts. Older profiles keep working;
re-register once to be able to add samples. The profile (voiceprints only, no
audio) stays encrypted with the Android Keystore. Voice ID is never used alone
for payments, unlocking or other sensitive actions.

## Asset licensing

**The local APK includes the existing Evelyn model for private testing only. Do
not redistribute it.** The model's author restrictions are preserved in the
source assets. A publicly distributable variant needs user model import or
explicit redistribution rights; neither a source-code licence nor this build
script grants model rights.

## Validation status

Compilation/signing, startup, actual rendering, permissions, lifecycle and voice
checks must be recorded in `../docs/V2-TEST-REPORT.md`. Successful compilation
alone does not establish device compatibility or a production-ready release.

## Self-development (rc.45)

Settings > Self-development shows FRIDAY's own health and improvement ideas. Everything stays on the phone.

- **Measurements:** daily counters for text replies, failures by reason, reply time, Live errors and reconnects, voice reply time, unclear voice, agent failures and crashes. Numbers only; no words, contacts or audio. Kept 28 days.
- **Self-analysis:** the last 7 days against the 7 before. Clear problems become findings with the measured evidence, a suggestion and an approval level (1 FRIDAY alone, 2 developer build, 3 owner). Say "self report" or "apna analysis karo" to hear it.
- **Self-healing (text chat):** a timeout or Google outage is retried once; quota or "model unavailable" switches to a backup text model (`SelfImprovement.TEXT_MODELS`) and the reply says which model answered. Key problems stop at once.
- **Development memory:** bugs (crashes are recorded by type and place only), fixes, versions and notes. A bug with no repeat for 7 days is marked "quiet", never "fixed".
- **Approvals:** ideas are proposed, then approved or dismissed by the owner. "Send to developer" opens a prefilled GitHub issue that the owner submits. FRIDAY never installs or replaces itself.
- **Ask Gemini for ideas:** sends only the numbers, findings and memory titles to Gemini for suggestions. Nothing changes from it.

Logic: `SelfImprovement.java` (checked by `SelfImprovementCheck` in `scripts/test-voice-models.sh`); storage and Android hooks: `SelfDevelopment.java`.

## Updates and rollback (rc.46)

- **Publishing (owner only):** GitHub > Actions > **Publish FRIDAY update** > Run workflow. It runs the tests, builds `main`, refuses to publish without the `FRIDAY_KEYSTORE_BASE64` secret or when the version tag already exists, and publishes release `friday-v<versionName>` with the APK, its SHA-256, the signing certificate and a list of changes (`scripts/publish-friday-release.sh`). Raise `versionCode`/`versionName` in the manifest before each publish.
- **On the phone:** Settings > Self-development > Updates. FRIDAY checks GitHub at most once a day (can be turned off) and only looks. Download and check verifies the published SHA-256, package name, newer version and that the APK is signed with the same key as the installed FRIDAY; a file that fails is deleted. Install first saves the installed APK and a data backup to `Downloads/FRIDAY` (Android 10+), then Android's own installer asks you to confirm. App data is kept.
- **Rollback:** Android doesn't install an older version over a newer one, so: uninstall FRIDAY, install the saved `FRIDAY-<version>.apk` from `Downloads/FRIDAY`, activate it again, and restore the saved backup in Settings > Advanced. The API key and chats are not in the backup.
- Logic: `UpdatePlan.java` (checked by `UpdatePlanCheck`); Android side: `Updater.java`.

## Development agent (phase 2)

`.github/workflows/friday-dev-agent.yml` runs Google's free Gemini CLI on GitHub for approved ideas.

- **One-time setup (owner):** create a free key at https://aistudio.google.com/apikey and add it as the repository secret `GEMINI_API_KEY` (Settings > Secrets and variables > Actions), and create the label `friday-self-improvement` (Issues > Labels). A separate key from the one inside FRIDAY is best, so the agent never uses up the phone's free quota. The agent uses `gemini-3.5-flash-lite`, because the CLI's default model allows only 20 free requests a day and one task needs roughly 30 to 80. The free tier still has daily limits (see https://ai.dev/rate-limit); if they run out, the run says so and you can comment `@gemini` the next day.
- **Start:** approve an idea in Settings > Self-development, tap **Send to developer**, and press Submit on GitHub. Only issues opened by the repository owner with that label start the agent; the owner can also comment `@gemini` on such an issue to start it again (it continues on the same branch).
- **What it does:** Gemini reads the issue and code and makes the change on the runner, with no GitHub credentials. The workflow then refuses the change if it touches `.github/`, activation, signing or release scripts, or deletes tests; runs the typecheck, mobile tests, JVM checks and APK build itself; pushes a `friday-dev/issue-N` branch; and comments with each check's result and a link to open the PR. The test APK (signed with a throwaway key) is kept as a workflow artifact.
- **What it never does:** edit `.github/`, weaken signing, activation or key handling, skip tests, merge, or publish. The owner reviews and merges the PR, then runs **Publish FRIDAY update** so phones can install it.

## Online survey (rc.72)

FRIDAY can watch the owner's online survey and write its report.

- **Connect:** Settings > FRIDAY > Survey, paste the connect code `friday-survey:<site>:<secret key>` once. It is tried first and then kept encrypted with the Android Keystore. The key is never in this repository.
- **New forms:** an alarm looks about every 15 minutes (later while Android keeps the phone asleep). FRIDAY says who filled the form (not when the phone is on silent or a Live call is on) and posts a notification.
- **Report:** say "survey ki report banao". Two PDFs go to `Downloads/FRIDAY`: the report without names, and the team's own list of who chose what. Counts, averages and advice are worked out on the phone by fixed rules.
- **Safety:** the form is public, so what people type is only data. It goes into the PDFs, never to the AI; the AI gets numbers only.
- **The website** must answer `GET /api/answers` (`{title, questions, answers}`) and `GET /api/answers?ids=1` (`{ids}`), both with the key in the `x-survey-key` header. Question types: `text`, `one` (with `options`), `num` (1 to 5, with `topic` and `side`), `long`; roles: `name`, `choice`, `first`, `improve`.

Logic: `SurveyData.java` (checked by `SurveyDataCheck`); Android side: `Survey.java`.

## Friday on the PC (rc.73, files since rc.74)

FRIDAY on the phone and FRIDAY on the owner's Windows PC work together on the home Wi-Fi. Nothing changes until a PC is connected.

- **Connect:** on the PC open Friday > Phone > Connect phone, and type the 15 letters here in Settings > PC. The code works once, for five minutes.
- **Shared:** today's plan, goals and notes. Both keep a full copy; what was edited away from home is sent when both meet again.
- **The PC may ask the phone to** ring, stop ringing, open an app, play a YouTube video, switch the torch, copy text, speak, or call. A call is first confirmed on the phone. FRIDAY's pause stops all of these except ringing.
- **Files both ways:** "ye file mere phone par bhejo" on the PC sends the marked file (File Explorer, desktop or Ctrl+C) or one found by its name; it lands in Downloads/FRIDAY (Android 10+) with a notification. From the phone: Share > Send to my PC, Settings > PC > Choose a file, or by voice (action `send_to_pc`); it lands in Downloads/Friday on the PC under a free name. Nothing opens by itself, the limit is 2 GB, and every piece travels over the same sealed link, so a lost piece is sent again (`PcFiles`, `PcShareActivity`, `link/phoneFiles.ts`).
- **The phone may ask the PC:** Settings > PC > Ask the PC, or by voice ("PC par YouTube kholo", action `ask_pc`). The PC's own permission questions appear on the PC.
- **When:** every few seconds while FRIDAY is open, about every 20 seconds while it only runs in the background, and less often when the PC can't be found. When Android has closed FRIDAY, the PC shows the phone as away.
- **Private:** the code carries a one-time secret, both sides agree on a key with ECDH, and every message is AES-256-GCM. The key is kept with the Android Keystore. No internet server is involved.

Logic: `PcWire.java` (checked by `PcWireCheck`, and against the PC's own code by `tests/phoneWire.test.ts`); Android side: `PcLink.java`; screen: `src/mobile/pc.ts`; PC side: `link/`.

## Faster answers and weak networks (rc.79)

- **Model:** `gemini-4-live` in its fast default mode (no `thinkingLevel`). Saved 3.8 and 2.5 models move to it once; a typed model stays.
- **Less upload:** microphone silence is no longer streamed. After a turn about 0.9 s of quiet goes out, then `audioStreamEnd`, and the stream pauses until the user talks. One short silent piece every 40 s keeps Google's 120 s idle limit away, also while muted.
- **Weak link** (the browser's network hint, upload backlog, or more than 3.5 s without a sign of life after a turn): camera or screen pictures wait for speech, and the next new call sends 8 kHz, half the data. One conversation keeps one rate, also when it is resumed: Google ends the call with code 1007 when it changes (rc.79 did that, fixed in rc.80).
- **Frozen connection:** no upload progress for 7 s, or no answer 10 s after a real turn (at most once in 3 minutes), replaces the connection. The user's unanswered words (up to 20 s, memory only) are sent again on the new one.
- **Playback:** after a gap inside a reply the next piece waits longer (0.35 to 1.2 s), and this goes back to 0.15 s.

Logic: `src/mobile/link.ts`, `src/mobile/LiveTransport.ts`, checked by `tests/link.test.ts`. Measured on a simulated link, not yet on a real phone.


## Missions (rc.75)

Settings > Missions: several agents plan, make and check one page or text on the phone, or on the connected PC.

- **On the phone:** the same Mission Control as on the PC (`mission/`), in the app's page. Needs the Gemini key. Its files stay inside the app until Save and open puts them in Downloads/FRIDAY (Android 10+). No commands, no other apps. It works while FRIDAY is open; after an interruption press Continue.
- **On the PC:** start, follow, answer yes or no, stop and continue over the sealed Wi-Fi link (`missionActs` and `missions` in `PcLink`). The PC must have a FRIDAY with missions.
- **Godmode (rc.78):** a mission first checks what it needs, can make and test a small skill in an isolated WebAssembly engine (the page may now compile WebAssembly, still no `eval`), and shows under "How it was done" what it needed, repaired and made. Results of PC missions come over with "Send to this phone" (`deliver`). See `docs/GODMODE.md`.
- **Echo (rc.81):** Settings > Echo teaches Friday a small skill, shows what was tested, and shares skills with the PC over the sealed link (`skills` in `PcLink`). Logic: `src/mobile/echo.ts`. More: `docs/ECHO.md`.
- **Cyber Arsenal (rc.82):** Settings > Cyber Arsenal starts, watches, answers, stops and replays security scans of the paired PC. The scans run on the PC (`docs/CYBER_ARSENAL.md`). `PcLink` carries the page's question (`arsenal`) and its answer over the sealed link, and only while the page is open; without the page only questions that need a yes come.
- **By voice (rc.76):** "mission shuru karo, ..." in a call starts it and opens the page; yes, no, stop, continue, status and save work by voice too (action `start_mission` with `mission_command`, `mission_on` pc for the PC). A yes counts only after the user has spoken. A call goes on while Settings is open.

Logic: `src/mobile/mission.ts`, `MissionPhone.java`, checked by `tests/missionPhone.test.ts`. More: `docs/ZERO_GRAVITY.md`.
