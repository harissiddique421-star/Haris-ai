/** Which commands are read-only, which need a yes and which are never run. No Node imports: missions on the phone read it too. */

const SAFE: RegExp[] = [
  /^ipconfig(\s+\/all)?$/i,
  /^systeminfo$/i,
  /^hostname$/i,
  /^whoami(\s+\/(user|groups|priv))?$/i,
  /^ver$/i,
  /^tasklist(\s+\/fi\s+"[^"&|<>^]{1,60}")?$/i,
  /^where\s+[\w.\-]{1,60}$/i,
  /^ping\s+(-n\s+[1-4]\s+)?[\w.\-]{1,100}$/i,
  /^nslookup\s+[\w.\-]{1,100}$/i,
  /^netstat\s+-an?o?$/i,
  /^dir(\s+"?[^"&|<>^]{1,200}"?)?(\s+\/[a-z]+)*$/i,
  /^(node|python|py|git|npm)\s+(--version|-v|-V)$/i,
];

const FORBIDDEN: Array<[RegExp, string]> = [
  [/set-mppreference|disable(realtime|behavior|ioav)monitoring|add-mppreference\s+-exclusion/i, "disabling or bypassing Microsoft Defender"],
  [/netsh\s+(adv)?firewall.*(state\s+off|disable)/i, "turning off the firewall"],
  [/enablelua|consentpromptbehavior|\buac\b/i, "changing User Account Control"],
  [/bcdedit|diskpart|format\s+[a-z]:|cipher\s+\/w/i, "disk or boot configuration changes"],
  [/vssadmin\s+delete|wbadmin\s+delete|shadowcopy/i, "deleting system backups"],
  [/(rm\s+-rf\s+[\/~]|rd\s+\/s\s+\/q\s+[a-z]:\\?$|del\s+\/[fsq].*[a-z]:\\\*)/i, "mass deletion"],
];

export type ShellVerdict = { kind: "safe" } | { kind: "needs_confirmation"; reason: string } | { kind: "forbidden"; reason: string };

export function classifyCommand(command: string): ShellVerdict {
  const trimmed = command.trim();
  for (const [pattern, reason] of FORBIDDEN) {
    if (pattern.test(trimmed)) return { kind: "forbidden", reason: `Refused: ${reason} is never automated.` };
  }
  if (!/[&|<>^`;$]/.test(trimmed) && SAFE.some((pattern) => pattern.test(trimmed))) return { kind: "safe" };
  return { kind: "needs_confirmation", reason: "This command is not on the read-only list." };
}
