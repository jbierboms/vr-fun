import { canSpawn, chasePoint, medkits, routesTo } from './arena.js';

// Läuft beim aktiven Schützen (auch im XR-Frame), sonst auf dem PC.
// Der Zeitabstand der Updates bestimmt nicht die Laufgeschwindigkeit.
const SPEED = 1.2;
const HIT_R = .7;

export class Simulation {
  monsters = new Map();
  hp = 100;
  score = 0;
  nextId = 1;
  kits = medkits.map(() => true);
  last = performance.now();

  constructor(head, publish) {
    this.head = head;
    this.publish = publish;
  }

  load(state) {
    this.monsters.clear();
    for (const [id, x, z] of state.m) this.monsters.set(id, { x, z });
    this.hp = state.hp;
    this.score = state.score;
    this.nextId = state.nextId;
    this.kits = state.kits?.slice() ?? medkits.map(() => true);
    this.last = performance.now();
  }

  snapshot() {
    const m = Array.from(this.monsters, ([id, { x, z }]) => [id, x, z]);
    return { t: 'state', m, hp: this.hp, score: this.score, over: !this.hp, nextId: this.nextId, kits: this.kits.slice() };
  }

  update(event) {
    const now = performance.now();
    const elapsed = now - this.last;
    if (!event && elapsed < 45) return;
    this.last = now;
    let changed = false;
    if (this.hp > 0 && this.hp < 100) {
      medkits.forEach((kit, i) => {
        if (this.kits[i] && Math.hypot(this.head.x - kit.x, this.head.z - kit.z) < .85) {
          this.hp = Math.min(100, this.hp + 25);
          this.kits[i] = false;
          changed = true;
        }
      });
    }
    if (!event && !changed && !this.monsters.size) return;
    const step = SPEED * elapsed / 1000;
    const goal = chasePoint(this.head);
    const next = this.monsters.size ? routesTo(goal) : null;
    for (const [id, m] of this.monsters) {
      let left = step;
      while (left > 0) {
        const target = next(m);
        if (!target) break;
        const dx = target.x - m.x, dz = target.z - m.z;
        const distance = Math.hypot(dx, dz);
        if (target === goal && distance <= HIT_R + left) {
          this.monsters.delete(id);
          this.hp -= 10;
          if (!this.hp) this.monsters.clear();
          break;
        }
        const travel = Math.min(left, distance);
        m.x += dx * travel / distance;
        m.z += dz * travel / distance;
        left -= travel;
      }
    }
    if (event?.t === 'restart') {
      this.monsters.clear();
      this.hp = 100;
      this.score = 0;
      this.kits.fill(true);
    } else if (event?.t === 'spawn' && this.hp && canSpawn(event.x, event.z, this.head)) {
      this.monsters.set(this.nextId++, { x: event.x, z: event.z });
    } else if (event?.t === 'hit' && this.monsters.delete(event.id)) {
      this.score++;
    }
    this.publish(this.snapshot());
  }
}
