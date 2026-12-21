import { move, railAt } from './arena.js';

// Körperhöhe und Sprung sind getrennt. Nur die Füße bestimmen, ob eine Barriere passierbar ist.
export class Motion {
  feet = 0;
  vy = 0;
  vx = 0;
  vz = 0;
  crouch = 0;
  grounded = true;
  step = 0;
  compression = 0;
  jumping = false;
  running = false;

  update(p, delta, x, z, { sprint = false, crouch = false, jump = false, xr = false }, sound = () => {}) {
    const dt = Math.min(delta, .08);
    this.crouch += (Number(crouch) - this.crouch) * (1 - Math.exp(-16 * dt));
    this.compression *= Math.exp(-15 * dt);
    if (jump && !this.jumping && this.grounded) {
      this.vy = 6.35;
      this.grounded = false;
      sound('jump');
    }
    this.jumping = jump;
    const length = Math.hypot(x, z);
    this.running = sprint && !crouch && length > .1;
    const speed = (this.running ? (xr ? 4.6 : 6.3) : xr ? 2.45 : 3.45) * (1 - this.crouch * .58);
    const acceleration = 1 - Math.exp(-(this.grounded ? 20 : 6) * dt);
    this.vx += (speed * x / Math.max(1, length) - this.vx) * acceleration;
    this.vz += (speed * z / Math.max(1, length) - this.vz) * acceleration;
    const fromX = p.x, fromZ = p.z;
    // Kleine Zeitschritte für einen gleichmäßigen Sprung auch bei niedriger Bildrate.
    for (let remaining = dt; remaining > 0; remaining -= 1 / 120) {
      const t = Math.min(remaining, 1 / 120);
      this.vy -= 16 * t;
      this.feet += this.vy * t;
      const support = railAt(p)?.h || 0;
      if (this.feet <= support && this.vy <= 0) {
        if (!this.grounded && this.vy < -1.5) {
          this.compression = .07;
          sound('land');
        }
        this.feet = support;
        this.vy = 0;
        this.grounded = true;
      } else this.grounded = false;
      move(p, this.vx * t, this.vz * t, this.feet);
    }
    if (this.grounded) {
      const before = Math.floor(this.step);
      this.step += Math.hypot(p.x - fromX, p.z - fromZ) / (this.running ? 1.55 : 1.2);
      if (before !== Math.floor(this.step)) sound(crouch ? 'quiet' : this.running ? 'run' : 'step');
    }
    return this.feet - this.crouch * .65 - (xr ? 0 : this.compression);
  }
}
