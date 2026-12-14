/**
 * FRIDAY's floating companion in 3D (shown over other apps during a Live call, see Companion3D.java).
 *
 * The phone reports the call's state, tone and voice level through window.FridayCompanion.state()
 * ("state|emotion|level"); this page turns them into the VRM character's activity, mood and lip
 * sync. It draws only while visible, at 24 frames a second, and tells the phone if it cannot run so
 * the picture companion takes over.
 */
import { VrmAvatar } from '../character/vrm/VrmAvatar';
import { companionFrame } from '../character/vrm/vrmPose';

interface CompanionBridge { state(): string; ready(): void; failed(why: string): void }
const bridge = (window as unknown as { FridayCompanion?: CompanionBridge }).FridayCompanion;
const canvas = document.getElementById('c') as HTMLCanvasElement;

async function main() {
  const probe = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
  if (!probe) throw new Error('WebGL is not available');
  const avatar = new VrmAvatar({ canvas, modelUrl: '/assets/characters/vrm/friday.vrm', transparent: true, bust: true, hud: false, maxPixelRatio: 2, targetFps: 24 });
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
