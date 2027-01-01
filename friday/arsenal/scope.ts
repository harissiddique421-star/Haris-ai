/** What may be tested. Every check asks here with the exact address, right before it starts. */
import { randomBytes } from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { PROFILES, SCAN_TYPES, type Level, type ScanType, type Target, type TargetKind } from "./types";

export class ScopeError extends Error {}
const no = (why: string): never => { throw new ScopeError(why); };
const NAME = /^(?=.{1,253}$)([a-z0-9_]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i;
const num = (ip: string) => ip.split(".").reduce((n, p) => n * 256 + Number(p), 0), ip4 = (n: number) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join(".");
const inside = (ip: string, cidr: string) => { const [a, b] = cidr.split("/"), size = 2 ** (32 - Number(b ?? 32)); return net.isIPv4(ip) && net.isIPv4(a) && Math.floor(num(ip) / size) === Math.floor(num(a) / size); };
export const isLocal = (ip: string) => net.isIPv4(ip) ? ["127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"].some((c) => inside(ip, c)) : ip === "::1" || /^f[cd]/i.test(ip) || /^fe80:/i.test(ip) || /^::ffff:/i.test(ip) && isLocal(ip.slice(7));
/** Never a target: cloud metadata, multicast and the like. */
const isSpecial = (ip: string) => net.isIPv4(ip) && ["0.0.0.0/8", "169.254.0.0/16", "224.0.0.0/3"].some((c) => inside(ip, c));
/** Its maker invites everybody to scan it, lightly. */
const OPEN_LABS: Record<string, ScanType[]> = { "scanme.nmap.org": ["hosts", "ports", "dns"] };

export function expand(cidr: string): string[] { const [a, b] = cidr.split("/"), size = 2 ** (32 - Number(b)), base = Math.floor(num(a) / size) * size, all = Array.from({ length: size }, (_, i) => ip4(base + i)); return size > 2 ? all.slice(1, -1) : all; }

/** The value in one form, or the reason why it cannot be a target. */
export function cleanValue(kind: TargetKind, raw: string): string {
  const v = raw.trim(); if (/[\r\n\0]/.test(v) || v.startsWith("-")) no("This is not a valid target.");
  switch (kind) {
    case "this-pc": return "this computer";
    case "host": { const h = v.toLowerCase(); if (!net.isIP(h) && !NAME.test(h)) no("Write one address, like 192.168.1.20."); if (isSpecial(h)) no("This address is reserved and is never tested."); return h; }
    case "domain": { const h = v.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""); if (!NAME.test(h) || !h.includes(".") || net.isIP(h)) no("Write a domain, like example.com."); return h; }
    case "network": { const m = /^([\d.]+)\/(\d+)$/.exec(v); if (!m || !net.isIPv4(m[1])) no("Write a network, like 192.168.1.0/24."); const bits = Number(m![2]); if (bits < 24 || bits > 32) no("At most 256 addresses at once, so /24 or smaller."); const first = expand(v)[0]; if (!isLocal(first)) no("Only your own local network can be added as a network. Add public addresses one by one."); return `${ip4(Math.floor(num(m![1]) / 2 ** (32 - bits)) * 2 ** (32 - bits))}/${bits}`; }
    case "url": { let u: URL; try { u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); } catch { return no("Write a web address, like https://example.com."); } if (u.username || u.password) no("Leave the password out of the address."); if (!net.isIP(u.hostname.replace(/^\[|\]$/g, "")) && !NAME.test(u.hostname)) no("This web address is not valid."); u.hash = ""; return u.href; }
    case "image": if (!/^[a-z0-9][\w./:@-]{0,255}$/i.test(v)) no("Write an image, like nginx:1.27."); return v;
    case "cloud": if (!/^[\w.+=@-]{1,64}$/.test(v)) no("Write the name of an AWS profile on this PC."); return v;
    default: if (!/^(\/|[a-z]:[\\/])/i.test(v)) no("Write the full path."); return v;
  }
}
export const hostOfTarget = (t: Pick<Target, "kind" | "value">) => t.kind === "url" ? new URL(t.value).hostname.replace(/^\[|\]$/g, "") : t.kind === "host" || t.kind === "domain" ? t.value : "";
const fits = (rule: string, host: string) => { const r = rule.toLowerCase(), h = host.toLowerCase(); return r === h || (r.startsWith("*.") && h.endsWith(r.slice(1))) || (/^[\d.]+\/\d+$/.test(r) && net.isIPv4(h) && inside(h, r)); };
export const newCode = () => `friday-check-${randomBytes(9).toString("hex")}`;

/** Is this exact address part of the target? */
export function covers(t: Target, host: string): boolean {
  if (t.exclude.some((x) => fits(x, host))) return false;
  if (t.kind === "network") return fits(t.value, host) || t.include.some((x) => fits(x, host));
  return hostOfTarget(t).toLowerCase() === host.toLowerCase() || t.include.some((x) => fits(x, host));
}
export interface Place { hosts: string[]; ips: string[]; open: boolean }
/** The addresses behind a target, now. A name that suddenly points somewhere forbidden is refused here. */
export async function locate(t: Target, lookup: (h: string) => Promise<string[]> = async (h) => (await dns.lookup(h, { all: true })).map((a) => a.address)): Promise<Place> {
  if (t.kind === "network") { const ips = expand(t.value).filter((ip) => covers(t, ip)); if (!ips.length) no("Every address of this network is excluded."); return { hosts: ips, ips, open: false }; }
  const host = hostOfTarget(t); if (!host) return { hosts: [], ips: [], open: false };
  if (t.exclude.some((x) => fits(x, host))) no(`${host} is excluded in its own scope.`);
  const found = net.isIP(host) ? [host] : await lookup(host).catch(() => no(`${host} was not found in DNS. Check the name and your connection.`)) as string[];
  const ips = found.filter((ip) => !t.exclude.some((x) => fits(x, ip))); if (!ips.length) no("Every address of this target is excluded.");
  if (ips.some(isSpecial)) no(`${host} points to a reserved address, so it is not tested.`);
  return { hosts: [host], ips, open: ips.some((ip) => !isLocal(ip)) };
}
const practice = (t: Target, type: ScanType) => OPEN_LABS[hostOfTarget(t)]?.includes(type) ?? false;
/** Looks that any visitor of a website could do. */
const LIGHT: ScanType[] = ["dns", "tls", "web", "intel"];
/** Public addresses need proof of ownership before anything more than a light look. */
export const needsProof = (t: Target, place: Place, type: ScanType, level: Level) => place.open && !t.proven && !practice(t, type) && (level > 1 || !LIGHT.includes(type));

/** "" = allowed; otherwise the reason. */
export function refusal(t: Target | undefined, type: ScanType, level: Level, place: Place | null, now = new Date()): string {
  if (!t) return "This target is not registered. Add it first, with the reason why you may test it.";
  if (!t.note.trim()) return "The reason why this may be tested is missing.";
  if (t.until && now > new Date(`${t.until}T23:59:59`)) return `The permission for ${t.name} ended on ${t.until}.`;
  if (t.from && t.to) { const c = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`, ok = t.from <= t.to ? c >= t.from && c < t.to : c >= t.from || c < t.to; if (!ok) return `${t.name} may only be tested from ${t.from} to ${t.to}.`; }
  if (!t.types.includes(type)) return `${SCAN_TYPES[type]} is switched off for ${t.name}.`;
  if (level > t.level) return `This check is heavier than you allowed for ${t.name}.`;
  if (place && needsProof(t, place, type, level)) return "This address is public. Prove first that it is yours: open the target and press Prove it.";
  return "";
}
/** Looks for the code that only the owner could place: in DNS, or in a file on the website. */
export async function prove(t: Target, get: (url: string) => Promise<string>, txt: (name: string) => Promise<string[][]> = (n) => dns.resolveTxt(n)): Promise<string> {
  const host = hostOfTarget(t); if (!host) return no("Only names and addresses need a proof.");
  if (!net.isIP(host)) for (const name of [`_friday-check.${host}`, host]) if ((await txt(name).catch(() => [])).some((r) => r.join("").trim() === t.code)) return `DNS record at ${name}`;
  const at = t.kind === "url" ? [new URL(t.value).origin] : [`https://${host}`, `http://${host}`];
  for (const o of at) { const url = `${o}/.well-known/friday-check.txt`; if ((await get(url).catch(() => "")).trim() === t.code) return `File at ${url}`; }
  return no(`The code was not found. Put ${t.code} in a TXT record named _friday-check.${host}, or in the file /.well-known/friday-check.txt on the website.`);
}
export const fitting: Record<TargetKind, ScanType[]> = {
  host: ["hosts", "ports", "tls", "web", "vuln", "intel"], network: ["hosts", "ports"], domain: ["dns", "ports", "tls", "web", "vuln", "intel"], url: ["dns", "tls", "web", "api", "vuln", "load"], folder: ["code", "deps", "cloud", "container", "malware", "integrity"],
  file: ["malware", "integrity", "traffic", "intel"], image: ["container"], cloud: ["cloud"], "this-pc": ["system", "traffic", "wifi", "ports"],
};
export const profileFits = (kind: TargetKind, profile: string) => PROFILES[profile]?.types.some((x) => fitting[kind].includes(x)) ?? false;
