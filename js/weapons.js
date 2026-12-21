import * as THREE from 'three';
import { clearPath } from './arena.js';

export const weapons = {
  1: { name: 'Katana', cooldown: 125, length: 0, vibration: .5 },
  2: { name: 'Pistole', cooldown: 145, length: .18, vibration: .65 },
  3: { name: 'Shotgun', cooldown: 780, length: .63, vibration: 1 },
};

// Eine Schrotladung kann mehrere Ziele treffen, aber jedes nur einmal.
const pellets = [[0, 0], ...Array.from({ length: 12 }, (_, i) => {
  const angle = i * Math.PI / 6;
  const radius = i % 2 ? .075 : .15;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius * .78];
})];
const ray = new THREE.Raycaster();

export function strike(world, head, origin, aim, combo = 1) {
  const ids = [], ends = [], impacts = [];
  if (world.weapon === 1) {
    const forward = aim.clone().setY(0).normalize();
    for (const [id, enemy] of world.monsters) {
      const delta = enemy.mesh.position.clone().sub(head).setY(0);
      const wide = combo === 3;
      if (delta.length() > (wide ? 2.95 : 2.35) || forward.dot(delta.normalize()) < (wide ? .02 : .47)) continue;
      if (!clearPath(head, enemy.mesh.position, .02)) continue;
      impacts.push(enemy.mesh.position.clone().setY(1.2));
      ids.push(world.hit(enemy.mesh));
    }
  } else {
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), aim);
    const targets = new Set();
    for (const [x, y] of world.weapon === 3 ? pellets : [[0, 0]]) {
      const dir = new THREE.Vector3(x, y, -1).normalize().applyQuaternion(rotation);
      ray.set(origin, dir);
      const [hit] = ray.intersectObject(world.enemies, true);
      const end = hit ? hit.point.clone() : origin.clone().addScaledVector(dir, 30);
      const contact = new THREE.Vector3();
      let blocked = false;
      for (const box of world.cover) {
        if (box.containsPoint(origin) || (ray.ray.intersectBox(box, contact) &&
            contact.distanceToSquared(origin) < end.distanceToSquared(origin))) {
          blocked = true;
          end.copy(box.containsPoint(origin) ? origin : contact);
        }
      }
      ends.push(end);
      if (!hit || blocked) continue;
      let root = hit.object;
      while (root.parent !== world.enemies) root = root.parent;
      if (!targets.has(root)) impacts.push(hit.point);
      targets.add(root);
    }
    for (const target of targets) ids.push(world.hit(target));
  }
  return { ids, ends, impacts };
}

// Kurze, selbst erzeugte Sounds. Kein Audiodownload und kein Mikrofonzugriff.
let audio, noise, output;
export function enableAudio() {
  if (!window.AudioContext) return;
  if (!audio) {
    audio = new AudioContext();
    output = audio.createDynamicsCompressor();
    output.connect(audio.destination);
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  if (audio.state === 'suspended') audio.resume();
}

export function playAttack(slot, hit, combo = 1) {
  enableAudio();
  if (!audio) return;
  const start = audio.currentTime;
  function layer(delay, duration, level, from, to, type) {
    const t = start + delay;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + .004);
    gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
    gain.connect(output);
    const source = type ? audio.createOscillator() : audio.createBufferSource();
    let pitch;
    if (type) {
      source.type = type;
      source.connect(gain);
      pitch = source.frequency;
    } else {
      source.buffer = noise;
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      source.connect(filter).connect(gain);
      pitch = filter.frequency;
    }
    pitch.setValueAtTime(from, t);
    pitch.exponentialRampToValueAtTime(to, t + duration);
    source.start(t);
    source.stop(t + duration);
  }
  if (slot === 1) {
    const pitch = (combo === 3 ? .63 : combo === 2 ? 1.18 : .92) + Math.random() * .12;
    if (combo === 3) layer(.01, .27, .38, 170, 45, 'triangle');
    layer(0, .22, .58, 900 * pitch, 6100 * pitch);
    layer(.025, .14, .34, 4000, 390);
    layer(.018, .13, .12, 570 * pitch, 150, 'sine');
    if (hit) {
      layer(.03, .14, .45, 205, 56, 'triangle');
      layer(.04, .31, .12, 2080 * pitch, 1820 * pitch, 'sine');
    }
  } else {
    const heavy = slot === 3;
    layer(0, .09, .85, 5600, 1500);
    layer(.002, heavy ? .48 : .22, .58, heavy ? 145 : 225, 42, 'triangle');
    layer(.008, heavy ? .6 : .24, .9, heavy ? 780 : 1800, 125);
    layer(.065, .32, .2, 1250, 230);
    if (heavy) {
      layer(.33, .22, .48, 480, 3200);
      layer(.52, .13, .52, 3300, 550);
      layer(.52, .10, .12, 810, 410, 'triangle');
    }
  }
  if (hit) layer(.055, .13, .17, 1320, 760, 'sine');
}
