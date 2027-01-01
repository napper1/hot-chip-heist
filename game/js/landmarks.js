import * as THREE from "three";
import { MeshBuilder } from "./city.js";
import { GROUND_Y, project } from "./geo.js";

const DECK_Y = 55;
const PANELS = 28;
const STEEL = 0x6f7a80;

export class Beams {
  matrices = [];

  add(from, to, thickness, depth = thickness) {
    const direction = to.clone().sub(from);
    const length = direction.length();
    const matrix = new THREE.Matrix4().lookAt(from, to, THREE.Object3D.DEFAULT_UP);
    matrix.scale(new THREE.Vector3(thickness, depth, length));
    matrix.setPosition(from.clone().addScaledVector(direction, 0.5));
    this.matrices.push(matrix);
  }

  build(colour) {
    const material = new THREE.MeshLambertMaterial({ color: colour });
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, this.matrices.length);
    this.matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

function buildBridge(terrain) {
  const south = project(151.20926, -33.85454);
  const north = project(151.21209, -33.85003);
  const start = new THREE.Vector3(south.x, 0, south.z);
  const end = new THREE.Vector3(north.x, 0, north.z);
  const along = end.clone().sub(start).normalize();
  const across = new THREE.Vector3(-along.z, 0, along.x);
  const pinA = start.clone().addScaledVector(along, 22);
  const pinB = end.clone().addScaledVector(along, -22);
  const at = (t, side, y) => pinA.clone().lerp(pinB, t).addScaledVector(across, side).setY(y);
  const arch = (t) => 1 - (2 * t - 1) ** 2;
  const lower = (t) => 10 + 106 * arch(t);
  const upper = (t) => 68 + 66 * arch(t);

  const steel = new Beams();
  for (const side of [-15, 15]) {
    for (let i = 0; i <= PANELS; i++) {
      const t = i / PANELS;
      steel.add(at(t, side, lower(t)), at(t, side, upper(t)), 1.2);
      if (lower(t) > DECK_Y) steel.add(at(t, side, DECK_Y), at(t, side, lower(t)), 0.7);
      else steel.add(at(t, side, lower(t)), at(t, side, DECK_Y), 0.9);
      if (i === PANELS) continue;
      const next = (i + 1) / PANELS;
      steel.add(at(t, side, lower(t)), at(next, side, lower(next)), 2.4);
      steel.add(at(t, side, upper(t)), at(next, side, upper(next)), 2);
      const rising = i < PANELS / 2;
      const from = rising ? at(t, side, upper(t)) : at(t, side, lower(t));
      const to = rising ? at(next, side, lower(next)) : at(next, side, upper(next));
      steel.add(from, to, 1);
    }
  }
  for (let i = 0; i <= PANELS; i++) {
    const t = i / PANELS;
    steel.add(at(t, -15, upper(t)), at(t, 15, upper(t)), 0.9);
    if (i < PANELS) steel.add(at(t, -15, upper(t)), at((i + 1) / PANELS, 15, upper((i + 1) / PANELS)), 0.6);
  }

  const deck = new Beams();
  const piers = new Beams();
  // Each ramp eases from the deck to the hill it lands on; shares say how much of the drop is left.
  const ramp = (coordinates) => {
    const corners = coordinates.map(([lon, lat]) => project(lon, lat));
    const landing = terrain.heightAt(corners.at(-1).x, corners.at(-1).z) + 1;
    const points = [];
    for (let i = 0; i < corners.length; i++) {
      const pieces = i ? Math.ceil(Math.hypot(corners[i].x - corners[i - 1].x, corners[i].z - corners[i - 1].z) / 25) : 1;
      for (let n = 1; n <= pieces; n++) {
        const from = corners[Math.max(0, i - 1)];
        const mix = (a, b) => a + ((b - a) * n) / pieces;
        const x = mix(from.x, corners[i].x);
        const z = mix(from.z, corners[i].z);
        const share = mix(coordinates[Math.max(0, i - 1)][2], coordinates[i][2]);
        points.push(new THREE.Vector3(x, Math.max(landing + (DECK_Y - landing) * share, terrain.heightAt(x, z) + 1), z));
      }
    }
    for (let i = 1; i < points.length; i++) {
      deck.add(points[i - 1], points[i], 42, 2.5);
      if (i % 2) continue;
      for (const side of [-13, 13]) {
        const head = points[i].clone().addScaledVector(across, side);
        const foot = terrain.heightAt(head.x, head.z) - 1;
        if (head.y - foot > 4) piers.add(head.clone().setY(foot), head.setY(head.y - 1), 4);
      }
    }
  };
  const deckStart = start.clone().setY(DECK_Y);
  const deckEnd = end.clone().setY(DECK_Y);
  deck.add(deckStart, deckEnd, 46, 3);
  ramp([[151.20926, -33.85454, 1], [151.20776, -33.85695, 0.75], [151.20675, -33.8586, 0.47], [151.206, -33.8608, 0]]);
  ramp([[151.21209, -33.85003, 1], [151.21262, -33.8475, 0.59], [151.2122, -33.8463, 0.31], [151.21195, -33.8455, 0]]);

  const group = new THREE.Group();
  group.add(steel.build(STEEL), deck.build(0x74777a), piers.build(0xc2b08e));
  return group;
}

// A spherical triangle through three points, as Utzon derived the real shells.
function sphericalTriangle(a, b, c, radius, outward) {
  const ab = b.clone().sub(a);
  const ac = c.clone().sub(a);
  const normal = ab.clone().cross(ac);
  const toCentre = ac.clone().multiplyScalar(ab.lengthSq()).sub(ab.clone().multiplyScalar(ac.lengthSq()));
  const circumcentre = a.clone().add(normal.clone().cross(toCentre).divideScalar(-2 * normal.lengthSq()));
  const circumradius = circumcentre.distanceTo(a);
  normal.normalize();
  if (normal.dot(outward) < 0) normal.negate();
  const sphereRadius = Math.max(radius, circumradius * 1.05);
  const centre = circumcentre.addScaledVector(normal, -Math.sqrt(sphereRadius ** 2 - circumradius ** 2));

  const steps = 10;
  const positions = [];
  const point = (i, j) => {
    const u = i / steps;
    const v = j / steps;
    const p = a.clone().multiplyScalar(1 - u).addScaledVector(b, u - v).addScaledVector(c, v);
    return p.sub(centre).setLength(sphereRadius).add(centre);
  };
  const push = (...points) => points.forEach((p) => positions.push(p.x, p.y, p.z));
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j <= i; j++) {
      push(point(i, j), point(i + 1, j), point(i + 1, j + 1));
      if (j < i) push(point(i, j), point(i + 1, j + 1), point(i, j + 1));
    }
  }
  return positions;
}

function shell(height, halfWidth, length, lean) {
  const peak = new THREE.Vector3(0, height, -lean);
  const tail = new THREE.Vector3(0, 0, length);
  const positions = [];
  for (const side of [-1, 1]) {
    const foot = new THREE.Vector3(side * halfWidth, 0, length * 0.3);
    positions.push(...sphericalTriangle(peak, foot, tail, 75, new THREE.Vector3(side, 0.6, 0)));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function glassMouth(height, halfWidth, length, lean) {
  const geometry = new THREE.BufferGeometry();
  const top = [0, height * 0.9, -lean * 0.3];
  const left = [-halfWidth * 0.97, 0, length * 0.28];
  const right = [halfWidth * 0.97, 0, length * 0.28];
  const front = [0, 0, -lean * 0.4];
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([...top, ...left, ...front, ...top, ...front, ...right], 3));
  geometry.computeVertexNormals();
  return geometry;
}

const PODIUM_HEIGHT = 11;
const PAVING_Y = GROUND_Y + 0.15;

function pavingTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "#ddd2c9";
  ctx.fillRect(0, 0, 128, 3);
  ctx.fillRect(0, 0, 3, 128);
  ctx.fillRect(64, 0, 2, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1 / 9, 1 / 9);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function outlineShape([outline, ...holes]) {
  const vectors = (ring) => {
    const points = [];
    for (let i = 0; i < ring.length; i += 2) points.push(new THREE.Vector2(ring[i], -ring[i + 1]));
    return points;
  };
  const shape = new THREE.Shape(vectors(outline));
  shape.holes = holes.map((hole) => new THREE.Path(vectors(hole)));
  return shape;
}

// The flat granite paving from Circular Quay to the foot of the steps.
function buildForecourt(rings) {
  const material = new THREE.MeshLambertMaterial({ color: 0xd9bfae, map: pavingTexture() });
  const paving = new THREE.Mesh(new THREE.ShapeGeometry(outlineShape(rings)), material);
  paving.rotation.x = -Math.PI / 2;
  paving.position.y = PAVING_Y;
  paving.receiveShadow = true;
  return paving;
}

// The grand staircase: corners run front west, front east, back east, back west.
function buildGrandSteps({ corners, count }) {
  const corner = (i) => new THREE.Vector3(corners[i * 2], 0, corners[i * 2 + 1]);
  const [frontWest, frontEast, backEast, backWest] = [0, 1, 2, 3].map(corner);
  const rise = (GROUND_Y + PODIUM_HEIGHT - PAVING_Y) / count;
  const at = (west, step, level) => {
    const [front, back] = west ? [frontWest, backWest] : [frontEast, backEast];
    return front.clone().lerp(back, step / count).setY(PAVING_Y + rise * level);
  };
  const builder = new MeshBuilder();
  const tread = new THREE.Color(0xdcc0ad);
  const edge = new THREE.Color(0xf0d6c4);
  const riser = new THREE.Color(0x9a7a66);
  const wall = new THREE.Color(0xc39f85);
  const face = (points, normal, colour) => {
    builder.quad(...points.map(({ x, y, z }) => builder.vertex(x, y, z, normal, 0, 0, colour)));
  };
  const along = frontEast.clone().sub(frontWest).normalize();
  // Risers face away from the sun, so they are lit partly from above to stay readable.
  const south = [-along.z * 0.5, 0.85, along.x * 0.5];
  for (let i = 0; i < count; i++) {
    face([at(true, i, i), at(false, i, i), at(false, i, i + 0.55), at(true, i, i + 0.55)], south, riser);
    face([at(true, i, i + 0.55), at(false, i, i + 0.55), at(false, i, i + 1), at(true, i, i + 1)], south, edge);
    face([at(true, i, i + 1), at(false, i, i + 1), at(false, i + 1, i + 1), at(true, i + 1, i + 1)], [0, 1, 0], tread);
    face([at(true, i, 0), at(true, i, i + 1), at(true, i + 1, i + 1), at(true, i + 1, 0)], [-along.x, 0, -along.z], wall);
    face([at(false, i, 0), at(false, i + 1, 0), at(false, i + 1, i + 1), at(false, i, i + 1)], along.toArray(), wall);
  }
  const steps = builder.build(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x1c1410, side: THREE.DoubleSide }));
  // The gull glides up a hidden ramp, so it doesn't trip on every step.
  steps.raycast = () => {};
  const ramp = new MeshBuilder();
  const rampFace = (...points) => ramp.quad(...points.map(({ x, y, z }) => ramp.vertex(x, y, z, [0, 1, 0], 0, 0, tread)));
  rampFace(at(true, 0, 0), at(false, 0, 0), at(false, count, count), at(true, count, count));
  for (const west of [true, false]) rampFace(at(west, 0, 0), at(west, count, 0), at(west, count, count), at(west, 0, 0));
  const hidden = ramp.build(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  hidden.visible = false;
  const group = new THREE.Group();
  group.add(steps, hidden);
  return group;
}

// The long slot window around the podium.
function buildPodiumWindows(outline) {
  const builder = new MeshBuilder();
  const glass = new THREE.Color(0x5a4a40);
  builder.walls(outline, GROUND_Y + 6.4, GROUND_Y + 7.2, glass);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const windows = builder.build(material);
  windows.raycast = () => {};
  return windows;
}

function buildOperaHouse({ operaBase, operaSteps, forecourt }) {
  const tiles = new THREE.MeshStandardMaterial({ color: 0xfaf5e9, roughness: 0.35, side: THREE.DoubleSide });
  const glass = new THREE.MeshStandardMaterial({ color: 0x6b5340, roughness: 0.25, metalness: 0.3, side: THREE.DoubleSide });
  const granite = new THREE.MeshLambertMaterial({ color: 0xc39f85 });
  const group = new THREE.Group();

  group.add(buildForecourt(forecourt), buildGrandSteps(operaSteps));
  for (const [outline] of operaBase) {
    group.add(buildPodiumWindows(outline));
    const podium = new THREE.Mesh(new THREE.ExtrudeGeometry(outlineShape([outline]), { depth: PODIUM_HEIGHT, bevelEnabled: false }), granite);
    podium.rotation.x = -Math.PI / 2;
    podium.position.y = GROUND_Y;
    podium.castShadow = true;
    podium.receiveShadow = true;
    group.add(podium);
  }

  // [offset north, height, half width, length, lean, facing south]
  const sails = [
    [60, 30, 15, 34, 12, false],
    [32, 42, 20, 42, 14, false],
    [0, 55, 24, 50, 15, false],
    [-45, 30, 17, 40, 8, true],
  ];
  const addHall = (x, z, turn, scale, hallSails) => {
    const hall = new THREE.Group();
    for (const [offset, height, halfWidth, length, lean, facesSouth] of hallSails) {
      const sail = new THREE.Group();
      sail.add(new THREE.Mesh(shell(height, halfWidth, length, lean), tiles));
      sail.add(new THREE.Mesh(glassMouth(height, halfWidth, length, lean), glass));
      sail.position.z = -offset;
      if (facesSouth) sail.rotation.y = Math.PI;
      hall.add(sail);
    }
    hall.scale.setScalar(scale);
    hall.position.set(x, GROUND_Y + PODIUM_HEIGHT, z);
    hall.rotation.y = turn;
    group.add(hall);
  };
  addHall(176, -312, -0.13, 1, sails);
  addHall(225, -312, -0.2, 0.84, sails);
  addHall(150, -271, -0.16, 0.45, [sails[1], [-30, 26, 16, 34, 8, true]]);
  group.traverse((node) => {
    if (node.isMesh) node.castShadow = true;
  });
  return group;
}

function buildSydneyTower(terrain) {
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.3, metalness: 0.5 });
  const concrete = new THREE.MeshLambertMaterial({ color: 0xcfc8ba });
  const group = new THREE.Group();
  const cylinder = (top, bottom, from, to, material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, to - from, 24), material);
    mesh.position.y = (from + to) / 2;
    mesh.castShadow = true;
    group.add(mesh);
  };
  cylinder(3.4, 3.4, 0, 245, concrete);
  cylinder(15, 9, 238, 248, gold);
  cylinder(15, 15, 248, 258, gold);
  cylinder(9, 14, 258, 266, gold);
  cylinder(5, 7, 266, 276, concrete);
  cylinder(0.4, 1.4, 276, 309, concrete);
  const cables = new Beams();
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2;
    const twist = angle + 1.9;
    const from = new THREE.Vector3(Math.cos(angle) * 13, 50, Math.sin(angle) * 13);
    cables.add(from, new THREE.Vector3(Math.cos(twist) * 8, 240, Math.sin(twist) * 8), 0.25);
  }
  group.add(cables.build(0xe8e4da));
  const { x, z } = project(151.20895, -33.8705);
  group.position.set(x, terrain.heightAt(x, z), z);
  return group;
}

function addDeck(builder, width, points, top, side) {
  const half = width / 2;
  const sections = [];
  for (let i = 0; i < points.length; i += 3) {
    const before = Math.max(0, i - 3);
    const after = Math.min(points.length - 3, i + 3);
    const dx = points[after] - points[before];
    const dz = points[after + 2] - points[before + 2];
    const length = Math.hypot(dx, dz) || 1;
    const normal = [-dz / length, 0, dx / length];
    const y = GROUND_Y + 0.5 + points[i + 1];
    const corner = (sign, drop) => [points[i] + normal[0] * half * sign, y - drop, points[i + 2] + normal[2] * half * sign];
    sections.push({ normal, left: corner(-1, 0), right: corner(1, 0), lowLeft: corner(-1, 1.6), lowRight: corner(1, 1.6) });
  }
  const face = (corners, normal, colour) => {
    builder.quad(...corners.map(([x, y, z]) => builder.vertex(x, y, z, normal, 0, 0, colour)));
  };
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1];
    const b = sections[i];
    face([a.left, a.right, b.right, b.left], [0, 1, 0], top);
    face([a.lowLeft, b.lowLeft, b.lowRight, a.lowRight], [0, -1, 0], side);
    face([a.right, a.lowRight, b.lowRight, b.right], a.normal, side);
    face([a.left, b.left, b.lowLeft, a.lowLeft], a.normal.map((v) => -v), side);
  }
}

function buildElevatedRoads(roads, terrain) {
  const builder = new MeshBuilder();
  const piers = new Beams();
  const top = new THREE.Color(0x77797b);
  const side = new THREE.Color(0xc4bdb0);
  for (const [width, points] of roads) {
    addDeck(builder, width, points, top, side);
    for (let i = 6; i < points.length - 3; i += 9) {
      // The Anzac Bridge hangs from cables, so its high deck gets no piers.
      const clearance = GROUND_Y + points[i + 1] - terrain.heightAt(points[i], points[i + 2]);
      if (clearance < 4 || clearance > 18.5) continue;
      const head = new THREE.Vector3(points[i], GROUND_Y + points[i + 1] - 1, points[i + 2]);
      piers.add(head.clone().setY(-3), head, 2);
    }
  }
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const decks = builder.build(material);
  decks.castShadow = true;
  const group = new THREE.Group();
  group.add(decks, piers.build(0xc4bdb0));
  return group;
}

function buildAnzacBridge(elevatedRoads) {
  const west = project(151.181545, -33.86806);
  const east = project(151.18929, -33.87021);
  const start = new THREE.Vector3(west.x, 0, west.z);
  const along = new THREE.Vector3(east.x - west.x, 0, east.z - west.z);
  const middle = start.clone().addScaledVector(along, 0.5);
  along.normalize();
  const across = new THREE.Vector3(-along.z, 0, along.x);
  const at = (distance, offset, y) => middle.clone().addScaledVector(along, distance).addScaledVector(across, offset).setY(y);
  const down = new THREE.Vector3(0, -1, 0);
  const deckY = (distance, offset) => {
    const [hit] = new THREE.Raycaster(at(distance, offset, 90), down).intersectObject(elevatedRoads, true);
    return hit ? hit.point.y : GROUND_Y + 30;
  };

  const concrete = new Beams();
  const cables = new Beams();
  for (const pylon of [-172, 172]) {
    for (const side of [-1, 1]) {
      concrete.add(at(pylon, side * 13, -4), at(pylon, side * 20, 32), 6);
      concrete.add(at(pylon, side * 20, 32), at(pylon, side * 2.5, 88), 5);
      for (let i = 1; i <= 16; i++) {
        for (const direction of [-1, 1]) {
          const distance = pylon + direction * i * 10.2;
          const anchor = at(distance, side * 14, deckY(distance, side * 7));
          cables.add(at(pylon, side * 1.5, 86 + i * 1.9), anchor, 0.35);
        }
      }
    }
    concrete.add(at(pylon, -20, 30), at(pylon, 20, 30), 4);
    concrete.add(at(pylon, 0, 86), at(pylon, 0, 122), 6.5);
  }
  const group = new THREE.Group();
  group.add(concrete.build(0xd2c8b6), cables.build(0xf1efe8));
  return group;
}

export function buildLandmarks(scene, city, terrain) {
  const elevatedRoads = buildElevatedRoads(city.elevated, terrain);
  elevatedRoads.updateMatrixWorld(true);
  const landmarks = new THREE.Group();
  landmarks.add(buildBridge(terrain), buildOperaHouse(city), buildSydneyTower(terrain), elevatedRoads, buildAnzacBridge(elevatedRoads));
  scene.add(landmarks);
  landmarks.updateMatrixWorld(true);
  return landmarks;
}
