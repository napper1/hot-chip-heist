import * as THREE from "three";
import { project } from "./geo.js";

// The gull is drawn about four times life size, so Benny is scaled up to match.
const SCALE = 3.4;
const STEPS = 6;
const TREAD = 2.6;
const WIDTH = 22;
const BENNY_STEP = 2;
const NOTICE_RADIUS = 60;
const MEET_RADIUS = 35;
// Points along his body, in metres, that the gull is kept clear of.
const SOLID_POINTS = [[-0.65, 0.2, 0], [0, 0.3, 0], [0.5, 0.45, 0], [0.8, 0.9, 0]];
const SOLID_RADIUS = 2.4;

// [x, y, radius] from tail to neck, in metres.
const SPINE = [
  [-1.05, 0.07, 0.03],
  [-0.9, 0.12, 0.11],
  [-0.55, 0.22, 0.22],
  [-0.1, 0.29, 0.3],
  [0.3, 0.36, 0.33],
  [0.58, 0.52, 0.27],
  [0.72, 0.74, 0.19],
  [0.78, 0.92, 0.14],
];

function bodyGeometry() {
  const curve = new THREE.CatmullRomCurve3(SPINE.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const radii = new THREE.CatmullRomCurve3(SPINE.map(([, , radius], i) => new THREE.Vector3(i, radius, 0)));
  const rings = 28;
  const sides = 16;
  const positions = [];
  const indices = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const centre = curve.getPoint(t);
    const tangent = curve.getTangent(t);
    const radius = Math.max(0.02, radii.getPoint(t).y);
    for (let j = 0; j < sides; j++) {
      const angle = (j / sides) * Math.PI * 2;
      const up = Math.cos(angle) * radius;
      const y = centre.y + tangent.x * up;
      positions.push(centre.x - tangent.y * up, Math.max(0.01, y), Math.sin(angle) * radius * 1.1);
      if (i === rings) continue;
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      indices.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildSeal() {
  const material = (color) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const fur = material(0x5d4a3c);
  const muzzle = material(0x8a705a);
  const black = material(0x17130f);
  const seal = new THREE.Group();
  const add = (parent, geometry, colour, [x, y, z], [sx, sy, sz] = [1, 1, 1]) => {
    const mesh = new THREE.Mesh(geometry, colour);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const ball = new THREE.SphereGeometry(1, 16, 12);

  add(seal, bodyGeometry(), fur, [0, 0, 0]);
  for (const side of [-1, 1]) {
    const front = add(seal, ball, black, [0.5, 0.12, side * 0.42], [0.14, 0.035, 0.34]);
    front.rotation.set(side * 0.35, side * 0.5, 0);
    const hind = add(seal, ball, black, [-1.16, 0.05, side * 0.12], [0.24, 0.03, 0.09]);
    hind.rotation.y = side * 0.4;
  }

  const head = new THREE.Group();
  head.position.set(0.79, 0.97, 0);
  add(head, ball, fur, [0.03, 0.03, 0], [0.19, 0.15, 0.145]);
  add(head, ball, muzzle, [0.2, 0, 0], [0.15, 0.075, 0.08]);
  add(head, ball, black, [0.345, 0.02, 0], [0.03, 0.03, 0.035]);
  for (const side of [-1, 1]) {
    add(head, ball, black, [0.15, 0.075, side * 0.1], [0.026, 0.026, 0.026]);
    add(head, ball, fur, [-0.06, 0.05, side * 0.15], [0.06, 0.018, 0.025]).rotation.y = side * 0.5;
  }
  head.rotation.order = "YZX";
  seal.add(head);
  seal.scale.setScalar(SCALE);
  return { seal, head };
}

// The steps down to the harbour on the northern side, facing Kirribilli.
function buildSteps(top) {
  const granite = new THREE.MeshLambertMaterial({ color: 0xc9ab94 });
  const steps = new THREE.Group();
  const bottom = -2;
  for (let i = 0; i < STEPS; i++) {
    const height = stepHeight(top, i) - bottom;
    const inland = 6;
    const depth = inland + TREAD * (i + 1);
    const step = new THREE.Mesh(new THREE.BoxGeometry(WIDTH, height, depth), granite);
    step.position.set(0, bottom + height / 2, inland - depth / 2);
    step.castShadow = true;
    step.receiveShadow = true;
    steps.add(step);
  }
  return steps;
}

const stepHeight = (top, i) => top * (1 - i / STEPS) - 0.05;

export class Benny {
  met = false;
  clock = 0;

  constructor(scene, landmarks, terrain) {
    const { x, z } = project(151.21518, -33.856115);
    const top = terrain.heightAt(x, z);
    const { seal, head } = buildSeal();
    this.seal = seal;
    this.head = head;
    seal.position.set(2, stepHeight(top, BENNY_STEP), -TREAD * (BENNY_STEP + 0.5));
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = 0.086;
    const steps = group.clone().add(buildSteps(top));
    landmarks.add(steps);
    steps.updateMatrixWorld(true);
    group.add(seal);
    scene.add(group);
    group.updateMatrixWorld(true);
    this.solidPoints = SOLID_POINTS.map((point) => seal.localToWorld(new THREE.Vector3(...point)));
  }

  reset() {
    this.met = false;
  }

  nudge(gull) {
    for (const point of this.solidPoints) {
      const away = gull.clone().sub(point);
      if (away.length() >= SOLID_RADIUS) continue;
      away.y = Math.max(away.y, 0.5);
      gull.copy(point).add(away.setLength(SOLID_RADIUS));
    }
  }

  // Watches the gull when it is close, and returns true the first time they meet.
  update(dt, gull) {
    this.clock += dt;
    this.nudge(gull);
    this.seal.scale.y = SCALE * (1 + Math.sin(this.clock * 1.6) * 0.015);
    const offset = this.seal.worldToLocal(gull.clone()).sub(this.head.position);
    const distance = offset.length() * SCALE;
    const watching = distance < NOTICE_RADIUS;
    const turn = watching ? THREE.MathUtils.clamp(Math.atan2(-offset.z, offset.x), -1.3, 1.3) : Math.sin(this.clock * 0.35) * 0.4;
    const tilt = watching ? THREE.MathUtils.clamp(Math.atan2(offset.y, Math.hypot(offset.x, offset.z)), -0.3, 0.8) : 0.35;
    const ease = 1 - Math.exp(-4 * dt);
    this.head.rotation.y += (turn - this.head.rotation.y) * ease;
    this.head.rotation.z += (tilt - this.head.rotation.z) * ease;
    if (this.met || distance > MEET_RADIUS) return false;
    this.met = true;
    return true;
  }
}
