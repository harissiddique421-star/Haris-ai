/**
 * Starts the finished app the way a new owner would (empty data folder, no key), and checks the golden home, a tab and the
 * phone code. Usage: node scripts/check-windows-app.cjs <MYRAA-runtime.exe> <folder for screenshots>. Needs `playwright`.
 */
const { _electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const [exe, out, ...extra] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const env = { ...process.env, MYRAA_PORT: '3927', MYRAA_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'friday-check-')) }; delete env.NODE_OPTIONS; delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({ executablePath: exe, args: extra, env, timeout: 60_000 }); let log = '';
  for (const s of ['stdout', 'stderr']) app.process()[s].on('data', d => { log += d; });
  const fail = async (why, w) => { if (w) await w.screenshot({ path: path.join(out, 'failed.png') }).catch(() => {}); console.error(why, '\n', log.slice(-3000)); app.process().kill(); process.exit(1); };
  let w; for (let i = 0; i < 120 && !w; i++) { w = app.windows().find(x => x.url().startsWith('http://127.0.0.1')); await new Promise(r => setTimeout(r, 500)); }
  if (!w) await fail('no window');
  try {
    const errors = []; w.on('pageerror', e => errors.push(String(e.stack)));
    w.setDefaultTimeout(20_000); await w.waitForTimeout(4000); await w.screenshot({ path: path.join(out, '1-first-start.png') });
    await w.evaluate(() => fetch('/api/app-settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ onboardingComplete: true }) }));
    await w.getByRole('button', { name: 'Use the character without AI' }).click(); await w.waitForTimeout(2500); await w.screenshot({ path: path.join(out, '1b-after-key.png') });
    await w.reload(); if (await w.getByText('Welcome to FRIDAY').isVisible().catch(() => false)) await w.getByRole('button', { name: 'Use the character without AI' }).click(); await w.waitForSelector('.gold'); await w.waitForTimeout(1500); await w.screenshot({ path: path.join(out, '2-asleep.png') });
    await w.getByRole('button', { name: 'Start Friday' }).click(); await w.waitForTimeout(5000); await w.screenshot({ path: path.join(out, '3-home.png') });
    await w.getByLabel('Tell Friday what to do').first().fill('set a 10 minute timer'); await w.getByRole('button', { name: 'Send', exact: true }).click(); await w.waitForTimeout(1500); await w.screenshot({ path: path.join(out, '4-tab.png') });
    const pair = await w.evaluate(async () => { const r = await fetch('/api/phone/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); return r.json(); });
    if (!/^[A-Z2-9]{5}-[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(pair?.code?.text || pair?.phone?.code?.text || '')) throw new Error(`no phone code: ${JSON.stringify(pair).slice(0, 300)}`);
    if (errors.length) throw new Error(errors.join('\n'));
  } catch (e) { await fail(e.stack, w); }
  console.log('The app starts, wakes up, opens a tab and shows a phone code.'); await app.close(); process.exit(0);
})();
