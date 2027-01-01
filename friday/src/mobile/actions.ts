import { parseVision } from './vision';
import { parseTrade } from './trading/commands';
export type MobileAction =
  | { action: 'open_app'; app: string }
  | { action: 'search_youtube' | 'search_web'; query: string }
  | { action: 'search_images'; query: string; number?: number }
  | { action: 'whatsapp_message'; recipient: string; message: string }
  | { action: 'whatsapp_call'; recipient: string; video?: boolean }
  | { action: 'open_contact'; recipient: string }
  | { action: 'remember'; fact: string; category?: 'profile' | 'preference' | 'project'; allow_sensitive?: boolean }
  | { action: 'recall'; query: string }
  | { action: 'note'; command?: 'save' | 'find' | 'list' | 'pending' | 'done' | 'undo' | 'delete'; text?: string; kind?: 'note' | 'idea' | 'task' | 'decision'; tags?: string; query?: string; note_id?: number }
  | { action: 'conversation_mode'; mode?: 'active' | 'normal' | 'quiet' | 'focus'; on?: boolean; hour?: number; minute?: number; in_minutes?: number; frequency?: 'low' | 'medium' | 'high' }
  | { action: 'forget'; query: string }
  | { action: 'list_memories' }
  | { action: 'set_persona'; persona: 'friday' | 'gf' | 'professional' | 'venom' }
  | { action: 'open_dialer' }
  | { action: 'set_driving_mode' | 'set_call_announce' | 'set_wake_word'; on: boolean }
  | { action: 'email'; recipient: string; subject?: string; message?: string }
  | { action: 'save_routine'; name: string; steps: string[] }
  | { action: 'check_link'; text: string }
  | { action: 'my_words'; command: 'add' | 'remove' | 'list'; text?: string }
  | { action: 'suggestions' }
  | { action: 'expense'; command?: 'add' | 'list' | 'summary' | 'fix' | 'delete'; amount?: number; text?: string; category?: string; period?: string; expense_id?: number }
  | { action: 'set_language'; language: string }
  | { action: 'task'; command?: 'start' | 'step_done' | 'step_failed' | 'retry' | 'skip' | 'cancel' | 'status'; goal?: string; steps?: string[]; text?: string; step?: number }
  | { action: 'make_document'; title: string; text: string; format?: 'pdf' | 'txt' }
  | { action: 'scan_document'; title?: string; mode?: 'color' | 'gray' | 'bw'; recipient?: string }
  | { action: 'research_report'; query: string; title?: string; depth?: 'quick' | 'deep'; language?: string }
  | { action: 'build_website'; title?: string; query: string; language?: string }
  | { action: 'send_document'; recipient?: string; title?: string; message?: string; confirm_token?: string }
  | { action: 'share_document' | 'open_document'; title?: string }
  | { action: 'list_documents' }
  | { action: 'run_routine' | 'delete_routine'; name: string }
  | { action: 'list_routines' | 'sleep' | 'briefing' | 'list_reminders' | 'resume_video' | 'health_check' | 'network_status' | 'self_report' }
  | { action: 'action_history'; limit?: number }
  | { action: 'upcoming_events'; days?: number }
  | { action: 'set_proactive'; on: boolean }
  | { action: 'standing_order'; order_command?: 'add' | 'list' | 'delete'; order_trigger?: 'time' | 'message' | 'battery' | 'charging'; order_do?: string; order_kind?: 'tell' | 'do' | 'ring'; order_time?: string; order_days?: string[]; order_from?: string; order_app?: string; order_contains?: string; order_below?: number; order_plugged?: boolean; order_number?: number }
  | { action: 'set_style'; style: 'normal' | 'calm' | 'funny' | 'serious' | 'technical' | 'friendly' | 'playful' }
  | { action: 'rename_routine'; name: string; new_name: string }
  | { action: 'clock'; command: 'stop_timer' | 'show_timers' | 'show_alarms' | 'dismiss_alarm' }
  | { action: 'copy_text'; text: string }
  | { action: 'missed_calls'; limit?: number }
  | { action: 'care_reminder'; text: string; hour: number; minute?: number; kind?: 'medicine' | 'bill' | 'general'; repeat?: 'none' | 'daily' | 'weekly' | 'monthly'; day?: number; date?: string }
  | { action: 'delete_reminder' | 'reminder_done' | 'reminder_skip'; text?: string }
  | { action: 'meeting_mode'; on: boolean; in_minutes?: number; message?: string }
  | { action: 'set_mode'; mode: 'normal' | 'translator' | 'english_practice' | 'developer'; language?: string }
  | { action: 'set_timer'; in_minutes?: number; seconds?: number; label?: string }
  | { action: 'add_event'; text: string; date?: string; hour: number; minute?: number; duration_minutes?: number }
  | { action: 'call'; recipient: string }
  | { action: 'set_alarm'; hour: number; minute: number; label?: string }
  | { action: 'set_reminder'; text: string; in_minutes?: number; hour?: number; minute?: number }
  | { action: 'play_music'; query: string }
  | { action: 'play_youtube'; query?: string; url?: string; kind?: 'video' | 'music' }
  | { action: 'media'; command: 'pause' | 'resume' | 'stop' | 'next' | 'previous' }
  | { action: 'torch'; on: boolean }
  | { action: 'volume'; stream?: 'media' | 'ring' | 'alarm'; direction?: 'up' | 'down' | 'mute' | 'unmute' | 'max'; percent?: number }
  | { action: 'ringer_mode'; mode: 'silent' | 'vibrate' | 'normal' }
  | { action: 'brightness'; direction?: 'up' | 'down' | 'max' | 'auto'; percent?: number }
  | { action: 'battery' }
  | { action: 'navigate'; place: string; mode?: 'driving' | 'walking' | 'bicycling' }
  | { action: 'book_ride'; place?: string; app?: string }
  | { action: 'order_food'; query?: string; app?: string }
  | { action: 'read_notifications'; limit?: number }
  | { action: 'set_autonomy'; level: 'assisted' | 'balanced' | 'maximum' | 'pause' | 'resume' }
  | { action: 'voice_note'; command?: 'latest' | 'find' | 'pending' | 'clear' | 'listen' | 'play'; recipient?: string }
  | { action: 'whatsapp_voice'; recipient: string; message: string }
  | { action: 'send_sms'; recipient: string; message: string }
  | { action: 'answer_call' | 'reject_call' | 'silence_call' | 'who_is_calling' }
  | { action: 'open_settings'; page: string; app?: string }
  | { action: 'phone_control'; control: 'back' | 'home' | 'recents' | 'last_app' | 'notifications' | 'quick_settings' | 'power_menu' | 'lock_screen' | 'screenshot' }
  | { action: 'read_screen' }
  | { action: 'tap'; target?: string; number?: number; x?: number; y?: number; confirm_token?: string }
  | { action: 'type_text'; text: string; target?: string }
  | { action: 'scroll'; direction: 'up' | 'down' | 'left' | 'right' }
  | { action: 'prayer_times' | 'qibla'; city?: string }
  | { action: 'prayer_reminders'; on: boolean; in_minutes?: number; city?: string }
  | { action: 'emergency' }
  | { action: 'emergency_contact'; command: 'add' | 'remove' | 'list'; recipient?: string }
  | { action: 'reply_message'; message: string; recipient?: string; app?: string }
  | { action: 'analyze_document' | 'compare_images'; query?: string }
  | { action: 'document_question'; query: string }
  | { action: 'save_vision_report'; title?: string }
  | { action: 'cancel_vision' }
  | { action: 'camera_vision'; mode?: 'objects' | 'scene'; query?: string; on?: boolean }
  | { action: 'screen_vision'; mode?: 'explain' | 'guide' | 'check' | 'stop'; query?: string }
  | { action: 'analyze_video'; query?: string }
  | { action: 'gesture_mode'; on?: boolean; mode?: 'normal' | 'high' | 'low' }
  | { action: 'screen_share'; on?: boolean }
  | { action: 'trade'; trade_command?: 'analyze' | 'backtest' | 'chart' | 'draw' | 'hide' | 'risk'; symbol?: string; timeframe?: string; capital?: number; risk_percent?: number }
  | { action: 'ask_pc'; pc_request: string }
  | { action: 'start_mission'; mission_goal?: string; mission_command?: string; mission_on?: string; mission_skill?: string; mission_input?: string }
  | { action: 'send_to_pc'; title?: string }
  | { action: 'survey'; survey_command?: 'status' | 'report' }
  | { action: 'visual_memory'; mode?: 'save' | 'search' | 'list' | 'delete'; query?: string; category?: string; memory_id?: string; approved?: boolean };
export const MOBILE_TOOL = {
  name: 'mobile_action',
  description: 'Perform an Android action requested by the user: trading (trade: whenever the user asks about a market, a coin, gold, forex or a share as a trade, "market kaisi hai", "trade loon ya nahi", entry, stop loss, support, resistance; trade_command analyze (default) gives BUY, SELL or WAIT with entry, SL, TP and size from live candles and backtests, backtest replays every setup on all time frames, chart opens FRIDAY\'s own chart with everything drawn, draw puts the lines on the chart app the user has open, hide removes them, risk saves capital and risk_percent; it takes some seconds, so say one short line first; it never places orders), the user\'s own PC or laptop (ask_pc: only when the user says it should happen on the PC, laptop or computer, "PC par YouTube kholo", "laptop par report likho"; pc_request is their whole request in plain words without the PC part; FRIDAY on the PC does it and answers; "PC se meri CV bhejo" is ask_pc too, the file then comes to the phone), a mission with several agents (start_mission: whenever the user says mission, agents or zero gravity, "mission shuru karo", "agents se banwao", or wants a complete or professional website or a researched page; call it at once with the whole wish in mission_goal, never tell the user to open Settings or type; mission_on pc for "PC par mission"; the same action answers, stops, continues, saves and reports on missions with mission_command), a file from this phone to the PC (send_to_pc: "yeh file PC par bhejo", "photo laptop mein send karo"; title only for a document FRIDAY made, otherwise leave it out and the phone\'s file list opens for the user to tap the file), the user\'s online survey (survey: survey_command status for how many people filled the form and the result so far; report when the user asks for a document, report or full analysis of all the forms, "sab forms ka document banao"; it saves the PDFs itself, so do not call make_document), standing orders FRIDAY carries out by herself later without being asked again (standing_order: order_command add with order_trigger time (order_time HH:MM 24h, optional order_days like ["mon","fri"]), message (order_from = sender name as the user said it, and/or order_app, and/or order_contains words), battery (order_below percent) or charging (order_plugged true when connected, false when removed), plus order_do = what to do in the user\'s own words and order_kind tell (only tell the user: "jab Ali ka message aaye to batana") or do (do a task: "har subah 8 baje briefing do", "battery 20% ho to battery saver on karo"); order_command list, or delete with order_number from the list; use it for "jab ... ho to ...", "har roz ... baje ...", "khud se ... kar dena"), suggestions (what the user usually asks for around this time of day, from their own past requests; offer one as a question), expenses the user tells you about (expense: add with amount and text; summary or list with period; fix; delete; only their own entries, never bank data), set_language when the user asks you to talk in Urdu, Hindi or English from now on (the call reconnects), link safety (check_link with text = the link or the whole message: when the user asks whether a link or message is safe, real or a scam, or when a notification result carries a warning; it reports warning signs only and never says a link is safe), multi-step tasks (task: when the user asks for something that needs several actions, like "Ali ko message karo, phir meeting ka reminder lagao, phir Spotify chalao", call task start with goal and steps first; it returns the next step; do that step with mobile_action, then call task step_done, or step_failed with the reason, and continue with the step it returns; on failed ask the user to retry, skip or cancel; the user can say cancel task or task status any time; every step still asks for confirmation where it normally would), remember a fact the user shared about themselves, their preferences or an ongoing project (remember with fact and category), look up saved memories on a topic (recall with query), Second Brain notes (note: command save with text and kind note, idea, task or decision; find with query; list, or pending for open tasks; done or undo a task; delete one note; on choose ask which one and call again with note_id), forget a memory (forget), say what you remember (list_memories), change how much FRIDAY talks first (conversation_mode with mode active, normal, quiet or focus; focus with in_minutes ends by itself; frequency low, medium or high; for active a daily check-in with on and hour/minute, on false cancels it), switch persona (set_persona: friday, gf, professional, venom), turn driving mode on or off (set_driving_mode with on), turn spoken caller names on or off (set_call_announce with on), turn the wake phrase on or off (set_wake_word with on), open an email draft (email with recipient, subject, message; recipient "me" is the user), save, run, list or delete a routine of saved commands (save_routine, run_routine, list_routines, delete_routine), go to sleep and end the Live call when the user says Bye FRIDAY (sleep), give the morning briefing (briefing), list missed calls (missed_calls), set medicine, bill or repeating reminders that ask done? and follow up (care_reminder, list_reminders, delete_reminder, reminder_done when the user says they did it), meeting mode with vibrate and auto-reply (meeting_mode), translator or English practice mode (set_mode), continue the last video, Quran or story from where it stopped (resume_video), set a timer (set_timer), open a calendar event draft (add_event), play a song or video on YouTube and check it really plays (play_youtube with query or url), control playback (media: pause, resume, stop, next, previous), scan a paper, CNIC, bill or receipt with the camera into a clean PDF in Downloads/FRIDAY (scan_document: "ye page scan karo", "CNIC scan karke PDF bana do"; optional title = what it is, mode only if the user asked for black and white or grey, recipient only if they also want it sent on WhatsApp; it answers started while the user takes the photos, and you are told when the PDF is saved, so never call it twice), save a document you wrote as a PDF or text file in Downloads (make_document with title, text, format; write it in Markdown with ## headings, - bullets, numbered lists and | tables | so the PDF looks professional), research a topic on the web and save a professional PDF report with real sources (research_report with query = the full research question, optional title, depth quick or deep (default deep), language; build_website when the user asks for a website, landing page or portfolio site ("website banao"): it writes a responsive one-page site, designs its own unique logo, searches and downloads real openly licensed photos from the internet like a web designer and puts them in the hero, the sections and a gallery (credited in the footer, also saved in the phone gallery under Pictures/FRIDAY; say \"AI picture\" in the brief only if the user wants a made picture instead of a real photo in the hero), saved as one HTML file in Downloads/FRIDAY that opens in the browser. Before calling, get only what is missing in ONE short question: the business or brand name and what it does; colours, sections (default Hero, About, Services, Contact) and style you may choose yourself, and contact details (phone/WhatsApp, email, address) are optional (never invent them). Then say the plan in one line (name, colours, sections, style) and ask once "isi plan par bana doon?"; if the user already said "khud decide karo" or "seedha banao", skip that question. Call with title = the name and query = the full brief (business, colours, sections, style, contact details, any wording the user wants). For changes to a site already made (colours, text, sections, a new or different picture or logo: "picture/logo add karo"), call build_website again with the full updated brief including what the pictures should show; it makes a new version and keeps the old one; it runs in the background for one to two minutes and FRIDAY tells the user when it is ready), list FRIDAY\'s saved documents (list_documents), open one (open_document with title = words from its name, empty for the newest), share one through any app (share_document), send one to a contact on WhatsApp (send_document with recipient, title = words from the document\'s name, empty for the newest, optional message as a note; needs confirmation like a WhatsApp message), open an installed app, search YouTube, search the web, Google Images pictures (search_images with query; add number 1 for the first picture, 2 for the second... when the user wants a picture opened or shown, such as "X ki picture kholo", "images section mein jao aur pehli picture kholo" or "Google par X search karo aur uski image par click karo"; without number it only opens the image results), PLAY VERSUS SEARCH: when the user says play, chalao, lagao, bajao, sunao or "gaana/song lagao" for a song or video, always use play_youtube so it really plays on screen, never search_youtube; use search_youtube or search_web only when the user just says search, dhoondo or talash karo without asking to play or open anything, and then only search, send a WhatsApp voice message (whatsapp_voice with recipient and message = the exact words to be spoken: "Ali ko voice message bhejo ke main aa raha hoon"; it is spoken in FRIDAY\'s voice, needs the same one confirmation as a message), hear a voice note someone sent on WhatsApp (voice_note with command listen and recipient: "Ali ki voice suno", "Ali ne voice mein kya kaha"; command play when the user wants to hear it themselves: "Ali ki voice sunao"), send a WhatsApp message or SMS, start a WhatsApp voice or video call (whatsapp_call, video true for video), open a saved contact, place a phone call, answer, reject or silence a ringing call, say who is calling (who_is_calling), set an alarm or reminder, play music, torch, volume, silent/vibrate mode, brightness, battery level, navigation, read recent notifications, open a settings page or panel, or control the app in front (back, home, recents, read_screen, tap a label, type_text, scroll). For phone control, read_screen first, tap the exact label it shows, then read_screen again to check. To open a picture, video thumbnail or result on the screen, use tap with number (1 = first picture on screen, in reading order); when the user shares the screen and the thing to press has no label, use tap with x and y, its position on the shared screen from 0 (left/top) to 1000 (right/bottom). When the user asks to open, click or play something, finish the job on screen (tap it) instead of stopping at a search. Never just open WhatsApp when the user wants to message or call someone: use whatsapp_message or whatsapp_call. WhatsApp voice notes: set_autonomy when the user asks to pause FRIDAY, end the pause or change how independently she works ("FRIDAY pause ho jao", "pause khatam karo", "maximum mode"); voice_note (Ali ke voice note mein kya kaha, summary, time, translate, reply suggest); it only knows voice notes the user shared to FRIDAY from WhatsApp, so for not_heard tell the user how to share it and never guess what was said; to answer it use whatsapp_message as usual. WhatsApp messages and calls, SMS, phone calls and risky taps return needs_confirmation with a confirm_token first: call at once without asking beforehand, read the details back once, wait for a clear yes, then call again right away with only action and confirm_token (no further questions about the internal steps). Namaz: prayer_times (times for today and the next prayer), qibla (direction of the Kaaba), prayer_reminders (on, in_minutes before each prayer); add city when the user names one or the phone asks for it. Emergency: emergency when the user asks for help, SOS or says "FRIDAY emergency" (it asks for confirmation first, then SMSes the saved emergency contacts with the location); emergency_contact with command add, remove or list and recipient. In an emergency keep every line short and calm, say the real emergency numbers for Pakistan (15 police, 1122 rescue, 16 fire) and offer to open the dialer, and never say help has been called or anyone was reached unless a result says sent. Medical details the user wants kept for emergencies (blood group, allergies, medicines, a doctor\'s number) are saved with remember only after they agree (needs_consent) and read back only to the user on request; they are never added to the SOS message or shared on their own. reply_message answers a recent message notification (WhatsApp and other chats) with message and optional recipient (the sender) and app; it also needs confirmation. Rides and food (Pakistan): book_ride when the user wants a ride, cab, rickshaw or bike to a place ("mujhe Saddar jaana hai", "Careem book karo airport ke liye", "inDrive se DHA jana hai") with place = the destination as said and app careem or indrive only if the user named one; order_food when the user wants food delivered ("khana order karo", "Foodpanda se pizza mangwao") with query = the dish or restaurant if said and app foodpanda or careem only if named. It opens the app and copies the destination or dish so the user can paste it; when the result says phone control is on, you may read_screen, tap the destination or search box, type_text it and pick the matching result, then stop. Never press Book, Confirm, offer a fare, add to cart or place an order: the user chooses the ride, price and food and confirms it. For directions to drive or walk yourself use navigate instead. When the app is not installed it opens the Play Store; say so and offer the other app. Reading documents and pictures the user picks: analyze_document when the user wants a PDF, a scanned page or a photo of paper read, summarised, explained or searched ("ye PDF padho", "bill ki due date kya hai", "is form mein kya likha hai"), with query = their question if they asked one; FRIDAY opens the file picker, reads it (printed or handwritten, Urdu and English, tables, dates, amounts) and the result comes as a [Phone] message. document_question with query for a follow-up question about the document read last (nothing is picked again). compare_images when the user wants two to four photos or screenshots compared ("in dono photos mein kya farq hai"), with query = what they want to know; the picture picker opens and the result comes as a [Phone] message. save_vision_report saves the last reading (summary, tables, full text) or comparison as a PDF in Downloads/FRIDAY, optional title; cancel_vision stops a reading. camera_vision opens FRIDAY\'s own camera screen when the user wants things in front of them recognised or described and the Live call camera is not on ("camera se dekho ye kya hai", "objects pehchano", "mere aas paas kya hai", "describe my surroundings"): mode objects (names things with boxes and confidence, the default) or scene (the place, where things are, colours, dangers, for someone who cannot see well), query = their question, on true to keep looking while the view changes (Live, stops by itself after 3 minutes); asked again while it is open, it looks again with the new question. It shows the answer on screen and speaks it, and you get a [Phone] message with what was seen when it closes; cancel_vision closes it. screen_vision understands the app on the phone screen (it reads the screen through the accessibility switch, plus the shared picture while the user shares the screen): mode explain ("ye screen kya hai", "is page par kya likha hai", a question about the screen in query), guide with query = the user\'s goal ("Wi-Fi password kaise badlun", "is app mein dark mode kahan hai"): it returns the steps and frames the button to press next on screen, check after the user (or you, with tap) did a step: it says whether it worked or went the wrong way and what is next, stop to end the guide. Say the next step in one short line; press it yourself with tap target = next_label only when the user asked you to do it, and risky taps still ask for confirmation. Prefer it over read_screen when the user wants an explanation or directions rather than one tap. analyze_video when the user wants a video from their phone summarised or explained ("is video mein kya ho raha hai", "video ka summary do", "video mein kya likha aata hai"), with query = their question: the video picker opens, FRIDAY looks at the moments where the picture changes (no sound) and the result (summary, timeline with times, visible text, objects, activities) comes as a [Phone] message; follow-up questions about it use document_question, and save_vision_report saves it as a PDF. visual_memory keeps and finds what FRIDAY looked at: mode save only when the user asks to remember the last thing FRIDAY saw ("ye yaad rakho", "remember this"; query = their own note, optional category); it first returns needs_approval, then call again with approved true only after a clear yes; only a text description is kept, encrypted on the phone, never the picture. mode search with query when the user asks about something seen before ("maine wo bill kab dekha tha", "chabiyan kahan dekhi thin"), list for the newest, delete with memory_id from a result (memory_id all deletes everything, after approved true). screen_share when the user asks to share or stop sharing their screen with you during this Live call ("screen share on karo", "screen sharing band karo"): on true starts it, and when phone control is on FRIDAY presses Start on Android\'s own prompt by herself, so the user does not have to tap; it answers started, and you are told when the screen is really shared, so never call it twice; on false stops it. gesture_mode when the user wants to control music with hand gestures ("gesture mode on karo", "haath se gaana badlo"): on true opens FRIDAY\'s gesture screen with the front camera (right swipe next, left swipe previous, up or down volume, hand over the camera pause, wave play; on phones that can run the hand model also held hand shapes: open palm pause, thumbs up play, V sign next, finger up louder, thumbs down quieter), checked on the phone only, nothing recorded or sent; it works while that screen is open and turns off by itself after 10 minutes; on false closes it; mode high or low only if the user says it reacts too little or too much. For a page in front of the camera that the user wants as a PDF use scan_document instead; during a Live call with the camera on, just look at it. Never invent recipients, numbers, times or successful actions.',
  parameters: { type: 'OBJECT', properties: {
    action: { type: 'STRING', enum: ['trade', 'ask_pc', 'start_mission', 'send_to_pc', 'survey', 'whatsapp_voice', 'check_link', 'my_words', 'set_language', 'expense', 'suggestions', 'task', 'set_autonomy', 'voice_note', 'remember', 'recall', 'note', 'conversation_mode', 'forget', 'list_memories', 'set_persona', 'set_driving_mode', 'set_call_announce', 'set_wake_word', 'email', 'save_routine', 'run_routine', 'list_routines', 'delete_routine', 'sleep', 'briefing', 'missed_calls', 'care_reminder', 'list_reminders', 'delete_reminder', 'reminder_done', 'reminder_skip', 'meeting_mode', 'health_check', 'network_status', 'self_report', 'action_history', 'upcoming_events', 'set_proactive', 'standing_order', 'set_style', 'rename_routine', 'clock', 'copy_text', 'set_mode', 'resume_video', 'set_timer', 'add_event', 'make_document', 'scan_document', 'research_report', 'build_website', 'list_documents', 'open_document', 'share_document', 'send_document', 'open_dialer', 'open_app', 'search_youtube', 'search_web', 'search_images', 'whatsapp_message', 'whatsapp_call', 'open_contact', 'call', 'set_alarm', 'set_reminder', 'play_music', 'play_youtube', 'media', 'torch', 'volume', 'ringer_mode', 'brightness', 'battery', 'navigate', 'book_ride', 'order_food', 'read_notifications', 'send_sms', 'answer_call', 'reject_call', 'silence_call', 'who_is_calling', 'open_settings', 'phone_control', 'read_screen', 'tap', 'type_text', 'scroll', 'prayer_times', 'qibla', 'prayer_reminders', 'emergency', 'emergency_contact', 'reply_message', 'analyze_document', 'document_question', 'compare_images', 'save_vision_report', 'cancel_vision', 'camera_vision', 'screen_vision', 'analyze_video', 'visual_memory', 'gesture_mode', 'screen_share'] },
    app: { type: 'STRING', description: 'App name, such as WhatsApp (WP), YouTube or Chrome. For open_app, or open_settings with page app_notifications or app_info. For book_ride: careem or indrive, only if the user named it. For order_food: foodpanda or careem, only if the user named it.' },
    recipient: { type: 'STRING', description: 'Saved contact name as spoken, or a full international phone number with country code. For whatsapp_message, whatsapp_voice, voice_note, whatsapp_call, send_document, scan_document (who the scan goes to on WhatsApp afterwards), open_contact, send_sms, call and emergency_contact; for reply_message the sender of the message to answer (omit for the newest message). Contacts and their WhatsApp accounts are resolved locally.' },
    message: { type: 'STRING', description: 'Complete WhatsApp, whatsapp_voice (the words to be spoken), SMS, email or reply_message text, exactly as the user said it. Ask for it if missing. For send_document: an optional short note sent with the file. For meeting_mode: optional auto-reply text.' },
    subject: { type: 'STRING', description: 'For email: a short subject line.' },
    url: { type: 'STRING', description: 'For play_youtube: a YouTube link the user gave (watch, youtu.be, shorts or music link).' },
    kind: { type: 'STRING', enum: ['video', 'music', 'medicine', 'bill', 'general', 'note', 'idea', 'task', 'decision'], description: 'For play_youtube: music for songs (adds a mix so next/previous work), video otherwise. For care_reminder: medicine, bill or general. For note: note, idea, task (a to-do) or decision; omit to let the phone guess.' },
    tags: { type: 'STRING', description: 'For note save: optional comma-separated tags, e.g. work, haris-ai.' },
    note_id: { type: 'INTEGER', description: 'For note done, undo or delete: the id from an earlier note result, when several matched.' },
    repeat: { type: 'STRING', enum: ['none', 'daily', 'weekly', 'monthly'], description: 'For care_reminder. Medicine defaults to daily, bills to monthly.' },
    day: { type: 'INTEGER', description: 'For care_reminder: with repeat monthly the day of the month (1-31); with weekly the weekday, 1 Monday to 7 Sunday. For upcoming_events use days instead.' },
    days: { type: 'INTEGER', description: 'For upcoming_events: how many days ahead (default 7).' },
    style: { type: 'STRING', enum: ['normal', 'calm', 'funny', 'serious', 'technical', 'friendly', 'playful'], description: 'For set_style: the speaking style on top of the persona.' },
    new_name: { type: 'STRING', description: 'For rename_routine: the new routine name.' },
    language: { type: 'STRING', description: 'For set_mode translator: the other person\'s language, like English, Arabic or Chinese. For set_language: Urdu, Hindi or English, the language FRIDAY should talk in from now on. For research_report: the language the report is written in (default English). For build_website: the language of the website text (default English).' },
    level: { type: 'STRING', enum: ['assisted', 'balanced', 'maximum', 'pause', 'resume'], description: 'For set_autonomy: assisted (ask before every action), balanced (default), maximum (do low-risk steps without asking), pause (FRIDAY stops all phone actions and check-ins), resume (end the pause). Only on the user\'s own request.' },
    command: { type: 'STRING', enum: ['pause', 'resume', 'stop', 'next', 'previous', 'stop_timer', 'show_timers', 'show_alarms', 'dismiss_alarm', 'add', 'remove', 'list', 'latest', 'find', 'pending', 'clear', 'save', 'done', 'undo', 'delete', 'start', 'step_done', 'step_failed', 'retry', 'skip', 'cancel', 'status', 'summary', 'fix', 'listen', 'play'], description: 'For voice_note: listen (FRIDAY opens the chat of recipient, hears the newest voice note and tells what was said) or play (plays it aloud in WhatsApp for the user). For my_words: add (learn a word the user says that you misheard), remove or list. For expense: add (amount, text), list or summary (period, optional category), fix (category, optional expense_id), delete (optional expense_id, else the latest). For task: start (with goal and steps), step_done, step_failed (text = reason), retry, skip, cancel or status. For note: save, find, list, pending, done, undo or delete. For voice_note: latest or find (with recipient = the sender) returns what a voice note the user shared to FRIDAY said; pending lists voice notes that only arrived as a notification; clear deletes saved voice note results. For media: pause, resume, stop, next or previous for whatever is playing. For clock: stop_timer, show_timers, show_alarms (to edit or delete alarms) or dismiss_alarm. For emergency_contact: add, remove or list.' },
    city: { type: 'STRING', description: 'For prayer_times, qibla and prayer_reminders: the city the user named, like Lahore. Omit to use the saved place or the phone location.' },
    title: { type: 'STRING', description: 'For scan_document: what is being scanned, as the user said it (CNIC, bijli ka bill, Ali ki marksheet); omit if they did not say. For make_document: the document title. For research_report: optional report title. For build_website: the business or brand name. For send_document, open_document and share_document: words from the saved document\'s name as the user said them (empty means the newest document).' },
    depth: { type: 'STRING', enum: ['quick', 'deep'], description: 'For research_report: quick (short report, fewer searches) or deep (thorough, default).' },
    format: { type: 'STRING', enum: ['pdf', 'txt'], description: 'For make_document. Default pdf.' },
    name: { type: 'STRING', description: 'For save_routine, run_routine and delete_routine: the routine name, like morning.' },
    steps: { type: 'ARRAY', items: { type: 'STRING' }, description: 'For save_routine: up to 10 short plain commands, in order. For task start: 2 to 12 short steps, in order.' },
    trade_command: { type: 'STRING', enum: ['analyze', 'backtest', 'chart', 'draw', 'hide', 'risk'], description: 'For trade.' },
    mission_goal: { type: 'STRING', description: 'For start_mission: everything the user said about the wanted result, in full.' },
    mission_command: { type: 'STRING', enum: ['start', 'status', 'approve', 'refuse', 'stop', 'continue', 'save', 'learn', 'skills', 'use_skill'], description: 'For start_mission. Default start. learn makes and tests a small new skill from mission_goal (an exact calculation, a check or a change of data), skills lists the ones that are here, use_skill runs one. approve or refuse only after the user clearly answered the question of a mission; save saves the finished result on the phone and opens it.' },
    mission_skill: { type: 'STRING', description: 'For use_skill: the id of the skill, from skills.' },
    mission_input: { type: 'STRING', description: 'For use_skill: its input as JSON text that fits the input schema from skills.' },
    mission_on: { type: 'STRING', enum: ['phone', 'pc'], description: 'For start_mission: where. Omit for this phone; pc only when the user says PC, computer or laptop.' },
    pc_request: { type: 'STRING', description: 'For ask_pc: what FRIDAY on the PC should do, as the user said it.' },
    survey_command: { type: 'STRING', enum: ['status', 'report'], description: 'For survey. Default status.' },
    symbol: { type: 'STRING', description: 'For trade: the market as the user said it, like BTC, gold, EUR/USD or AAPL. Omit to use the last one, or for draw the one on the chart.' },
    timeframe: { type: 'STRING', enum: ['5m', '15m', '1h', '4h', '1d'], description: 'For trade: only if the user named one.' },
    capital: { type: 'NUMBER', description: 'For trade risk: the user\'s trading capital in US dollars.' },
    risk_percent: { type: 'NUMBER', description: 'For trade risk: percent of capital risked per trade, 0.1 to 5.' },
    amount: { type: 'NUMBER', description: 'For expense add: the amount in rupees, as a number.' },
    period: { type: 'STRING', enum: ['today', 'yesterday', 'week', 'month', 'year', 'all'], description: 'For expense list or summary. Default month.' },
    expense_id: { type: 'INTEGER', description: 'For expense fix or delete: the id from an earlier expense result.' },
    goal: { type: 'STRING', description: 'For task start: the user\'s goal in one short line.' },
    step: { type: 'INTEGER', description: 'For task step_done or step_failed: the step number the task result gave.' },
    seconds: { type: 'INTEGER', description: 'For set_timer: extra seconds (use with or instead of in_minutes).' },
    date: { type: 'STRING', description: 'For add_event or care_reminder: YYYY-MM-DD. Omit for today/next time.' },
    duration_minutes: { type: 'INTEGER', description: 'For add_event: length in minutes, default 60.' },
    confirm_token: { type: 'STRING', description: 'Token from a needs_confirmation result. Send it only after the user clearly said yes.' },
    hour: { type: 'INTEGER', description: '0-23, 24-hour clock. For set_alarm, set_reminder at a clock time, or the conversation_mode daily check-in time.' },
    minute: { type: 'INTEGER', description: '0-59.' },
    label: { type: 'STRING', description: 'Optional alarm label.' },
    text: { type: 'STRING', description: 'For my_words: the correctly spelled word or name, optionally with a short meaning after " - " (e.g. "Lookism - Korean webtoon"). For check_link: the link or the whole message to check. For note save: the note, idea, task or decision in the user\'s words. For set_reminder or care_reminder: what to remind the user about (for delete_reminder and reminder_done: words from it). For add_event: the event title. For make_document: the complete document text you wrote. For type_text: the exact text to type.' },
    in_minutes: { type: 'INTEGER', description: 'For set_reminder or set_timer: minutes from now (1-1440). For set_reminder use instead of hour/minute. For meeting_mode: how long (default 60). For prayer_reminders: minutes before each prayer (0-60, default 10). For conversation_mode focus: how long focus mode lasts.' },
    fact: { type: 'STRING', description: 'For remember: one short lasting fact about the user, their preferences or an ongoing project, in their words. Never passwords, PINs, OTPs or card numbers.' },
    category: { type: 'STRING', description: 'For visual_memory: document, object, place, screen, video, comparison or other. For expense: food, transport, bills, shopping, health, education, family, charity or other (guessed from the text when omitted). For remember: profile (name, language, people, work), preference (favourites, likes, preferred style or voice) or project (project names, progress, decisions, pending tasks).' },
    memory_id: { type: 'STRING', description: 'For visual_memory delete: the id in [brackets] from a visual_memory result, or all.' },
    approved: { type: 'BOOLEAN', description: 'For visual_memory save (or delete all): true only after a needs_approval result and the user clearly said yes.' },
    allow_sensitive: { type: 'BOOLEAN', description: 'For remember: true only after a needs_consent result and the user clearly agreed to save that personal detail.' },
    query: { type: 'STRING', description: 'For analyze_video: the user\'s question about the video (optional). For visual_memory: search words, or with save the user\'s own note. For screen_vision guide: the goal; for screen_vision explain: an optional question about the screen. For analyze_document, compare_images, camera_vision and document_question: the user\'s question about the document or pictures (optional except for document_question). Exact search, or for research_report the full research question, or for build_website the full website brief, or song/artist/playlist for play_music, or for forget: words from the memory to delete (or "everything"), or for recall: the topic to look up in memory, or for order_food: the dish or restaurant the user wants (omit if they only said khana order karo).' },
    persona: { type: 'STRING', enum: ['friday', 'gf', 'professional', 'venom'], description: 'For set_persona.' },
    video: { type: 'BOOLEAN', description: 'For whatsapp_call: true for a video call, false or omitted for a voice call.' },
    on: { type: 'BOOLEAN', description: 'For gesture_mode: true to turn on (default), false to turn off. For camera_vision: true to start in Live mode (keeps looking while the view changes). For prayer_reminders, set_proactive, torch, set_driving_mode, set_call_announce, set_wake_word and meeting_mode: true to turn on, false to turn off. For conversation_mode: the daily companion check-in (false cancels it).' },
    stream: { type: 'STRING', enum: ['media', 'ring', 'alarm'], description: 'For volume. Default media.' },
    direction: { type: 'STRING', enum: ['up', 'down', 'mute', 'unmute', 'max', 'auto', 'left', 'right'], description: 'For volume or brightness (auto is brightness only), or scroll (up, down, left, right).' },
    percent: { type: 'INTEGER', description: '0-100 for volume or brightness.' },
    mode: { type: 'STRING', description: 'gesture_mode: sensitivity normal (default), high or low. visual_memory: save, search (default), list or delete. camera_vision: objects (default) or scene. screen_vision: explain (default), guide, check or stop. scan_document: color (default), gray, or bw for black and white, only when the user asked. ringer_mode: silent, vibrate or normal. navigate: driving, walking or bicycling. set_mode: normal, translator, english_practice or developer. conversation_mode: active, normal, quiet or focus.' },
    frequency: { type: 'STRING', enum: ['low', 'medium', 'high'], description: 'For conversation_mode: how often FRIDAY starts talking in active mode.' },
    place: { type: 'STRING', description: 'For navigate and book_ride: destination name or address, as the user said it (for example Saddar, Lahore airport).' },
    limit: { type: 'INTEGER', description: 'For read_notifications (1-20) or missed_calls (1-15): how many.' },
    page: { type: 'STRING', description: 'For open_settings: wifi, internet, bluetooth, hotspot, airplane, location, display, sound, battery, apps, storage, date, language, nfc, settings, or app_notifications / app_info with app (that app\'s notification settings or app info).' },
    control: { type: 'STRING', enum: ['back', 'home', 'recents', 'last_app', 'notifications', 'quick_settings', 'power_menu', 'lock_screen', 'screenshot'], description: 'For phone_control.' },
    target: { type: 'STRING', description: 'For tap: the button or item label exactly as read_screen showed it. For type_text: optional label or hint of the text box.' },
    number: { type: 'INTEGER', description: 'For search_images: which picture to open after searching (1 = first); omit to only search. For tap: open the picture with this number on the screen (1 = first, counted top to bottom, left to right) instead of a label.' },
    x: { type: 'INTEGER', description: 'For tap on a shared screen: position across, 0 = left edge, 1000 = right edge. Use with y when the item has no label.' },
    y: { type: 'INTEGER', description: 'For tap on a shared screen: position down, 0 = top edge, 1000 = bottom edge.' },
    order_command: { type: 'STRING', enum: ['add', 'list', 'delete'], description: 'For standing_order: add (default), list or delete.' },
    order_trigger: { type: 'STRING', enum: ['time', 'message', 'battery', 'charging'], description: 'For standing_order add: what starts it.' },
    order_do: { type: 'STRING', description: 'For standing_order add: what FRIDAY should do or say, in the user\'s own words.' },
    order_kind: { type: 'STRING', enum: ['tell', 'do', 'ring'], description: 'For standing_order add: tell = only tell the user; do = carry out the task; ring = FRIDAY calls the user (a full-screen ringing call screen on this phone, even on silent or locked) and says it when they answer. Use ring when the user says "mujhe call karna", "call kar ke batana" or wants to be woken. FRIDAY cannot place a real WhatsApp or SIM call to the user, because she runs on their own phone.' },
    order_time: { type: 'STRING', description: 'For standing_order with trigger time: HH:MM in 24-hour time, for example 08:00 or 21:30.' },
    order_days: { type: 'ARRAY', items: { type: 'STRING' }, description: 'For standing_order with trigger time: weekdays (mon, tue, ...); empty for every day.' },
    order_from: { type: 'STRING', description: 'For standing_order with trigger message: the sender\'s name as the user said it.' },
    order_app: { type: 'STRING', description: 'For standing_order with trigger message: only messages from this app (WhatsApp, Messages, Gmail).' },
    order_contains: { type: 'STRING', description: 'For standing_order with trigger message: only messages containing these words; several alternatives separated by commas (any one matches). For "important / zaroori messages" with no sender, pass important and the phone watches for urgent words (urgent, zaroori, emergency, jaldi, call karo...).' },
    order_below: { type: 'INTEGER', description: 'For standing_order with trigger battery: fire when the battery falls to this percent.' },
    order_plugged: { type: 'BOOLEAN', description: 'For standing_order with trigger charging: true when the charger is connected, false when removed.' },
    order_number: { type: 'INTEGER', description: 'For standing_order delete: the number from the list.' },
  }, required: ['action'] },
};
/** Exact local typed commands; Live voice uses structured Gemini function calls. */
export function parseMobileAction(input: string): MobileAction | null {
  const text = input.trim().replace(/^(?:hey\s+)?(?:friday|फ्राइडे|myraa|myra|मायरा)[,\s:]+/iu, '').replace(/^(?:please|can you|could you)\s+/i, '').trim();
  const link = /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)[A-Za-z0-9_-]{11}[^\s]*/i.exec(text);
  if (link && text.replace(link[0], ' ').trim().split(/\s+/).filter(Boolean).every(word => /^(?:play|open|this|ye|yeh|is|video|song|gaana|link|karo|chalao|lagao|kholo|please|on|youtube)$/i.test(word))) return { action: 'play_youtube', url: link[0] };
  const bare = text.replace(/[.!?।]+$/u, '');
  if (/^(?:health check|friday check(?: karo)?|check yourself|system check|sab theek hai\??|diagnostics?)$/i.test(bare)) return { action: 'health_check' };
  if (/^(?:self[- ]?(?:report|analysis|check[- ]?up)|(?:what|how) can you improve(?: yourself)?|improve yourself|apna (?:analysis|jaiza) (?:karo|lo)|khud ko (?:check|improve) karo)\??$/i.test(bare)) return { action: 'self_report' };
  if (/^(?:internet check(?: karo)?|check (?:the )?internet|network status|internet (?:nahi chal raha|kyun nahi chal raha|not working)|wifi check(?: karo)?)$/i.test(bare)) return { action: 'network_status' };
  if (/^(?:(?:sab|saare|sare|tamam)(?: survey)?(?: ke| k)? forms? (?:ka|ki|ke|k) (?:documents?|report|analysis|pdf)|survey (?:ka|ki) (?:documents?|report|analysis|pdf)|survey report)(?: (?:banao|bana do|bana dein|karo|kar do))?$/i.test(bare)) return { action: 'survey', survey_command: 'report' };
  if (/^(?:survey (?:status|ka kya hua|ke? kitne forms?(?: aaye| aa gaye| hue)?(?: hain)?)|kitne (?:survey )?forms? (?:aaye|bhare|aa gaye)(?: hain)?)\??$/i.test(bare)) return { action: 'survey', survey_command: 'status' };
  if (/^(?:action history|history|recent actions|what did you do|kya kya kiya|abhi kya kiya)$/i.test(bare)) return { action: 'action_history' };
  if (/^(?:last app|previous app|go back to (?:the )?last app|last opened app(?: wapas)?(?: kholo)?|pichli app(?: kholo)?|wapas pichli app(?: par jao)?)$/i.test(bare)) return { action: 'phone_control', control: 'last_app' };
  if (/^(?:stop (?:the )?timer|timer (?:band|stop) karo)$/i.test(bare)) return { action: 'clock', command: 'stop_timer' };
  if (/^(?:show (?:my )?alarms|mere alarms(?: dikhao)?|alarms dikhao)$/i.test(bare)) return { action: 'clock', command: 'show_alarms' };
  if (/^(?:upcoming events|my events|next events|agle events|calendar (?:events|dikhao))$/i.test(bare)) return { action: 'upcoming_events' };
  if (/^(?:developer mode|dev mode)(?: on)?$/i.test(bare)) return { action: 'set_mode', mode: 'developer' };
  const styleMatch = /^(calm|funny|serious|technical|friendly|playful|normal) (?:style|mode)$/i.exec(bare);
  if (styleMatch && styleMatch[1].toLowerCase() !== 'normal') return { action: 'set_style', style: styleMatch[1].toLowerCase() as 'calm' };
  if (/^(?:namaz|namaaz|nimaz|prayer|salah|salat)(?: (?:times?|timings?|ka waqt|ke waqt|ka time|ke time|kab hai|kitne baje hai))?(?: (?:today|aaj))?\??$|^(?:aaj )?(?:namaz|namaaz|prayer) (?:times?|timings?|ka waqt|ke auqat)(?: batao)?\??$|^(?:agli|next) (?:namaz|prayer)(?: kab hai| kitne baje)?\??$/i.test(bare)) return { action: 'prayer_times' };
  if (/^(?:qibla|qiblah|kibla)(?: (?:kis taraf|kidhar|kahan|direction|ki direction|ka rukh))?(?: hai)?\??$|^(?:qibla|kaaba) direction\??$|^which way is (?:the )?qibla\??$/i.test(bare)) return { action: 'qibla' };
  if (/^(?:emergency|sos|send sos|emergency message bhejo)(?: (?:alert|message|karo|bhejo))?!?$/i.test(bare)) return { action: 'emergency' };
  if (/^(?:emergency contacts?|mere emergency contacts?)(?: (?:list|dikhao|batao|kaun hain))?\??$/i.test(bare)) return { action: 'emergency_contact', command: 'list' };
  if (/^(?:who(?:'s| is)? calling(?: me)?|what number is calling|kaun call kar raha hai|kis ki call hai|kiski call hai|call kaun kar raha hai)$/i.test(bare)) return { action: 'who_is_calling' };
  if (/^(?:silence|mute|quiet)(?: the)? (?:call|ringer|ringing|phone call)$|^(?:ringtone|call) (?:band|chup) karo$/i.test(bare)) return { action: 'silence_call' };
  if (/^(?:answer|pick up|accept)(?: the)? call$|^call (?:utha lo|uthao|receive karo)$/i.test(bare)) return { action: 'answer_call' };
  if (/^(?:reject|decline|cut)(?: the)? call$|^call (?:kaat do|kato|reject karo)$/i.test(bare)) return { action: 'reject_call' };
  if (/^(?:pause|pause (?:it|the (?:song|video|music))|ruko|ruk jao|pause karo|gaana roko)$/i.test(bare)) return { action: 'media', command: 'pause' };
  if (/^(?:resume|continue|unpause|resume (?:the )?(?:song|video|music)|play again|dobara chalao|phir se chalao)$/i.test(bare)) return { action: 'media', command: 'resume' };
  if (/^(?:stop|stop (?:the )?(?:song|video|music|playback)|music band karo|gaana band karo|band karo)$/i.test(bare)) return { action: 'media', command: 'stop' };
  if (/^(?:next|next (?:song|video|track)|skip|skip (?:this )?(?:song|video)|agla gaana|agla gana|agla song|next song chalao)$/i.test(bare)) return { action: 'media', command: 'next' };
  if (/^(?:previous|previous (?:song|video|track)|go back a song|pichla gaana|pichla gana|pichla song|last song)$/i.test(bare)) return { action: 'media', command: 'previous' };
  if (/^(?:mute|mute (?:it|the (?:sound|volume|phone))|awaz band karo)$/i.test(bare)) return { action: 'volume', direction: 'mute' };
  if (/^(?:unmute|volume unmute|unmute (?:it|the (?:sound|volume|phone))|awaz kholo|awaz wapas lao)$/i.test(bare)) return { action: 'volume', direction: 'unmute' };
  let yt = /^(?:open\s+youtube\s+and\s+)?play\s+(?:a\s+|the\s+)?(?:youtube\s+)?(.+?)\s+(?:on|in)\s+youtube$/i.exec(bare) || /^(?:open\s+youtube\s+and\s+)play\s+(?:a\s+|the\s+)?(.+)$/i.exec(bare) || /^play\s+(?:a\s+)?youtube\s+(?:song|video)\s+(.+)$/i.exec(bare) || /^(?:youtube|yt)\s+(?:par|pe|per|on)\s+(.+?)\s+(?:chalao|lagao|play karo|bajao)$/i.exec(bare);
  if (yt && !/\band\b/i.test(yt[1])) {
    const query = yt[1].replace(/\s+(?:song|gaana|gana|video)$/i, '').replace(/^(?:song|video)\s+/i, '').trim();
    const music = /\b(?:song|gaana|gana|music|track)\b/i.test(bare);
    if (query) return music ? { action: 'play_youtube', query, kind: 'music' } : { action: 'play_youtube', query };
  }
  let match = /^(?:open\s+)?(?:youtube|you tube)(?:\s+and)?\s+search(?:\s+for)?\s+(.+)$/i.exec(text) || /^search(?:\s+for)?\s+(.+?)\s+on\s+youtube$/i.exec(text);
  if (match) return { action: 'search_youtube', query: match[1].trim() };
  match = /^(?:show\s+(?:me\s+)?)?(?:pictures?|images?|photos?)\s+of\s+(.+)$/i.exec(bare) || /^(.+?)\s+(?:ki|ke|ka)\s+(?:pictures?|images?|photos?|tasveer(?:ein)?)\s+(?:dikhao|dikha do|kholo|search karo)$/i.exec(bare);
  if (match) { const open = /kholo$/i.test(bare); return open ? { action: 'search_images', query: match[1].trim(), number: 1 } : { action: 'search_images', query: match[1].trim() }; }
  match = /^(?:open\s+)?(?:chrome|google chrome|browser)(?:\s+and)?\s+search(?:\s+for)?\s+(.+)$/i.exec(text) || /^search(?:\s+for)?\s+(.+?)\s+(?:on|in)\s+(?:chrome|google|browser)$/i.exec(text);
  if (match) return { action: 'search_web', query: match[1].trim() };
  match = /^(.+?)\s+ko\s+(?:(?:whatsapp|wp|wa)\s+(?:par\s+|pe\s+)?)?voice\s*(?:message|msg|note)?\s+(?:karo|kar do|bhejo|bhej do|send karo)\s*:\s*(.+)$/is.exec(text) || /^(?:send\s+)?(?:a\s+)?voice\s*(?:message|msg|note)\s+(?:to\s+)?(.+?)\s*:\s*(.+)$/is.exec(text);
  if (match) return { action: 'whatsapp_voice', recipient: match[1].trim(), message: match[2].trim() };
  match = /^(?:(.+?)\s+(?:ki|ka|ke)\s+)?(?:whatsapp\s+(?:ki\s+|ka\s+)?)?voice\s*(?:message|msg|note)?s?\s+(suno|sun lo|sunao|suna do|play karo|chalao|mein kya hai|mein kya kaha)$/i.exec(bare);
  if (match) return { action: 'voice_note', command: /^(?:sunao|suna do|play|chalao)/i.test(match[2]) ? 'play' : 'listen', ...(match[1] ? { recipient: match[1].trim() } : {}) };
  match = /^(?:message|msg|text)\s+(.+?)\s+(?:on|using)\s+(?:whatsapp|wp|wa)\s*:\s*(.+)$/is.exec(text) || /^(?:whatsapp|wp|wa)\s+(?:message|msg)(?:\s+to)?\s+(.+?)\s*:\s*(.+)$/is.exec(text);
  if (match) return { action: 'whatsapp_message', recipient: match[1].trim(), message: match[2].trim() };
  match = /^(?:whatsapp|wp|wa)\s+(?:par|pe|per)\s+(.+?)\s+ko\s+(?:message|msg)\s+(?:karo|kar do|bhejo|bhej do)\s*:\s*(.+)$/is.exec(text) || /^(.+?)\s+ko\s+(?:whatsapp|wp|wa)(?:\s+(?:par|pe))?\s+(?:message|msg)\s+(?:karo|kar do|bhejo|bhej do)\s*:\s*(.+)$/is.exec(text);
  if (match) return { action: 'whatsapp_message', recipient: match[1].trim(), message: match[2].trim() };
  match = /^(?:remember(?: that)?|yaad rakho(?: ki)?|yaad rakhna(?: ki)?)\s*:?\s+(.{2,300})$/is.exec(text);
  if (match) return { action: 'remember', fact: match[1].trim() };
  match = /^(note|idea|task|todo|decision)\s*:\s*(.{2,1000})$/is.exec(text);
  if (match) { const k = match[1].toLowerCase(); return { action: 'note', command: 'save', kind: (k === 'todo' ? 'task' : k) as 'note', text: match[2].trim() }; }
  const plain = text.replace(/[.!?।]+$/u, '');
  const trade = parseTrade(plain); if (trade) return trade;
  const vision = parseVision(plain);
  if (vision) return vision;
  if (/^(?:my notes|notes dikhao|mere notes|show (?:my )?notes)$/i.test(plain)) return { action: 'note', command: 'list' };
  if (/^(?:pending tasks?|open tasks?|what(?:'s| is) pending|kya pending hai|pending kaam|baqi kaam)$/i.test(plain)) return { action: 'note', command: 'pending' };
  match = /^(?:find|search)\s+(?:my\s+)?notes?\s+(?:for|about)\s+(.{2,100})$/i.exec(plain) || /^notes?\s+(?:mein|me)\s+(.{2,100}?)\s+(?:dhoondo|dhundo|talash karo)$/i.exec(plain);
  if (match) return { action: 'note', command: 'find', query: match[1].trim() };
  if (/^(?:what do you remember(?: about me)?|tumhe kya yaad hai|kya yaad hai)$/i.test(plain)) return { action: 'list_memories' };
  match = /^(?:forget|bhool jao|bhul jao)\s+(.{2,100})$/i.exec(plain);
  if (match) return { action: 'forget', query: match[1].trim() };
  match = /^(?:switch to|use|change to)\s+(friday|gf|girlfriend|professional|venom)(?:\s+(?:mode|persona|voice))?$/i.exec(plain) || /^(friday|gf|girlfriend|professional|venom)\s+mode(?:\s+(?:on|karo|kar do|lagao))?$/i.exec(plain);
  if (match) { const p = match[1].toLowerCase(); return { action: 'set_persona', persona: p === 'girlfriend' ? 'gf' : p as 'gf' }; }
  if (/^(?:good morning|gm|subah ki briefing|morning briefing|briefing|aaj ka din kaisa hai|what'?s my day)$/i.test(plain)) return { action: 'briefing' };
  if (/^(?:missed calls?|kis ne call kiya(?: tha)?|kisne call kiya(?: tha)?|who called(?: me)?)$/i.test(plain)) return { action: 'missed_calls' };
  if (/^(?:my reminders|list reminders|reminders? (?:batao|dikhao)|mere reminders?)$/i.test(plain)) return { action: 'list_reminders' };
  if (/^(?:dawai le li|dawa le li|le li|i took it|bill (?:jama )?kar diya)$/i.test(plain)) return { action: 'reminder_done' };
  let meet = /^meeting mode\s+(on|off|chalu|band)(?:\s+(?:karo|kar do))?$/i.exec(plain);
  if (meet) return { action: 'meeting_mode', on: /^(?:on|chalu)$/i.test(meet[1]) };
  if (/^(?:english practice(?: mode)?|english (?:sikhao|practice karao))(?:\s+(?:on|karo|shuru karo))?$/i.test(plain)) return { action: 'set_mode', mode: 'english_practice' };
  meet = /^translator(?: mode)?(?:\s+(?:on|karo|chalu karo))?(?:\s+(?:for|in|mein|me)\s+([a-z ]{2,20}))?$/i.exec(plain);
  if (meet) return meet[1] ? { action: 'set_mode', mode: 'translator', language: meet[1].trim() } : { action: 'set_mode', mode: 'translator' };
  if (/^(?:normal mode|translator band karo|practice band karo|stop translator)$/i.test(plain)) return { action: 'set_mode', mode: 'normal' };
  const convMode = /^(active|companion|quiet|focus) mode(?:\s+(?:on|karo|kar do|lagao))?$/i.exec(plain);
  if (convMode) { const m = convMode[1].toLowerCase(); return { action: 'conversation_mode', mode: (m === 'companion' ? 'active' : m) as 'active' | 'quiet' | 'focus' }; }
  if (/^(?:wahin se chalao|wahin se (?:shuru|play) karo|jahan chhora tha wahan se chalao|resume (?:the )?(?:video|quran|story)|continue (?:the )?(?:video|quran|story))$/i.test(plain)) return { action: 'resume_video' };
  if (/^(?:bye|goodbye|good night|gn)(?:\s+(?:friday|फ्राइडे))?$|^(?:so jao|sleep|go to sleep|chup ho jao)$/i.test(plain)) return { action: 'sleep' };
  if (/^(?:list|show)?\s*(?:my\s+)?routines$|^(?:meri\s+)?routines\s+(?:dikhao|batao)$/i.test(plain)) return { action: 'list_routines' };
  match = /^(?:run|start|do)\s+(?:my\s+|the\s+)?(.+?)\s+routine$/i.exec(plain) || /^(?:meri\s+|mera\s+)?(.+?)\s+routine\s+(?:chalao|chala do|shuru karo|start karo)$/i.exec(plain);
  if (match && !/\band\b/i.test(match[1])) return { action: 'run_routine', name: match[1].trim() };
  match = /^(?:delete|remove)\s+(?:my\s+|the\s+)?(.+?)\s+routine$/i.exec(plain) || /^(.+?)\s+routine\s+(?:delete karo|hata do|mita do)$/i.exec(plain);
  if (match) return { action: 'delete_routine', name: match[1].trim() };
  match = /^(?:save|create|make)\s+(?:a\s+)?routine\s+(.{1,40}?)\s*:\s*(.+)$/is.exec(text);
  if (match) { const steps = match[2].split(/\s*(?:;|\n|\s+then\s+|\s+phir\s+)\s*/i).map(step => step.trim()).filter(Boolean); if (steps.length) return { action: 'save_routine', name: match[1].trim(), steps }; }
  match = /^(?:set\s+)?(?:a\s+)?timer\s+(?:for\s+)?(\d{1,4})\s*(min(?:ute)?s?|sec(?:ond)?s?)$/i.exec(plain) || /^(\d{1,4})\s*(min(?:ute)?s?|sec(?:ond)?s?)\s+(?:ka\s+)?timer(?:\s+(?:lagao|laga do|set karo))?$/i.exec(plain);
  if (match) { const n = Number(match[1]); return /^s/i.test(match[2]) ? { action: 'set_timer', seconds: n } : { action: 'set_timer', in_minutes: n }; }
  match = /^(?:turn\s+)?wake\s*(?:word|phrase|up word)\s+(on|off|chalu|band)(?:\s+(?:karo|kar do))?$/i.exec(plain) || /^turn\s+(on|off)\s+(?:the\s+)?wake\s*(?:word|phrase)$/i.exec(plain);
  if (match) return { action: 'set_wake_word', on: /^(?:on|chalu)$/i.test(match[1]) };
  match = /^(?:email|mail)\s+(.+?)\s*:\s*(.+)$/is.exec(text) || /^(.+?)\s+(?:ko\s+)?(?:email|mail)\s+(?:karo|kar do|bhejo|bhej do)\s*:\s*(.+)$/is.exec(text);
  if (match && !/\band\b/i.test(match[1])) return { action: 'email', recipient: match[1].trim(), message: match[2].trim() };
  match = /^(?:turn\s+)?driving\s+mode\s+(on|off|chalu|band|start|stop)(?:\s+(?:karo|kar do))?$/i.exec(plain) || /^turn\s+(on|off)\s+driving\s+mode$/i.exec(plain) || /^(?:i am|i'm|main)\s+(driving)(?:\s+(?:now|kar raha hoon|kar rahi hoon|kar raha hun|kar rahi hun))?$/i.exec(plain);
  if (match) return { action: 'set_driving_mode', on: /^(?:on|chalu|start|driving)$/i.test(match[1]) };
  match = /^(?:turn\s+)?(?:call|caller)\s+(?:announce(?:ment)?s?|name)\s+(on|off|chalu|band)(?:\s+(?:karo|kar do))?$/i.exec(plain) || /^turn\s+(on|off)\s+call\s+announce(?:ment)?s?$/i.exec(plain);
  if (match) return { action: 'set_call_announce', on: /^(?:on|chalu)$/i.test(match[1]) };
  match = /^(.+?)\s+ko\s+(?:whatsapp|wp|wa)(?:\s+(?:par|pe))?\s+(video\s+)?call\s+(?:karo|kar do|lagao|milao)$/i.exec(plain) || /^(?:whatsapp|wp|wa)\s+(?:par|pe)\s+(.+?)\s+ko\s+(video\s+)?call\s+(?:karo|kar do|lagao|milao)$/i.exec(plain);
  if (match && !/\band\b/i.test(match[1])) return match[2] ? { action: 'whatsapp_call', recipient: match[1].trim(), video: true } : { action: 'whatsapp_call', recipient: match[1].trim() };
  match = /^(?:whatsapp|wp|wa)\s+(video\s+)?call\s+(?:to\s+)?(.+)$/i.exec(plain);
  if (match && !/\band\b/i.test(match[2])) return match[1] ? { action: 'whatsapp_call', recipient: match[2].trim(), video: true } : { action: 'whatsapp_call', recipient: match[2].trim() };
  match = /^(?:go|press|tap)\s+(back|home)$/i.exec(plain) || /^(back|home)\s+(?:jao|karo|dabao)$/i.exec(plain);
  if (match) return { action: 'phone_control', control: match[1].toLowerCase() as 'back' };
  match = /^open\s+(?:the\s+)?contact\s+(?:of\s+|for\s+)?(.+)$/i.exec(plain) || /^(.+?)\s+ka\s+contact\s+(?:kholo|khol do|dikhao)$/i.exec(plain);
  if (match && !/\band\b/i.test(match[1])) return { action: 'open_contact', recipient: match[1].trim() };
  match = /^(?:turn\s+)?(?:the\s+)?(?:torch|flashlight|flash light)\s+(on|off)$/i.exec(plain) || /^turn\s+(on|off)\s+(?:the\s+)?(?:torch|flashlight)$/i.exec(plain) || /^torch\s+(on|off)\s+(?:karo|kar do)$/i.exec(plain);
  if (match) return { action: 'torch', on: match[1].toLowerCase() === 'on' };
  match = /^(?:volume)\s+(up|down|max|mute)$/i.exec(plain) || /^(?:set\s+)?volume\s+(?:to\s+)?(\d{1,3})\s*%?$/i.exec(plain);
  if (match) return /^\d+$/.test(match[1]) ? (Number(match[1]) <= 100 ? { action: 'volume', percent: Number(match[1]) } : null) : { action: 'volume', direction: match[1].toLowerCase() as 'up' };
  match = /^(?:put\s+(?:the\s+)?phone\s+on\s+|set\s+(?:the\s+)?phone\s+to\s+)?(silent|vibrate|normal)(?:\s+mode)?(?:\s+(?:karo|kar do))?$/i.exec(plain);
  if (match) return { action: 'ringer_mode', mode: match[1].toLowerCase() as 'silent' };
  match = /^brightness\s+(up|down|max|auto)$/i.exec(plain) || /^(?:set\s+)?brightness\s+(?:to\s+)?(\d{1,3})\s*%?$/i.exec(plain);
  if (match) return /^\d+$/.test(match[1]) ? (Number(match[1]) <= 100 ? { action: 'brightness', percent: Number(match[1]) } : null) : { action: 'brightness', direction: match[1].toLowerCase() as 'up' };
  if (/^(?:battery|battery level|how much battery(?: is left)?|battery kitni hai)$/i.test(plain)) return { action: 'battery' };
  if (/^(?:read|show)\s+(?:my\s+)?notifications$/i.test(plain)) return { action: 'read_notifications' };
  const scan = parseScan(plain);
  if (scan) return scan;
  const ride = parseRideOrFood(plain);
  if (ride) return ride;
  match = /^(?:navigate|directions)\s+to\s+(.+)$/i.exec(plain);
  if (match) return { action: 'navigate', place: match[1].trim() };
  match = /^(?:sms|send\s+(?:an?\s+)?sms\s+to|text)\s+(.+?)\s*:\s*(.+)$/is.exec(text);
  if (match && /^(?:sms|send)/i.test(text)) return { action: 'send_sms', recipient: match[1].trim(), message: match[2].trim() };
  match = /^(?:call|phone|dial)\s+(.+?)$/i.exec(text.replace(/[.!?।]+$/u, '')) || /^(.+?)\s+ko\s+(?:call|phone)\s+(?:karo|kar do|lagao)$/i.exec(text.replace(/[.!?।]+$/u, ''));
  if (match && !/\band\b/i.test(match[1])) return { action: 'call', recipient: match[1].trim() };
  match = /^remind me in\s+(\d{1,4})\s*(?:min|mins|minute|minutes)\s+(?:to\s+)?(.+)$/i.exec(text);
  if (match) return { action: 'set_reminder', in_minutes: Number(match[1]), text: match[2].trim() };
  match = /^(?:set\s+(?:an?\s+)?)?alarm(?:\s+(?:for|at))?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(text.replace(/[.!?।]+$/u, ''));
  if (match) {
    let hour = Number(match[1]); const minute = Number(match[2] || 0); const half = match[3]?.toLowerCase();
    if (half === 'pm' && hour < 12) hour += 12; if (half === 'am' && hour === 12) hour = 0;
    if (hour <= 23 && minute <= 59) return { action: 'set_alarm', hour, minute };
  }
  match = /^play\s+(.+?)(?:\s+(?:song|songs|music))?$/i.exec(text.replace(/[.!?।]+$/u, '')) || /^(.+?)\s+(?:gaana|gana|song)\s+(?:chalao|bajao|lagao)$/i.exec(text.replace(/[.!?।]+$/u, ''));
  if (match && !/\band\b/i.test(match[1])) return { action: 'play_music', query: match[1].trim() };
  match = /^(?:open\s+)?(wi-?fi|wifi|internet|mobile data|bluetooth|hotspot|airplane mode|flight mode|location|gps|display|sound|battery saver|nfc)\s+settings$/i.exec(plain) || /^(wi-?fi|bluetooth|hotspot|location)\s+(?:settings\s+)?(?:kholo|khol do|open karo)$/i.exec(plain);
  if (match) return { action: 'open_settings', page: match[1].toLowerCase().replace(/-/g, '').replace(/ /g, '_') };
  if (/^(?:take\s+(?:a\s+)?)?screenshot(?:\s+(?:lo|le lo|karo))?$/i.test(plain)) return { action: 'phone_control', control: 'screenshot' };
  if (/^(?:lock(?:\s+the)?\s+(?:phone|screen)|(?:phone|screen)\s+lock\s+(?:karo|kar do))$/i.test(plain)) return { action: 'phone_control', control: 'lock_screen' };
  const openText = text.replace(/[.!?।]+$/u, '');
  match = /^(?:open|launch)\s+([\p{L}\p{N}][\p{L}\p{N} ._-]{0,79})$/iu.exec(openText) || /^(whatsapp|wp|wa|youtube|chrome)\s+(?:kholo|khol do|open karo)$/i.exec(openText);
  if (match && !/\band\b/i.test(match[1])) return { action: 'open_app', app: match[1].trim() };
  return null;
}

const RIDE_APP = '(careem|indrive|in drive|indriver)';
const FOOD_APP = '(foodpanda|food panda|careem)';
function appKey(name?: string): string | undefined {
  const n = (name || '').toLowerCase().replace(/\s+/g, '');
  return n.startsWith('careem') ? 'careem' : n.startsWith('indrive') ? 'indrive' : n.includes('panda') ? 'foodpanda' : undefined;
}
function ride(place?: string, app?: string): MobileAction {
  const a = appKey(app); const p = (place || '').replace(/\s+(?:tak|par|pe)$/i, '').trim();
  return { action: 'book_ride', ...(p ? { place: p } : {}), ...(a ? { app: a } : {}) };
}
function food(query?: string, app?: string): MobileAction {
  const a = appKey(app); const q = (query || '').replace(/^(?:mujhe|mere liye|meray liye)\s+/i, '').replace(/^(?:khana|khaana|food)$/i, '').trim();
  return { action: 'order_food', ...(q ? { query: q } : {}), ...(a ? { app: a } : {}) };
}
const NOT_FOOD = /\b(?:daraz|amazon|ride|cab|taxi|rickshaw|indrive|uber|parcel|kapre|kapde|shoes|mobile|phone|charger)\b/i;
const ORDER_END = '(?:order\\s+(?:karo|kar do|karna hai|kar dein)|mangwao|mangwa do|mangwana hai)';
/** Rides and food by voice: "mujhe Saddar jaana hai", "Careem se airport jana hai", "Foodpanda se pizza order karo". */
export function parseRideOrFood(plain: string): MobileAction | null {
  const t = plain.trim();
  let m: RegExpExecArray | null;
  // Food.
  if (/^(?:khana|khaana|food)\s+(?:order|mangwa(?:o|na|do))(?:\s+(?:karo|kar do|karna hai|hai))?$|^order\s+(?:some\s+)?food$/i.test(t)) return food();
  if ((m = /^(?:open\s+)?(foodpanda|food panda)(?:\s+(?:kholo|khol do|open karo))?$/i.exec(t))) return food('', m[1]);
  if ((m = new RegExp(`^${FOOD_APP}\\s+(?:se|say|par|pe|on)\\s+(.+?)\\s+${ORDER_END}$`, 'i').exec(t))) return food(m[2], m[1]);
  if ((m = new RegExp(`^${FOOD_APP}\\s+(?:se|say|par|pe)\\s+${ORDER_END}$`, 'i').exec(t))) return food('', m[1]);
  if ((m = new RegExp(`^order\\s+(?:a\\s+|some\\s+)?(.+?)\\s+(?:on|from)\\s+${FOOD_APP}$`, 'i').exec(t))) return food(m[1], m[2]);
  if ((m = new RegExp(`^(.+?)\\s+${ORDER_END}$`, 'i').exec(t)) && !NOT_FOOD.test(m[1]) && !/\b(?:and|aur|ko)\b/i.test(m[1]) && m[1].split(/\s+/).length <= 5) return food(m[1]);
  // Rides.
  if ((m = new RegExp(`^${RIDE_APP}\\s+(?:se|say|par|pe)\\s+(.+?)\\s+(?:jana|jaana|janaa)(?:\\s+(?:hai|he|ha))?$`, 'i').exec(t))) return ride(m[2], m[1]);
  if ((m = new RegExp(`^${RIDE_APP}(?:\\s+(?:ride|cab|car|rickshaw|bike))?\\s+(?:book|bulao|mangwao)(?:\\s+(?:karo|kar do))?(?:\\s+(.+?)\\s+(?:ke liye|tak))?$`, 'i').exec(t))) return ride(m[2], m[1]);
  if ((m = new RegExp(`^(.+?)\\s+(?:ke liye|tak)\\s+${RIDE_APP}(?:\\s+(?:ride|cab|car|rickshaw|bike))?\\s+(?:book karo|book kar do|bulao|mangwao)$`, 'i').exec(t))) return ride(m[1], m[2]);
  if ((m = new RegExp(`^(?:book|get|call)\\s+(?:me\\s+)?(?:a\\s+|an\\s+)?${RIDE_APP}(?:\\s+(?:ride|cab|car))?(?:\\s+to\\s+(.+))?$`, 'i').exec(t))) return ride(m[2], m[1]);
  if ((m = /^(?:book|get|call)\s+(?:me\s+)?(?:a\s+)?(?:ride|cab|taxi|car|rickshaw)(?:\s+to\s+(.+))?$/i.exec(t))) return ride(m[1]);
  if ((m = /^(?:ride|cab|taxi|gaari|gari|rickshaw)\s+(?:book|bulao|mangwao)(?:\s+(?:karo|kar do))?(?:\s+(.+?)\s+(?:ke liye|tak))?$/i.exec(t))) return ride(m[1]);
  if ((m = /^(.+?)\s+(?:ke liye|tak)\s+(?:ride|cab|taxi|gaari|gari|rickshaw)\s+(?:book karo|book kar do|bulao|mangwao)$/i.exec(t))) return ride(m[1]);
  if ((m = /^(?:mujhe|mujhay|hamein|humein)\s+(.+?)\s+(?:jana|jaana|janaa|pohanchna|pahunchna)(?:\s+(?:hai|he|ha))?$/i.exec(t)) || (m = /^i (?:need|want) to go to\s+(.+)$/i.exec(t))) {
    if (m[1].split(/\s+/).length <= 6 && !/\b(?:so|sona|sone|bahar|washroom|bathroom)\b/i.test(m[1])) return ride(m[1]);
  }
  return null;
}

const SCAN_END = '(?:scan\\s+(?:karo|kar do|kardo|karein|kar ke pdf bana do|karke pdf bana do|kar ke pdf banao|karke pdf banao)|ki\\s+pdf\\s+(?:bana do|banao))';
/** Camera scans to PDF: "ye page scan karo", "CNIC scan karke PDF bana do", "scan this bill", "bill scan karke Ali ko bhej do". */
export function parseScan(plain: string): MobileAction | null {
  const t = plain.trim().replace(/[.!?]+$/, '');
  let m: RegExpExecArray | null;
  const scan = (what?: string, recipient?: string): MobileAction => {
    const words = (what || '').replace(/^(?:ye|yeh|is|iss|this|the|a|my|mera|meri|mere)\s+/i, '').replace(/\s+(?:ko|ka|ki)$/i, '').trim();
    const mode = /\b(?:black and white|black & white|b ?& ?w|kala safaid)\b/i.test(t) ? 'bw' : /\b(?:gr[ae]y|grayscale|greyscale)\b/i.test(t) ? 'gray' : undefined;
    const title = words.replace(/\b(?:black and white|black & white|b ?& ?w|kala safaid|gr[ae]y(?:scale)?|mein|me|main|in)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    const plainPage = /^(?:page|paper|kaghaz|kagaz|document|doc|pages|safha)$/i.test(title);
    return { action: 'scan_document', ...(title && !plainPage ? { title } : {}), ...(mode ? { mode } : {}), ...(recipient ? { recipient: recipient.trim() } : {}) };
  };
  if ((m = /^(.+?)\s+scan\s+(?:kar\s*ke|karke|kar\s+kay)\s+(.+?)\s+ko\s+(?:whatsapp\s+(?:par\s+|pe\s+)?)?(?:bhej\s+do|bhejo|send\s+karo|send\s+kar\s+do|whatsapp\s+karo|whatsapp\s+kar\s+do)$/i.exec(t))) return m[2].split(/\s+/).length <= 4 ? scan(m[1], m[2]) : null;
  if ((m = /^scan\s+(?:this|the|my|a)?\s*(.*?)\s+and\s+send\s+(?:it\s+)?to\s+(.+?)(?:\s+on\s+whatsapp)?$/i.exec(t))) return m[2].split(/\s+/).length <= 4 ? scan(m[1], m[2]) : null;
  if (/^(?:scan\s+(?:karo|kar do)|scanner\s+(?:kholo|khol do|open karo)|open\s+(?:the\s+)?scanner|document\s+scan(?:\s+karo)?)$/i.test(t)) return scan();
  if ((m = new RegExp(`^(.+?)\\s+${SCAN_END}$`, 'i').exec(t)) && m[1].split(/\s+/).length <= 6 && !/\b(?:qr|barcode|code|virus|wifi|network|phone|mobile|malware)\b/i.test(m[1])) return scan(m[1]);
  if ((m = /^scan\s+(?:this|the|my|a|an)\s+(.+?)(?:\s+(?:to|into|as)\s+(?:a\s+)?pdf)?$/i.exec(t)) && m[1].split(/\s+/).length <= 5 && !/\b(?:qr|barcode|code|virus|wifi|network|phone|link)\b/i.test(m[1])) return scan(m[1]);
  return null;
}
