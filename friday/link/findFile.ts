/** Which file the owner means by "this file", "my CV" or "the latest photo". */
import { execFile } from 'node:child_process';
import { promises as fs, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EXT: Record<string, string> = {
  photo: 'jpg jpeg png webp heic gif bmp', video: 'mp4 mkv mov avi webm', song: 'mp3 m4a wav flac ogg', pdf: 'pdf', word: 'doc docx', excel: 'xls xlsx csv', document: 'pdf doc docx txt rtf odt ppt pptx xls xlsx',
};
const ALIAS: Record<string, string> = { picture: 'photo', pic: 'photo', image: 'photo', tasveer: 'photo', screenshot: 'photo', movie: 'video', audio: 'song', music: 'song', gana: 'song', sheet: 'excel', doc: 'document' };
const kindOf = (w: string) => { const s = w.replace(/s$/, ''), k = ALIAS[s] ?? s; return EXT[k] ? k : ''; };
const words = (s: string) => s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim().split(' ').filter(Boolean);

/** The newest matching file, or the few that fit equally well. */
export async function findFiles(asked: string, roots = homeFolders(), most = 40_000): Promise<string[]> {
  let want = words(asked); const newest = want.some(w => /^(?:latest|last|newest|recent|nayi|naya|aakhri|akhri)$/.test(w));
  want = want.filter(w => !/^(?:latest|last|newest|recent|nayi|naya|aakhri|akhri|wali|wala|file|files|the|my|meri|mera|mere|named|called|ko|ki|ka)$/.test(w));
  const kinds = want.map(kindOf).filter(Boolean), exts = new Set(kinds.flatMap(k => EXT[k].split(' '))); if (!want.length && !newest) return [];
  const hits: { file: string; score: number }[] = [], seen = new Set<string>(), todo = roots.map(r => ({ dir: r, deep: 0 })); let looked = 0;
  while (todo.length && looked < most) {
    const { dir, deep } = todo.shift()!; if (seen.has(dir)) continue; seen.add(dir);
    for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (++looked > most) break; if (/^(?:[.~$]|node_modules$|desktop\.ini$)/i.test(e.name)) continue;
      if (e.isDirectory()) { if (deep < 5) todo.push({ dir: path.join(dir, e.name), deep: deep + 1 }); continue; }
      if (!e.isFile()) continue;
      const ext = path.extname(e.name).slice(1).toLowerCase(), name = words(e.name), flat = name.join(' ');
      // A word such as "photo" may be in the name, or say what kind of file it is.
      if (!want.every(w => flat.includes(w) || (kindOf(w) && exts.has(ext)))) continue;
      const own = want.filter(w => name.includes(w)).length, full = flat === want.join(' ') || words(path.parse(e.name).name).join(' ') === want.join(' ');
      hits.push({ file: path.join(dir, e.name), score: newest ? 0 : full ? 1000 : own });
    }
  }
  const top = Math.max(...hits.map(h => h.score)), best = await Promise.all(hits.filter(h => h.score === top).map(async h => ({ file: h.file, at: (await fs.stat(h.file).catch(() => null))?.mtimeMs ?? 0 })));
  best.sort((a, b) => b.at - a.at); return best.slice(0, newest ? 1 : 6).map(b => b.file);
}
export function homeFolders(home = os.homedir()) {
  const names = ['Desktop', 'Downloads', 'Documents', 'Pictures', 'Videos', 'Music'];
  return [home, process.env.OneDrive || path.join(home, 'OneDrive')].flatMap(h => names.map(n => path.join(h, n))).filter(d => existsSync(d));
}

// Files marked in File Explorer, else on the desktop, else copied with Ctrl+C. One list for each window.
const SELECTED = `$ErrorActionPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;$o=@();$s=New-Object -ComObject Shell.Application
foreach($w in @($s.Windows())){$p=@(@($w.Document.SelectedItems())|%{$_.Path}|?{$_});if($p.Count){$o+=,$p}}
if(-not $o.Count){$d=$s.Windows().FindWindowSW(0,0,8,[ref]0,1);$p=@(@($d.Document.SelectedItems())|%{$_.Path}|?{$_});if($p.Count){$o+=,$p}}
if(-not $o.Count){$p=@(Get-Clipboard -Format FileDropList|%{$_.FullName}|?{$_});if($p.Count){$o+=,$p}}
ConvertTo-Json -Compress -Depth 4 -InputObject @{lists=$o}`;
export function selectedFiles(): Promise<string[][]> {
  if (process.platform !== 'win32') return Promise.resolve([]);
  return new Promise(done => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(SELECTED, 'utf16le').toString('base64')], { windowsHide: true, timeout: 15_000, maxBuffer: 4_000_000 }, (_e, out) => {
    try { const l = JSON.parse(String(out).trim()).lists; done((Array.isArray(l) ? l : []).map((x: unknown) => (Array.isArray(x) ? x : [x]).map(String)).filter((x: string[]) => x.length)); } catch { done([]); }
  }));
}
