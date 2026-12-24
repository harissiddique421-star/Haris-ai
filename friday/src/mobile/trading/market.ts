import type { Candle } from './indicators';

export type Timeframe = '5m' | '15m' | '1h' | '4h' | '1d';
export const TIMEFRAMES: Timeframe[] = ['5m', '15m', '1h', '4h', '1d'];
export const TF_MS: Record<Timeframe, number> = { '5m': 300_000, '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000 };

export interface Market {
  /** What the user sees, like BTC/USD. */
  label: string;
  source: 'binance' | 'twelve';
  /** The symbol as the data source writes it. */
  code: string;
  kind: 'crypto' | 'metal' | 'forex' | 'stock';
  /** Fees plus spread for a whole trade, as a share of price. An estimate, on the careful side. */
  cost: number;
  /** Said to the user when the price is a stand-in for what they asked. */
  note?: string;
}

const COINS: Record<string, string> = { bitcoin: 'BTC', btc: 'BTC', ethereum: 'ETH', ether: 'ETH', eth: 'ETH', solana: 'SOL', sol: 'SOL', bnb: 'BNB', binance: 'BNB', xrp: 'XRP', ripple: 'XRP', doge: 'DOGE', dogecoin: 'DOGE', ada: 'ADA', cardano: 'ADA', ton: 'TON', toncoin: 'TON', trx: 'TRX', tron: 'TRX', ltc: 'LTC', litecoin: 'LTC', link: 'LINK', chainlink: 'LINK', avax: 'AVAX', avalanche: 'AVAX', dot: 'DOT', polkadot: 'DOT', shib: 'SHIB', pepe: 'PEPE', sui: 'SUI', near: 'NEAR', bch: 'BCH' };
const CURRENCIES = new Set(['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'NZD', 'CAD', 'PKR', 'INR', 'AED', 'SAR', 'CNY', 'TRY', 'ZAR', 'SGD', 'MXN']);
const WORDS: Record<string, string> = { gold: 'XAUUSD', sona: 'XAUUSD', soona: 'XAUUSD', sone: 'XAUUSD', xau: 'XAUUSD', silver: 'XAGUSD', chandi: 'XAGUSD', xag: 'XAGUSD', euro: 'EURUSD', pound: 'GBPUSD', cable: 'GBPUSD', yen: 'USDJPY', dollar: 'USDPKR', apple: 'AAPL', tesla: 'TSLA', nvidia: 'NVDA', microsoft: 'MSFT', amazon: 'AMZN', google: 'GOOGL', meta: 'META', nasdaq: 'QQQ', 's&p': 'SPY', sp500: 'SPY' };

/** Finds the market the user means. hasKey: a Twelve Data key is saved (forex, spot gold and stocks need it). */
export function resolveMarket(input: string, hasKey: boolean): { market?: Market; problem?: string; needsKey?: boolean } {
  const raw = input.trim().toLowerCase();
  if (!raw) return { problem: 'Kaun si market? Jaise BTC, gold ya EUR/USD.' };
  if (/\b(?:psx|kse|kse-?100|pakistan stock)\b/.test(raw)) return { problem: 'Pakistan Stock Exchange (PSX) ka candle data abhi FRIDAY ke paas nahi hai. Crypto, gold, forex aur US stocks dekh sakti hoon.' };
  const word = WORDS[raw];
  let s: string = (word || raw).toUpperCase().replace(/^[A-Z]+:/, '').replace(/[^A-Z0-9.]/g, '').replace(/\.P$/, '').replace(/PERP$/, '');
  // Broker spellings of metals and pairs: XAUUSDT, XAUUSDm, EURUSD.pro.
  const broker = /^(X(?:AU|AG)USD|(?:EUR|GBP|AUD|NZD)USD|USD(?:JPY|CHF|CAD))(?:T|M|C|\.[A-Z]+)$/.exec(s); if (broker) s = broker[1];
  const coin = COINS[raw] || COINS[s.toLowerCase()] || (/^([A-Z0-9]{2,10}?)(?:USDT|USDC|USD)$/.exec(s)?.[1] ?? '');
  if (coin && coin !== 'PAXG' && !CURRENCIES.has(coin) && !/^X(?:AU|AG|PT|PD)$/.test(coin)) return { market: { label: `${coin}/USD`, source: 'binance', code: `${coin}USDT`, kind: 'crypto', cost: 0.002 } };
  if (s === 'PAXG' || s === 'PAXGUSDT' || (s === 'XAUUSD' && !hasKey)) return { market: { label: 'GOLD', source: 'binance', code: 'PAXGUSDT', kind: 'metal', cost: 0.0004, note: 'Yeh PAXG (sone wala crypto token) ka rate hai, is liye aapke broker ke gold rate se thora farq ho sakta hai.' } };
  if (s === 'EURUSD' && !hasKey) return { market: { label: 'EUR/USD', source: 'binance', code: 'EURUSDT', kind: 'forex', cost: 0.0002, note: 'Yeh Binance ka EUR/USDT rate hai, is liye broker ke EUR/USD se thora farq ho sakta hai.' } };
  const pair = /^(XAU|XAG|XPT|XPD|[A-Z]{3})([A-Z]{3})$/.exec(s);
  if (pair && CURRENCIES.has(pair[2]) && (CURRENCIES.has(pair[1]) || pair[1].startsWith('X'))) {
    if (!hasKey) return { needsKey: true, problem: `${pair[1]}/${pair[2]} ke live rates ke liye Twelve Data ki free API key chahiye.` };
    const metal = pair[1].startsWith('X');
    return { market: { label: `${pair[1]}/${pair[2]}`, source: 'twelve', code: `${pair[1]}/${pair[2]}`, kind: metal ? 'metal' : 'forex', cost: metal ? 0.0003 : 0.0002 } };
  }
  if (!/^[A-Z][A-Z.]{0,5}$/.test(s)) return { problem: `"${input.trim().slice(0, 30)}" samajh nahi aaya. Jaise BTC, gold, EUR/USD ya AAPL likhein.` };
  if (!hasKey) return { needsKey: true, problem: `${s} ke rates ke liye Twelve Data ki free API key chahiye.` };
  return { market: { label: s, source: 'twelve', code: s, kind: 'stock', cost: 0.001 } };
}

/** "4 ghante", "H4", "1 hour", "15 min", "daily" and similar. */
export function parseTimeframe(v: unknown): Timeframe | null {
  const s = String(v ?? '').toLowerCase().replace(/\s+/g, '');
  if (/^(?:5|m5|5m|5min.*)$/.test(s)) return '5m';
  if (/^(?:15|m15|15m|15min.*)$/.test(s)) return '15m';
  if (/^(?:60|h1|1h|60m.*|1hour|1hr|1ghant.*|hourly)$/.test(s)) return '1h';
  if (/^(?:240|h4|4h|4hours?|4hrs?|4ghant.*)$/.test(s)) return '4h';
  if (/^(?:d|d1|1d|1day|day|daily|rozana|1din)$/.test(s)) return '1d';
  return null;
}

/** Checks rows from the phone ([t, o, h, l, c, v], oldest first), and separates the candle that is still forming. */
export function readCandles(rows: unknown, tf: Timeframe, now = Date.now()): { closed: Candle[]; forming: Candle | null } {
  const out: Candle[] = [];
  if (Array.isArray(rows)) for (const r of rows) {
    if (!Array.isArray(r)) continue;
    const [t, o, h, l, c, v] = r.map(Number);
    if (![t, o, h, l, c].every(Number.isFinite) || l <= 0 || h < Math.max(o, c) || l > Math.min(o, c) || (out.length && t <= out[out.length - 1].t)) continue;
    out.push({ t, o, h, l, c, v: Number.isFinite(v) ? v : 0 });
  }
  const last = out[out.length - 1], forming = last && last.t + TF_MS[tf] > now ? out.pop()! : null;
  return { closed: out, forming };
}

export const price = (v: number) => {
  const a = Math.abs(v), d = a >= 1000 ? 2 : a >= 20 ? 2 : a >= 0.5 ? 4 : a >= 0.01 ? 5 : 8;
  return v.toLocaleString('en-US', { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
};
