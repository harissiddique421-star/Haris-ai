/** The live voice's tools for the golden home: work tabs on this screen, the connected phone, and the shared day. */
import { Type } from '@google/genai';
import { ARSENAL_TOOL } from '../arsenal/desk';
import { DAY_TOOL, MISSION_TOOL, PHONE_TOOL } from './hub';

export const TAB_TOOL = 'openFridayTab';
export const HUB_TOOLS = new Set([TAB_TOOL, PHONE_TOOL, DAY_TOOL, MISSION_TOOL, ARSENAL_TOOL]);
export const TAB_KINDS = ['website', 'youtube', 'search', 'chart', 'writing'] as const;

const text = (description: string) => ({ type: Type.STRING, description });
export const HUB_TOOL_DECLARATIONS = [
  { name: TAB_TOOL, description: "Open the user's work as a new tab on FRIDAY's own screen: a website, YouTube results, a web search, a price chart with advice, or a finished piece of writing (letter, email, list, answer).",
    parameters: { type: Type.OBJECT, properties: { kind: { type: Type.STRING, enum: [...TAB_KINDS] }, text: text('website: its name or address. youtube and search: what to look for. chart: the market, like gold or BTC. writing: the whole finished text.'), title: text('A short English title, for writing.') }, required: ['kind', 'text'] } },
  { name: PHONE_TOOL, description: "Do something on the user's own connected phone. call rings a contact or number from the phone. copy puts text on the phone's clipboard. send_file sends a file from this PC to the phone. status tells whether it is connected and its battery.",
    parameters: { type: Type.OBJECT, properties: { action: { type: Type.STRING, enum: ['status', 'ring', 'stop_ring', 'call', 'open_app', 'play_youtube', 'torch', 'say', 'copy', 'send_file'] }, text: text('Who to call, which app, what to play, say or copy. For send_file: the file name or full path; leave it out for "this file", then the file marked in the folder window is sent.'), on: { type: Type.BOOLEAN, description: 'For torch.' } }, required: ['action'] } },
  { name: DAY_TOOL, description: "The user's plan for a day, weekly goals and notes, shared with their phone.",
    parameters: { type: Type.OBJECT, properties: { command: { type: Type.STRING, enum: ['list', 'add', 'done', 'delete'] }, kind: { type: Type.STRING, enum: ['plan', 'goal', 'note'] }, text: text('The item, or words from it.'), day: text('YYYY-MM-DD, for a plan; today when left out.'), time: text('HH:MM, 24 hours, for a plan.'), id: text('From list, when several match.') }, required: ['command'] } },
  { name: MISSION_TOOL, description: 'A mission: several agents (research, planning, coding, testing, security, recovery) make one bigger result in files, like a complete website, a small web app or a researched report, and check it. Runs for several minutes in the background. Also ECHO, FRIDAY\'s skill factory: learn makes and tests a new small skill (a calculation, a check or a conversion of data), skills lists them, use_skill runs one.',
    parameters: { type: Type.OBJECT, properties: { action: { type: Type.STRING, enum: ['start', 'status', 'stop', 'continue', 'learn', 'skills', 'use_skill'] }, objective: text('For start: everything the user said about the wanted result, in full. For learn: what the new skill should do, in full.'), skill: text('For use_skill: the id of the skill, from skills.'), input: text('For use_skill: its input as JSON text that fits the input schema from skills.') }, required: ['action'] } },
  { name: ARSENAL_TOOL, description: "Cyber Arsenal: real, defensive security scans of the user's own registered targets (this computer, their network, website, project folder). It cannot attack or scan anything that is not registered.",
    parameters: { type: Type.OBJECT, properties: { action: { type: Type.STRING, enum: ['open', 'targets', 'scan', 'status', 'stop'] }, target: text('For scan: the name or address of a registered target, or "this computer".'), profile: { type: Type.STRING, enum: ['quick', 'standard', 'deep', 'web', 'network', 'cloud', 'code', 'malware'] } }, required: ['action'] } },
];

/** `tabs`: the golden home is open, so websites belong there and not in the Windows browser. */
export const hubInstructions = (tabs: boolean) => [
  'FRIDAY SCREEN, PHONE AND DAY:',
  ...(tabs ? [
    `- FRIDAY's own screen is open and shows each piece of work as its own tab. For "open YouTube", "play ...", "open <website>", "search ..." and "show the gold chart" call ${TAB_TOOL} once. Use openWebsite, searchYouTube, searchGoogle or searchWeb only when the user says "in my browser" or "in Chrome", or when the page must be clicked or filled in for them.`,
    `- When the user asks you to write something (a letter, email, application, list), write it completely and put it in ${TAB_TOOL} with kind "writing"; then say one short line, do not read it all aloud.`,
    '- Work given to startTask gets its own tab by itself.',
  ] : []),
  `- "Call Ali from my phone", "where is my phone", "open WhatsApp on my phone" → ${PHONE_TOOL}. Call someone only when the user asked for it in this conversation. Say what the phone answered; never claim it worked when it did not.`,
  `- "Send this file to my phone", "ye file mere mobile me bhej do" → ${PHONE_TOOL} with send_file, at once and without asking which file. Files from the phone arrive by themselves in Downloads, in the Friday folder.`,
  `- "Build me a complete website", "start a mission", "website banao" → ${MISSION_TOOL} with start, once. Single actions in an app or on a website stay with startTask. Never say a mission is finished unless its state is COMPLETED.`,
  `- "Learn to ...", "make a skill that ...", "naya skill banao" → ${MISSION_TOOL} with learn. Never say you learned or made something: only ECHO's state REGISTERED means that. For exact work that a listed skill covers, call use_skill and say its real result.`,
  `- "Scan my computer", "mera network check karo", "is my website safe" → ${ARSENAL_TOOL}. Never say that something is safe, found or finished unless status says so, and call a finding confirmed only when its certainty is confirmed.`,
  `- Today's plan, goals and notes → ${DAY_TOOL}. Delete only what the user clearly named.`,
].join('\n');
