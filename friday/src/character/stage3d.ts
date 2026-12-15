/** The holographic stage shared by FRIDAY's 3D avatars: a violet backdrop and glowing floor rings. */
import * as THREE from 'three';

/** Deep violet-to-navy gradient behind her, like the blueprint's HUD panels. */
export function makeBackdrop(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d')!; const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0b0820'); grad.addColorStop(0.55, '#140f33'); grad.addColorStop(1, '#070611');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

/** Glowing rings on the floor under her feet (shown in full-body view). */
export function buildHud(group: THREE.Group): void {
  const ring = (inner: number, outer: number, color: number, opacity: number) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 96), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.003; return m;
  };
  group.add(ring(0.34, 0.36, 0x8f6bff, 0.9), ring(0.44, 0.452, 0x38b6ff, 0.65), ring(0.55, 0.56, 0x8f6bff, 0.4));
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 64), new THREE.MeshBasicMaterial({ color: 0x5a3dff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.002; group.add(glow);
}

export function animateHud(group: THREE.Group, t: number, voice: number, heard: number): void {
  const pulse = 1 + 0.04 * Math.sin(t * 2) + 0.12 * Math.max(voice, heard);
  group.children.forEach((child, i) => {
    child.rotation.z = (i % 2 ? -1 : 1) * t * (0.15 + i * 0.05);
    child.scale.setScalar(i === 3 ? pulse : 1 + (pulse - 1) * (0.5 + i * 0.25));
  });
}
