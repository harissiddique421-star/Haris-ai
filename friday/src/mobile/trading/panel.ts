import { linesFor, report, backtestReport, type Analysis } from './analysis';
import { drawChart, type ChartView } from './chart';
import { price, TIMEFRAMES, type Timeframe } from './market';
import { TradeProblem, type TradeDesk } from './desk';

export const PANEL_HTML = `<dialog id="trade-panel" class="settings trade"><div class="settings-top"><span class="icon-button" style="visibility:hidden"></span><h2>Trading</h2><form method="dialog"><button class="icon-button" aria-label="Close trading">×</button></form></div>
  <form id="trade-form" class="trade-search"><input id="trade-symbol" aria-label="Market" autocomplete="off" autocapitalize="characters" maxlength="20" placeholder="BTC, gold, EUR/USD, AAPL" enterkeyhint="search"><button class="primary">Analyze</button></form>
  <div class="trade-picks" id="trade-picks">${['BTC', 'Gold', 'ETH', 'EUR/USD', 'GBP/USD'].map(s => `<button type="button" data-pick="${s}">${s}</button>`).join('')}</div>
  <p id="trade-note" class="muted" role="status" aria-live="polite">Market chunein. FRIDAY 5 time frames dekh kar aur backtest kar ke batayegi.</p>
  <div id="trade-body" hidden>
    <div class="trade-verdict" id="trade-verdict"><b></b><span></span></div>
    <div class="trade-frames" id="trade-frames" role="group" aria-label="Time frame">${TIMEFRAMES.map(t => `<button type="button" data-tf="${t}" aria-pressed="false">${t}</button>`).join('')}<i></i><button type="button" id="trade-out" aria-label="Zoom out">−</button><button type="button" id="trade-in" aria-label="Zoom in">+</button></div>
    <canvas id="trade-canvas" class="trade-canvas" role="img" aria-label="Price chart"></canvas>
    <p class="trade-legend"><i style="--c:#f5b83d"></i>EMA 50 <i style="--c:#a98bff"></i>EMA 200 <i style="--c:#22c58b"></i>Support <i style="--c:#ff7a6b"></i>Resistance</p>
    <pre id="trade-report" class="trade-report"></pre>
    <details class="trade-more"><summary>Backtest: har time frame</summary><pre id="trade-tests" class="trade-report"></pre></details>
  </div>
  <details class="trade-more"><summary>Risk aur capital</summary><label>Trading capital (US dollar)<input id="trade-capital" inputmode="decimal" autocomplete="off" placeholder="500"></label><label>Har trade par risk (%)<input id="trade-risk" inputmode="decimal" autocomplete="off" placeholder="1"></label><button type="button" id="trade-risk-save" class="primary">Save</button></details>
  <details class="trade-more" id="trade-key-box"><summary>Data key (forex, stocks)</summary><p class="muted">Crypto, gold aur EUR/USD bina key ke chalte hain. Baqi forex aur US stocks ke liye twelvedata.com par free account bana kar API key yahan dalein. Key phone par encrypted rehti hai.</p><label>Twelve Data API key<input id="trade-key" type="password" autocomplete="off"></label><button type="button" id="trade-key-save" class="primary">Save key</button><button type="button" id="trade-key-remove">Remove key</button></details>
  <button type="button" id="trade-rates">Aaj ke market rates (PSX, dollar, sona)</button>
</dialog>`;

export interface PanelHooks { saveKey(key: string): string; rates(): void; }
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class TradePanel {
  private a: Analysis | null = null; private tf: Timeframe = '4h'; private view: ChartView = { count: 80, back: 0 };
  constructor(private desk: TradeDesk, private hooks: PanelHooks) {
    el('trade-form').addEventListener('submit', e => { e.preventDefault(); void this.run(el<HTMLInputElement>('trade-symbol').value); });
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-pick]')) b.onclick = () => void this.run(b.dataset.pick!);
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tf]')) b.onclick = () => { this.tf = b.dataset.tf as Timeframe; this.view.back = 0; this.draw(); };
    const zoom = (k: number) => { this.view.count = Math.round(Math.min(300, Math.max(25, this.view.count * k))); this.draw(); };
    el('trade-in').onclick = () => zoom(0.7); el('trade-out').onclick = () => zoom(1.4);
    const canvas = el<HTMLCanvasElement>('trade-canvas'); let from: { x: number; back: number } | null = null;
    canvas.addEventListener('pointerdown', e => { from = { x: e.clientX, back: this.view.back }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (!from) return; const n = this.frame()?.candles.length ?? 0; this.view.back = Math.max(0, Math.min(Math.max(0, n - 25), from.back + Math.round((e.clientX - from.x) / (canvas.clientWidth / this.view.count)))); this.draw(); });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { from = null; });
    window.addEventListener('resize', () => { if (el<HTMLDialogElement>('trade-panel').open) this.draw(); });
    el('trade-risk-save').onclick = () => { const n = (id: string) => { const v = el<HTMLInputElement>(id).value.replace(/[,\s$%]/g, ''); return v ? Number(v) : undefined; }; this.note(desk.setRisk(n('trade-capital'), n('trade-risk')) || 'Risk settings save ho gayi.'); this.render(); };
    const key = (v: string) => { const bad = hooks.saveKey(v); el<HTMLInputElement>('trade-key').value = ''; this.note(bad || (v ? 'Key save ho gayi.' : 'Key hata di.')); };
    el('trade-key-save').onclick = () => { const v = el<HTMLInputElement>('trade-key').value.trim(); if (v) key(v); else this.note('Pehle key likhein.'); }; el('trade-key-remove').onclick = () => key('');
    el('trade-rates').onclick = () => { el<HTMLDialogElement>('trade-panel').close(); hooks.rates(); };
  }
  private note(t: string) { el('trade-note').textContent = t; }
  private frame() { return this.a?.frames.find(f => f.tf === this.tf); }
  open() {
    const d = el<HTMLDialogElement>('trade-panel'); if (!d.open) d.showModal();
    el<HTMLInputElement>('trade-symbol').value ||= this.desk.symbol; el<HTMLInputElement>('trade-capital').value = this.desk.risk.capital ? String(this.desk.risk.capital) : ''; el<HTMLInputElement>('trade-risk').value = String(this.desk.risk.riskPct);
    this.render();
  }
  show(a: Analysis, tf: Timeframe | null) { this.a = a; this.pick(tf); el<HTMLInputElement>('trade-symbol').value = a.market.label; this.note(''); this.open(); }
  private pick(tf: Timeframe | null) { const has = (t?: Timeframe) => this.a!.frames.some(f => f.tf === t); this.tf = tf && has(tf) ? tf : (this.a!.plan ?? this.a!.next)?.tf ?? (has('4h') ? '4h' : this.a!.frames[0].tf); this.view = { count: 80, back: 0 }; }
  private asked = 0;
  private async run(symbol: string) {
    const mine = ++this.asked; el<HTMLInputElement>('trade-symbol').value = symbol; el('trade-body').hidden = true; this.a = null; this.note('Candles aa rahi hain, 5 time frames ka backtest ho raha hai…');
    try { const a = await this.desk.analyse(symbol); if (mine === this.asked) this.show(a, null); }
    catch (e) { if (mine !== this.asked) return; this.note(e instanceof TradeProblem ? e.message : 'Analysis nahi ho saki. Dobara koshish karein.'); if (e instanceof TradeProblem && e.needsKey) el<HTMLDetailsElement>('trade-key-box').open = true; }
  }
  private render() {
    const a = this.a; el('trade-body').hidden = !a; if (!a) return;
    const box = el('trade-verdict'); box.dataset.verdict = a.verdict; box.querySelector('b')!.textContent = a.verdict; box.querySelector('span')!.textContent = `${a.market.label}  ${Number.isFinite(a.price) ? price(a.price) : ''}`;
    el('trade-report').textContent = report(a, this.desk.risk).split('\n').slice(1).join('\n'); el('trade-tests').textContent = backtestReport(a).split('\n').join('\n');
    this.draw();
  }
  private draw() {
    const a = this.a, f = this.frame(); if (!a || !f) return;
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tf]')) { b.setAttribute('aria-pressed', String(b.dataset.tf === this.tf)); b.disabled = !a.frames.some(x => x.tf === b.dataset.tf); }
    const candles = f.forming ? [...f.candles, f.forming] : f.candles;
    drawChart(el<HTMLCanvasElement>('trade-canvas'), candles, f.prepared.ema50, f.prepared.ema200, linesFor(a, this.tf), this.tf, this.view);
  }
}
