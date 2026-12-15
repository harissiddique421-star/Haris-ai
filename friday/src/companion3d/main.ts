/**
 * FRIDAY's floating companion in 3D (shown over other apps during a Live call, see Companion3D.java).
 *
 * The phone reports the call's state, tone and voice level through window.FridayCompanion.state()
 * ("state|emotion|level"); this page turns them into the VRM character's activity, mood and lip
 * sync. It draws only while visible, at 24 frames a second, and tells the phone if it cannot run so
 * the picture companion takes over.
 *
 * It shows Haris AI in the outfit chosen in the app (same storage as the app's page), and falls back
 * to the VRM girl when that outfit's model is not in this build.
 */
import '../character/haris/haris2d.css';
import { companionFrame } from '../character/vrm/vrmPose';
import { outfitById, outfitModelUrl } from '../../shared/character/outfits';

interface CompanionBridge { state(): string; ready(): void; failed(why: string): void }
const bridge = (window as unknown as { FridayCompanion?: CompanionBridge }).FridayCompanion;
const canvas = document.getElementById('c') as HTMLCanvasElement;

/** The animated anime Haris (VRM, in her purple kurti) comes first; the picture versions looked odd. */
const USE_PICTURE_HARIS = false;

async function main() {
  // Haris AI in 2D (her artwork): runs on every phone, no WebGL needed.
  let chosen: string | null = null;
  try { chosen = localStorage.getItem('friday.outfit'); } catch { /* default outfit */ }
  if (USE_PICTURE_HARIS) try {
    const { Haris2D } = await import('../character/haris/Haris2D');
    canvas.style.display = 'none';
    const haris = new Haris2D({ host: document.body, outfit: outfitById(chosen)?.id ?? 'casual', bust: true, hud: false, targetFps: 24 });
    await haris.load();
    let last2 = '';
    setInterval(() => { const raw = bridge?.state() ?? 'listening||0'; if (raw !== last2) { last2 = raw; haris.setFrameInput(companionFrame(raw)); } }, 66);
    const shown = () => { if (document.hidden) haris.stop(); else haris.start(); };
    document.addEventListener('visibilitychange', shown); shown();
    haris.playBehaviour('wave');
    bridge?.ready();
    return;
  } catch (error) { console.warn('Haris 2D companion failed', error); canvas.style.display = ''; }
  const probe = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
  if (!probe) throw new Error('WebGL is not available');
  let outfit = 'casual';
  try { outfit = outfitById(localStorage.getItem('friday.outfit'))?.id ?? 'casual'; } catch { /* default outfit */ }
  const harisUrl = outfitModelUrl(outfit as Parameters<typeof outfitModelUrl>[0]);
  const hasHaris = USE_PICTURE_HARIS && await fetch(harisUrl).then(r => { void r.body?.cancel().catch(() => {}); return r.ok; }, () => false);
  const common = { canvas, transparent: true, bust: true, hud: false, maxPixelRatio: 1.25, targetFps: 20 };
  const avatar = hasHaris
    ? new (await import('../character/haris/GlbAvatar')).GlbAvatar({ ...common, modelUrl: harisUrl })
    : new (await import('../character/vrm/VrmAvatar')).VrmAvatar({ ...common, modelUrl: '/assets/characters/vrm/haris-kurti.vrm' });
  const fit = () => avatar.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
  fit(); window.addEventListener('resize', fit);
  await avatar.load();
  let last = '';
  const poll = () => {
    const raw = bridge?.state() ?? 'listening||0';
    if (raw !== last) { last = raw; avatar.setFrameInput(companionFrame(raw)); }
  };
  poll(); setInterval(poll, 66);
  const visible = () => { if (document.hidden) avatar.stop(); else avatar.start(); };
  document.addEventListener('visibilitychange', visible); visible();
  avatar.playBehaviour('wave');
  bridge?.ready();
}

main().catch(error => bridge?.failed(String((error as Error)?.message || error)));
