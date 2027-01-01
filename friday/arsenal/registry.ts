/**
 * Every tool of the arsenal, and honestly what FRIDAY does with it.
 *  scan    = FRIDAY runs it in scans and reads its results
 *  open    = FRIDAY installs and checks it; the person works in it
 *  service = an internet service that needs the person's key
 *  own     = needs its own server, licence or virtual machine; FRIDAY says what, and does not pretend
 */
export type Os = "win" | "linux" | "mac";
export type Use = "scan" | "open" | "service" | "own";
export type Get =
  | { by: "winget" | "apt" | "brew" | "pip"; id: string; os?: Os[]; /** pip only: take this release of the GitHub project, because PyPI has only an old copy by somebody else. */ from?: { repo: string; tag: string } }
  | { by: "release"; repo: string; files: Partial<Record<Os, string>>; sums: string };
export interface Tool { id: string; name: string; cats: string[]; use: Use; site: string; does: string; exe: string[]; ver: string[]; match: RegExp; get: Get[]; os: Os[]; note?: string; admin?: boolean; /** Another program it needs. */ needs?: string[]; secret?: string; /** Started as `python -m`, because its Windows starter is a script. */ mod?: string }

export const CATEGORIES: Record<string, string> = {
  osint: "Reconnaissance", network: "Network discovery", packets: "Packet analysis", web: "Web and API", vuln: "Vulnerabilities", dns: "DNS and domains", malware: "Malware and reverse engineering", password: "Password auditing",
  intel: "Threat intelligence", cloud: "Cloud and containers", code: "Code and dependencies", forensics: "Forensics", wireless: "Wireless", privacy: "Privacy and metadata", load: "Load testing", defense: "Monitoring", harden: "Hardening",
};
const ALL: Os[] = ["win", "linux", "mac"], UNIX: Os[] = ["linux", "mac"];
const winget = (id: string): Get => ({ by: "winget", id, os: ["win"] }), apt = (id: string): Get => ({ by: "apt", id, os: ["linux"] }), brew = (id: string): Get => ({ by: "brew", id, os: ["mac"] }), pip = (id: string, os: Os[] = ALL): Get => ({ by: "pip", id, os });
const rel = (repo: string, win: string, linux: string, mac: string, sums: string): Get => ({ by: "release", repo, files: { ...(win ? { win } : {}), ...(linux ? { linux } : {}), ...(mac ? { mac } : {}) }, sums });
type Extra = Partial<Pick<Tool, "exe" | "ver" | "match" | "get" | "os" | "note" | "admin" | "needs" | "secret" | "mod">>;
const V = /(\d+\.\d+(?:\.\d+)*[a-zA-Z0-9~-]*)/;
const t = (id: string, name: string, cats: string, use: Use, site: string, does: string, x: Extra = {}): Tool => ({ id, name, cats: cats.split(" "), use, site, does, exe: [id], ver: ["--version"], match: V, get: [], os: ALL, ...x });
const pd = (n: string) => rel(`projectdiscovery/${n}`, `${n}_{v}_windows_amd64.zip`, `${n}_{v}_linux_amd64.zip`, `${n}_{v}_macOS_arm64.zip`, `${n}_{v}_checksums.txt`);
const HAND = "FRIDAY does not run this by itself, because it attacks passwords or systems. Use it yourself, only on what is yours.";

export const TOOLS: Tool[] = [
  // reconnaissance
  t("theharvester", "theHarvester", "osint", "open", "https://github.com/laramies/theHarvester", "Collects public e-mail addresses and names of a domain.", { exe: ["theHarvester"], ver: ["--help"], match: /theHarvester\s+(\d[\d.]+)/i, os: UNIX, note: "The maker installs it from source. Follow the guide on its page." }),
  t("spiderfoot", "SpiderFoot", "osint", "open", "https://github.com/smicallef/spiderfoot", "Automates public research about a domain.", { exe: ["spiderfoot", "sf.py"], note: "The maker installs it from source. Follow the guide on its page." }),
  t("maltego", "Maltego", "osint", "open", "https://www.maltego.com", "Draws connections between public facts.", { get: [winget("Maltego.Maltego")], note: "Needs a free account at the maker." }),
  t("amass", "Amass", "osint dns", "open", "https://github.com/owasp-amass/amass", "Maps the names that belong to a domain.", { ver: ["-version"], get: [rel("owasp-amass/amass", "amass_windows_amd64.zip", "amass_linux_amd64.tar.gz", "amass_darwin_arm64.tar.gz", "amass_checksums.txt")] }),
  t("recon-ng", "Recon-ng", "osint", "open", "https://github.com/lanmaster53/recon-ng", "A console for public research.", { os: UNIX, note: "The maker installs it from source. Follow the guide on its page." }),
  t("sherlock", "Sherlock", "osint", "open", "https://github.com/sherlock-project/sherlock", "Looks for one user name on many sites.", { get: [pip("sherlock-project")], note: "You start it yourself: it is about people, so FRIDAY does not aim it at anybody." }),
  t("subfinder", "Subfinder", "osint dns", "scan", "https://github.com/projectdiscovery/subfinder", "Finds subdomains from public sources.", { ver: ["-version"], get: [pd("subfinder")] }),
  t("httpx", "httpx", "osint web", "scan", "https://github.com/projectdiscovery/httpx", "Sees which web addresses answer, and with what.", { ver: ["-version"], match: /Current Version:\s*v?(\d[\d.]+)/i, get: [pd("httpx")] }),
  // network
  t("nmap", "Nmap", "network", "scan", "https://nmap.org", "Finds devices, open ports and services.", { match: /Nmap version (\d[\w.]+)/, get: [winget("Insecure.Nmap"), apt("nmap"), brew("nmap")], admin: true }),
  t("masscan", "Masscan", "network", "open", "https://github.com/robertdavidgraham/masscan", "Very fast port scanner.", { match: /version (\d[\w.]+)/i, get: [apt("masscan"), brew("masscan")], os: UNIX, note: "So fast that it can disturb a network. FRIDAY uses Nmap with a speed limit." }),
  t("netdiscover", "Netdiscover", "network", "open", "https://github.com/netdiscover-scanner/netdiscover", "Finds devices by ARP.", { ver: ["-h"], match: /Netdiscover (\d[\w.-]+)/i, get: [apt("netdiscover")], os: ["linux"], admin: true }),
  t("arp-scan", "arp-scan", "network", "open", "https://github.com/royhills/arp-scan", "Finds devices by ARP.", { get: [apt("arp-scan"), brew("arp-scan")], os: UNIX, admin: true }),
  t("angryip", "Angry IP Scanner", "network", "open", "https://angryip.org", "A scanner with windows.", { exe: ["ipscan"], get: [winget("angryziber.AngryIPScanner")] }),
  t("fing", "Fing", "network", "open", "https://www.fing.com", "Names the devices in your home network.", { get: [winget("Fing.Fing")], note: "Needs an account at the maker." }),
  // packets
  t("wireshark", "Wireshark", "packets", "open", "https://www.wireshark.org", "Shows every packet on your own network card.", { exe: ["tshark", "wireshark"], match: /(?:TShark|Wireshark)[^\d]*(\d[\d.]+)/, get: [winget("WiresharkFoundation.Wireshark"), apt("wireshark"), brew("wireshark")], admin: true }),
  t("tcpdump", "tcpdump", "packets", "open", "https://www.tcpdump.org", "Records packets in a terminal.", { match: /tcpdump version (\d[\w.]+)/, get: [apt("tcpdump"), brew("tcpdump")], os: UNIX, admin: true }),
  t("zeek", "Zeek", "packets defense", "own", "https://zeek.org", "Turns traffic into logs.", { os: UNIX, note: "Needs its own always-on Linux sensor." }),
  t("suricata", "Suricata", "packets defense", "own", "https://suricata.io", "Finds attacks in traffic.", { exe: ["suricata"], ver: ["-V"], os: UNIX, note: "Needs its own always-on sensor in the network." }),
  t("networkminer", "NetworkMiner", "packets forensics", "open", "https://www.netresec.com/?page=NetworkMiner", "Takes files and names out of recordings.", { exe: ["NetworkMiner"], os: ["win"], note: "Download it from the maker's page; there is no trusted package." }),
  t("etherape", "EtherApe", "packets", "open", "https://etherape.sourceforge.io", "Draws the traffic of your network.", { get: [apt("etherape")], os: ["linux"], admin: true }),
  // web
  t("burp", "Burp Suite Community", "web", "open", "https://portswigger.net/burp/communitydownload", "Looks between your browser and your own website.", { exe: ["BurpSuiteCommunity"], get: [winget("PortSwigger.BurpSuite.Community")] }),
  t("zap", "OWASP ZAP", "web", "open", "https://www.zaproxy.org", "Checks web applications.", { exe: ["zap.sh", "zap.bat", "ZAP"], ver: ["-version"], get: [winget("ZAP.ZAP"), brew("zap")], needs: ["java"] }),
  t("sqlmap", "sqlmap", "web", "open", "https://sqlmap.org", "Proves SQL injection by using it.", { get: [pip("sqlmap")], note: HAND }),
  t("ffuf", "ffuf", "web", "scan", "https://github.com/ffuf/ffuf", "Looks for forgotten files on your own website.", { ver: ["-V"], get: [rel("ffuf/ffuf", "ffuf_{v}_windows_amd64.zip", "ffuf_{v}_linux_amd64.tar.gz", "ffuf_{v}_macOS_arm64.tar.gz", "ffuf_{v}_checksums.txt")] }),
  t("nikto", "Nikto", "web", "scan", "https://github.com/sullo/nikto", "Checks a web server for old and risky files.", { ver: ["-Version"], match: /Nikto\D+(\d+\.\d+[\d.]*)/i, get: [apt("nikto"), brew("nikto")], os: UNIX }),
  t("postman", "Postman", "web", "open", "https://www.postman.com", "Tries out your own API.", { get: [winget("Postman.Postman"), brew("postman")] }),
  t("juice-shop", "OWASP Juice Shop", "web", "own", "https://owasp.org/www-project-juice-shop/", "A shop that is broken on purpose, to practise on.", { exe: [], note: "Start it under Settings, Laboratory. It needs Docker." }),
  t("crapi", "OWASP crAPI", "web", "own", "https://github.com/OWASP/crAPI", "An API that is broken on purpose.", { exe: [], note: "Several containers from the maker's compose file. Start it yourself, then add http://127.0.0.1:8888 as a laboratory target." }),
  // vulnerabilities
  t("nuclei", "Nuclei", "vuln web", "scan", "https://github.com/projectdiscovery/nuclei", "Compares your website with thousands of known problems.", { ver: ["-version"], match: /v?(\d+\.\d+\.\d+)/, get: [pd("nuclei")] }),
  t("openvas", "OpenVAS / Greenbone", "vuln", "own", "https://greenbone.github.io/docs/latest/", "A full vulnerability scanner.", { exe: [], note: "Needs its own Linux server with 4 GB memory and more." }),
  t("nessus", "Nessus", "vuln", "own", "https://www.tenable.com/products/nessus", "A commercial vulnerability scanner.", { exe: [], note: "Needs a licence and its own service." }),
  t("trivy", "Trivy", "vuln cloud code", "scan", "https://github.com/aquasecurity/trivy", "Checks packages, containers and infrastructure files.", { match: /Version:\s*(\d[\d.]+)/, get: [rel("aquasecurity/trivy", "trivy_{v}_windows-64bit.zip", "trivy_{v}_Linux-64bit.tar.gz", "trivy_{v}_macOS-ARM64.tar.gz", "trivy_{v}_checksums.txt")] }),
  t("grype", "Grype", "vuln code", "scan", "https://github.com/anchore/grype", "Finds known vulnerabilities in packages and containers.", { ver: ["version"], match: /Version:\s*(\d[\d.]+)/, get: [rel("anchore/grype", "grype_{v}_windows_amd64.zip", "grype_{v}_linux_amd64.tar.gz", "grype_{v}_darwin_arm64.tar.gz", "grype_{v}_checksums.txt")] }),
  t("openscap", "OpenSCAP", "vuln harden", "open", "https://www.open-scap.org", "Checks Linux against security rules.", { exe: ["oscap"], get: [apt("openscap-scanner")], os: ["linux"] }),
  // dns
  t("dnsrecon", "DNSRecon", "dns", "scan", "https://github.com/darkoperator/dnsrecon", "Reads all public DNS records of a domain.", { ver: ["-V"], match: /version:?\s*v?(\d[\d.]+)/i, get: [{ by: "pip", id: "dnsrecon", from: { repo: "darkoperator/dnsrecon", tag: "1.6.3" }, os: UNIX }], os: UNIX, note: "Needs Python 3.12 or newer. The package of Ubuntu 26.04 does not start, so FRIDAY takes the maker's own release 1.6.3; newer ones need Python 3.14." }),
  t("dnsenum", "dnsenum", "dns", "open", "https://github.com/fwaeytens/dnsenum", "Lists DNS information.", { ver: ["--help"], match: /VERSION:?\s*(\d[\d.]+)/i, get: [apt("dnsenum")], os: ["linux"] }),
  t("dig", "dig", "dns", "open", "https://www.isc.org/bind/", "Asks a DNS server one question.", { ver: ["-v"], match: /DiG (\d[\w.]+)/, get: [apt("bind9-dnsutils"), brew("bind")], os: UNIX }),
  t("testssl", "testssl.sh", "dns web", "scan", "https://testssl.sh", "Checks the encryption of a server in depth.", { exe: ["testssl", "testssl.sh"], match: /testssl(?:\.sh)?\s+(?:version\s+)?v?(\d[\w.~-]+)/i, get: [apt("testssl.sh"), brew("testssl")], os: UNIX, note: "On Windows FRIDAY's own TLS check does this." }),
  t("securitytrails", "SecurityTrails", "dns intel", "own", "https://securitytrails.com", "History of domains.", { exe: [], note: "Paid service. Not connected." }),
  // malware
  t("yara", "YARA", "malware", "scan", "https://github.com/VirusTotal/yara", "Looks for patterns in files with your rules.", { get: [winget("VirusTotal.YARA"), apt("yara"), brew("yara")] }),
  t("clamav", "ClamAV", "malware", "scan", "https://www.clamav.net", "Open source virus scanner.", { exe: ["clamscan"], match: /ClamAV (\d[\d.]+)/, get: [winget("Cisco.ClamAV"), apt("clamav"), brew("clamav")], admin: true }),
  t("ghidra", "Ghidra", "malware", "open", "https://github.com/NationalSecurityAgency/ghidra", "Reads programs without their source.", { exe: ["ghidraRun"], needs: ["java"], note: "Download it from its official page. It needs Java 21." }),
  t("cutter", "Cutter", "malware", "open", "https://cutter.re", "Reads programs without their source.", { get: [winget("Rizin.Cutter"), brew("cutter")] }),
  t("remnux", "REMnux", "malware", "own", "https://remnux.org", "A Linux made for malware analysis.", { exe: [], os: ALL, note: "A whole virtual machine. Keep it cut off from your network." }),
  t("cape", "CAPE Sandbox", "malware", "own", "https://github.com/kevoreilly/CAPEv2", "Watches malware run in a closed machine.", { exe: [], note: "Needs its own Linux host with virtual machines. FRIDAY never starts a suspicious file." }),
  t("cuckoo", "Cuckoo Sandbox", "malware", "own", "https://github.com/cert-ee/cuckoo3", "Watches malware run in a closed machine.", { exe: [], note: "Needs its own Linux host with virtual machines." }),
  t("floss", "FLOSS", "malware", "open", "https://github.com/mandiant/flare-floss", "Takes hidden text out of Windows programs.", { ver: ["--version"], get: [pip("flare-floss")] }),
  // passwords
  t("hashcat", "Hashcat", "password", "open", "https://hashcat.net/hashcat/", "Tests how strong your own password hashes are.", { match: /v?(\d+\.\d+\.\d+)/, get: [apt("hashcat"), brew("hashcat")], note: HAND }),
  t("john", "John the Ripper", "password", "open", "https://www.openwall.com/john/", "Tests how strong your own password hashes are.", { ver: [], match: /John the Ripper[^\d]*(\d[\d.]+)/, get: [apt("john"), brew("john")], note: HAND }),
  t("keepassxc", "KeePassXC", "password", "open", "https://keepassxc.org", "Keeps your passwords safe.", { exe: ["keepassxc-cli", "keepassxc"], get: [winget("KeePassXCTeam.KeePassXC"), apt("keepassxc"), brew("keepassxc")] }),
  // intelligence
  t("shodan", "Shodan", "intel", "service", "https://www.shodan.io", "What the internet sees of your own address.", { exe: [], secret: "arsenal:shodan" }),
  t("censys", "Censys", "intel", "own", "https://censys.com", "What the internet sees of an address.", { exe: [], note: "Not connected. Shodan answers the same question here." }),
  t("virustotal", "VirusTotal", "intel malware", "service", "https://www.virustotal.com", "Knows the fingerprints of files. Your file itself is never sent.", { exe: [], secret: "arsenal:virustotal" }),
  t("abuseipdb", "AbuseIPDB", "intel", "service", "https://www.abuseipdb.com", "Knows addresses that were reported for attacks.", { exe: [], secret: "arsenal:abuseipdb" }),
  t("misp", "MISP", "intel", "own", "https://www.misp-project.org", "Shares threat information in a team.", { exe: [], note: "Needs its own server." }),
  t("opencti", "OpenCTI", "intel", "own", "https://filigran.io/platforms/opencti/", "Organises threat information.", { exe: [], note: "Needs its own server with 16 GB memory." }),
  // cloud
  t("prowler", "Prowler", "cloud", "scan", "https://github.com/prowler-cloud/prowler", "Checks an AWS account against security rules.", { ver: ["-v"], match: /Prowler\s+v?(\d[\d.]+)/i, get: [pip("prowler")] }),
  t("scoutsuite", "ScoutSuite", "cloud", "open", "https://github.com/nccgroup/ScoutSuite", "Checks several clouds.", { exe: ["scout"], match: /(\d+\.\d+\.\d+)/, get: [pip("scoutsuite")], note: "Prowler does the scan in FRIDAY." }),
  t("cloudsplaining", "Cloudsplaining", "cloud", "open", "https://github.com/salesforce/cloudsplaining", "Finds AWS rights that are too wide.", { get: [pip("cloudsplaining")] }),
  t("kube-bench", "kube-bench", "cloud", "open", "https://github.com/aquasecurity/kube-bench", "Checks a Kubernetes node against the CIS rules.", { ver: ["version"], get: [rel("aquasecurity/kube-bench", "", "kube-bench_{v}_linux_amd64.tar.gz", "", "kube-bench_{v}_checksums.txt")], os: ["linux"] }),
  t("kube-hunter", "kube-hunter", "cloud", "own", "https://github.com/aquasecurity/kube-hunter", "Looked for holes in Kubernetes.", { note: "Its maker has stopped working on it and recommends Trivy, which FRIDAY uses." }),
  t("checkov", "Checkov", "cloud code", "scan", "https://www.checkov.io", "Checks Terraform, Docker and Kubernetes files.", { match: /(\d+\.\d+\.\d+)/, get: [pip("checkov")], mod: "checkov.main" }),
  t("tfsec", "tfsec", "cloud", "own", "https://github.com/aquasecurity/tfsec", "Checked Terraform files.", { note: "Its maker has moved it into Trivy, which FRIDAY uses." }),
  // code
  t("semgrep", "Semgrep", "code", "scan", "https://semgrep.dev", "Finds risky patterns in many languages.", { ver: ["--version", "--disable-version-check"], get: [pip("semgrep")] }),
  t("codeql", "CodeQL", "code", "open", "https://codeql.github.com", "Deep analysis of code.", { get: [], note: "Free for open source and research only. Download it from GitHub." }),
  t("bandit", "Bandit", "code", "scan", "https://bandit.readthedocs.io", "Checks Python code.", { match: /bandit (\d[\d.]+)/, get: [pip("bandit")] }),
  t("gitleaks", "Gitleaks", "code", "scan", "https://github.com/gitleaks/gitleaks", "Finds keys and passwords in code.", { ver: ["version"], match: /(\d+\.\d+\.\d+|version is set by build process)/, get: [rel("gitleaks/gitleaks", "gitleaks_{v}_windows_x64.zip", "gitleaks_{v}_linux_x64.tar.gz", "gitleaks_{v}_darwin_arm64.tar.gz", "gitleaks_{v}_checksums.txt")] }),
  t("trufflehog", "TruffleHog", "code", "open", "https://github.com/trufflesecurity/trufflehog", "Finds keys, and tests them at the service.", { get: [rel("trufflesecurity/trufflehog", "trufflehog_{v}_windows_amd64.tar.gz", "trufflehog_{v}_linux_amd64.tar.gz", "trufflehog_{v}_darwin_arm64.tar.gz", "trufflehog_{v}_checksums.txt")], note: "FRIDAY uses Gitleaks, which never tries a key it finds." }),
  t("dependency-check", "OWASP Dependency-Check", "code", "open", "https://owasp.org/www-project-dependency-check/", "Finds known problems in Java libraries.", { exe: ["dependency-check", "dependency-check.bat", "dependency-check.sh"], get: [brew("dependency-check")], needs: ["java"] }),
  t("osv-scanner", "OSV-Scanner", "code", "scan", "https://google.github.io/osv-scanner/", "Compares your packages with the OSV database.", { match: /version:\s*(\d[\d.]+)/i, get: [rel("google/osv-scanner", "osv-scanner_windows_amd64.exe", "osv-scanner_linux_amd64", "osv-scanner_darwin_arm64", "osv-scanner_SHA256SUMS")] }),
  t("syft", "Syft", "code", "open", "https://github.com/anchore/syft", "Lists every package inside a project or container.", { ver: ["version"], match: /Version:\s*(\d[\d.]+)/, get: [rel("anchore/syft", "syft_{v}_windows_amd64.zip", "syft_{v}_linux_amd64.tar.gz", "syft_{v}_darwin_arm64.tar.gz", "syft_{v}_checksums.txt")] }),
  // forensics
  t("autopsy", "Autopsy", "forensics", "open", "https://www.autopsy.com", "Examines copies of disks.", { get: [winget("SleuthKit.Autopsy")] }),
  t("sleuthkit", "The Sleuth Kit", "forensics", "open", "https://www.sleuthkit.org", "Reads file systems in disk copies.", { exe: ["fls"], ver: ["-V"], get: [apt("sleuthkit"), brew("sleuthkit")] }),
  t("volatility", "Volatility 3", "forensics", "open", "https://github.com/volatilityfoundation/volatility3", "Reads copies of a computer's memory.", { exe: ["vol"], ver: ["-h"], match: /Volatility 3 Framework (\d[\d.]+)/, get: [pip("volatility3")] }),
  t("plaso", "Plaso", "forensics", "open", "https://github.com/log2timeline/plaso", "Makes one timeline out of many logs.", { exe: ["log2timeline", "log2timeline.py"], get: [apt("plaso")], os: ["linux"] }),
  t("kape", "KAPE", "forensics", "own", "https://www.kroll.com/kape", "Collects evidence from Windows.", { exe: [], note: "Needs registration at Kroll." }),
  t("velociraptor", "Velociraptor", "forensics defense", "own", "https://docs.velociraptor.app", "Collects evidence from many computers.", { exe: [], note: "Needs its own server." }),
  t("timesketch", "Timesketch", "forensics", "own", "https://timesketch.org", "Studies timelines in a team.", { exe: [], note: "Needs its own server." }),
  // wireless
  t("kismet", "Kismet", "wireless", "open", "https://www.kismetwireless.net", "Lists the wireless devices around you.", { os: UNIX, admin: true, note: "Needs a wireless card that can listen." }),
  t("aircrack", "Aircrack-ng", "wireless", "open", "https://www.aircrack-ng.org", "Tests the password of your own Wi-Fi.", { exe: ["aircrack-ng"], ver: ["--help"], match: /Aircrack-ng (\d[\w.]+)/, get: [apt("aircrack-ng"), brew("aircrack-ng")], os: UNIX, note: HAND }),
  t("bettercap", "Bettercap", "wireless network", "open", "https://www.bettercap.org", "Tests your own network from inside.", { ver: ["-version"], match: /v?(\d+\.\d+\.?\d*)/, get: [apt("bettercap"), brew("bettercap")], os: UNIX, note: HAND }),
  // privacy
  t("exiftool", "ExifTool", "privacy forensics", "scan", "https://exiftool.org", "Shows hidden facts in photos and documents.", { ver: ["-ver"], get: [winget("OliverBetz.ExifTool"), apt("libimage-exiftool-perl"), brew("exiftool")] }),
  t("mat2", "MAT2", "privacy", "open", "https://github.com/jvoisin/mat2", "Removes hidden facts from files.", { get: [apt("mat2")], os: ["linux"] }),
  // load
  t("k6", "k6", "load", "scan", "https://k6.io", "Measures how your own website copes with visitors.", { ver: ["version"], match: /k6(?:\.exe)? v(\d[\d.]+)/, get: [rel("grafana/k6", "k6-v{v}-windows-amd64.zip", "k6-v{v}-linux-amd64.tar.gz", "k6-v{v}-macos-arm64.zip", "k6-v{v}-checksums.txt")] }),
  t("locust", "Locust", "load", "open", "https://locust.io", "Load tests written in Python.", { match: /locust (\d[\d.]+)/i, get: [pip("locust")] }),
  t("jmeter", "Apache JMeter", "load", "open", "https://jmeter.apache.org", "Load tests with windows.", { exe: ["jmeter", "jmeter.bat"], get: [brew("jmeter")], needs: ["java"] }),
  // monitoring
  t("wazuh", "Wazuh", "defense", "own", "https://wazuh.com", "Watches many computers.", { exe: [], note: "Needs its own server with 8 GB memory." }),
  t("elastic", "Elastic Security", "defense", "own", "https://www.elastic.co/security", "Watches logs of many computers.", { exe: [], note: "Needs its own server or a cloud account." }),
  t("securityonion", "Security Onion", "defense", "own", "https://securityonionsolutions.com", "A whole system for watching networks.", { exe: [], note: "A whole machine of its own with 16 GB memory and more." }),
  t("splunk", "Splunk", "defense", "own", "https://www.splunk.com", "Searches logs.", { exe: [], note: "Needs an account, a licence and its own service." }),
  t("osquery", "osquery", "defense", "open", "https://osquery.io", "Asks this computer questions like a database.", { exe: ["osqueryi"], match: /osqueryi? version (\d[\d.]+)/i, get: [winget("osquery.osquery"), brew("osquery")], admin: true }),
  // hardening
  t("lynis", "Lynis", "harden", "scan", "https://cisofy.com/lynis/", "Checks how well Linux is protected.", { ver: ["show", "version"], get: [apt("lynis"), brew("lynis")], os: UNIX, note: "On Windows FRIDAY's own computer check does this." }),
  t("cis-cat", "CIS-CAT", "harden", "own", "https://www.cisecurity.org/cybersecurity-tools/cis-cat-lite", "Checks against the CIS rules.", { exe: [], note: "Needs registration at CIS." }),
];
export const toolOf = (id: string) => TOOLS.find((x) => x.id === id);
