import * as THREE from 'three';
import { move } from './arena.js';

export function desktopControls(canvas, camera, enabled, attack, special) {
  const keys = new Set();
  const reticle = document.createElement('div');
  reticle.id = 'reticle';
  document.body.appendChild(reticle);
  const hint = document.createElement('div');
  hint.id = 'mouseHint';
  hint.textContent = 'Klicken für freie Maussicht';
  document.body.appendChild(hint);
  let yaw = 0, pitch = 0, dragging = null, held = false;
  let fallback = !canvas.requestPointerLock;
  const locked = () => document.pointerLockElement === canvas;

  function reset() {
    keys.clear();
    dragging = null;
    held = false;
  }
  function unlock() {
    reset();
    if (locked()) document.exitPointerLock();
  }
  function capture() {
    if (!enabled() || locked() || fallback) return;
    try {
      canvas.requestPointerLock()?.catch(() => { fallback = true; });
    } catch { fallback = true; }
  }
  function look(dx, dy) {
    yaw -= dx * .0026;
    pitch = THREE.MathUtils.clamp(pitch - dy * .0026, -1.42, 1.42);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
  }
  document.addEventListener('pointerlockerror', () => { fallback = true; });
  document.addEventListener('pointerlockchange', () => { if (!locked()) reset(); });
  addEventListener('blur', reset);
  document.addEventListener('visibilitychange', reset);
  addEventListener('keydown', e => {
    if (!enabled() || e.ctrlKey || e.metaKey || e.altKey) return;
    keys.add(e.code);
    if (e.code.startsWith('Arrow')) e.preventDefault();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  canvas.addEventListener('contextmenu', e => { if (enabled()) e.preventDefault(); });
  canvas.addEventListener('mousedown', e => {
    if (!enabled()) return;
    if (e.button === 2) { special?.(); return; }
    if (e.button !== 0) return;
    if (!locked() && !fallback) { capture(); return; }
    if (fallback && !locked()) dragging = { x: e.clientX, y: e.clientY, moved: false };
    else { held = true; attack(); }
  });
  document.addEventListener('mousemove', e => {
    if (!enabled()) return;
    if (locked()) look(e.movementX, e.movementY);
    else if (dragging) {
      if (Math.hypot(e.clientX - dragging.x, e.clientY - dragging.y) > 3) dragging.moved = true;
      if (dragging.moved) look(e.movementX, e.movementY);
    }
  });
  document.addEventListener('mouseup', e => {
    if (e.button !== 0) return;
    if (enabled() && dragging && !dragging.moved) attack();
    held = false;
    dragging = null;
  });

  function update(delta, canMove = true) {
    const active = enabled();
    reticle.hidden = !active;
    hint.hidden = !active || locked();
    if (fallback && !hint.hidden) hint.textContent = 'Ziehen zum Umsehen · Klick aufs Ziel';
    if (!active) return;
    const dt = Math.min(delta, .065);
    const axis = (pos, neg) => Number(keys.has(pos)) - Number(keys.has(neg));
    look(axis('ArrowRight', 'ArrowLeft') * dt * 810, axis('ArrowDown', 'ArrowUp') * dt * 620);
    if (!canMove) return;
    const x = axis('KeyD', 'KeyA'), z = axis('KeyS', 'KeyW');
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 5.6 : 3.5;
    const scale = dt * speed / Math.max(1, Math.hypot(x, z));
    move(camera.position, (x * Math.cos(yaw) + z * Math.sin(yaw)) * scale,
      (z * Math.cos(yaw) - x * Math.sin(yaw)) * scale);
  }
  return { update, unlock, capture, reticle, get held() { return held; }, get yaw() { return yaw; } };
}
