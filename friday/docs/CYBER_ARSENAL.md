# Cyber Arsenal

A security workstation inside FRIDAY. It starts real programs on this PC, reads their results, and shows the operation live.
It is for your own computers, networks, websites, code and files, and for targets you have written permission to test.

## Where it is

- PC: say or type "open cyber arsenal", or press the button in "This computer". "Scan my computer" and "scan Lab site" start a scan.
- Phone: Settings > Cyber Arsenal. The tools run on the paired PC; the phone starts, watches, answers and stops.
- Missions and ECHO use it as the service `security_scan`. Every such scan waits for the person's yes.

## How it is built

| Part | File |
| --- | --- |
| Words shared by PC, phone and tests | `arsenal/types.ts`, `arsenal/words.ts` |
| The 93 tools: source, install way, systems, version check | `arsenal/registry.ts` |
| Starting a process: no shell, clean environment, time limit, whole process family ends | `arsenal/run.ts` |
| Finding, installing, verifying, updating and removing tools | `arsenal/tools.ts` |
| Who may be tested, and what | `arsenal/scope.ts` |
| The checks: arguments and result readers of 21 tools | `arsenal/adapters.ts` |
| FRIDAY's own checks, which need no tool | `arsenal/native.ts` |
| Joining doubles, risk, CVE list, CISA KEV, EPSS, NVD | `arsenal/findings.ts` |
| Queue, events, approval, storage, laboratory | `arsenal/arsenal.ts` |
| PDF, HTML, CSV and JSON reports | `arsenal/report.ts` |
| Routes, voice, missions, phone | `arsenal/desk.ts` |
| Screens | `src/arsenal/` (shared), `src/golden/Arsenal.tsx` (PC), `src/mobile/arsenal.ts` (phone) |

Everything is stored in `arsenal/` of FRIDAY's data folder. Service keys are in the encrypted key store.

## Three kinds of tools

Each tool page says which one it is.

- **Friday runs it** (21): started in scans, and its results are read.
- **You work in it**: programs with their own window or console, such as Wireshark, Burp Suite or Ghidra. FRIDAY finds them, checks their version, and installs them where a trusted source exists. It does not read their results.
- **Needs its own server / your own key**: for example OpenVAS, Wazuh, Shodan. FRIDAY says so and does not pretend.

"Installed" appears only after the program itself has answered with its version. Downloads come from the maker's GitHub release and must match the maker's checksum list; others come from PyPI (in a closed folder), winget, apt or Homebrew. Installing always asks first.

## Rules the engine enforces

- A target must be registered by the person, with a reason. A voice, a mission or the phone can only name registered targets.
- The address is checked again right before every check. Excluded, reserved and cloud metadata addresses are refused; a name that moves out of the scope is not followed.
- Public addresses need proof of ownership (a DNS record or a file) before anything more than a light look.
- Limits per target: kinds of checks, strength, requests per second, hours, last day.
- Heavy checks always ask. Scans from voice, phone and missions ask when they are more than a light look; missions always ask.
- There is no free shell. Arguments are built from fixed templates. FRIDAY's own keys are not handed to programs.
- Nothing attacks: no password guessing, no exploitation, no floods, no attacks on Wi-Fi. The load test is small, limited, and only for your own website.

## What the screen shows

One list of numbered events per operation (`events.jsonl`) feeds the live view, the replay and the phone. `src/arsenal/story.ts` works out the picture from these events and from nothing else. A percent is shown only when the tool itself reports one. A lost event is noticed and fetched again. The log is sealed with a hash, and a changed log is reported. Badges: LIVE EXECUTION, REPLAY of a real scan, LAB TARGET, NOT CONNECTED.

A finding is **confirmed** (measured directly), **suspected** (a tool matched something) or **unverified** (only reported). An open port alone is never "confirmed".

## Tests

- `npm run test:arsenal`: engine and live view, with real sockets and processes. Nmap is played by a small program so it runs anywhere.
- GitHub workflow **Check Cyber Arsenal**: installs the real tools on clean Windows and Linux machines and scans a small lab there.

Not proven on a real run yet, only on saved examples: Subfinder, DNSRecon and Prowler (they need a real domain or AWS account), the Wi-Fi check, VirusTotal, AbuseIPDB and Shodan (they need your key), and container images.

## Known limits

- One scan runs at a time; others wait. Inside a scan up to four checks run at once, depending on memory and processor.
- Nikto keeps to the speed limit of the target and stops after 10 minutes. With a limit below about 10 requests a second it does not finish, and the report says so.
- DNSRecon comes from its maker's GitHub release 1.6.3 and needs Python 3.12 or newer; later releases need Python 3.14. The package of Ubuntu 26.04 does not start.
- Nikto, testssl.sh, DNSRecon and Lynis have no native Windows version. FRIDAY's own checks cover the basics there.
- The practice lab is OWASP Juice Shop in Docker, reachable from this PC only. crAPI is listed but started by hand.
- Country or city of an address is not shown, because there is no reliable source for it here.
