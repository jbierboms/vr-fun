// Läuft beim aktiven Schützen (auch im XR-Frame), sonst auf dem PC.
// Der Zeitabstand der Updates bestimmt nicht die Laufgeschwindigkeit.
const SPEED = 1.2;
const HIT_R = .7;

export class Simulation {
  monsters = new Map();
  hp = 100;
  score = 0;
  nextId = 1;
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
    this.last = performance.now();
  }

  snapshot() {
    const m = Array.from(this.monsters, ([id, { x, z }]) => [id, x, z]);
    return { t: 'state', m, hp: this.hp, score: this.score, over: !this.hp, nextId: this.nextId };
  }

  update(event) {
    const now = performance.now();
    const elapsed = now - this.last;
    if (!event && (!this.monsters.size || elapsed < 45)) return;
    this.last = now;
    const step = SPEED * elapsed / 1000;
    for (const [id, m] of this.monsters) {
      const dx = this.head.x - m.x, dz = this.head.z - m.z;
      const distance = Math.hypot(dx, dz);
      if (distance <= HIT_R + step) {
        this.monsters.delete(id);
        this.hp -= 10;
        if (!this.hp) { this.monsters.clear(); break; }
      } else {
        m.x += dx * step / distance;
        m.z += dz * step / distance;
      }
    }
    if (event?.t === 'restart') {
      this.monsters.clear();
      this.hp = 100;
      this.score = 0;
    } else if (event?.t === 'spawn' && this.hp) {
      this.monsters.set(this.nextId++, { x: event.x, z: event.z });
    } else if (event?.t === 'hit' && this.monsters.delete(event.id)) {
      this.score++;
    }
    this.publish(this.snapshot());
  }
}
