import * as THREE from "three";
import { addRoad, layerMaterial, MeshBuilder } from "./city.js";
import { seededRandom } from "./geo.js";
import { splitEdges } from "./terrain.js";

export const ROUTE_COLOURS = {
  "Harbour foreshore": "#d8352a",
  "The Rocks": "#3f7be8",
  "Darling Harbour": "#b545c9",
  "Blackwattle Bay": "#e8730c",
};
const PATH_HALF_WIDTH = 1.9;
const PATH_LIFT = 0.56;
const DECK_LIFT = 0.45;
const DASH = 2.5;
const DASH_SPACING = 7;
const RUNNER_SPACING = 55;
// Larger than life, like the gull, so they can be seen from the air.
const RUNNER_SCALE = 1.8;
const VISIBLE_DISTANCE = 600;
const KEEP_LEFT = 0.95;
const STRIDE = 1.25;
const SHIRTS = [0xff5a36, 0x1fb5c9, 0xf4e04d, 0xe83e8c, 0x7bd148, 0xffffff, 0x3a6ff0, 0x2b2f38];
const SHORTS = [0x1c1f27, 0x23304f, 0x4a4f58, 0x7a1f3d];
const SKINS = [0xf0c8a4, 0xd9a679, 0xa8714a, 0x6f4630];
const HAIRS = [0x1d1511, 0x4a2f1c, 0x9a6a35, 0xd9b36a];
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

export function routeLength(points) {
  let length = 0;
  for (let i = 2; i < points.length; i += 2) length += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
  return length;
}

class Route {
  constructor({ points }) {
    this.points = points;
    this.travelled = [0];
    for (let i = 2; i < points.length; i += 2) {
      this.travelled.push(this.travelled.at(-1) + Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]));
    }
    this.length = this.travelled.at(-1);
    this.isLoop = Math.hypot(points[0] - points.at(-2), points[1] - points.at(-1)) < 5;
  }

  at(distance) {
    const target = THREE.MathUtils.clamp(distance, 0, this.length);
    let low = 0;
    let high = this.travelled.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (this.travelled[middle] > target) high = middle;
      else low = middle;
    }
    const share = (target - this.travelled[low]) / (this.travelled[high] - this.travelled[low] || 1);
    const [ax, az, bx, bz] = this.points.slice(low * 2, low * 2 + 4);
    return [ax + (bx - ax) * share, az + (bz - az) * share];
  }
}

function buildPaths(routes, terrain) {
  const paths = new MeshBuilder();
  const dashes = new MeshBuilder();
  const asphalt = new THREE.Color(0x94685a);
  const white = new THREE.Color(0xf4f1e6);
  for (const route of routes) {
    addRoad(paths, terrain, PATH_HALF_WIDTH, route.points, asphalt, PATH_LIFT);
    for (let start = DASH_SPACING; start < route.length - DASH; start += DASH_SPACING) {
      addRoad(dashes, terrain, 0.11, [...route.at(start), ...route.at(start + DASH)], white, PATH_LIFT + 0.03);
    }
  }
  const group = new THREE.Group();
  group.add(paths.build(layerMaterial(-6)), dashes.build(layerMaterial(-8)));
  return group;
}

// Timber decks where a route leaves the land.
function buildBoardwalks(boardwalks, terrain) {
  const builder = new MeshBuilder();
  const timber = new THREE.Color(0xa98a66);
  const edge = new THREE.Color(0x6f5841);
  const topAt = (x, z) => terrain.heightAt(x, z) + DECK_LIFT;
  for (const rings of boardwalks) {
    builder.polygon(rings, timber, topAt, () => [0, 1, 0]);
    rings.forEach((ring, i) => builder.walls(splitEdges(ring, 12), 1.6, topAt, edge, i > 0));
  }
  const decks = builder.build(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  decks.castShadow = true;
  return decks;
}

// Each part hangs from a joint, in metres, with the runner facing +z.
const capsule = (radius, length, y) => new THREE.CapsuleGeometry(radius, length, 2, 6).translate(0, y, 0);
const PARTS = {
  torso: { shape: capsule(0.155, 0.34, 0.3).scale(1.15, 1, 0.8), colours: SHIRTS, count: 1 },
  hips: { shape: capsule(0.15, 0.08, 0).scale(1.12, 1, 0.85), colours: SHORTS, count: 1 },
  head: { shape: new THREE.SphereGeometry(0.115, 8, 6).scale(0.9, 1.15, 1).translate(0, 0.75, 0.03), colours: SKINS, count: 1 },
  hair: { shape: new THREE.SphereGeometry(0.125, 8, 6).scale(0.95, 1, 1).translate(0, 0.79, -0.02), colours: HAIRS, count: 1 },
  thigh: { shape: capsule(0.07, 0.34, -0.22), colours: SKINS, count: 2 },
  leg: { shape: capsule(0.05, 0.34, -0.2), colours: SKINS, count: 2 },
  shoe: { shape: new THREE.BoxGeometry(0.1, 0.09, 0.27).translate(0, -0.43, 0.06), colours: SHIRTS, count: 2 },
  arm: { shape: capsule(0.045, 0.2, -0.13), colours: SKINS, count: 2 },
  forearm: { shape: capsule(0.038, 0.2, -0.12), colours: SKINS, count: 2 },
};

class Runners {
  clock = 0;
  body = new THREE.Matrix4();
  joint = new THREE.Matrix4();
  limb = new THREE.Matrix4();

  constructor(scene, routes, terrain) {
    this.terrain = terrain;
    const random = seededRandom(23);
    this.runners = routes.flatMap((route) =>
      Array.from({ length: Math.round(route.length / RUNNER_SPACING) }, () => ({
        route,
        // An out-and-back lap covers the route twice, once each way.
        start: random() * route.length * 2,
        speed: 2.7 + random() * 1.8,
        phase: random() * Math.PI * 2,
        direction: random() < 0.5 ? -1 : 1,
        look: new Map([SHIRTS, SHORTS, SKINS, HAIRS].map((colours) => [colours, new THREE.Color(colours[Math.floor(random() * colours.length)])])),
      })),
    );
    this.meshes = {};
    for (const [name, { shape, count }] of Object.entries(PARTS)) {
      const mesh = new THREE.InstancedMesh(shape, new THREE.MeshLambertMaterial(), this.runners.length * count);
      mesh.setColorAt(0, new THREE.Color());
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.meshes[name] = mesh;
      scene.add(mesh);
    }
  }

  // Where a runner is along the route, and which way they face.
  progress({ route, start, speed, direction }) {
    const run = start + this.clock * speed;
    if (route.isLoop) {
      const lap = run % route.length;
      return direction > 0 ? { distance: lap, direction } : { distance: route.length - lap, direction };
    }
    const lap = run % (route.length * 2);
    return lap < route.length ? { distance: lap, direction: 1 } : { distance: route.length * 2 - lap, direction: -1 };
  }

  // Returns a part's place in the world, hung from a parent joint and swung about its side-to-side axis.
  hang(parent, x, y, angle, target) {
    target.makeRotationX(angle).setPosition(x, y, 0);
    return target.premultiply(parent);
  }

  // Only runners near the gull are drawn, packed into the first instances.
  update(dt, gull) {
    this.clock += dt;
    let drawn = 0;
    for (const runner of this.runners) {
      const place = this.progress(runner);
      const [x, z] = runner.route.at(place.distance);
      if (Math.hypot(x - gull.x, z - gull.z) > VISIBLE_DISTANCE) continue;
      this.dress(runner, drawn);
      this.pose(runner, place, drawn);
      drawn++;
    }
    for (const [name, mesh] of Object.entries(this.meshes)) {
      mesh.count = drawn * PARTS[name].count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  dress({ look }, i) {
    for (const [name, { colours, count }] of Object.entries(PARTS)) {
      for (let n = 0; n < count; n++) this.meshes[name].setColorAt(i * count + n, look.get(colours));
    }
  }

  pose({ route, speed, phase }, { distance, direction }, i) {
    const [behindX, behindZ] = route.at(distance - direction * 1.5);
    const [aheadX, aheadZ] = route.at(distance + direction * 1.5);
    const heading = Math.atan2(aheadX - behindX, aheadZ - behindZ);
    const [pathX, pathZ] = route.at(distance);
    const x = pathX + Math.cos(heading) * KEEP_LEFT;
    const z = pathZ - Math.sin(heading) * KEEP_LEFT;
    const stride = phase + (this.clock * speed * Math.PI) / (STRIDE * RUNNER_SCALE);
    const bounce = Math.abs(Math.cos(stride)) * 0.06;
    const ground = this.terrain.heightAt(x, z) + PATH_LIFT;
    const { meshes, body, joint, limb } = this;
    body.compose(
      new THREE.Vector3(x, ground + (0.88 + bounce) * RUNNER_SCALE, z),
      new THREE.Quaternion().setFromAxisAngle(UP, heading),
      ONE.clone().multiplyScalar(RUNNER_SCALE),
    );
    meshes.hips.setMatrixAt(i, body);
    this.hang(body, 0, 0, 0.1, joint);
    for (const name of ["torso", "head", "hair"]) meshes[name].setMatrixAt(i, joint);
    for (const [n, side] of [-1, 1].entries()) {
      const swing = Math.sin(stride) * side;
      const lift = Math.max(0, Math.cos(stride) * side);
      this.hang(body, side * 0.09, -0.02, -swing * 0.65 - 0.15, joint);
      meshes.thigh.setMatrixAt(i * 2 + n, joint);
      this.hang(joint, 0, -0.43, 0.25 + lift * 1.2, limb);
      meshes.leg.setMatrixAt(i * 2 + n, limb);
      meshes.shoe.setMatrixAt(i * 2 + n, limb);
      this.hang(body, side * 0.22, 0.52, swing * 0.7 + 0.1, joint);
      meshes.arm.setMatrixAt(i * 2 + n, joint);
      this.hang(joint, 0, -0.26, -1.5, limb);
      meshes.forearm.setMatrixAt(i * 2 + n, limb);
    }
  }
}

export class RunningRoutes {
  constructor(scene, landmarks, { runs, boardwalks }, terrain) {
    const routes = runs.map((run) => new Route(run));
    scene.add(buildPaths(routes, terrain));
    const decks = buildBoardwalks(boardwalks, terrain);
    landmarks.add(decks);
    decks.updateMatrixWorld(true);
    this.runners = new Runners(scene, routes, terrain);
  }

  update(dt, gull) {
    this.runners.update(dt, gull);
  }
}
