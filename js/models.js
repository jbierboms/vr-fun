import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const SPAWN_R = 10;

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
  ring(SPAWN_R + 0.06, 0.12, 0xffc247);
  ring(SPAWN_R + 0.28, 0.025, 0xec8b2c);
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
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(13.6, 13.6, 4, 80, 1, true),
    new THREE.MeshBasicMaterial({ map: panels, side: THREE.BackSide }));
  wall.position.y = 2;
  scene.add(wall);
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

  return { 1: makeKatana(), 2: gun, 3: shotgun };
}

function makeKatana() {
  const katana = new THREE.Group();
  // Polierter Stahl mit gewellter Härtelinie, dunklem Rücken und heller Schneide.
  const polish = surface(512, (g, r) => {
    const gradient = g.createLinearGradient(0, 0, 512, 0);
    for (const [at, color] of [[0, '#faffff'], [.24, '#bdebf4'], [.32, '#63859e'],
      [.63, '#c2d5e6'], [.69, '#485977'], [.86, '#203550'], [.9, '#e1efff'], [1, '#586880']]) {
      gradient.addColorStop(at, color);
    }
    g.fillStyle = gradient; g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y++) {
      const t = y * Math.PI / 256;
      const x = 119 + 35 * Math.sin(t * 3) + 10 * Math.cos(t * 8);
      g.fillStyle = '#458397'; g.fillRect(x, y, 170 - x, 1);
      g.fillStyle = '#d7feff'; g.fillRect(x - 9, y, 9, 1);
    }
    for (let i = 0; i < 4300; i++) {
      g.fillStyle = i % 2 ? '#06162614' : '#ffffff18';
      g.fillRect(r() * 512, r() * 512, 1, r() * 120);
    }
  });
  polish.repeat.y = 3;
  const blade = new THREE.BufferGeometry();
  const vertices = [], uvs = [], indices = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const width = .022 * (1 - .25 * t) * Math.min(1, (1 - t) * 11);
    const bend = .046 * t * t;
    for (const side of [-1, 1]) {
      vertices.push(bend + side * width, .105 + .81 * t, 0);
      uvs.push((side + 1) / 2, t);
    }
    const a = i * 2;
    if (i) indices.push(a - 2, a - 1, a, a, a - 1, a + 1);
  }
  blade.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  blade.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  blade.setIndex(indices);
  blade.computeVertexNormals();
  const face = new THREE.Mesh(blade, new THREE.MeshStandardMaterial({
    map: polish, roughness: .22, metalness: .22, side: THREE.DoubleSide,
    emissiveMap: polish, emissive: 0x7bafc3, emissiveIntensity: .5,
  }));
  const cuttingEdge = [];
  for (let i = 0; i <= 40; i++) cuttingEdge.push(new THREE.Vector3().fromArray(vertices, 6 * i));
  face.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cuttingEdge), 40, .0017, 5),
    new THREE.MeshBasicMaterial({ color: 0xbaffff })));
  katana.add(face);

  const braid = surface(256, (g, r) => {
    g.fillStyle = '#0a1322'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 6) for (let x = 0; x < 256; x += 6) {
      g.fillStyle = '#566073'; g.fillRect(x, y, 3, 3);
    }
    for (let i = -4; i < 6; i++) for (const side of [-1, 1]) {
      for (let j = -14; j <= 14; j++) {
        g.strokeStyle = Math.abs(j) > 11 ? '#491323' : j % 3 ? '#c72f38' : '#ff6a50';
        g.beginPath(); g.moveTo(0, 64 * i + j); g.lineTo(256, 64 * i + j + 128 * side); g.stroke();
      }
    }
    grit(g, r, 5000, 2);
  });
  braid.repeat.y = 2.5;
  const gold = new THREE.MeshStandardMaterial({ color: 0xffb54c, metalness: .38, roughness: .34 });
  const enamel = new THREE.MeshStandardMaterial({ color: 0x1b2535, metalness: .28 });
  function cylinder(radius, height, y, material) {
    const piece = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 32), material);
    piece.position.y = y;
    katana.add(piece);
  }
  cylinder(.017, .265, -.06, new THREE.MeshStandardMaterial({ map: braid }));
  cylinder(.018, .014, -.194, gold);
  cylinder(.018, .009, .063, gold);
  cylinder(.055, .009, .08, enamel);
  cylinder(.023, .03, .099, gold);
  for (const radius of [.03, .054]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, .0028, 6, 40), gold);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = .079;
    katana.add(rim);
  }
  const inlay = new THREE.Mesh(new THREE.OctahedronGeometry(.006), gold);
  for (let i = 0; i < 10; i++) {
    const ornament = inlay.clone();
    const a = i * Math.PI / 5;
    ornament.position.set(.042 * Math.sin(a), .075, .042 * Math.cos(a));
    ornament.rotation.y = a;
    katana.add(ornament);
  }
  return katana;
}
