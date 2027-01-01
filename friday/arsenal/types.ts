/** PROJECT CYBER ARSENAL: shared words. Nothing here imports Node, so the pages can use it too. */
export const SCAN_TYPES = {
  hosts: "Host discovery", ports: "Ports and services", dns: "DNS and subdomains", tls: "TLS and certificates", web: "Web security", api: "API security", vuln: "Known vulnerabilities",
  cloud: "Cloud configuration", container: "Containers", code: "Source code", deps: "Dependencies", malware: "Malware", integrity: "File integrity", wifi: "Wireless", system: "This computer", traffic: "Traffic and connections", intel: "Threat intelligence", load: "Load test",
} as const;
export type ScanType = keyof typeof SCAN_TYPES;
export type TargetKind = "host" | "network" | "domain" | "url" | "folder" | "file" | "image" | "cloud" | "this-pc";
export const KINDS: Record<TargetKind, { name: string; hint: string }> = {
  "this-pc": { name: "This computer", hint: "" }, host: { name: "One device", hint: "192.168.1.20" }, network: { name: "My network", hint: "192.168.1.0/24" }, domain: { name: "Domain", hint: "example.com" }, url: { name: "Website or API", hint: "https://example.com" },
  folder: { name: "Project folder", hint: "C:\\Projects\\shop" }, file: { name: "One file", hint: "C:\\Users\\me\\Downloads\\setup.exe" }, image: { name: "Container image", hint: "nginx:1.27" }, cloud: { name: "AWS profile", hint: "default" },
};
/** 1 looks without load, 2 touches every port or page, 3 can disturb a weak system. */
export type Level = 1 | 2 | 3;
export const LEVELS: Record<Level, string> = { 1: "Light", 2: "Normal", 3: "Heavy" };
export type Basis = "mine" | "permission" | "lab";
export interface Target {
  id: string; name: string; kind: TargetKind; value: string;
  /** Why it may be tested, in the person's words. */
  basis: Basis; note: string;
  /** More names or addresses that belong to it ("*.example.com"), and what must never be touched. */
  include: string[]; exclude: string[];
  types: ScanType[]; level: Level; rate: number;
  /** Hours of the day in which it may be tested, and the last day. */
  from?: string; to?: string; until?: string;
  at: string;
  /** For public addresses: a code that only the owner can place. */
  code: string; proven?: string;
}
export type Severity = "critical" | "high" | "medium" | "low" | "info";
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];
/** confirmed = measured directly; suspected = a tool matched something; unverified = only reported. */
export type Certainty = "confirmed" | "suspected" | "unverified";
export interface RawFinding { title: string; severity: Severity; certainty: Certainty; asset: string; place?: string; cve?: string[]; cvss?: number; evidence: string; why?: string; fix?: string; rule?: string; /** Name and version of a package, "lodash 4.17.4". */ part?: string }
export interface Intel { cve: string; title?: string; cvss?: number; severity?: Severity; kev?: { added: string; due: string; action: string }; epss?: number; fix?: string; links: string[]; source: string; at: string }
export interface Finding extends RawFinding {
  id: string; target: string; risk: number; first: string; last: string; state: "open" | "fixed" | "accepted" | "false" | "gone";
  sources: Array<{ tool: string; /** Which check, so a later run of the same check can say that it is gone. */ check: string; scan: string; at: string; evidence: string }>; intel?: Intel[];
}
export type StepState = "waiting" | "running" | "done" | "failed" | "cancelled" | "unavailable";
export interface Step { id: string; check: string; name: string; tool: string; agent: ArsenalAgent; type: ScanType; level: Level; state: StepState; command?: string; exit?: number | null; ms?: number; why?: string; /** It does not apply here, which is no gap. */ na?: boolean; found: number; startedAt?: string }
export type ScanState = "QUEUED" | "WAITING_APPROVAL" | "RUNNING" | "COMPLETED" | "PARTIAL" | "FAILED" | "CANCELLED";
export const SCAN_ENDED: ReadonlySet<ScanState> = new Set<ScanState>(["COMPLETED", "PARTIAL", "FAILED", "CANCELLED"]);
export interface Scan {
  id: string; name: string; profile: string; target: string; targetName: string; targetValue: string; scope: string; by: "person" | "voice" | "phone" | "mission";
  state: ScanState; at: string; startedAt?: string; endedAt?: string; steps: Step[]; report: string; /** Findings it saw. */ findings: string[]; counts: Record<Severity, number>; lab?: boolean; gaps: string[]; seal?: string; why?: string;
}
/** Everything that happens in an operation. The live screen, the replay and the phone are drawn from these and nothing else. */
export type OpKind = "start" | "scope" | "plan" | "launch" | "line" | "stage" | "host" | "port" | "service" | "asset" | "exit" | "finding" | "skip" | "error" | "recover" | "report" | "done";
export interface OpEvent { n: number; t: number; k: OpKind; scan: string; step?: string; agent?: ArsenalAgent; text?: string; host?: string; port?: number; name?: string; sev?: Severity; finding?: string; err?: boolean; exit?: number | null; done?: number; of?: number; /** Percent, only when the tool itself reports one. */ pct?: number; state?: ScanState; /** Friday's own plan, not something a tool reported. */ own?: boolean }

export interface Port { port: number; service?: string; version?: string; cpe?: string; at: string }
export interface Asset { id: string; target: string; host: string; name?: string; mac?: string; vendor?: string; kind: "device" | "name" | "website" | "project"; ports: Port[]; first: string; last: string; scan: string; note?: string }

export const ARSENAL_AGENTS = {
  recon: { name: "Recon Agent", does: "Checks the scope, chooses the tools and reads public names.", types: ["dns", "hosts"] },
  network: { name: "Network Analysis Agent", does: "Finds devices, open ports and services.", types: ["hosts", "ports"] },
  web: { name: "Web Security Agent", does: "Checks pages, headers and TLS.", types: ["web", "tls", "load"] },
  api: { name: "API Security Agent", does: "Checks how an API answers strangers.", types: ["api"] },
  vuln: { name: "Vulnerability Intelligence Agent", does: "Matches findings with CVE, KEV and EPSS.", types: ["vuln"] },
  cloud: { name: "Cloud Security Agent", does: "Checks cloud, container and infrastructure settings.", types: ["cloud", "container"] },
  malware: { name: "Malware Analysis Agent", does: "Examines files without ever starting them.", types: ["malware", "integrity"] },
  forensics: { name: "Digital Forensics Agent", does: "Reads evidence and metadata without changing it.", types: ["integrity"] },
  wireless: { name: "Wireless Security Agent", does: "Checks the Wi-Fi this PC uses. Never attacks one.", types: ["wifi"] },
  threat: { name: "Threat Intelligence Agent", does: "Asks VirusTotal, AbuseIPDB and Shodan, with your key.", types: ["intel"] },
  code: { name: "Code Security Agent", does: "Checks code, secrets and dependencies.", types: ["code", "deps"] },
  defense: { name: "Defensive Monitoring Agent", does: "Checks this PC's protection, connections and logs.", types: ["system", "traffic"] },
  report: { name: "Report Generation Agent", does: "Writes the report from stored results.", types: [] },
  verify: { name: "Verification Agent", does: "Reads the results, joins doubles and says what is certain.", types: [] },
} as const satisfies Record<string, { name: string; does: string; types: readonly ScanType[] }>;
export type ArsenalAgent = keyof typeof ARSENAL_AGENTS;

/** What a saved set of checks covers. `level` is the most it may do; the target can allow less. */
export const PROFILES: Record<string, { name: string; does: string; types: ScanType[]; level: Level }> = {
  quick: { name: "Quick audit", does: "A light look. Seconds to a minute.", types: ["dns", "tls", "web", "ports", "code", "deps", "malware", "system", "container", "cloud"], level: 1 },
  standard: { name: "Standard audit", does: "A wider check with the tools that are installed.", types: ["dns", "hosts", "ports", "tls", "web", "api", "vuln", "code", "deps", "malware", "integrity", "system", "traffic", "container", "cloud"], level: 2 },
  deep: { name: "Deep audit", does: "Every fitting check. Can take long and always asks first.", types: ["dns", "hosts", "ports", "tls", "web", "api", "vuln", "code", "deps", "malware", "integrity", "system", "traffic", "wifi", "container", "cloud", "intel"], level: 3 },
  web: { name: "Web application audit", does: "HTTP, headers, TLS and known web problems.", types: ["tls", "web", "api", "vuln", "dns"], level: 2 },
  network: { name: "Network audit", does: "Devices, ports and services.", types: ["hosts", "ports"], level: 2 },
  cloud: { name: "Cloud audit", does: "Cloud rights, storage and infrastructure files.", types: ["cloud", "container"], level: 2 },
  code: { name: "Code audit", does: "Code, secrets and dependencies.", types: ["code", "deps", "cloud", "container"], level: 2 },
  malware: { name: "Malware analysis", does: "Signatures, rules and fingerprints. The file is never started.", types: ["malware", "integrity", "intel"], level: 2 },
};
export type ToolState = "AVAILABLE" | "NOT_INSTALLED" | "INSTALLING" | "INSTALLED" | "UPDATE_AVAILABLE" | "INCOMPATIBLE" | "FAILED" | "REQUIRES_APPROVAL";
export const TOOL_STATES: Record<ToolState, string> = { AVAILABLE: "Available", NOT_INSTALLED: "Not installed", INSTALLING: "Installing", INSTALLED: "Installed", UPDATE_AVAILABLE: "Update available", INCOMPATIBLE: "Not for this system", FAILED: "Failed", REQUIRES_APPROVAL: "Waiting for your yes" };
