import { analyse, backtestReport, DEFAULT_RISK_PCT, linesFor, report, viewFrame, type Analysis, type FrameView, type RiskSettings } from './analysis';
import { parseTimeframe, price, readCandles, resolveMarket, TIMEFRAMES, type Market, type Timeframe } from './market';
import { fitAxis, place, readChart } from './overlay';

/** The phone side: candles over the internet, the picture of the chart in front, and lines drawn over other apps. */
export interface TradePhone {
  hasKey(): boolean;
  candles(m: Market, tf: Timeframe): Promise<{ ok: boolean; rows?: unknown; message?: string }>;
  /** own: FRIDAY's own screen is in front, not a chart app. */
  readChart(): Promise<{ ok: boolean; own?: boolean; reading?: unknown; message?: string }>;
  drawLines(json: string): boolean;
  clearLines(): void;
  showPanel(a: Analysis, tf: Timeframe | null): void;
  load(): string | null; save(v: string): void;
}
const FRESH_MS = 60_000;

/** The trade action: analyse, backtest, chart, draw on the user's own chart app, and risk settings. It never places orders. */
export class TradeDesk {
  risk: RiskSettings = { capital: 0, riskPct: DEFAULT_RISK_PCT };
  symbol = 'BTC/USD';
  last: Analysis | null = null;
  private busy = new Map<string, Promise<Analysis>>();
  constructor(private phone: TradePhone, private now: () => number = Date.now) {
    try { const v = JSON.parse(phone.load() || '{}'); if (v.capital > 0) this.risk.capital = v.capital; if (v.riskPct > 0 && v.riskPct <= 5) this.risk.riskPct = v.riskPct; if (typeof v.symbol === 'string' && v.symbol) this.symbol = v.symbol.slice(0, 20); } catch { /* defaults */ }
  }
  private remember() { this.phone.save(JSON.stringify({ ...this.risk, symbol: this.symbol })); }
  setRisk(capital?: number, riskPct?: number): string {
    if (capital !== undefined) { if (!(capital > 0 && capital < 1e9)) return 'Capital dollars mein likhein, jaise 500.'; this.risk.capital = capital; }
    if (riskPct !== undefined) { if (!(riskPct > 0 && riskPct <= 5)) return 'Ek trade ka risk 0.1% se 5% tak rakhein. 1% munasib hai.'; this.risk.riskPct = riskPct; }
    this.remember(); return '';
  }

  /** Fetches every time frame, replays the backtests and decides. The same market within a minute is not fetched again. */
  analyse(symbol: string): Promise<Analysis> {
    const found = resolveMarket(symbol, this.phone.hasKey()); if (!found.market) return Promise.reject(new TradeProblem(found.problem || 'Market nahi mili.', !!found.needsKey));
    const m = found.market;
    if (this.last && this.last.market.code === m.code && this.now() - this.last.at < FRESH_MS) return Promise.resolve(this.last);
    const running = this.busy.get(m.code); if (running) return running;
    const work = this.load(m).finally(() => this.busy.delete(m.code)); this.busy.set(m.code, work); return work;
  }
  private async load(m: Market): Promise<Analysis> {
    const got = await Promise.all(TIMEFRAMES.map(async tf => ({ tf, r: await this.phone.candles(m, tf) })));
    const frames: FrameView[] = [];
    for (const { tf, r } of got) {
      if (!r.ok) continue;
      const c = readCandles(r.rows, tf, this.now()); if (c.closed.length < 30) continue;
      frames.push(viewFrame(tf, c.closed, c.forming, m.cost));
      await new Promise(resolve => setTimeout(resolve, 0)); // keeps the page and the voice call moving
    }
    if (!frames.length) throw new TradeProblem(got.find(x => !x.r.ok)?.r.message || `${m.label} ka data nahi mila.`);
    const a = analyse(m, frames, this.now());
    const missing = TIMEFRAMES.filter(tf => !frames.some(f => f.tf === tf)); if (missing.length) a.cautions.push(`${missing.join(', ')} ka data is waqt nahi mila.`);
    this.last = a; this.symbol = m.label; this.remember(); return a;
  }

  async handle(args: any): Promise<any> {
    const command = String(args?.trade_command || 'analyze'), tf = parseTimeframe(args?.timeframe);
    try {
      if (command === 'hide') { this.phone.clearLines(); return { status: 'done', message: 'The lines are removed from the chart.', display: 'Chart se lines hata di.' }; }
      if (command === 'risk') {
        const n = (v: unknown) => v === undefined || v === null || v === '' ? undefined : Number(v), bad = this.setRisk(n(args.capital), n(args.risk_percent));
        if (bad) return { status: 'invalid', message: bad, display: bad };
        const text = `Capital ${this.risk.capital > 0 ? '$' + this.risk.capital.toLocaleString('en-US') : 'set nahi'}, har trade par risk ${this.risk.riskPct}%${this.risk.capital > 0 ? ` ($${(this.risk.capital * this.risk.riskPct / 100).toFixed(2)})` : ''}. Din mein 3 nuqsan ho jayen to us din trading band karein.`;
        return { status: 'saved', message: text, display: text };
      }
      if (command === 'draw') return await this.draw(args, tf);
      const a = await this.analyse(String(args?.symbol || this.symbol));
      if (command === 'chart') { this.phone.showPanel(a, tf); return this.answer(a, report(a, this.risk), 'The chart is open in FRIDAY with the levels and the trade drawn on it.'); }
      if (command === 'backtest') return this.answer(a, backtestReport(a, tf), 'Say which setups passed and which failed, with the number of trades.');
      return this.answer(a, report(a, this.risk), 'Say the verdict first, then entry, stop and target if there are any, else what to wait for.');
    } catch (e) {
      if (e instanceof TradeProblem) return { status: e.needsKey ? 'needs_key' : 'unavailable', message: e.message + (e.needsKey ? ' The user makes one at twelvedata.com and saves it in Trading > Data key in FRIDAY.' : ''), display: e.message + (e.needsKey ? ' twelvedata.com par account banayein aur key Trading screen ke "Data key" mein save karein.' : '') };
      throw e;
    }
  }
  private answer(a: Analysis, text: string, how: string) {
    return { status: 'done', verdict: a.verdict, display: text.split('\n')[0], report: text, message: `${text}\n\n[How to answer: ${how} Two to four short spoken lines in the user's language. Use only these numbers, never your own. WAIT means do not take a trade; never turn it into a buy or sell. Never promise profit. FRIDAY does not place orders.]` };
  }

  /** Draws on the chart app in front (TradingView, MT5, Binance): reads its price scale from a picture, then places the levels. */
  private async draw(args: any, tf: Timeframe | null): Promise<any> {
    const seen = await this.phone.readChart();
    if (seen.own) return this.handle({ ...args, trade_command: 'chart' });
    if (!seen.ok) return { status: 'unavailable', message: seen.message || 'The chart could not be read.', display: seen.message || 'Chart nahi parha gaya.' };
    const no = (text: string) => ({ status: 'failed', message: text, display: text });
    const r = readChart(seen.reading);
    if (!r) return no('Samne chart nazar nahi aaya. Pehle chart kholein, phir dobara kahein.');
    if (!fitAxis(r.axis)) return no('Chart ki price scale saaf nahi parhi gayi, is liye ghalat line lagane ke bajaye main ne kuch draw nahi kiya. Chart ko seedha aur bara kar ke dobara kahein.');
    const symbol = String(args?.symbol || r.symbol || ''); if (!symbol) return no('Chart par market ka naam nahi mila. Naam sath batayein, jaise "BTC ke chart par draw karo".');
    const a = await this.analyse(symbol), frame = tf ?? parseTimeframe(r.timeframe) ?? '4h';
    if (!(r.price > 0)) return no('Chart par mojooda price nahi parhi gayi, is liye levels milaye nahi ja sake.');
    const offset = r.price - a.price;
    if (Math.abs(offset) > a.price * 0.01) return no(`Chart ki price ${price(r.price)} hai aur ${a.market.label} ki ${price(a.price)}. Itna farq hai ke yeh doosri market ya purana chart lagta hai, is liye draw nahi kiya.`);
    const placed = place(r, linesFor(a, frame), offset)!;
    if (!placed.lines.length) return no('Saare levels chart ke nazar aane wale hisse se bahar hain. Chart ko zoom out kar ke dobara kahein.');
    if (!this.phone.drawLines(JSON.stringify({ left: r.left, right: r.right, lines: placed.lines.map(l => ({ y: l.y, kind: l.kind, text: `${l.label} ${price(l.price)}` })) }))) return { status: 'permission_required', message: 'Drawing over other apps needs the "Display over other apps" permission for FRIDAY (Settings > Permissions).', display: 'Doosri app par draw karne ke liye FRIDAY ko "Display over other apps" ki permission dein.' };
    const text = `${report(a, this.risk)}\n\nChart par ${placed.lines.length} lines laga di (${frame}).${placed.outside.length ? ` Chart se bahar: ${placed.outside.map(l => `${l.label} ${price(l.price)}`).join(', ')}.` : ''} Chart hilayein ya zoom karein to dobara draw karwayein.`;
    return this.answer(a, text, 'Say the lines are on the chart, then the verdict. Mention once that they must be redrawn after moving or zooming the chart.');
  }
}
export class TradeProblem extends Error { constructor(message: string, readonly needsKey = false) { super(message); } }
