"use client";

import { useEffect, useRef, useState } from "react";
import { GoogleGenAI, Modality } from "@google/genai";

const SYSTEM_PROMPT = `
You are FRIDAY, the user's personal AI assistant.
Speak naturally in Roman Urdu and English, matching the user's language.
Be warm, expressive, calm and concise. Never claim to be human.
Ask for confirmation before sensitive actions. Never claim a phone action succeeded unless it actually did.
`;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";

function decodePcm(base64: string): Int16Array {
  const binary = atob(base64);
  const output = new Int16Array(Math.floor(binary.length / 2));
  for (let i = 0; i < output.length; i++) {
    let value = binary.charCodeAt(i * 2) | (binary.charCodeAt(i * 2 + 1) << 8);
    if (value >= 32768) value -= 65536;
    output[i] = value;
  }
  return output;
}

function Glyph({ name }: { name: string }) {
  const paths: Record<string, string> = {
    whatsapp: "M20 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-4.2A8.5 8.5 0 1 1 20 11.5ZM8 8.5c.4 2.5 2.5 4.6 5 5l1.2-1.2 2 1c-.3 1.4-1.3 2-2.7 1.8-3.6-.6-6-3-6.6-6.6-.2-1.4.4-2.4 1.8-2.7l1 2L8 8.5Z",
    youtube: "M22 8s-.2-1.4-.8-2c-.8-.8-1.7-.8-2.1-.9C16.2 4.9 12 4.9 12 4.9s-4.2 0-7.1.2c-.4.1-1.3.1-2.1.9C2.2 6.6 2 8 2 8s-.2 1.7-.2 3.4v1.2C1.8 14.3 2 16 2 16s.2 1.4.8 2c.8.8 1.9.8 2.4.9 1.7.2 6.8.2 6.8.2s4.2 0 7.1-.2c.4-.1 1.3-.1 2.1-.9.6-.6.8-2 .8-2s.2-1.7.2-3.4v-1.2C22.2 9.7 22 8 22 8ZM10 15V9l5 3-5 3Z",
    phone: "M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.2c1.1.4 2.3.6 3.6.6a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.6 21 3 13.4 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.3.2 2.5.6 3.6a1 1 0 0 1-.2 1l-2.3 2.2Z",
    camera: "M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm8 2.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
    torch: "M9 2h6l1 6-2 2v10l-3 2-3-2V10L6 8l3-6Z",
    screen: "M3 4h18v13H3zM8 21h8M12 17v4",
    volume: "M3 9v6h4l5 4V5L7 9H3Zm13-2a7 7 0 0 1 0 10m2-13a11 11 0 0 1 0 16",
    chart: "M3 19h18M5 16l4-5 3 2 6-8M15 5h3v3",
    settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-6v3m0 14v3M4.9 4.9 7 7m10 10 2.1 2.1M2 12h3m14 0h3M4.9 19.1 7 17m10-10 2.1-2.1",
    grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name] || paths.grid} /></svg>;
}

export default function FridayDashboard() {
  const [status, setStatus] = useState("Systems ready · connect to begin");
  const [busy, setBusy] = useState(false);
  const [heard, setHeard] = useState("");
  const [reply, setReply] = useState("");
  const [manualText, setManualText] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activity, setActivity] = useState<string[]>(["Interface initialized", "Voice engine standing by"]);
  const [notice, setNotice] = useState("");
  const sessionRef = useRef<any>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const nextPlayRef = useRef(0);
  const recognitionRef = useRef<any>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      setAccessCode(localStorage.getItem("mayaAccessCode") || "");
      setAuthToken(sessionStorage.getItem("mayaSession") || "");
    } catch {}
  }, []);

  function log(message: string) {
    setActivity((items) => [message, ...items].slice(0, 4));
  }
  function inform(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3200);
  }

  async function signIn() {
    if (!SUPABASE_URL || !SUPABASE_KEY) return;
    try {
      setBusy(true); setStatus("Authenticating…");
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.access_token) throw new Error(data.error_description || data.msg || "Sign-in failed");
      setAuthToken(data.access_token);
      try { sessionStorage.setItem("mayaSession", data.access_token); } catch {}
      setPassword(""); setStatus("Signed in · ready to connect");
    } catch (e) { setStatus(e instanceof Error ? e.message : "Sign-in failed"); }
    finally { setBusy(false); }
  }

  async function connectFriday() {
    if (sessionRef.current) return;
    try {
      setBusy(true); setStatus("Establishing secure voice link…");
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      if (accessCode) {
        headers["x-maya-access-code"] = accessCode;
        try { localStorage.setItem("mayaAccessCode", accessCode); } catch {}
      }
      const res = await fetch("/api/maya-token", { method: "POST", headers });
      const payload = await res.json();
      if (res.status === 401 && authToken) { setAuthToken(""); try { sessionStorage.removeItem("mayaSession"); } catch {} }
      if (!res.ok || !payload.token) throw new Error(payload.error || "Token setup failed");
      const ai = new GoogleGenAI({ apiKey: payload.token, httpOptions: { apiVersion: "v1alpha" } });
      const ctx = new AudioContext({ sampleRate: 24000 });
      await ctx.resume(); audioRef.current = ctx;
      const session = await ai.live.connect({
        model: payload.model,
        config: { responseModalities: [Modality.AUDIO], systemInstruction: SYSTEM_PROMPT,
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } } },
        callbacks: {
          onopen: () => { setConnected(true); setStatus("FRIDAY online · voice link active"); log("FRIDAY connected"); },
          onerror: (e: any) => { console.error(e); setStatus("Voice connection error · check deployment logs"); },
          onclose: () => { sessionRef.current = null; setConnected(false); setStatus("Voice link disconnected"); },
          onmessage: (message: any) => {
            const parts = message.serverContent?.modelTurn?.parts || [];
            for (const part of parts) {
              const encoded = part.inlineData?.data;
              if (!encoded || !audioRef.current) continue;
              const pcm = decodePcm(encoded), audio = audioRef.current;
              const buffer = audio.createBuffer(1, pcm.length, 24000), channel = buffer.getChannelData(0);
              for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;
              const source = audio.createBufferSource(); source.buffer = buffer; source.connect(audio.destination);
              const start = Math.max(audio.currentTime + 0.03, nextPlayRef.current);
              source.start(start); nextPlayRef.current = start + buffer.duration;
            }
            if (message.serverContent?.outputTranscription?.text) setReply((old) => old + message.serverContent.outputTranscription.text);
            if (message.serverContent?.turnComplete) setStatus("FRIDAY online · ready for your command");
          },
        },
      });
      sessionRef.current = session;
    } catch (e) { console.error(e); setStatus(e instanceof Error ? e.message : "Could not connect"); }
    finally { setBusy(false); }
  }

  function sendText(text: string) {
    if (!sessionRef.current || !text.trim()) return;
    setHeard(text); setReply(""); setStatus("FRIDAY processing command…");
    sessionRef.current.sendRealtimeInput({ text }); log("Text command sent");
  }

  function startMic() {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) { setStatus("Speech recognition unsupported · type a message"); return; }
    if (!sessionRef.current) { setStatus("Connect FRIDAY first"); return; }
    const recognition = new SpeechRecognition();
    recognition.lang = "ur-PK"; recognition.continuous = false; recognition.interimResults = false;
    recognition.onstart = () => setStatus("Listening · speak now");
    recognition.onerror = () => setStatus("Microphone error · try again");
    recognition.onresult = (event: any) => sendText(event.results[0][0].transcript);
    recognition.onend = () => { recognitionRef.current = null; };
    recognitionRef.current = recognition; recognition.start();
  }

  async function disconnect() {
    recognitionRef.current?.stop();
    try { sessionRef.current?.close(); } catch {}
    sessionRef.current = null;
    try { await audioRef.current?.close(); } catch {}
    audioRef.current = null; nextPlayRef.current = 0;
    setConnected(false); setStatus("Disconnected"); setReply(""); log("Voice link disconnected");
  }

  async function shareScreen() {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      stream.getVideoTracks()[0]?.addEventListener("ended", () => inform("Screen sharing stopped"));
      inform("Screen sharing started · browser permission granted");
      log("Screen share started");
    } catch { inform("Screen sharing was cancelled or is unavailable"); }
  }

  const quick = [
    { name: "WhatsApp", icon: "whatsapp", color: "green", action: () => window.open("https://web.whatsapp.com/", "_blank", "noopener,noreferrer") },
    { name: "YouTube", icon: "youtube", color: "red", action: () => window.open("https://youtube.com/", "_blank", "noopener,noreferrer") },
    { name: "Calls", icon: "phone", color: "cyan", action: () => { window.location.href = "tel:"; } },
    { name: "Camera", icon: "camera", color: "blue", action: () => cameraRef.current?.click() },
    { name: "Torch", icon: "torch", color: "gold", action: () => inform("Torch control requires the native Android app") },
    { name: "Screen Share", icon: "screen", color: "blue", action: () => void shareScreen() },
    { name: "Volume", icon: "volume", color: "cyan", action: () => inform("System volume is controlled by Android hardware keys") },
    { name: "Trading", icon: "chart", color: "green", action: () => inform("Trading tools are not connected · no trades are placed") },
    { name: "Settings", icon: "settings", color: "blue", action: () => setSettingsOpen(true) },
    { name: "More Tools", icon: "grid", color: "cyan", action: () => inform("More Android tools can be connected in a native build") },
  ];

  return (
    <main className="dashboard">
      <div className="ambient ambient-one" /><div className="ambient ambient-two" />
      <header className="topbar">
        <div className="brand"><div className="brand-mark">H</div><div><b>HARIS AI</b><small>ADVANCED AI ASSISTANT</small></div></div>
        <div className="top-emblem">▽</div>
        <div className="online-pill"><span className={connected ? "status-dot live" : "status-dot"} /> <div><b>FRIDAY</b><small>{connected ? "Online" : "Standby"}</small></div></div>
        <button className="icon-button" onClick={() => setSettingsOpen(true)} aria-label="Settings"><Glyph name="settings" /></button>
      </header>

      <section className="overview">
        <div className="side-panel system-panel">
          <h3>J.A.R.V.I.S. SYSTEM</h3>
          {[["CPU","—"],["RAM","—"],["BATTERY","—"],["TEMP","—"]].map(([label,value],i) => <div className="metric" key={label}><span className="metric-icon">{["▦","▰","▣","♨"][i]}</span><span>{label}</span><b>{value}</b></div>)}
          <small className="panel-note">Live device stats require native Android access</small>
        </div>

        <div className="holo-stage">
          <div className="orbit orbit-a" /><div className="orbit orbit-b" /><div className="orbit orbit-c" />
          <div className="holo-core"><div className="core-grid" /><span>F</span><i className="core-spark">✦</i></div>
          <div className="holo-base"><div /></div>
          <div className="voice-state"><b>{connected ? "FRIDAY ONLINE" : "SYSTEM STANDBY"}</b><div className={connected ? "wave active-wave" : "wave"}>{Array.from({length:31},(_,i)=><i key={i} style={{height:`${8+(i*17%28)}px`}} />)}</div><small>{status}</small></div>
        </div>

        <div className="side-panel weather-panel"><h3>◈ ENVIRONMENT</h3><div className="weather-symbol">☾</div><b className="weather-temp">--°C</b><strong>Karachi</strong><small>Weather unavailable</small></div>
        <div className="side-panel activity-panel"><h3>ACTIVITY LOG</h3>{activity.slice(0,3).map((item,i)=><p key={i}><span />{item}</p>)}</div>
        <div className="side-panel mode-panel"><h3>AI MODE</h3><b>FRIDAY</b><div className="mode-symbol">F</div><small>Voice companion</small></div>
      </section>

      <section className="quick-section">
        <h2><span /> QUICK ACTIONS <span /></h2>
        <div className="quick-grid">{quick.map((item)=><button key={item.name} className="quick-card" onClick={item.action}><span className={`quick-icon ${item.color}`}><Glyph name={item.icon} /></span><b>{item.name}</b></button>)}</div>
      </section>

      <section className="lower-grid">
        <div className="lower-panel recent-panel"><h3>◷ &nbsp; RECENT ACTIVITY <button onClick={() => setActivity(["Activity log cleared"])}>Clear</button></h3>{activity.map((item,i)=><div className="activity-row" key={i}><span className="activity-bullet">◆</span><span>{item}</span><small>{i===0?"Now":`${i+1} events ago`}</small></div>)}</div>
        <div className="lower-panel tools-panel"><h3>⬡ &nbsp; AI TOOLS</h3>{["AI Vision","Automation","Research","Phone Control"].map((item)=><button key={item} onClick={()=>inform(item+" requires its feature integration")}><span>✧</span>{item}<b>›</b></button>)}</div>
      </section>

      <section className="conversation-panel">
        <div className="conversation-copy"><small>YOU SAID</small><p>{heard || "Your voice command will appear here."}</p><small>FRIDAY</small><p>{reply || "I'm ready when you are."}</p></div>
        <form onSubmit={(e)=>{e.preventDefault();sendText(manualText);setManualText("");}} className="message-form">
          <input value={manualText} onChange={(e)=>setManualText(e.target.value)} placeholder="Type a command in Roman Urdu…" aria-label="Type a command" />
          <button disabled={!connected || !manualText.trim()}>SEND</button>
        </form>
      </section>

      <footer className="bottom-nav">
        <button onClick={()=>document.querySelector<HTMLInputElement>(".message-form input")?.focus()}><span>☏</span>CHAT</button>
        <button className={connected?"mic-button mic-live":"mic-button"} onClick={connected?startMic:connectFriday} aria-label={connected?"Start voice listening":"Connect FRIDAY"}><span>🎙</span></button>
        <button onClick={()=>inform("Voice commands: connect, listen, or type a message")}><span>▦</span>COMMANDS</button>
      </footer>
      <div className="footer-brand"><b>FRIDAY</b><span>Your Personal AI Companion</span><i>ALWAYS HERE FOR YOU&nbsp; ▰</i></div>

      {settingsOpen && <div className="modal-backdrop" onClick={()=>setSettingsOpen(false)}><section className="settings-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setSettingsOpen(false)}>×</button><h2>FRIDAY SETTINGS</h2><p>Secure voice connection</p>
        {SUPABASE_URL && SUPABASE_KEY ? authToken ? <button className="wide-action" onClick={()=>{setAuthToken("");try{sessionStorage.removeItem("mayaSession");}catch{};void disconnect();}}>Sign out</button> : <form onSubmit={e=>{e.preventDefault();void signIn();}}><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email" /><input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password" /><button className="wide-action" disabled={busy}>Sign in</button></form> : <><label>ACCESS CODE</label><input type="password" value={accessCode} onChange={e=>setAccessCode(e.target.value)} placeholder="Enter access code" /><small>Your code is stored locally on this device.</small></>}
        <button className="wide-action" onClick={()=>{setSettingsOpen(false);connected?void disconnect():void connectFriday();}}>{connected?"Disconnect FRIDAY":"Connect FRIDAY"}</button>
      </section></div>}
      {notice && <div className="toast">{notice}</div>}
      <input ref={cameraRef} className="hidden-input" type="file" accept="image/*" capture="environment" onChange={e=>{if(e.target.files?.[0]){inform("Photo selected · vision analysis integration can be added next");log("Camera image selected");}}} />
    </main>
  );
}
