import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import { obstacles, medkits, railAt, RADIUS } from './arena.js';

const loader = new GLTFLoader();
const [katanaFile, operatorFile] = await Promise.all(['katana', 'operator'].map(name =>
  loader.loadAsync(new URL(`../assets/${name}.glb?v=5`, import.meta.url).href)));

// Reflektierte Lichtbänder für polierten Stahl und Visier.
function studio() {
  const w = 128, h = 64, data = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const stripe = Math.cos(6 * Math.PI * x / w + y * .025);
    const v = .11 + y / h * .33 + (stripe > .94 ? 2.2 : stripe > .77 ? .55 : 0) +
      (Math.abs(y - 43) < 3 ? 1.6 : 0);
    data.set([v * .77, v * .91, v, 1], (y * w + x) * 4);
  }
  const map = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.needsUpdate = true;
  return map;
}
const reflections = studio();
for (const file of [katanaFile, operatorFile]) {
  file.scene.traverse(obj => {
    if (obj.isMesh && obj.material.metalness > .2) obj.material.envMap = reflections;
  });
}

// Einmal erzeugte, kachelbare Oberflächen. Auf beiden Geräten dieselbe Körnung.
function surface(size, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  let seed = 42;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  paint(g, random);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function grit(g, random, count, length) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = random() < 0.5 ? '#0002' : '#fff2';
    g.fillRect(random() * g.canvas.width, random() * g.canvas.height, 1 + random() * length, 1);
  }
}

export function buildArena(scene) {
  scene.background = new THREE.Color(0x162639);
  scene.fog = new THREE.Fog(0x233d55, 9, 24);
  scene.add(new THREE.HemisphereLight(0xe4f6ff, 0x8293ae, 1.65));
  const sun = new THREE.DirectionalLight(0xffeed9, 2.1);
  sun.position.set(5, 10, 3);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x65caff, 1.5);
  rim.position.set(-5, 3, -5);
  scene.add(rim);

  const tiles = surface(256, (g, r) => {
    g.fillStyle = '#101a25';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#495967';
    g.fillRect(2, 2, 252, 252);
    const shade = g.createRadialGradient(128, 128, 40, 128, 128, 174);
    shade.addColorStop(0, '#344252');
    shade.addColorStop(1, '#1e2b38');
    g.fillStyle = shade;
    g.fillRect(4, 4, 250, 250);
    grit(g, r, 8500, 2);
    for (const x of [13, 243]) for (const y of [13, 243]) {
      g.fillStyle = '#101722';
      g.beginPath(); g.arc(x, y, 4, 0, 2 * Math.PI); g.fill();
      g.fillStyle = '#495561'; g.fillRect(x - 2, y - 2, 4, 3);
    }
    for (let i = 0; i < 7; i++) {
      g.fillStyle = '#13202d'; g.fillRect(98 + i * 9, 10, 4, 12);
    }
  });
  tiles.repeat.set(16, 16);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 128), new THREE.MeshStandardMaterial({ map: tiles }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  function ring(radius, width, color) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(radius - width, radius, 160),
      new THREE.MeshBasicMaterial({ color }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.012;
    scene.add(mesh);
  }
  ring(13.23, .11, 0xffc247);
  ring(13, .025, 0xec8b2c);
  ring(0.65, 0.045, 0x50e1ff);
  ring(12.8, 0.08, 0x5495a8);

  const panels = surface(512, (g, r) => {
    g.fillStyle = '#101a25'; g.fillRect(0, 0, 512, 512);
    g.fillStyle = '#35495c'; g.fillRect(12, 26, 488, 464);
    g.fillStyle = '#1c2a39'; g.fillRect(22, 38, 468, 436);
    for (let y = 110; y < 390; y += 14) {
      g.fillStyle = '#334659'; g.fillRect(55, y, 402, 10);
      g.fillStyle = '#52697d'; g.fillRect(55, y, 402, 2);
    }
    for (let x = 26; x < 475; x += 35) {
      g.fillStyle = '#f2a832';
      g.beginPath(); g.moveTo(x, 455); g.lineTo(x + 16, 455);
      g.lineTo(x + 30, 430); g.lineTo(x + 14, 430); g.fill();
    }
    grit(g, r, 27000, 4);
    g.shadowColor = '#19dafe'; g.shadowBlur = 32;
    g.fillStyle = '#aafaff'; g.fillRect(88, 52, 336, 11);
    g.fillRect(0, 112, 6, 280);
  });
  panels.repeat.x = 20;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, 4, 80, 1, true),
    new THREE.MeshBasicMaterial({ map: panels, side: THREE.BackSide }));
  wall.position.y = 2;
  scene.add(wall);
  return furnish(scene);
}

// Starre Teile eines Modells teilen sich Geometrie und Material pro Gelenk.
function parts(material, boxes, bevel = 0) {
  const geos = boxes.map(([color, w, h, d, x, y, z]) => {
    const geo = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new THREE.BoxGeometry(w, h, d).toNonIndexed();
    geo.translate(x, y, z);
    const tint = new THREE.Color(color);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  });
  return new THREE.Mesh(mergeGeometries(geos), material);
}

const fabric = surface(64, (g, r) => {
  g.fillStyle = '#eee'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 72; i++) {
    g.fillStyle = r() < 0.7 ? '#34362328' : '#52221450';
    g.fillRect(r() * 64, r() * 64, 1 + r() * 6, 2 + r() * 9);
  }
  grit(g, r, 700, 1);
});
const cloth = new THREE.MeshStandardMaterial({ map: fabric, vertexColors: true });
const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
const skin = 0x9ec868, dark = 0x242b37;
const leg = parts(cloth, [
  [0x434d67, .22, .58, .25, 0, -.27, 0],
  [dark, .24, .17, .36, 0, -.55, .045],
]);
const head = parts(cloth, [
  [skin, .46, .46, .43, 0, 0, 0],
  [0x333830, .48, .09, .45, 0, .21, -.015],
  [0x333830, .14, .09, .04, -.15, .14, .21],
  [0x35412b, .38, .11, .035, 0, .045, .218],
  [0x451c24, .26, .10, .03, .025, -.12, .218],
  [0xffe6ae, .05, .045, .04, -.054, -.09, .22],
  [0xffe6ae, .05, .05, .04, .075, -.145, .22],
]);
head.add(parts(glow, [-1, 1].map(s => [0xff4526, .105, .055, .03, s * .108, .04, .24])));

function zombieModel(shirt) {
  const body = parts(cloth, [
    [shirt, .61, .75, .39, 0, 1, 0],
    [dark, .62, .095, .40, 0, .68, 0],
    [skin, .25, .17, .24, 0, 1.38, 0],
    [0x672c2d, .16, .21, .02, -.14, 1.15, .20],
    [0x672c2d, .06, .16, .02, -.18, 1.02, .20],
    [0xeeddb1, .14, .055, .02, .15, 1.23, .20],
  ]);
  const arm = parts(cloth, [
    [shirt, .19, .22, .34, 0, 0, .08],
    [skin, .16, .16, .38, 0, -.02, .40],
    [skin, .18, .19, .17, 0, -.05, .63],
  ]);
  return { body, arm };
}
const outfits = [0x468f94, 0xbd5935, 0x805586].map(zombieModel);

export function makeZombie(id) {
  const mesh = new THREE.Group();
  mesh.userData.id = id;
  const outfit = outfits[id % outfits.length];
  const body = outfit.body.clone(), skull = head.clone();
  skull.position.set(0, 1.62, .09);
  body.add(skull);
  mesh.add(body);
  const limbs = [-1, 1].map(side => {
    const arm = outfit.arm.clone(), foot = leg.clone();
    arm.position.set(side * .38, 1.27, 0);
    foot.position.set(side * .145, .64, 0);
    body.add(arm); mesh.add(foot);
    return { arm, foot, side };
  });
  function walk(time) {
    const phase = time * 6.3 + id * 2.4;
    const stride = Math.sin(phase);
    body.position.y = .045 * Math.abs(stride);
    body.rotation.z = stride * .045;
    skull.rotation.z = .14 * Math.sin(phase * .5);
    for (const { arm, foot, side } of limbs) {
      foot.rotation.x = side * stride * .53;
      arm.rotation.x = .18 - side * stride * .3;
      arm.rotation.y = side * (.12 + .07 * Math.cos(phase));
    }
  }
  return { mesh, walk };
}

export function makeWeapons() {
  const brushed = surface(128, (g, r) => {
    g.fillStyle = '#ccd2da'; g.fillRect(0, 0, 128, 128);
    grit(g, r, 2300, 28);
  });
  const rubber = surface(128, (g) => {
    g.fillStyle = '#171d26'; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) {
      g.fillStyle = '#414955'; g.fillRect(x, y, 6, 5);
    }
  });
  const steel = new THREE.MeshStandardMaterial({ map: brushed, vertexColors: true, metalness: .36, roughness: .43 });
  const gun = new THREE.Group();
  const slide = parts(steel, [
    [0x889bad, .046, .044, .20, 0, 0, -.07],
    [0x303d50, .043, .021, .166, 0, -.03, -.055],
    [0x242c38, .038, .034, .016, 0, 0, -.174],
    [0x111823, .033, .023, .004, 0, 0, .031],
    [0x222836, .041, .009, .014, 0, .025, .017],
    [0x222836, .008, .016, .009, 0, .026, -.16],
    ...Array.from({ length: 6 }, (_, i) => [0x303948, .048, .032, .004, 0, .002, .018 - i * .008]),
  ], .003);
  slide.add(parts(glow, [
    [0x38ffde, .005, .006, .004, 0, .032, -.155],
    ...[-1, 1].map(s => [0x38ffde, .005, .004, .003, s * .013, .027, .025]),
    ...[-1, 1].map(s => [0xffa43e, .002, .005, .065, s * .023, .002, -.106]),
  ]));
  const grip = new THREE.Mesh(new RoundedBoxGeometry(.038, .112, .052, 2, .006),
    new THREE.MeshStandardMaterial({ map: rubber }));
  grip.position.set(0, -.081, .012);
  grip.rotation.x = -.24;
  gun.add(slide, grip);
  // Doppellauf mit geriffeltem Vorderschaft und Messingvisier.
  const shotgun = new THREE.Group();
  shotgun.add(parts(steel, [
    [0x526479, .076, .071, .224, 0, -.01, -.065],
    [0xc46b37, .058, .062, .206, 0, -.04, -.302],
    [0x29323e, .046, .123, .055, 0, -.082, .012],
    [0xd48b35, .079, .02, .014, 0, -.012, .04],
    [0x303443, .07, .017, .03, 0, .03, -.012],
    ...Array.from({ length: 8 }, (_, i) => [0x673c2b, .061, .064, .008, 0, -.04, -.22 - .022 * i]),
  ], .005));
  const barrel = new THREE.CylinderGeometry(.018, .018, .46, 16).rotateX(Math.PI / 2);
  const blueSteel = new THREE.MeshStandardMaterial({ color: 0x4d6376, metalness: .4, roughness: .3 });
  for (const x of [-.019, .019]) {
    const tube = new THREE.Mesh(barrel, blueSteel);
    tube.position.set(x, .008, -.4);
    shotgun.add(tube);
  }
  shotgun.add(parts(glow, [
    [0xff8645, .009, .014, .012, 0, .028, -.60],
    ...[-1, 1].map(s => [0xffae51, .008, .005, .006, s * .022, .036, .005]),
  ]));

  return { 1: katanaFile.scene.clone(), 2: gun, 3: shotgun };
}

function furnish(scene) {
  const scuffs = surface(128, (g, r) => {
    g.fillStyle = '#e2e7ec'; g.fillRect(0, 0, 128, 128);
    grit(g, r, 4200, 3);
    for (let i = 0; i < 20; i++) {
      g.fillStyle = '#48382a28'; g.fillRect(r() * 128, r() * 128, 1, r() * 45);
    }
  });
  const panels = new THREE.MeshStandardMaterial({ map: scuffs, vertexColors: true, roughness: .68 });
  const steel = 0x273342, edge = 0x748b9a, gold = 0xffb740;
  const boxes = [], lights = [];
  const cover = [];
  for (const b of obstacles) {
    const { x, z, w, d, h } = b;
    cover.push(new THREE.Box3(new THREE.Vector3(b.left, 0, b.near), new THREE.Vector3(b.right, h, b.far)));
    boxes.push([0x13202b, w + .25, .02, d + .25, x, .006, z]);
    const core = b.type === 'core', rail = b.type === 'rail';
    const color = core ? 0x23566b : rail ? 0x667683 : 0xb35b32;
    boxes.push([color, w - .07, h - .09, d - .07, x, h / 2, z],
      [steel, w + .008, .13, d + .008, x, .075, z], [steel, w + .008, .11, d + .008, x, h - .055, z],
      [color, w - .2, .05, d - .2, x, h, z]);
    for (const a of [-1, 1]) {
      for (const c of [-1, 1]) {
        boxes.push([edge, .13, h, .13, x + a * (w - .13) / 2, h / 2, z + c * (d - .13) / 2]);
      }
      if (!core && !rail) {
        boxes.push([steel, .095, h + .04, d, x + w * .28 * a, h / 2, z],
          [steel, w, h + .04, .095, x, h / 2, z + d * .28 * a],
          [0xe8c999, w * .32, .16, .025, x, h * .69, z + a * (d / 2 - .028)]);
      }
      if (core) {
        for (const c of [-1, 1]) {
          lights.push([0x44effa, .065, h * .67, .025, x + c * .49, h * .53, z + a * .75],
            [0x44effa, .025, h * .67, .065, x + a * .75, h * .53, z + c * .49]);
        }
        for (let j = 0; j < 7; j++) {
          boxes.push([steel, .68, .067, .055, x, 1.08 + j * .16, z + a * .75],
            [steel, .055, .067, .68, x + a * .75, 1.08 + j * .16, z]);
        }
      }
    }
    if (core) {
      lights.push([0x67f2ff, .82, .02, .82, x, h + .036, z]);
      boxes.push([steel, .65, .025, .65, x, h + .05, z]);
    }
    if (rail) {
      for (let i = -3; i <= 3; i++) {
        const offset = i * .12;
        boxes.push([gold, w > d ? .19 : w + .018, .19, w > d ? d + .018 : .19,
          x + (w > d ? w * offset : 0), h - .065, z + (w > d ? 0 : d * offset)]);
      }
    }
  }
  scene.add(parts(panels, boxes), parts(glow, lights));
  const kits = medkits.map(({ x, z }) => {
    const kit = new THREE.Group();
    kit.add(parts(panels, [
      [0x097960, .62, .46, .42, 0, 0, 0],
      [0x213342, .36, .095, .09, 0, -.24, 0],
    ], .035));
    kit.add(parts(glow, [
      [0x95ffe1, .32, .09, .43, 0, 0, 0], [0x95ffe1, .09, .32, .43, 0, 0, 0],
      [0xaaffca, .62, .02, .09, 0, .237, 0], [0xaaffca, .09, .02, .39, 0, .237, 0],
    ]));
    const pad = new THREE.Mesh(new THREE.RingGeometry(.44, .49, 32),
      new THREE.MeshBasicMaterial({ color: 0x4effa9 }));
    pad.rotation.x = -Math.PI / 2;
    const group = new THREE.Group();
    group.position.set(x, .033, z);
    group.add(kit, pad);
    scene.add(group);
    return { kit, group };
  });
  function animateKits(active, time) {
    kits.forEach(({ kit, group }, i) => {
      group.visible = active[i];
      kit.position.y = .52 + .08 * Math.sin(time * 2 + i);
      kit.rotation.y = time * 1.4;
    });
  }
  return { cover, animateKits };
}

// Position der Manschette an den Handschuh binden, auch bei schnellen Seitenwechseln.
export function makeSleeve(parent, sword) {
  const sleeve = new THREE.Group();
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(.04, .063, 1, 16),
    new THREE.MeshStandardMaterial({ color: 0x182637, roughness: .8 }));
  forearm.position.y = -.5;
  const plates = parts(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .43, metalness: .21 }), [
    [0x111823, .089, .10, .086, 0, -.10, 0],
    [0x415772, .099, .48, .094, 0, -.48, 0],
    [0x257fb6, .108, .22, .102, 0, -.68, 0],
  ], .014);
  sleeve.add(forearm, plates);
  parent.add(sleeve);
  const up = new THREE.Vector3(0, 1, 0), direction = new THREE.Vector3();
  return function update(active, head, orientation) {
    sleeve.visible = active;
    if (!active) return;
    sword.localToWorld(sleeve.position.set(.03, -.021, .014));
    direction.set(.27, -.43, .04).applyQuaternion(orientation).add(head);
    direction.subVectors(sleeve.position, direction);
    sleeve.scale.y = Math.min(.51, direction.length());
    sleeve.quaternion.setFromUnitVectors(up, direction.normalize());
  };
}

const contactShade = surface(64, g => {
  const ramp = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  ramp.addColorStop(0, '#020711ed');
  ramp.addColorStop(.52, '#0207118c');
  ramp.addColorStop(1, '#02071100');
  g.fillStyle = ramp;
  g.fillRect(0, 0, 64, 64);
});

export function makeAvatar(color) {
  const model = operatorFile.scene.clone();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.33, 1.06),
    new THREE.MeshBasicMaterial({ map: contactShade, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  model.add(shadow);
  const part = name => model.getObjectByName(name);
  const hips = part('Hips'), chest = part('Chest'), head = part('Helmet');
  const limbs = ['L', 'R'].map(side => ({
    arm: part('Arm' + side), forearm: part('Forearm' + side),
    thigh: part('Thigh' + side), shin: part('Shin' + side), foot: part('Boot' + side),
  }));
  model.traverse(o => {
    if (o.material?.name === 'Team') {
      o.material = o.material.clone();
      o.material.color.setHex(color);
    }
  });
  const shoulder = new THREE.Vector3(), axis = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0);
  const local = new THREE.Quaternion();
  let step = 0, speed = 0, height = 0, breath = 0;
  function pose(position, yaw, dt, lift = 0, grip = null) {
    const distance = Math.hypot(model.position.x - position.x, model.position.z - position.z);
    const k = 1 - Math.exp(-19 * dt);
    height += (lift - height) * k;
    const crouch = THREE.MathUtils.clamp((1.6 + height - position.y) / .64, 0, 1);
    speed += (Math.min(1.7, distance / Math.max(dt * 3.5, .01)) - speed) * k;
    step += Math.min(.25, distance) * 2.45;
    const ground = railAt(position)?.h || 0;
    const air = THREE.MathUtils.clamp((height - ground) * 4, 0, 1);
    shadow.position.y = ground - height + (ground ? .04 : .018);
    shadow.material.opacity = 1 - air * .58;
    const stride = Math.sin(step) * Math.min(1, speed) * (1 - air);
    model.position.set(position.x, height, position.z);
    model.rotation.y = yaw;
    breath += dt * (2.6 + speed);
    const knee = .08 + 1.05*crouch;
    hips.position.y = .105 + .784*Math.cos(knee) - .064*Math.abs(stride);
    chest.position.y = .13 + .007*Math.sin(breath);
    chest.rotation.x = -.48*crouch - .09*speed;
    chest.rotation.y = stride * .11;
    head.rotation.x = -chest.rotation.x;
    for (let i = 0; i < 2; i++) {
      const { arm, forearm, thigh, shin, foot } = limbs[i];
      const side = i ? -1 : 1;
      const bend = knee + air*(i ? .68 : .34)*(1 - crouch);
      thigh.rotation.x = bend + (.54 - .26*crouch)*stride*side;
      shin.rotation.x = -2*bend - Math.max(0, -stride*side)*.46;
      foot.rotation.x = -thigh.rotation.x - shin.rotation.x;
      arm.rotation.set(-.42*stride*side - .22, 0, .13*side);
      forearm.rotation.x = .55 + .3*speed;
      if (grip && side === 1) {
        arm.getWorldPosition(shoulder);
        chest.getWorldQuaternion(local).invert();
        axis.copy(grip).sub(shoulder).applyQuaternion(local);
        const angle = Math.acos(THREE.MathUtils.clamp(axis.length() / .64, .02, 1));
        arm.quaternion.setFromUnitVectors(down, axis.normalize());
        arm.rotateX(-angle);
        forearm.rotation.x = angle * 2;
      }
    }
  }
  return { model, pose };
}
