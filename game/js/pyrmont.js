import * as THREE from "three";
import { MeshBuilder } from "./city.js";
import { seededRandom } from "./geo.js";
import { Beams } from "./landmarks.js";

// Everything is laid out in the bridge's own frame: x runs east from the Pyrmont end, z runs south across the deck.
const DECK_Y = 12.5;
const DECK_DEPTH = 0.7;
const HALF_WIDTH = 7.5;
const LAMP_Z = 6.8;
const PIVOT = 134.5;
const SWING_RADIUS = 35;
const SWING_GAP = 0.25;
const SPAN = 24.9;
const RAMP_END = 38;
const TRUSS_DEPTH = 3;
const WEST_TRUSS = PIVOT - 35 - SPAN;
const EAST_TRUSS = PIVOT + 35;
const EAST_TRUSSES = 6;
const LAND_PIER = EAST_TRUSS + SPAN * (EAST_TRUSSES + 1);
const STAIRS = LAND_PIER + SPAN;
const STEP_RISE = 0.35;
const STEP_RUN = 0.6;
const SEABED = -4;
// Clear of the turning span and of boats in the western channel.
const FLAGPOLE = { x: 122.5, z: -34, height: 55 };
const FLAG_LENGTH = 13;

// Seconds into each cycle.
const CYCLE = 160;
const FIRST_CLOCK = 20;
const WARNING = 40;
const OPENING = 46;
const BOATS_LEAVE = 56;
const BOATS_ARRIVE = 124;
const CLOSING = 106;
const TURN_TIME = 26;
const GATE_TIME = 4;
const OPEN_ANGLE = THREE.MathUtils.degToRad(83);

// Boats go south through the western channel, turn in Cockle Bay and come back through the eastern one.
const BOAT_LOOP = [
  [150, -160], [115, -150], [105, -100], [114, -45], [114, 0], [114, 45], [130, 95],
  [165, 130], [195, 110], [188, 75], [162, 45], [155, 0], [157, -45], [172, -110],
];
const SOUTH_WAIT = 7;

const CREAM = 0xe9e0c8;
const TIMBER = 0x75624d;
const SANDSTONE = 0xcfae7c;
const IRON = 0x2f4a40;
const ASPHALT = 0x8d827c;
const DARK_STEEL = 0x30272a;
const RAIL_CREAM = 0xe8d3a2;
const RAIL_GREEN = 0x1c5c46;
const RAIL_HEIGHT = 1.4;
const RAIL_PANEL = 2.4;
const LATTICE_CELL = 0.5;

const lambert = (color) => new THREE.MeshLambertMaterial({ color });
const point = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (value) => THREE.MathUtils.clamp(value, 0, 1);

function solid(geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const box = (width, height, depth, material, x, y, z) => solid(new THREE.BoxGeometry(width, height, depth), material, x, y, z);

// A flat slab seen from above, whose ends may curve with z.
function slab(startAt, endAt, zFrom, zTo, top, depth, material) {
  const edge = Array.from({ length: 13 }, (_, i) => zFrom + ((zTo - zFrom) * i) / 12);
  const outline = [...edge.map((z) => [startAt(z), z]), ...edge.toReversed().map((z) => [endAt(z), z])];
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)));
  return solid(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).rotateX(Math.PI / 2), material, 0, top, 0);
}

// A block with the given side-on outline, as wide as the deck.
function block(outline, width, material) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  return solid(new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false }), material, 0, 0, -width / 2);
}

function addDeck(group, startAt, endAt) {
  group.add(slab(startAt, endAt, -HALF_WIDTH, HALF_WIDTH, DECK_Y, DECK_DEPTH, [lambert(ASPHALT), lambert(0xb3a892)]));
}

// One repeat of crossed bars, which leave square holes standing on their corners.
function latticeTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  context.strokeStyle = "#ffffff";
  context.lineWidth = 11;
  for (const offset of [-64, 0, 64]) {
    context.moveTo(offset - 8, -8);
    context.lineTo(offset + 72, 72);
    context.moveTo(offset - 8, 72);
    context.lineTo(offset + 72, -8);
  }
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// Cream lattice panels between green posts, under a wide green top rail.
class Railings {
  cream = new Beams();
  green = new Beams();
  lattice = new MeshBuilder();

  add(from, to, heightAt = () => DECK_Y) {
    const panels = Math.max(1, Math.round((to - from) / RAIL_PANEL));
    for (const z of [-HALF_WIDTH + 0.15, HALF_WIDTH - 0.15]) {
      const at = (i, y) => {
        const x = from + ((to - from) * i) / panels;
        return point(x, heightAt(x) + y, z);
      };
      for (let i = 0; i <= panels; i++) {
        const isEnd = i % panels === 0;
        (isEnd ? this.cream : this.green).add(at(i, 0), at(i, RAIL_HEIGHT), isEnd ? 0.4 : 0.17);
      }
      for (const y of [0.24, RAIL_HEIGHT - 0.16]) this.cream.add(at(0, y), at(panels, y), 0.13, 0.14);
      this.green.add(at(0, RAIL_HEIGHT), at(panels, RAIL_HEIGHT), 0.42, 0.16);
      this.addLattice([at(0, 0.24), at(panels, 0.24), at(panels, RAIL_HEIGHT - 0.1), at(0, RAIL_HEIGHT - 0.1)]);
    }
  }

  addLattice(corners) {
    const white = new THREE.Color(0xffffff);
    const [{ x: start, y: startY }, { x: end, y: endY }] = corners;
    const slope = (endY - startY) / (end - start);
    this.lattice.quad(...corners.map(({ x, y, z }) => {
      const up = y - startY - (x - start) * slope;
      return this.lattice.vertex(x, y, z, [0, 0, Math.sign(z)], (x - start) / LATTICE_CELL, up / LATTICE_CELL, white);
    }));
  }

  build() {
    const lattice = this.lattice.build(
      new THREE.MeshLambertMaterial({ color: RAIL_CREAM, map: latticeTexture(), alphaTest: 0.35, side: THREE.DoubleSide }),
    );
    lattice.castShadow = true;
    return [this.cream.build(RAIL_CREAM), this.green.build(RAIL_GREEN), lattice];
  }
}

function addLamps(group, distances) {
  const posts = new Beams();
  const globes = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.38, 12, 8),
    new THREE.MeshLambertMaterial({ color: 0xfff6dc, emissive: 0x6b6248 }),
    distances.length * 2,
  );
  const spots = distances.flatMap((x) => [-LAMP_Z, LAMP_Z].map((z) => [x, z]));
  for (const [i, [x, z]] of spots.entries()) {
    posts.add(point(x, DECK_Y, z), point(x, DECK_Y + 1, z), 0.35);
    posts.add(point(x, DECK_Y + 1, z), point(x, DECK_Y + 4.6, z), 0.16);
    globes.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, DECK_Y + 4.9, z));
  }
  group.add(posts.build(IRON), globes);
}

// Timber deck trusses by Percy Allan: sloping struts in pairs towards mid-span, hung on iron rods.
function addTimberTruss(beams, from) {
  const panels = 6;
  const top = DECK_Y - DECK_DEPTH - 0.25;
  const bottom = top - TRUSS_DEPTH;
  const start = from + 0.9;
  const at = (i, y, z) => point(start + ((SPAN - 1.8) * i) / panels, y, z);
  for (const z of [-6.3, -2.1, 2.1, 6.3]) {
    beams.add(at(0, top, z), at(panels, top, z), 0.45, 0.5);
    beams.add(at(0, bottom, z), at(panels, bottom, z), 0.45, 0.5);
    for (let i = 0; i <= panels; i++) beams.add(at(i, bottom, z), at(i, top, z), i % panels ? 0.18 : 0.45);
    for (let i = 0; i < panels; i++) {
      const isWestHalf = i < panels / 2;
      beams.add(at(i, isWestHalf ? bottom : top, z), at(i + 1, isWestHalf ? top : bottom, z), 0.34);
    }
  }
  for (let i = 0; i <= panels; i++) {
    for (const y of [top, bottom]) beams.add(at(i, y, -6.9), at(i, y, 6.9), 0.3);
  }
}

function addGirders(beams, from, to) {
  const y = DECK_Y - DECK_DEPTH - 0.6;
  for (const z of [-6, -2, 2, 6]) beams.add(point(from, y, z), point(to, y, z), 0.5, 1.2);
}

function addTrestle(beams, x) {
  const head = DECK_Y - DECK_DEPTH - TRUSS_DEPTH - 0.5;
  for (const row of [-0.9, 0.9]) {
    for (const z of [-6.3, -3.2, 0, 3.2, 6.3]) {
      const lean = Math.abs(z) > 6 ? Math.sign(z) * 1.3 : 0;
      beams.add(point(x + row, SEABED, z + lean), point(x + row, head - 0.5, z), 0.55);
    }
    for (const y of [1.4, 4.6]) beams.add(point(x + row * 1.4, y, -7.1), point(x + row * 1.4, y, 7.1), 0.25, 0.4);
    for (const side of [-1, 1]) beams.add(point(x + row * 1.4, 1.4, side * 6.9), point(x + row * 1.4, head - 0.6, -side * 6), 0.22, 0.35);
  }
  beams.add(point(x, head - 0.25, -7.2), point(x, head - 0.25, 7.2), 2.5, 0.5);
}

function buildFixedSpans(groundAt) {
  const group = new THREE.Group();
  const stone = lambert(SANDSTONE);
  const paleStone = lambert(0xdfc79d);
  const cream = new Beams();
  const timber = new Beams();
  const railings = new Railings();

  const westLevel = groundAt(0, 0) + 0.5;
  const rampHeight = (x) => westLevel + (DECK_Y - westLevel) * Math.min(1, x / RAMP_END);
  group.add(
    block([[0, SEABED], [RAMP_END, SEABED], [RAMP_END, DECK_Y - 0.05], [0, westLevel - 0.05]], HALF_WIDTH * 2, stone),
    block([[0, westLevel - 0.06], [RAMP_END, DECK_Y - 0.06], [RAMP_END, DECK_Y], [0, westLevel]], HALF_WIDTH * 2 - 0.1, lambert(ASPHALT)),
  );
  railings.add(0, RAMP_END, rampHeight);

  const arc = (side) => (z) => PIVOT + side * Math.sqrt((SWING_RADIUS + SWING_GAP) ** 2 - z * z);
  addDeck(group, () => RAMP_END, arc(-1));
  addDeck(group, arc(1), () => STAIRS);
  const yellow = lambert(0xf2b21b);
  for (const side of [-1, 1]) {
    const [from, to] = [arc(side), (z) => arc(side)(z) + side * 0.4];
    group.add(slab(from, to, -HALF_WIDTH + 0.4, HALF_WIDTH - 0.4, DECK_Y + 0.04, 0.04, yellow));
  }
  const railEnd = Math.ceil(SWING_RADIUS + SWING_GAP);
  railings.add(RAMP_END, PIVOT - railEnd);
  railings.add(PIVOT + railEnd, STAIRS);

  addGirders(cream, RAMP_END, WEST_TRUSS);
  addTimberTruss(cream, WEST_TRUSS);
  for (let i = 0; i < EAST_TRUSSES; i++) addTimberTruss(cream, EAST_TRUSS + i * SPAN);
  addGirders(cream, LAND_PIER - SPAN, STAIRS);

  addTrestle(timber, WEST_TRUSS);
  for (let i = 1; i <= EAST_TRUSSES; i++) addTrestle(timber, EAST_TRUSS + i * SPAN);

  const landPierTop = DECK_Y - DECK_DEPTH - 1.2;
  group.add(box(1.4, landPierTop - SEABED, 7, stone, LAND_PIER, (landPierTop + SEABED) / 2, 0));

  // Rest piers carry the ends of the closed swing span.
  const seat = DECK_Y - DECK_DEPTH - TRUSS_DEPTH - 0.5;
  for (const side of [-1, 1]) {
    const x = PIVOT + side * (SWING_RADIUS + 0.4);
    group.add(
      box(4.4, seat - SEABED, 16, stone, x, (seat + SEABED) / 2, 0),
      box(5, 0.6, 16.6, paleStone, x, seat - 0.5, 0),
      box(5, 0.9, 16.6, paleStone, x, 0.9, 0),
    );
    for (const z of [-8, 8]) group.add(solid(new THREE.CylinderGeometry(2.2, 2.2, seat - SEABED, 16), stone, x, (seat + SEABED) / 2, z));
  }

  const foot = groundAt(STAIRS + 11, 0);
  const steps = Math.ceil((DECK_Y - foot) / STEP_RISE);
  const landing = STAIRS + 1.5;
  const flight = [[STAIRS - 0.5, foot - 3], [STAIRS - 0.5, DECK_Y], [landing, DECK_Y]];
  for (let i = 1; i <= steps; i++) {
    const x = landing + (i - 1) * STEP_RUN;
    flight.push([x, DECK_Y - i * STEP_RISE], [x + STEP_RUN, DECK_Y - i * STEP_RISE]);
  }
  flight.push([landing + steps * STEP_RUN, foot - 3]);
  group.add(block(flight, HALF_WIDTH * 2, paleStone));
  railings.add(landing, landing + steps * STEP_RUN, (x) => DECK_Y - ((x - landing) / STEP_RUN) * STEP_RISE);

  const lampSpots = [RAMP_END + 2, WEST_TRUSS - 12, WEST_TRUSS + 10];
  for (let i = 0; i <= EAST_TRUSSES + 1; i++) lampSpots.push(EAST_TRUSS + 12 + i * SPAN);
  addLamps(group, lampSpots);
  group.add(cream.build(CREAM), timber.build(TIMBER), ...railings.build());
  return group;
}

// The drum pier the span turns on, and the timber fenders that guard the span when it is open.
function buildPivotPier() {
  const group = new THREE.Group();
  const stone = lambert(SANDSTONE);
  const paleStone = lambert(0xdfc79d);
  const ring = (radius, bottom, top, material) => {
    group.add(solid(new THREE.CylinderGeometry(radius, radius, top - bottom, 32), material, PIVOT, (bottom + top) / 2, 0));
  };
  ring(7.2, SEABED, 1.3, paleStone);
  ring(6.5, 1.3, 4.9, stone);
  ring(7, 4.9, 5.5, paleStone);

  const fender = new Beams();
  for (const side of [-1, 1]) {
    for (const x of [PIVOT - 3.2, PIVOT + 3.2]) {
      for (let z = 8; z <= 38; z += 3) fender.add(point(x, SEABED, side * z), point(x, 3.4, side * z), 0.5);
      for (const y of [1.2, 2.8]) fender.add(point(x, y, side * 6), point(x, y, side * 39), 0.3, 0.45);
      fender.add(point(x, 2.8, side * 39), point(PIVOT, 2.8, side * 43), 0.3, 0.45);
    }
    for (let z = 8; z <= 38; z += 6) fender.add(point(PIVOT - 3.2, 2.9, side * z), point(PIVOT + 3.2, 2.9, side * z), 0.3);
    fender.add(point(PIVOT, SEABED, side * 43), point(PIVOT, 4, side * 43), 0.8);
  }
  group.add(fender.build(TIMBER));
  return group;
}

// Timber control cabin with a green roof, on posts in the middle of the deck.
function buildCabin() {
  const cabin = new THREE.Group();
  const boards = lambert(RAIL_CREAM);
  const green = lambert(RAIL_GREEN);
  const roof = new THREE.MeshLambertMaterial({ color: 0x7fa58a, flatShading: true });
  const floor = 2.7;
  const pyramid = (top, bottom, height) => new THREE.CylinderGeometry(top, bottom, height, 4).rotateY(Math.PI / 4);
  cabin.add(
    box(4.4, 0.25, 4.4, green, 0, floor, 0),
    box(3.8, 1.1, 3.8, boards, 0, floor + 0.65, 0),
    box(3.6, 1.2, 3.6, lambert(0x2c3a3c), 0, floor + 1.8, 0),
    box(4, 0.25, 4, green, 0, floor + 2.5, 0),
    solid(pyramid(2.3, 3.7, 0.5), roof, 0, floor + 2.85, 0),
    solid(pyramid(0.9, 2.3, 1), roof, 0, floor + 3.6, 0),
    box(1.5, 0.15, 1.5, green, 0, floor + 4.15, 0),
    box(0.9, floor, 0.9, boards, 0, floor / 2, 0),
  );
  const frame = new Beams();
  for (const x of [-1.9, 1.9]) {
    for (const z of [-1.9, 1.9]) {
      frame.add(point(x, 0, z), point(x, floor + 2.5, z), 0.2);
      frame.add(point(x, floor - 1, z), point(x * 0.45, floor - 0.1, z), 0.13);
      frame.add(point(x, floor - 1, z), point(x, floor - 0.1, z * 0.45), 0.13);
    }
  }
  for (const offset of [-0.95, 0, 0.95]) {
    for (const side of [-1.84, 1.84]) {
      frame.add(point(offset, floor + 1.2, side), point(offset, floor + 2.4, side), 0.12);
      frame.add(point(side, floor + 1.2, offset), point(side, floor + 2.4, offset), 0.12);
    }
  }
  cabin.add(frame.build(RAIL_GREEN));
  return cabin;
}

// Dark steel trusses under the deck, deepest over the pivot.
function addSwingTrusses(beams) {
  const inner = 2.8;
  const reach = 33.4;
  const panels = 9;
  const top = DECK_Y - DECK_DEPTH - 0.25;
  const xAt = (i) => inner + ((reach - inner) * i) / panels;
  const bottomAt = (i) => top - 1.2 - 3.6 * (1 - (i / panels) ** 2);
  const rows = [-6.3, -2.1, 2.1, 6.3];
  for (const z of rows) {
    beams.add(point(-reach, top, z), point(reach, top, z), 0.45, 0.5);
    beams.add(point(-inner, bottomAt(0), z), point(inner, bottomAt(0), z), 0.45, 0.5);
    for (const side of [-1, 1]) {
      beams.add(point(-side * inner, bottomAt(0), z), point(side * inner, top, z), 0.3);
      for (let i = 0; i <= panels; i++) {
        const low = point(side * xAt(i), bottomAt(i), z);
        beams.add(low, point(side * xAt(i), top, z), i ? 0.3 : 0.55);
        if (i === panels) continue;
        beams.add(low, point(side * xAt(i + 1), bottomAt(i + 1), z), 0.45, 0.5);
        beams.add(low, point(side * xAt(i + 1), top, z), 0.26);
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i <= panels; i++) {
      const x = side * xAt(i);
      for (const y of [top, bottomAt(i)]) beams.add(point(x, y, rows[0]), point(x, y, rows.at(-1)), 0.28);
      beams.add(point(x, bottomAt(i), rows[0]), point(x, top, rows[1]), 0.18);
      beams.add(point(x, bottomAt(i), rows[3]), point(x, top, rows[2]), 0.18);
    }
  }
}

function buildSwingSpan() {
  const group = new THREE.Group();
  const arc = (side) => (z) => side * Math.sqrt(SWING_RADIUS ** 2 - z * z);
  addDeck(group, arc(-1), arc(1));
  const steel = new Beams();
  addSwingTrusses(steel);
  const railings = new Railings();
  railings.add(-34, 34);
  const drum = lambert(DARK_STEEL);
  const cabin = buildCabin();
  cabin.position.y = DECK_Y;
  group.add(
    steel.build(DARK_STEEL),
    ...railings.build(),
    solid(new THREE.CylinderGeometry(5.6, 5.6, 0.9, 32), drum, 0, 6.25, 0),
    solid(new THREE.CylinderGeometry(6, 6, 0.3, 32), drum, 0, 5.65, 0),
    cabin,
  );
  addLamps(group, [-26, 26]);
  group.position.x = PIVOT;
  return group;
}

function star(context, x, y, radius, points) {
  context.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const angle = (i * Math.PI) / points;
    const reach = i % 2 ? radius * 0.45 : radius;
    context.lineTo(x + Math.sin(angle) * reach, y - Math.cos(angle) * reach);
  }
  context.fill();
}

function flagTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  context.fillStyle = "#012169";
  context.fillRect(0, 0, 512, 256);
  context.save();
  context.beginPath();
  context.rect(0, 0, 256, 128);
  context.clip();
  const cross = (lines, colour, width) => {
    context.strokeStyle = colour;
    context.lineWidth = width;
    context.beginPath();
    for (const [x0, y0, x1, y1] of lines) {
      context.moveTo(x0, y0);
      context.lineTo(x1, y1);
    }
    context.stroke();
  };
  const diagonal = [[0, 0, 256, 128], [0, 128, 256, 0]];
  const upright = [[128, 0, 128, 128], [0, 64, 256, 64]];
  cross(diagonal, "#ffffff", 26);
  cross(diagonal, "#e4002b", 9);
  cross(upright, "#ffffff", 42);
  cross(upright, "#e4002b", 25);
  context.restore();
  context.fillStyle = "#ffffff";
  star(context, 128, 192, 38, 7);
  for (const [x, y] of [[384, 213], [320, 113], [384, 43], [441, 95]]) star(context, x, y, 18, 7);
  star(context, 410, 139, 11, 5);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// The tall white pole standing in the water beside the channel, flying the Australian flag.
class Flagpole {
  constructor() {
    const { x, z, height } = FLAGPOLE;
    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);
    const cloth = new THREE.PlaneGeometry(FLAG_LENGTH, FLAG_LENGTH / 2, 16, 4).translate(FLAG_LENGTH / 2, 0, 0);
    this.flag = solid(cloth, new THREE.MeshLambertMaterial({ map: flagTexture(), side: THREE.DoubleSide }));
    this.flag.position.set(0, height - FLAG_LENGTH / 4 - 0.8, 0);
    this.flag.rotation.y = Math.PI / 2;
    const white = lambert(0xf4f4f1);
    this.group.add(
      solid(new THREE.CylinderGeometry(0.22, 0.65, height - SEABED, 16), white, 0, (height + SEABED) / 2, 0),
      solid(new THREE.SphereGeometry(0.4, 12, 8), white, 0, height, 0),
      this.flag,
    );
  }

  wave(clock) {
    const cloth = this.flag.geometry;
    const vertices = cloth.getAttribute("position");
    for (let i = 0; i < vertices.count; i++) {
      const out = vertices.getX(i);
      vertices.setZ(i, Math.sin(out * 0.75 - clock * 3.2) * 0.09 * out);
    }
    vertices.needsUpdate = true;
    cloth.computeVertexNormals();
  }
}

// Red and white booms that stop people walking onto the turning span.
function buildGates() {
  const stripes = [lambert(0xd03a2b), lambert(0xffffff)];
  return [-1, 1].flatMap((end) => [-1, 1].map((side) => {
    const gate = new THREE.Group();
    gate.position.set(PIVOT + end * (SWING_RADIUS + 3), DECK_Y + 1.1, side * (HALF_WIDTH - 0.4));
    for (let i = 0; i < 6; i++) gate.add(box(0.14, 0.2, 1.17, stripes[i % 2], 0, 0, -side * (0.6 + i * 1.17)));
    return { gate, side };
  }));
}

function buildSignals(material) {
  const group = new THREE.Group();
  for (const end of [-1, 1]) {
    for (const side of [-1, 1]) {
      const x = PIVOT + end * (SWING_RADIUS + 1.5);
      group.add(
        box(0.25, 3.2, 0.25, lambert(IRON), x, 9.9, side * 9.2),
        solid(new THREE.SphereGeometry(0.5, 12, 8), material, x, 11.7, side * 9.2),
      );
    }
  }
  return group;
}

function hullGeometry(length, beam, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(-length / 2, -beam * 0.36);
  shape.quadraticCurveTo(0, -beam * 0.62, length / 2, 0);
  shape.quadraticCurveTo(0, beam * 0.62, -length / 2, beam * 0.36);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).rotateX(Math.PI / 2);
  const vertices = geometry.getAttribute("position");
  for (let i = 0; i < vertices.count; i++) {
    if (vertices.getY(i) > -depth / 2) continue;
    vertices.setX(i, vertices.getX(i) * 0.86);
    vertices.setZ(i, vertices.getZ(i) * 0.5);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function buildBoat({ length, hull, masts }) {
  const boat = new THREE.Group();
  const white = lambert(0xf7f5ee);
  const canvas = new THREE.MeshLambertMaterial({ color: 0xfffaf0, side: THREE.DoubleSide });
  const beam = length * 0.27;
  const top = 1.5;
  boat.add(solid(hullGeometry(length, beam, 2.3), [lambert(0xc39a68), lambert(hull)], 0, top, 0));
  boat.add(box(length * 0.3, 0.8, beam * 0.5, white, -length * 0.08, top + 0.4, 0));
  const spars = new Beams();
  const sail = (corners) => {
    const geometry = new THREE.BufferGeometry().setFromPoints(corners);
    geometry.computeVertexNormals();
    boat.add(solid(geometry, canvas));
  };
  for (const [x, height, boom] of masts) {
    spars.add(point(x, 0, 0), point(x, height, 0), 0.22);
    spars.add(point(x, top + 1.7, 0), point(x - boom, top + 1.7, 0), 0.18);
    sail([point(x - 0.2, top + 2, 0), point(x - 0.2, height - 0.8, 0), point(x - boom, top + 2, 0.5)]);
  }
  const [mastX, mastHeight] = masts[0];
  const bow = length / 2 - 0.3;
  sail([point(bow, top + 0.4, 0), point(mastX + 0.3, mastHeight * 0.86, 0), point(mastX + 0.6, top + 1, 0.9)]);
  for (const [x, height] of masts) spars.add(point(-length / 2 + 0.3, top, 0), point(x, height, 0), 0.05);
  spars.add(point(bow, top, 0), point(mastX, mastHeight, 0), 0.05);
  boat.add(spars.build(0x8d6a45));
  return boat;
}

const BOATS = [
  { length: 17, hull: 0x1d3557, masts: [[1.2, 22, 7]] },
  { length: 22, hull: 0xf2efe6, masts: [[3.6, 21, 6], [-3.6, 24, 6.5]] },
];

// Covers 0 to 1 at a steady speed, easing at both ends.
function cruise(t, ramp = 0.15) {
  const cover = (share) => (share * share) / (2 * ramp * (1 - ramp));
  if (t < ramp) return cover(t);
  if (t > 1 - ramp) return 1 - cover(1 - t);
  return (t - ramp / 2) / (1 - ramp);
}

export class PyrmontBridge {
  clock = FIRST_CLOCK;

  constructor(scene, landmarks, { pyrmontBridge: [westX, westZ, eastX, eastZ] }, terrain) {
    const bridge = new THREE.Group();
    bridge.position.set(westX, 0, westZ);
    bridge.rotation.y = -Math.atan2(eastZ - westZ, eastX - westX);
    bridge.updateMatrixWorld(true);
    const groundAt = (x, z) => {
      const spot = bridge.localToWorld(point(x, 0, z));
      return terrain.heightAt(spot.x, spot.z);
    };
    this.signal = new THREE.MeshBasicMaterial();
    this.swing = buildSwingSpan();
    this.gates = buildGates();
    this.flagpole = new Flagpole();
    bridge.add(
      buildFixedSpans(groundAt),
      buildPivotPier(),
      this.swing,
      this.flagpole.group,
      buildSignals(this.signal),
      ...this.gates.map(({ gate }) => gate),
    );
    landmarks.add(bridge);
    bridge.updateMatrixWorld(true);

    this.course = new THREE.CatmullRomCurve3(BOAT_LOOP.map(([x, z]) => point(x, 0, z)), true);
    const lengths = this.course.getLengths(BOAT_LOOP.length * 20);
    this.southShare = lengths[SOUTH_WAIT * 20] / lengths.at(-1);
    const random = seededRandom(11);
    this.boats = BOATS.map((design) => ({ model: buildBoat(design), sway: random() * 6 }));
    const fleet = new THREE.Group();
    fleet.position.copy(bridge.position);
    fleet.rotation.copy(bridge.rotation);
    fleet.add(...this.boats.map(({ model }) => model));
    scene.add(fleet);
    this.update(0);
  }

  update(dt) {
    this.clock += dt;
    const time = this.clock % CYCLE;
    const swung = clamp01((time - OPENING) / TURN_TIME) - clamp01((time - CLOSING) / TURN_TIME);
    this.swing.rotation.y = THREE.MathUtils.smootherstep(swung, 0, 1) * OPEN_ANGLE;

    const reopened = CLOSING + TURN_TIME;
    const lowered = clamp01((time - WARNING) / GATE_TIME) - clamp01((time - reopened) / GATE_TIME);
    for (const { gate, side } of this.gates) gate.rotation.x = side * (1 - lowered) * 1.45;
    this.signal.color.set(swung === 1 ? 0x2fe06a : 0xff3a26);
    this.flagpole.wave(this.clock);
    this.moveBoats(time);
  }

  // Each opening lets one boat in and the other out.
  moveBoats(time) {
    const trip = cruise(clamp01((time - BOATS_LEAVE) / (BOATS_ARRIVE - BOATS_LEAVE)));
    const cycle = Math.floor(this.clock / CYCLE);
    for (const [i, { model, sway }] of this.boats.entries()) {
      const isInbound = (cycle + i) % 2 === 0;
      const share = isInbound ? trip * this.southShare : this.southShare + trip * (1 - this.southShare);
      const heading = this.course.getTangentAt(share);
      model.position.copy(this.course.getPointAt(share)).setY(Math.sin(this.clock * 1.1 + sway) * 0.12);
      model.rotation.set(Math.sin(this.clock * 0.8 + sway) * 0.035, -Math.atan2(heading.z, heading.x), 0);
    }
  }
}
