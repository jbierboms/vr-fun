import test from 'node:test';
import assert from 'node:assert/strict';
import { canSpawn, clearPath, medkits, move, obstacles, routesTo, walkable } from '../js/arena.js';
import { Simulation } from '../js/simulation.js';

test('Platzierung auf freiem Boden, auch außerhalb des alten Rings', () => {
  const head = { x: 0, z: 0 };
  assert.ok(canSpawn(0, -2, head));
  assert.ok(canSpawn(12, 0, head));
  assert.ok(!canSpawn(0, .6, head));
  assert.ok(!canSpawn(14, 0, head));
  for (const b of obstacles) assert.ok(!canSpawn(b.x, b.z, head));
});

test('Sprint und Ausfall halten an Deckung und Außenwand', () => {
  const p = { x: 0, z: 0 };
  move(p, 10, 0);
  assert.ok(p.x > 4.5 && p.x < 4.8);
  assert.ok(!clearPath(p, { x: 6.4, z: 0 }, 0));
  p.x = 1.5;
  move(p, 0, 30);
  assert.ok(Math.hypot(p.x, p.z) > 13 && Math.hypot(p.x, p.z) <= 13.2);
});

test('Zombies erreichen Ziele auf der anderen Seite der Hindernisse', () => {
  const points = [];
  for (let x = -12; x <= 12; x += 3) {
    for (let z = -12; z <= 12; z += 3) if (walkable(x, z)) points.push({ x, z });
  }
  for (const head of points) {
    const next = routesTo(head);
    for (const start of points) {
      let p = start;
      for (let i = 0; p !== head && i < 20; i++) {
        const waypoint = next(p);
        assert.ok(waypoint && clearPath(p, waypoint));
        p = waypoint;
      }
      assert.equal(p, head);
    }
  }
});

test('Schaden, Heilung, Wechsel der Spielführung und Neustart', () => {
  const head = { x: 0, z: 0 };
  const game = new Simulation(head, () => {});
  game.update({ t: 'spawn', x: -7.5, z: 0 });
  game.last -= 9000;
  game.update();
  assert.equal(game.hp, 90);
  Object.assign(head, medkits[0]);
  game.last -= 100;
  game.update();
  assert.equal(game.hp, 100);
  const resumed = new Simulation(head, () => {});
  resumed.load(game.snapshot());
  assert.equal(resumed.kits[0], false);
  resumed.hp = 60;
  resumed.last -= 100;
  resumed.update();
  assert.equal(resumed.hp, 60);
  resumed.update({ t: 'restart' });
  assert.equal(resumed.hp, 100);
  assert.ok(resumed.kits.every(Boolean));
});
