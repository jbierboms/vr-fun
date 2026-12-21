// Der PC bleibt auch ohne sichtbares Canvas für Bewegung und Treffer zuständig.
const SPEED = 1.2;
const HIT_R = 0.7;
const monsters = new Map();
let nextId = 1, hp = 100, score = 0;
let headX = 0, headZ = 0;
let last = performance.now();

function advance() {
  const now = performance.now();
  // Auch nach verzögerten Worker-Ticks die tatsächlich vergangene Zeit nutzen.
  const step = SPEED * (now - last) / 1000;
  last = now;
  for (const [id, m] of monsters) {
    const dx = headX - m.x, dz = headZ - m.z;
    const distance = Math.hypot(dx, dz);
    if (distance <= HIT_R + step) {
      monsters.delete(id);
      hp -= 10;
      if (!hp) { monsters.clear(); break; }
    } else {
      m.x += dx * step / distance;
      m.z += dz * step / distance;
    }
  }
}

function publish() {
  const m = Array.from(monsters, ([id, { x, z }]) => [id, x, z]);
  self.postMessage({ t: 'state', m, hp, score, over: hp === 0 });
}

self.onmessage = ({ data }) => {
  if (data.t === 'head') {
    headX = data.x;
    headZ = data.z;
    return;
  }
  advance();
  if (data.t === 'restart') {
    monsters.clear();
    hp = 100;
    score = 0;
  } else if (data.t === 'spawn' && hp) {
    monsters.set(nextId++, { x: data.x, z: data.z });
  } else if (data.t === 'hit' && monsters.delete(data.id)) {
    score++;
  }
  publish();
};

setInterval(() => {
  if (!monsters.size) return;
  advance();
  publish();
}, 50);
