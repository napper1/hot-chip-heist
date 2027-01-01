import * as THREE from "three";
import { MeshBuilder } from "./city.js";
import { GROUND_Y, project } from "./geo.js";
import { buildSail, sailMaterials } from "./opera-sails.js";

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
  const materials = sailMaterials();
  const granite = new THREE.MeshLambertMaterial({ color: 0xc39f85, map: pavingTexture() });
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
    [-58, 30, 17, 40, 8, true],
  ];
  const addHall = (x, z, turn, scale, hallSails) => {
    const hall = new THREE.Group();
    for (const [offset, height, halfWidth, length, lean, facesSouth] of hallSails) {
      const sail = buildSail(materials, height, halfWidth, length, lean);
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
  // The lining casts each sail's shadow, which keeps the tiles free of shadow ripples.
  group.traverse((node) => {
    if (node.isMesh) node.castShadow = node.material !== materials.tiles;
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
  landmarks.add(buildOperaHouse(city), buildSydneyTower(terrain), elevatedRoads, buildAnzacBridge(elevatedRoads));
  scene.add(landmarks);
  landmarks.updateMatrixWorld(true);
  return landmarks;
}
