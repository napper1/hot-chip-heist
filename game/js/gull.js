import * as THREE from "three";

// A silver gull, the chip thief of Sydney Harbour. It faces -z.
const SCALE = 1.5;
const WHITE = new THREE.Color(0xe9ebea);
const GREY = new THREE.Color(0x9aa5ad);
const BLACK = new THREE.Color(0x1b1d20);
const RED = new THREE.Color(0xc2371f);
const DARK_RED = new THREE.Color(0x6e1d14);

const SHOULDER = [0.09, 0.085, -0.12];
const WRIST_X = 0.72;
const TIP_X = 1.12;
const PRIMARIES = 10;
const SECONDARIES = 14;
const TAIL_FEATHERS = 12;

// [z, y, half width, half height] from front to back.
const BODY = [
  [-0.715, 0.085, 0.012, 0.014],
  [-0.7, 0.088, 0.042, 0.042],
  [-0.64, 0.1, 0.078, 0.08],
  [-0.56, 0.112, 0.097, 0.1],
  [-0.47, 0.1, 0.1, 0.108],
  [-0.37, 0.065, 0.122, 0.13],
  [-0.22, 0.02, 0.168, 0.168],
  [-0.02, 0, 0.182, 0.175],
  [0.18, 0.012, 0.152, 0.138],
  [0.36, 0.035, 0.1, 0.085],
  [0.5, 0.05, 0.062, 0.04],
  [0.6, 0.055, 0.03, 0.012],
];
const BILL = [
  [-0.67, 0.088, 0.028, 0.03],
  [-0.73, 0.084, 0.016, 0.019],
  [-0.79, 0.081, 0.012, 0.017],
  [-0.83, 0.075, 0.008, 0.014],
  [-0.85, 0.066, 0.002, 0.004],
];

// [x, leading edge z, chord, thickness] from shoulder to wing tip.
const WING = [
  [-0.04, -0.24, 0.48, 0.17],
  [0.07, -0.185, 0.36, 0.1],
  [0.2, -0.2, 0.31, 0.058],
  [0.45, -0.275, 0.27, 0.044],
  [0.72, -0.32, 0.22, 0.034],
  [0.95, -0.27, 0.14, 0.022],
  [1.2, -0.15, 0.03, 0.008],
];

const { clamp, degToRad, lerp, smoothstep } = THREE.MathUtils;
const blend = (from, to, amount) => from.clone().lerp(to, clamp(amount, 0, 1));
const shade = (color, amount) => color.clone().multiplyScalar(amount);

// Collects coloured surfaces into one geometry.
class Surface {
  positions = [];
  colors = [];
  indices = [];
  skinIndices = [];
  skinWeights = [];

  // vertexAt(row, column) returns { point, color, weights }.
  grid(rows, columns, closed, vertexAt) {
    const start = this.positions.length / 3;
    const stride = closed ? columns : columns + 1;
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column < stride; column++) {
        const { point, color, weights = [1, 0, 0] } = vertexAt(row, column);
        this.positions.push(...point);
        this.colors.push(color.r, color.g, color.b);
        this.skinIndices.push(0, 1, 2, 0);
        this.skinWeights.push(...weights, 0);
        if (row === rows || column === columns) continue;
        const a = start + row * stride + column;
        const b = start + row * stride + ((column + 1) % stride);
        this.indices.push(a, a + stride, b, b, a + stride, b + stride);
      }
    }
  }

  geometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.skinIndices, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.skinWeights, 4));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}

// Smoothly interpolates rows of four numbers, for t from 0 to 1.
function sampler(stations) {
  const first = new THREE.CatmullRomCurve3(stations.map(([a, b]) => new THREE.Vector3(a, b, 0)));
  const second = new THREE.CatmullRomCurve3(stations.map(([, , c, d]) => new THREE.Vector3(c, d, 0)));
  return (t) => {
    const { x: a, y: b } = first.getPoint(t);
    const { x: c, y: d } = second.getPoint(t);
    return [a, b, c, d];
  };
}

function addLoft(surface, stations, rows, colorAt) {
  const sample = sampler(stations);
  const sides = 28;
  surface.grid(rows, sides, true, (row, column) => {
    const [z, y, width, height] = sample(row / rows);
    const angle = (column / sides) * Math.PI * 2;
    const up = Math.cos(angle);
    return { point: [Math.sin(angle) * width, y + up * height, z], color: colorAt(z, up) };
  });
}

// A single vaned feather. The angle turns it from straight back towards +x.
function addFeather(surface, { root, angle, length, width, colorAt, weightsAt, droop = 0 }) {
  const rows = 18;
  const [x, y, z] = root;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  surface.grid(rows, 2, false, (row, column) => {
    const t = row / rows;
    const half = width * Math.min(1, 0.55 + t * 1.5) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.72) / 0.28) ** 2));
    const across = (column - 1) * half;
    const along = t * length;
    const px = x + sin * along + cos * across;
    const pz = z + cos * along - sin * across;
    // One raised vane over the next, so each feather edge catches the light.
    const py = y - droop * t * t + (column === 1 ? 0.004 : 0) - (column === 0 ? 0.004 : 0);
    return { point: [px, py, pz], color: shade(colorAt(t), [0.84, 0.97, 1][column]), weights: weightsAt?.(px) };
  });
}

function bodyGeometry() {
  const surface = new Surface();
  addLoft(surface, BODY, 56, (z, up) => {
    const mantle = smoothstep(up, 0.2, 0.5) * smoothstep(z, -0.34, -0.24) * (1 - smoothstep(z, 0.3, 0.42));
    return blend(WHITE, GREY, mantle);
  });
  addLoft(surface, BILL, 16, (z) => blend(RED, DARK_RED, smoothstep(-z, 0.77, 0.83)));
  for (let i = 0; i < TAIL_FEATHERS; i++) {
    const across = (i / (TAIL_FEATHERS - 1)) * 2 - 1;
    addFeather(surface, {
      root: [across * 0.035, 0.056 - Math.abs(across) * 0.014, 0.42],
      angle: across * 0.3,
      length: 0.45 - Math.abs(across) * 0.015,
      width: 0.034,
      droop: 0.02,
      colorAt: () => WHITE,
    });
  }
  return surface.geometry();
}

function primaryColor(i, t) {
  const outer = i / (PRIMARIES - 1);
  if (i < 3) return blend(GREY, WHITE, (t - 0.85) * 8);
  const base = blend(GREY, WHITE, (outer - 0.45) * 3);
  const isMirror = i >= PRIMARIES - 3 && t > 0.7 && t < 0.85;
  if (isMirror || t > 0.97) return WHITE;
  return blend(base, BLACK, (t - lerp(0.82, 0.36, outer)) * 14);
}

function wingGeometry(side) {
  const surface = new Surface();
  const sample = sampler(WING);
  // How far each point follows the arm, the hand and the bending tip.
  const handShare = (x) => smoothstep(x, WRIST_X - 0.14, WRIST_X + 0.1);
  const weights = (rootX, x) => {
    const hand = handShare(rootX);
    const tip = hand * smoothstep(x, TIP_X - 0.15, TIP_X + 0.45);
    return [1 - hand, hand - tip, tip];
  };
  const edgeAt = (x) => {
    let t = 0;
    while (t < 1 && sample(t)[0] < x) t += 0.005;
    return sample(t);
  };

  const spans = 40;
  const around = 20;
  surface.grid(spans, around, true, (row, column) => {
    const [x, lead, chord, thickness] = sample(row / spans);
    const angle = (column / around) * Math.PI * 2;
    const back = (1 - Math.cos(angle)) / 2;
    const camber = Math.sin(back * Math.PI) * chord * 0.09;
    const y = Math.sin(angle) * thickness * 0.5 * (1 - back * 0.85) + camber;
    const shoulder = (1 - smoothstep(x, 0.02, 0.22)) * (1 - smoothstep(back, 0.05, 0.3));
    const color = blend(GREY, WHITE, Math.max(smoothstep(x, 0.72, 0.98), shoulder, 0.5 - back * 5));
    return { point: [x, y, lead + back * chord], color, weights: weights(x, x) };
  });

  // Flight feathers of the arm, with a shorter row of coverts lying over them.
  for (const isCovert of [false, true]) {
    for (let i = 0; i < SECONDARIES; i++) {
      const along = i / (SECONDARIES - 1);
      const x = along * (WRIST_X + 0.02);
      const [, lead, chord] = edgeAt(x);
      const rootZ = lead + chord * 0.45;
      const reach = lerp(0.31, 0.17, along) - rootZ;
      addFeather(surface, {
        root: [x, (isCovert ? 0.034 : 0.016) - along * 0.008 + i * 0.0006, rootZ],
        angle: along * 0.2,
        length: isCovert ? reach * 0.66 : reach,
        width: 0.042,
        droop: isCovert ? 0.018 : 0.02,
        colorAt: isCovert
          ? (t) => shade(GREY, lerp(1, 1.12, t))
          : (t) => blend(GREY, WHITE, (t - 0.86) * 9),
        weightsAt: (px) => weights(x, px),
      });
    }
  }

  // Flight feathers of the hand, fanning out to a pointed tip.
  for (let i = 0; i < PRIMARIES; i++) {
    const along = i / (PRIMARIES - 1);
    const x = lerp(WRIST_X + 0.04, TIP_X + 0.02, along);
    const [, lead, chord] = edgeAt(x);
    addFeather(surface, {
      root: [x, 0.01 + i * 0.0012, lead + chord * 0.5],
      angle: degToRad(lerp(13, 70, along ** 1.1)),
      length: lerp(0.4, 0.66, along),
      width: lerp(0.046, 0.034, along),
      droop: 0.01,
      colorAt: (t) => primaryColor(i, t),
      weightsAt: (px) => weights(x, px),
    });
  }

  const geometry = surface.geometry();
  return side < 0 ? mirror(geometry) : geometry;
}

function mirror(geometry) {
  geometry.scale(-1, 1, 1);
  const { array } = geometry.index;
  for (let i = 0; i < array.length; i += 3) [array[i], array[i + 1]] = [array[i + 1], array[i]];
  geometry.computeVertexNormals();
  return geometry;
}

function buildWing(side, material) {
  const [x, y, z] = SHOULDER;
  const inner = new THREE.Bone();
  const outer = new THREE.Bone();
  const tip = new THREE.Bone();
  outer.position.set(side * WRIST_X, 0, -0.22);
  tip.position.set(side * (TIP_X - WRIST_X), 0, 0);
  outer.add(tip);
  inner.add(outer);
  const mesh = new THREE.SkinnedMesh(wingGeometry(side), material);
  mesh.position.set(side * x, y, z);
  mesh.castShadow = true;
  // Its resting bounds don't follow the flapping bones.
  mesh.frustumCulled = false;
  mesh.add(inner);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([inner, outer, tip]));
  return { side, mesh, inner, outer, tip };
}

function addDetails(model) {
  const ball = new THREE.SphereGeometry(1, 14, 10);
  const add = (geometry, color, position, scale) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    model.add(mesh);
    return mesh;
  };
  for (const side of [-1, 1]) {
    // Red eye ring, pale iris, dark pupil.
    add(ball, RED, [side * 0.076, 0.125, -0.612], [0.01, 0.021, 0.021]);
    add(ball, WHITE, [side * 0.079, 0.125, -0.613], [0.01, 0.016, 0.016]);
    add(ball, BLACK, [side * 0.083, 0.125, -0.615], [0.0085, 0.01, 0.01]);
    // Legs trail under the tail in flight.
    const leg = add(new THREE.CylinderGeometry(0.009, 0.011, 0.24, 8), RED, [side * 0.045, -0.035, 0.4], [1, 1, 1]);
    leg.rotation.x = Math.PI / 2 - 0.12;
    add(ball, RED, [side * 0.045, -0.018, 0.56], [0.026, 0.007, 0.055]);
  }
}

export function buildGull() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const model = new THREE.Group();
  const body = new THREE.Mesh(bodyGeometry(), material);
  body.castShadow = true;
  model.add(body);
  addDetails(model);
  const wings = [-1, 1].map((side) => buildWing(side, material));
  for (const { mesh } of wings) model.add(mesh);
  model.scale.setScalar(SCALE);
  return { model, wings };
}
