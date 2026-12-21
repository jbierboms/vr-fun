// Gemeinsamer Grundriss für Karte, Deckung, Bewegung und Wegfindung (Meter).
export const RADIUS = 13.6;
const BODY = .4;
const CLEARANCE = .34;

export const obstacles = [
  // Typ, x, z, Breite, Tiefe, Höhe
  ['cargo', -3.8, -4.5, 2.4, 1.5, 2.15],
  ['rail', 3.8, -4.4, 3.2, .8, 1.08],
  ['core', 7.7, -6.3, 1.55, 1.55, 3.1],
  ['core', -7.6, 5.7, 1.55, 1.55, 3.1],
  ['core', -8.7, -2.7, 1.55, 1.55, 3.1],
  ['core', 8.6, 2.4, 1.55, 1.55, 3.1],
  ['cargo', 4.2, 4.3, 1.6, 2.6, 2.15],
  ['rail', -3.7, 4.1, 3, .8, 1.08],
  ['cargo', 1.1, -9.1, 2.65, 1.45, 1.35],
  ['cargo', -1.2, 9.5, 2.5, 1.5, 1.35],
  ['rail', 5.5, -.8, .8, 2.7, 1.08],
  ['rail', -5.5, .6, .8, 2.7, 1.08],
].map(([type, x, z, w, d, h]) => ({
  type, x, z, w, d, h, left: x - w / 2, right: x + w / 2, near: z - d / 2, far: z + d / 2,
}));

export const medkits = [{ x: -7, z: -7.6 }, { x: 7, z: 7.6 }, { x: 0, z: 5.9 }];

export function walkable(x, z, margin = BODY, feet = 0) {
  return x * x + z * z <= (RADIUS - margin) ** 2 && !obstacles.some(b =>
    (b.type !== 'rail' || feet < b.h) && x > b.left - margin && x < b.right + margin &&
    z > b.near - margin && z < b.far + margin);
}

export function railAt(p) {
  return obstacles.find(b => b.type === 'rail' && p.x > b.left - BODY && p.x < b.right + BODY &&
    p.z > b.near - BODY && p.z < b.far + BODY);
}

// Zombies can reach up from the closest side when the player is on a barrier.
export function chasePoint(head) {
  const rail = railAt(head);
  if (!rail) return head;
  const { x, z } = head;
  return rail.w > rail.d
    ? { x, z: z < rail.z ? rail.near - BODY : rail.far + BODY }
    : { x: x < rail.x ? rail.left - BODY : rail.right + BODY, z };
}

export function canSpawn(x, z, head) {
  return walkable(x, z) && Math.hypot(head.x - x, head.z - z) >= 1.1;
}

// Kurze Schritte und getrennte Achsen lassen Spieler an Kisten entlanggleiten.
export function move(p, dx, dz, feet = 0) {
  const count = Math.ceil(Math.hypot(dx, dz) / .12);
  for (let i = 0; i < count; i++) {
    const x = p.x + dx / count, z = p.z + dz / count;
    if (walkable(x, p.z, BODY, feet)) p.x = x;
    if (walkable(p.x, z, BODY, feet)) p.z = z;
  }
}

// Schnitt der Strecke a–b mit den um den Körperradius vergrößerten Rechtecken.
export function clearPath(a, b, pad = CLEARANCE) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const box of obstacles) {
    let lo = 0, hi = 1;
    if (!dx) {
      if (a.x < box.left - pad || a.x > box.right + pad) continue;
    } else {
      const t0 = (box.left - pad - a.x) / dx, t1 = (box.right + pad - a.x) / dx;
      lo = Math.max(lo, Math.min(t0, t1));
      hi = Math.min(hi, Math.max(t0, t1));
      if (hi < lo) continue;
    }
    if (!dz) {
      if (a.z < box.near - pad || a.z > box.far + pad) continue;
    } else {
      const t0 = (box.near - pad - a.z) / dz, t1 = (box.far + pad - a.z) / dz;
      lo = Math.max(lo, Math.min(t0, t1));
      hi = Math.min(hi, Math.max(t0, t1));
    }
    if (lo <= hi) return false;
  }
  return true;
}

const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const corners = [];
for (const b of obstacles) {
  for (const x of [b.left - BODY, b.right + BODY]) {
    for (const z of [b.near - BODY, b.far + BODY]) corners.push({ x, z });
  }
}
const edges = corners.map(a => corners.flatMap((b, i) =>
  a !== b && clearPath(a, b) ? [[i, distance(a, b)]] : []));

// Alle Zombies laufen zum selben Ziel. Dijkstra daher nur einmal je Zielposition.
export function routesTo(head) {
  const costs = corners.map(p => clearPath(p, head) ? distance(p, head) : Infinity);
  const visited = new Set();
  for (;;) {
    let i = -1;
    for (let j = 0; j < costs.length; j++) {
      if (!visited.has(j) && (i < 0 || costs[j] < costs[i])) i = j;
    }
    if (i < 0 || !Number.isFinite(costs[i])) break;
    visited.add(i);
    for (const [j, length] of edges[i]) costs[j] = Math.min(costs[j], costs[i] + length);
  }
  return function next(from) {
    if (clearPath(from, head)) return head;
    let best = Infinity, waypoint = null;
    for (let i = 0; i < corners.length; i++) {
      const d = distance(from, corners[i]);
      if (d < .001 || d + costs[i] >= best || !clearPath(from, corners[i])) continue;
      best = d + costs[i];
      waypoint = corners[i];
    }
    return waypoint;
  };
}
