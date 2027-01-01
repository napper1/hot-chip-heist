import * as THREE from "three";
import { layerMaterial, MeshBuilder } from "./city.js";
import { project, seededRandom } from "./geo.js";
import { Beams } from "./landmarks.js";
import { Flagpole } from "./pyrmont.js";

// Everything is laid out in the bridge's own frame: x runs north from the southern pylons, z runs east across the deck.
const SOUTH_END = project(151.20926, -33.85454);
const NORTH_END = project(151.21209, -33.85003);
const SPAN = Math.hypot(NORTH_END.x - SOUTH_END.x, NORTH_END.z - SOUTH_END.z);
const DECK_Y = 55;
const SLAB_DEPTH = 1.2;
const HALF_WIDTH = 24.4;
const TRUSS_Z = 15;
const PANELS = 28;
const PIN_SOUTH = 22;
const PIN_NORTH = SPAN - 22;

// The deck from west to east: cycleway, two railway tracks, six lanes, two more lanes, footpath.
const CYCLEWAY = [-24.1, -21.2];
const RAILWAY = [-20.8, -9.2];
const TRACKS = [{ z: -18.3, direction: 1 }, { z: -11.6, direction: -1 }];
const ROADWAY = [-8.9, 8.9];
const EAST_ROADWAY = [9.3, 20.8];
const FOOTPATH = [21.2, 24.1];
const LANE_WIDTH = 2.9;
// Traffic keeps left, so the western lanes head north.
const LANES = [
  ...[-2.5, -1.5, -0.5].map((lane) => ({ z: lane * LANE_WIDTH, direction: 1 })),
  ...[0.5, 1.5, 2.5].map((lane) => ({ z: lane * LANE_WIDTH, direction: -1 })),
  { z: 11.6, direction: -1 },
  { z: 18.3, direction: -1 },
];

const STEP = 10;
const TRUSS_PIERS = [[-272, -220, -168, -116, -64, -13], [577, 629, 683, 735, 784]];
const TRUSS_DEPTH = 7;
const PIER_SPACING = 26;
// Below this much clearance the deck sits on a solid wall.
const WALL_CLEARANCE = 7;
// Where joggers in The Rocks run under the southern approach.
const UNDERPASS_X = -538;
const TUNNEL_LENGTH = 24;

// On the eastern truss at the crown of the arch, streaming along the bridge.
const FLAGPOLE = { x: SPAN / 2, z: TRUSS_Z, foot: 134, height: 157, flagLength: 13, turn: 0 };

const STEEL = 0x6f7a80;
const DARK_STEEL = 0x59646a;
const GRANITE = 0xcdb995;
const PALE_GRANITE = 0xdccba8;
const ASPHALT = 0x5f6163;
const BALLAST = 0x7d746a;
const SLEEPER = 0x5b4f45;
const RAIL = 0xb9b4ab;
const PATH = 0xa9a49a;
const CYCLE_GREEN = 0x5d8f6a;
const PAINT = 0xf2f0e6;

const CAR_COLOURS = [0xf4f4f2, 0xf4f4f2, 0xc9ccd0, 0x8b9096, 0x2a2d32, 0x2a2d32, 0xb3261e, 0x1f4e8c, 0x3c5a48];
const TRUCK_COLOURS = [0xf4f4f2, 0xe8b13a, 0x2f6db0, 0xc8cdd2];
const SHIRTS = [0xff5a36, 0x1fb5c9, 0xf4e04d, 0xe83e8c, 0xffffff, 0x3a6ff0, 0x2b2f38, 0x7bd148];
const CAR_SPACING = 46;
const CARRIAGE_LENGTH = 20.2;
const CARRIAGES = 8;
const TRAINS_PER_TRACK = 2;
const TRAIN_SPEED = 19;
const WALKERS = 110;
const CYCLISTS = 26;
// Larger than life, like the joggers, so they can be seen from the air.
const PERSON_SCALE = 1.6;

const lambert = (color) => new THREE.MeshLambertMaterial({ color });
const point = (x, y, z) => new THREE.Vector3(x, y, z);
const wrap = (value, length) => ((value % length) + length) % length;
const ignoreRays = () => {};

// Scenery the gull flies through or that has a simpler hidden shape to bump into.
function decorative(mesh) {
  mesh.raycast = ignoreRays;
  return mesh;
}

function hidden(mesh) {
  mesh.visible = false;
  return mesh;
}

// The line the deck follows, sampled every few metres.
class Course {
  constructor(spots, groundAt) {
    const curve = new THREE.CatmullRomCurve3(spots, false, "centripetal");
    curve.arcLengthDivisions = 2000;
    const pieces = Math.ceil(curve.getLength() / STEP);
    this.length = curve.getLength();
    this.step = this.length / pieces;
    this.points = curve.getSpacedPoints(pieces);
    this.sides = this.points.map((_, i) => {
      const along = curve.getTangentAt(i / pieces);
      return point(-along.z, 0, along.x).normalize();
    });
    this.groundAt = groundAt;
    this.grade();
  }

  // Level over the harbour, then easing down to the hill at each end.
  grade() {
    const highestGround = (i) => Math.max(...[-1, -0.5, 0, 0.5, 1].map((share) => {
      const { x, z } = this.points[i].clone().addScaledVector(this.sides[i], share * HALF_WIDTH);
      return this.groundAt(x, z);
    })) + 1;
    const last = this.points.length - 1;
    const south = this.points.findIndex(({ x }) => x > -20);
    const north = this.points.findIndex(({ x }) => x > SPAN + 20);
    const heights = this.points.map((_, i) => {
      const share = i < south ? i / south : i > north ? (last - i) / (last - north) : 1;
      const landing = highestGround(i < south ? 0 : last);
      return Math.max(landing + (DECK_Y - landing) * share, highestGround(i));
    });
    this.points.forEach((spot, i) => {
      const nearby = heights.slice(Math.max(0, i - 2), i + 3);
      const smooth = nearby.reduce((total, height) => total + height, 0) / nearby.length;
      spot.y = i >= south && i <= north ? DECK_Y : Math.max(smooth, highestGround(i) - 0.4);
    });
  }

  // How far along the deck a given x is; the curves never double back.
  distanceTo(x) {
    const next = this.points.findIndex((spot) => spot.x >= x);
    const { x: from } = this.points[next - 1];
    return (next - 1 + (x - from) / (this.points[next].x - from)) * this.step;
  }

  at(distance, side = 0, lift = 0) {
    const place = THREE.MathUtils.clamp(distance / this.step, 0, this.points.length - 1.001);
    const i = Math.floor(place);
    const spot = this.points[i].clone().lerp(this.points[i + 1], place - i);
    spot.addScaledVector(this.sides[i], side * (1 - place + i)).addScaledVector(this.sides[i + 1], side * (place - i));
    spot.y += lift;
    return spot;
  }

  // Turns something built facing +x to follow the deck.
  turnAt(distance) {
    const along = this.at(distance + 2).sub(this.at(distance - 2));
    return new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0, -Math.atan2(along.z, along.x), Math.atan2(along.y, Math.hypot(along.x, along.z)), "YXZ"),
    );
  }

  // Distances from one place to another, stopping at every sample between.
  stops(from, to) {
    const stops = [from];
    for (let i = Math.floor(from / this.step) + 1; i * this.step < to - 0.01; i++) stops.push(i * this.step);
    return [...stops, to];
  }
}

// Long strips that follow the deck.
class Ribbons extends MeshBuilder {
  constructor(course) {
    super();
    this.course = course;
  }

  strip(edges, normalAt, colour, from, to) {
    const shade = new THREE.Color(colour);
    const stops = this.course.stops(from, to);
    const sections = stops.map((distance) => edges.map((edge) => {
      const { x, y, z } = this.course.at(distance, ...edge(distance));
      return this.vertex(x, y, z, normalAt(distance), 0, 0, shade);
    }));
    for (let i = 1; i < sections.length; i++) this.quad(sections[i - 1][0], sections[i - 1][1], sections[i][1], sections[i][0]);
  }

  flat([west, east], lift, colour, from = 0, to = this.course.length) {
    this.strip([() => [west, lift], () => [east, lift]], () => [0, 1, 0], colour, from, to);
  }

  underside([west, east], lift, colour, from = 0, to = this.course.length) {
    this.strip([() => [east, lift], () => [west, lift]], () => [0, -1, 0], colour, from, to);
  }

  // An upright face looking east or west.
  upright(side, facing, low, high, colour, from = 0, to = this.course.length) {
    const lowAt = typeof low === "function" ? low : () => low;
    const edges = [(distance) => [side, lowAt(distance)], () => [side, high]];
    const normalAt = (distance) => this.course.at(distance, facing).sub(this.course.at(distance)).toArray();
    this.strip(facing > 0 ? edges.toReversed() : edges, normalAt, colour, from, to);
  }

  // A long bar with a top and two sides.
  bar(side, width, low, high, colour, from, to) {
    this.flat([side - width / 2, side + width / 2], high, colour, from, to);
    this.upright(side - width / 2, -1, low, high, colour, from, to);
    this.upright(side + width / 2, 1, low, high, colour, from, to);
  }
}

// Adds an upright block that turns with the deck.
function addBlock(beams, course, distance, side, [length, height, width], bottom) {
  const centre = course.at(distance, side).setY(bottom + height / 2);
  const heading = course.at(distance + 2).sub(course.at(distance - 2));
  const turn = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -Math.atan2(heading.z, heading.x));
  beams.matrices.push(new THREE.Matrix4().compose(centre, turn, point(length, height, width)));
}

function buildDeck(course) {
  const surface = new Ribbons(course);
  const markings = new Ribbons(course);
  const { length } = course;

  surface.flat([-HALF_WIDTH, HALF_WIDTH], 0, 0x8d8f90);
  surface.underside([-HALF_WIDTH, HALF_WIDTH], -SLAB_DEPTH, DARK_STEEL);
  for (const side of [-1, 1]) surface.upright(side * HALF_WIDTH, side, -2, 1.1, STEEL);
  for (const side of [-1, 1]) surface.upright(side * (HALF_WIDTH - 0.3), -side, 0, 1.1, STEEL);
  for (const side of [-1, 1]) surface.flat([side * HALF_WIDTH - 0.15 - side * 0.15, side * HALF_WIDTH + 0.15 - side * 0.15], 1.1, STEEL);
  // Kerbs and barriers between the traffic, the trains and the paths.
  for (const side of [-21, -9.05, 9.1, 21]) surface.bar(side, 0.3, 0, 0.9, 0xb7b2a8);

  markings.flat(CYCLEWAY, 0.02, CYCLE_GREEN);
  markings.flat(FOOTPATH, 0.02, PATH);
  markings.flat(RAILWAY, 0.02, BALLAST);
  for (const road of [ROADWAY, EAST_ROADWAY]) markings.flat(road, 0.02, ASPHALT);

  const paint = new Ribbons(course);
  for (const { z } of TRACKS) {
    for (let distance = 1; distance < length - 1; distance += 1.6) {
      paint.flat([z - 1.3, z + 1.3], 0.06, SLEEPER, distance, distance + 0.5);
    }
    for (const side of [-0.72, 0.72]) surface.bar(z + side, 0.14, 0, 0.3, RAIL);
  }
  const line = (z) => paint.flat([z - 0.08, z + 0.08], 0.05, PAINT);
  const dashes = (z) => {
    for (let distance = 4; distance < length - 8; distance += 12) paint.flat([z - 0.08, z + 0.08], 0.05, PAINT, distance, distance + 3.5);
  };
  for (const z of [-3, -2, -1, 1, 2, 3].map((lane) => lane * LANE_WIDTH)) (Math.abs(z) > 8 ? line : dashes)(z);
  for (const z of [-0.14, 0.14]) paint.flat([z - 0.07, z + 0.07], 0.05, 0xf0c03c);
  for (const z of [10, 13.3, 16.7, 20]) line(z);

  const surfaces = surface.build(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  surfaces.castShadow = true;

  const slab = new Ribbons(course);
  slab.flat([-HALF_WIDTH, HALF_WIDTH], 0.05, 0);
  slab.underside([-HALF_WIDTH, HALF_WIDTH], -SLAB_DEPTH, 0);
  for (const side of [-1, 1]) slab.upright(side * HALF_WIDTH, side, -2, 1.1, 0);

  const group = new THREE.Group();
  group.add(
    decorative(surfaces),
    decorative(markings.build(layerMaterial(-2))),
    decorative(paint.build(layerMaterial(-4))),
    hidden(slab.build(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))),
  );
  return group;
}

// Tall safety fences beside both paths, and the wires over the railway.
function buildFences(course) {
  const mesh = new Ribbons(course);
  const steel = new Beams();
  const wires = new Ribbons(course);
  const posts = Math.floor(course.length / 5);
  for (const [side, height] of [[-24.25, 2.9], [-21, 2.2], [21, 2.2], [24.25, 2.9]]) {
    mesh.upright(side, 1, 0.9, height, 0xffffff);
    for (const y of [1.7, height]) wires.bar(side, 0.09, y - 0.09, y, DARK_STEEL);
    for (let i = 0; i <= posts; i++) {
      const distance = (i * course.length) / posts;
      steel.add(course.at(distance, side), course.at(distance, side, height), 0.13);
    }
  }
  for (const { z } of TRACKS) wires.bar(z, 0.06, 5.6, 5.66, 0x3c4043);
  for (let distance = TUNNEL_LENGTH + 15; distance < course.length - TUNNEL_LENGTH; distance += 37) {
    // The pylons are in the way here, and carry the wires themselves.
    if ([0, SPAN].some((x) => Math.abs(course.at(distance).x - x) < 15)) continue;
    for (const side of [-20.7, -9.3]) steel.add(course.at(distance, side), course.at(distance, side, 6.8), 0.28);
    steel.add(course.at(distance, -20.7, 6.6), course.at(distance, -9.3, 6.6), 0.25, 0.4);
    for (const { z } of TRACKS) steel.add(course.at(distance, z, 6.6), course.at(distance, z, 5.6), 0.12);
  }
  const fence = mesh.build(new THREE.MeshLambertMaterial({
    color: 0x9aa4a8, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide,
  }));
  const group = new THREE.Group();
  group.add(fence, wires.build(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), steel.build(DARK_STEEL));
  group.children.forEach(decorative);
  return group;
}

// How high the two chords are, from 0 at the southern pin to 1 at the northern one.
const fromCrown = (t) => Math.abs(2 * t - 1);
const lowerChord = (t) => 10 + 106 * (1 - fromCrown(t) ** 2);
// The top chord flattens out as it nears the pylons.
const upperChord = (t) => 134 - 74 * fromCrown(t) ** 2 + 128 * Math.max(0, fromCrown(t) - 0.75) ** 2;

// Steelwork you can see, with plain hidden boxes around the lacing for the gull to hit.
class Steelwork {
  plates = new Beams();
  light = new Beams();
  lacing = new Beams();
  hulls = new Beams();

  // Two flat legs joined by zigzag bars, like the real riveted members.
  laced(from, to, width) {
    const along = to.clone().sub(from);
    const length = along.length();
    along.normalize();
    const offset = point(-along.y, along.x, 0).multiplyScalar(width / 2);
    for (const sign of [-1, 1]) {
      const edge = offset.clone().multiplyScalar(sign);
      this.light.matrices.push(this.leg(from.clone().add(edge), to.clone().add(edge)));
    }
    const pieces = Math.max(2, Math.round(length / 2.4));
    const rung = (i) => from.clone().lerp(to, i / pieces).addScaledVector(offset, i % 2 ? 0.9 : -0.9);
    for (let i = 0; i < pieces; i++) this.lacing.add(rung(i), rung(i + 1), 0.9, 0.16);
    this.hulls.add(from, to, width);
  }

  // A leg that is thin in the plane of the truss and deep across it.
  leg(from, to) {
    const along = to.clone().sub(from);
    const turn = new THREE.Quaternion().setFromUnitVectors(point(1, 0, 0), along.clone().normalize());
    return new THREE.Matrix4().compose(from.clone().addScaledVector(along, 0.5), turn, point(along.length(), 0.32, 1.3));
  }

  build() {
    const lacing = this.lacing.build(DARK_STEEL);
    lacing.castShadow = false;
    return [this.plates.build(STEEL), decorative(this.light.build(STEEL)), decorative(lacing), hidden(this.hulls.build(STEEL))];
  }
}

function buildArch() {
  const steel = new Steelwork();
  const { plates, light } = steel;
  const at = (i, side, y) => point(PIN_SOUTH + ((PIN_NORTH - PIN_SOUTH) * i) / PANELS, y, side);
  const low = (i) => lowerChord(i / PANELS);
  const high = (i) => upperChord(i / PANELS);
  // Cross bracing leaves room for the traffic where the arch passes through the deck.
  const headroom = DECK_Y + 9.5;
  const isClear = (y) => y > headroom || y < DECK_Y - 5;

  for (const side of [-TRUSS_Z, TRUSS_Z]) {
    for (let i = 0; i <= PANELS; i++) {
      steel.laced(at(i, side, low(i)), at(i, side, high(i)), i % PANELS ? 1.3 : 2.4);
      if (low(i) > DECK_Y) plates.add(at(i, side, DECK_Y - 2), at(i, side, low(i)), 0.45, 0.8);
      for (const y of [low(i), high(i)]) light.add(at(i, side - 0.95, y), at(i, side + 0.95, y), 3.4, 3);
      if (i === PANELS) continue;
      plates.add(at(i, side, low(i)), at(i + 1, side, low(i + 1)), 1.6, 2);
      plates.add(at(i, side, high(i)), at(i + 1, side, high(i + 1)), 1.6, 1.7);
      const isSouthHalf = i < PANELS / 2;
      steel.laced(at(i, side, isSouthHalf ? high(i) : low(i)), at(i + 1, side, isSouthHalf ? low(i + 1) : high(i + 1)), 1.1);
    }
  }

  const cross = (from, to, thickness) => light.add(from, to, thickness);
  for (let i = 0; i <= PANELS; i++) {
    for (const [chord, thickness] of [[high, 1], [low, 1.1]]) {
      if (isClear(chord(i))) cross(at(i, -TRUSS_Z, chord(i)), at(i, TRUSS_Z, chord(i)), thickness);
      if (i === PANELS || !isClear(chord(i)) || !isClear(chord(i + 1)) || chord(i) < DECK_Y !== chord(i + 1) < DECK_Y) continue;
      for (const side of [-TRUSS_Z, TRUSS_Z]) cross(at(i, side, chord(i)), at(i + 1, -side, chord(i + 1)), 0.55);
    }
    // Sway frames between the two trusses.
    const foot = Math.max(low(i), headroom);
    cross(at(i, -TRUSS_Z, foot), at(i, TRUSS_Z, foot), 0.8);
    if (high(i) - foot > 6) {
      for (const side of [-TRUSS_Z, TRUSS_Z]) cross(at(i, side, foot), at(i, -side, high(i)), 0.5);
    }
    if (low(i) < DECK_Y - 12) {
      for (const side of [-TRUSS_Z, TRUSS_Z]) cross(at(i, side, low(i)), at(i, -side, DECK_Y - 4), 0.5);
    }
  }
  const group = new THREE.Group();
  group.add(...steel.build());
  return group;
}

// Girders under the deck, and the steel approach spans with their granite piers.
function buildUnderside(course) {
  const steel = new Beams();
  const hulls = new Beams();
  const stone = new Beams();
  const caps = new Beams();
  const gaps = [course.distanceTo(-13), course.distanceTo(577)];
  const clearanceAt = (distance) => Math.min(...[-18, 0, 18].map((side) => {
    const { x, y, z } = course.at(distance, side);
    return y - course.groundAt(x, z);
  }));

  for (let i = 0; i <= PANELS; i++) {
    const x = PIN_SOUTH + ((PIN_NORTH - PIN_SOUTH) * i) / PANELS;
    steel.add(point(x, DECK_Y - 2.6, -23.6), point(x, DECK_Y - 2.6, 23.6), 0.8, 2.8);
  }
  for (const z of [-20, -15, -10, -5, 0, 5, 10, 15, 20]) {
    steel.add(point(12, DECK_Y - 1.8, z), point(SPAN - 12, DECK_Y - 1.8, z), 0.5, 1.3);
  }

  const addTruss = (from, to) => {
    const panels = 6;
    const spot = (i, side, lift) => course.at(from + ((to - from) * i) / panels, side, lift);
    const top = -2;
    const bottom = top - TRUSS_DEPTH;
    for (const side of [-15, -5, 5, 15]) {
      for (let i = 0; i <= panels; i++) {
        steel.add(spot(i, side, bottom), spot(i, side, top), 0.5);
        if (i === panels) continue;
        for (const lift of [top, bottom]) steel.add(spot(i, side, lift), spot(i + 1, side, lift), 0.8, 0.9);
        const isFalling = i < panels / 2;
        steel.add(spot(i, side, isFalling ? top : bottom), spot(i + 1, side, isFalling ? bottom : top), 0.5);
      }
      if (Math.abs(side) === 15) hulls.add(spot(0, side, (top + bottom) / 2), spot(panels, side, (top + bottom) / 2), 1, TRUSS_DEPTH);
    }
    for (let i = 0; i <= panels; i++) {
      steel.add(spot(i, -23.6, -1.8), spot(i, 23.6, -1.8), 0.5, 1.2);
      steel.add(spot(i, -15, bottom), spot(i, 15, bottom), 0.5);
      if (i < panels) steel.add(spot(i, i % 2 ? -15 : 15, bottom), spot(i + 1, i % 2 ? 15 : -15, bottom), 0.35);
    }
  };
  const addPier = (distance, drop, width) => {
    for (const side of [-13, 13]) {
      const { x, y, z } = course.at(distance, side, -drop);
      const foot = course.groundAt(x, z) - 1;
      const height = y - foot;
      addBlock(stone, course, distance, side, [width, height, width * 1.7], foot);
      addBlock(caps, course, distance, side, [width + 1.4, 3.4, width * 1.7 + 1.4], foot);
      addBlock(caps, course, distance, side, [width + 0.9, 1, width * 1.7 + 0.9], y - 1);
    }
  };

  for (const piers of TRUSS_PIERS) {
    const distances = piers.map((x) => course.distanceTo(x));
    for (let i = 1; i < distances.length; i++) addTruss(distances[i - 1], distances[i]);
    for (const distance of distances) if (!gaps.includes(distance)) addPier(distance, 2 + TRUSS_DEPTH, 4);
  }

  const underpass = course.distanceTo(UNDERPASS_X);
  const walls = new Ribbons(course);
  const addViaduct = (from, to) => {
    const pieces = Math.round((to - from) / PIER_SPACING);
    const spot = (i) => from + ((to - from) * i) / pieces;
    for (let i = 0; i < pieces; i++) {
      if (spot(i) < underpass && underpass < spot(i + 1)) {
        for (const side of [-20, -12, -4, 4, 12, 20]) steel.add(course.at(spot(i), side, -1.6), course.at(spot(i + 1), side, -1.6), 0.6, 1);
        continue;
      }
      const isWall = Math.min(clearanceAt(spot(i)), clearanceAt(spot(i + 1))) < WALL_CLEARANCE;
      if (!isWall) {
        if (i) addPier(spot(i), 3.4, 2.6);
        for (const side of [-20, -13, -4.5, 4.5, 13, 20]) {
          for (const [a, b] of [[0, 0.5], [0.5, 1]]) steel.add(course.at(spot(i + a), side, -2.3), course.at(spot(i + b), side, -2.3), 0.7, 2.2);
        }
        addBlock(caps, course, spot(i), 0, [2, 1.6, 44], course.at(spot(i)).y - 3.6);
        continue;
      }
      for (const side of [-1, 1]) {
        const footAt = (distance) => {
          const { x, y, z } = course.at(distance, side * HALF_WIDTH);
          return Math.min(-2, course.groundAt(x, z) - y - 2);
        };
        walls.upright(side * (HALF_WIDTH - 0.1), side, footAt, -1.9, GRANITE, spot(i), spot(i + 1));
      }
      // Closes off the end of the wall where the piers take over.
      const centre = course.at(spot(i));
      const bottom = course.groundAt(centre.x, centre.z) - 6;
      for (const end of [spot(i) + 0.5, spot(i + 1) - 0.5]) {
        addBlock(stone, course, end, 0, [1, course.at(end).y - SLAB_DEPTH - 0.1 - bottom, HALF_WIDTH * 2 - 0.4], bottom);
      }
    }
  };
  addViaduct(0, course.distanceTo(TRUSS_PIERS[0][0]));
  addViaduct(course.distanceTo(TRUSS_PIERS[1].at(-1)), course.length);

  const group = new THREE.Group();
  const wall = walls.build(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  group.add(decorative(steel.build(DARK_STEEL)), hidden(hulls.build(DARK_STEEL)), stone.build(GRANITE), caps.build(PALE_GRANITE), wall);
  return group;
}

// Granite blocks laid in courses, one repeat every four metres.
function graniteTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const random = seededRandom(5);
  for (let row = 0; row < 4; row++) {
    for (let column = -1; column < 2; column++) {
      const shade = 232 + Math.floor(random() * 23);
      context.fillStyle = `rgb(${shade}, ${shade}, ${shade - 4})`;
      context.fillRect(column * 64 + (row % 2) * 32, row * 32, 64, 32);
      context.strokeStyle = "#b9b3a6";
      context.lineWidth = 2;
      context.strokeRect(column * 64 + (row % 2) * 32, row * 32, 64, 32);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1 / 5, 1 / 5);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// An arched opening, drawn looking along the bridge.
function archway(west, east, sill, top) {
  const radius = (east - west) / 2;
  const hole = new THREE.Path();
  hole.moveTo(west, sill);
  hole.lineTo(east, sill);
  hole.lineTo(east, top - radius);
  hole.absarc(west + radius, top - radius, radius, 0, Math.PI, false);
  hole.lineTo(west, sill);
  return hole;
}

// Two pylons and the abutment that joins them; `inland` is the side away from the harbour.
function buildPylons(centreX, inland, ground) {
  const granite = new THREE.MeshLambertMaterial({ color: GRANITE, map: graniteTexture() });
  const pale = new THREE.MeshLambertMaterial({ color: PALE_GRANITE, map: granite.map });
  const shadow = lambert(0x4a4338);
  const group = new THREE.Group();
  // Extruded along the bridge, so the stone courses line up on every face.
  const block = (length, [west, east], [bottom, top], material, holes = [], x = centreX) => {
    const shape = new THREE.Shape([[west, bottom], [east, bottom], [east, top], [west, top]].map(([z, y]) => new THREE.Vector2(z, y)));
    shape.holes = holes;
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, curveSegments: 10 });
    // Turns the drawing's axes from across, up, along to the bridge's z, y, x.
    geometry.translate(0, 0, -length / 2).rotateY(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.x = x;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const foot = ground - 2;
  const sill = DECK_Y - SLAB_DEPTH - 1;

  block(21, [-15.4, 15.4], [foot, DECK_Y - 3], granite);
  block(22, [-15.4, 15.4], [DECK_Y - 6, DECK_Y - 4.4], pale);
  for (const side of [-1, 1]) {
    const across = (near, far) => (side > 0 ? [near, far] : [-far, -near]);
    block(28, across(14.9, 27), [foot, 9], pale);
    block(26, across(15.6, 26.1), [foot, sill], granite);
    block(27, across(15.3, 26.4), [sill - 2.6, sill - 1], pale);
    const openings = [archway(...across(16.35, 20.65), sill, DECK_Y + 7.6), archway(...across(21.3, 24.1), sill, DECK_Y + 4.6)];
    block(24.5, across(15.7, 25.7), [sill, DECK_Y + 11], granite, openings);
    block(25.5, across(15.3, 26.1), [DECK_Y + 11, DECK_Y + 12.4], pale);
    block(23, across(16.1, 25.3), [DECK_Y + 12.4, 82.5], granite);
    block(24.4, across(15.5, 25.9), [82.5, 84], pale);
    block(21, across(16.9, 24.5), [84, 87.4], granite);
    block(21.8, across(16.5, 24.9), [87.4, 88.2], pale);
    block(17, across(18, 23.4), [88.2, 89.4], granite);

    // Tall slit windows, and shallow panels down the shaft below the deck.
    const middle = side * 20.7;
    for (const x of [-6, 0, 6]) {
      decorative(block(1.3, [middle - 4.68, middle + 4.68], [70.5, 80], shadow, [], centreX + x));
      decorative(block(2.2, across(15.5, 26.2), [18, 46], pale, [], centreX + x));
    }
    for (const z of [-2, 2]) decorative(block(23.1, [middle + z - 0.55, middle + z + 0.55], [70.5, 80], shadow));
  }

  // Skewbacks that take the thrust of the arch.
  const skewback = centreX - inland * 17;
  for (const z of [-TRUSS_Z, TRUSS_Z]) {
    block(13, [z - 4, z + 4], [foot, 7.4], pale, [], skewback);
    block(5, [z - 2, z + 2], [7.4, 11], lambert(DARK_STEEL), [], centreX - inland * 21);
  }
  return group;
}

// Trains vanish into these at either end of the bridge.
function buildTunnels(course) {
  const stone = new Beams();
  const mouths = new Beams();
  const width = RAILWAY[1] - RAILWAY[0] + 0.6;
  const middle = (RAILWAY[0] + RAILWAY[1]) / 2;
  for (const [distance, mouth] of [[TUNNEL_LENGTH / 2, TUNNEL_LENGTH], [course.length - TUNNEL_LENGTH / 2, course.length - TUNNEL_LENGTH]]) {
    const base = course.at(distance).y - 3;
    addBlock(stone, course, distance, middle, [TUNNEL_LENGTH, 9.6, width], base);
    for (const { z } of TRACKS) addBlock(mouths, course, mouth, z, [0.3, 5.2, 4.2], course.at(mouth).y);
  }
  const group = new THREE.Group();
  group.add(stone.build(GRANITE), decorative(mouths.build(0x17181a)));
  return group;
}

// Joins boxes into one shape: [length, height, width, x, y, z, colour, how much the top narrows].
function paintedBoxes(boxes) {
  const positions = [];
  const normals = [];
  const colours = [];
  for (const [length, height, width, x, y, z, colour, taper = 1] of boxes) {
    const box = new THREE.BoxGeometry(length, height, width).toNonIndexed();
    const corners = box.getAttribute("position");
    for (let i = 0; i < corners.count; i++) {
      if (corners.getY(i) > 0) corners.setXYZ(i, corners.getX(i) * taper, corners.getY(i), corners.getZ(i) * (1 + taper) / 2);
    }
    box.translate(x, y, z).computeVertexNormals();
    const { r, g, b } = new THREE.Color(colour);
    positions.push(...box.getAttribute("position").array);
    normals.push(...box.getAttribute("normal").array);
    for (let i = 0; i < corners.count; i++) colours.push(r, g, b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  return geometry;
}

const GLASS = 0x1d262c;
const TYRE = 0x16171a;
const WHITE = 0xffffff;
const wheels = (xs, z, radius = 0.34) => xs.flatMap((x) => [-z, z].map((side) => [radius * 2, radius * 2, 0.24, x, radius, side, TYRE]));
const lights = (length, height, width) => [-1, 1].flatMap((side) => [
  [0.08, 0.18, 0.36, length / 2, height, side * width, 0xfff7d8],
  [0.08, 0.18, 0.36, -length / 2, height, side * width, 0xc2201a],
]);

// White parts take each vehicle's own colour.
const VEHICLES = {
  hatchback: {
    share: 0.5,
    colours: CAR_COLOURS,
    shape: () => paintedBoxes([
      [4.3, 0.62, 1.8, 0, 0.62, 0, WHITE, 0.97], [2.5, 0.55, 1.62, -0.35, 1.2, 0, GLASS, 0.72], [1.75, 0.06, 1.36, -0.35, 1.5, 0, WHITE],
      ...wheels([-1.35, 1.35], 0.82), ...lights(4.3, 0.7, 0.62),
    ]),
  },
  wagon: {
    share: 0.33,
    colours: CAR_COLOURS,
    shape: () => paintedBoxes([
      [4.7, 0.8, 1.9, 0, 0.78, 0, WHITE, 0.97], [3.3, 0.62, 1.74, -0.5, 1.48, 0, GLASS, 0.84], [2.75, 0.07, 1.58, -0.5, 1.82, 0, WHITE],
      ...wheels([-1.45, 1.45], 0.86, 0.38), ...lights(4.7, 0.9, 0.66),
    ]),
  },
  truck: {
    share: 0.09,
    colours: TRUCK_COLOURS,
    shape: () => paintedBoxes([
      [6, 2.6, 2.3, -0.9, 2.1, 0, 0xe9e7e0], [1.9, 1.9, 2.2, 3.2, 1.55, 0, WHITE, 0.88], [0.5, 0.8, 1.9, 3.85, 1.95, 0, GLASS],
      [8, 0.3, 1.9, 0, 0.65, 0, TYRE], ...wheels([-2.6, 3], 0.95, 0.48), ...lights(8.2, 0.85, 0.8),
    ]),
  },
  bus: {
    share: 0.08,
    colours: [0x3aa6dd],
    shape: () => paintedBoxes([
      [12, 1.1, 2.5, 0, 0.95, 0, WHITE], [11.9, 1.05, 2.46, 0, 2, 0, GLASS], [12, 0.6, 2.5, 0, 2.8, 0, 0xf1f3f3, 0.98],
      [0.1, 0.35, 1.7, 6, 2.75, 0, 0x2a2410], ...wheels([-3.4, 3.9], 1.1, 0.48), ...lights(12, 0.8, 0.9),
    ]),
  },
};

// Instances that move every frame.
function movers(parent, geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

const painted = () => new THREE.MeshLambertMaterial({ vertexColors: true });

// Everything in a lane keeps one speed, so nothing ever runs into anything.
class Cars {
  constructor(parent, course, random) {
    this.course = course;
    const pickType = () => {
      let roll = random();
      return Object.keys(VEHICLES).find((name) => (roll -= VEHICLES[name].share) < 0) ?? "hatchback";
    };
    const slots = Math.floor(course.length / CAR_SPACING);
    this.cars = LANES.flatMap(({ z, direction }) => {
      const speed = 15 + random() * 5;
      const start = random() * course.length;
      return Array.from({ length: slots }, (_, i) => ({
        type: pickType(), z, direction, speed, start: start + ((i + random() * 0.65) * course.length) / slots,
      }));
    });
    this.meshes = {};
    for (const [type, { shape, colours }] of Object.entries(VEHICLES)) {
      const cars = this.cars.filter((car) => car.type === type);
      const mesh = movers(parent, shape(), painted(), cars.length);
      cars.forEach((car, i) => {
        car.index = i;
        mesh.setColorAt(i, new THREE.Color(colours[Math.floor(random() * colours.length)]));
      });
      this.meshes[type] = mesh;
    }
  }

  update(clock) {
    const matrix = new THREE.Matrix4();
    const { length } = this.course;
    for (const { type, index, z, direction, speed, start } of this.cars) {
      const run = wrap(start + speed * clock, length);
      const distance = direction > 0 ? run : length - run;
      const turn = this.course.turnAt(distance);
      if (direction < 0) turn.multiply(ABOUT_FACE);
      // Vehicles shrink away at the landings, where the modelled road stops.
      const size = Math.max(0.001, Math.min(1, run / 15, (length - run) / 15));
      matrix.compose(this.course.at(distance, z, 0.05), turn, point(size, size, size));
      this.meshes[type].setMatrixAt(index, matrix);
    }
    for (const mesh of Object.values(this.meshes)) mesh.instanceMatrix.needsUpdate = true;
  }
}

const ABOUT_FACE = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.PI);
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);

// A double-deck Sydney carriage; the leading one has a yellow nose at +x.
function carriageShape(isLeading) {
  const length = CARRIAGE_LENGTH - 0.7;
  const silver = 0xc3c8cb;
  const boxes = [
    [length, 3.1, 2.95, 0, 2.25, 0, silver], [length - 0.2, 0.5, 2.9, 0, 4.05, 0, 0xa4aaae, 0.97],
    [length - 2, 0.7, 2.3, 0, 0.6, 0, 0x33373a], [3, 0.4, 1.6, -2, 4.45, 0, 0x8a9094],
    [1, 2.2, 1.6, -length / 2 - 0.2, 2.2, 0, 0x2b2e31], ...wheels([-7.6, -5.4, 5.4, 7.6], 0.75, 0.45),
  ];
  // Two rows of windows between the doors, one for each deck.
  for (const y of [1.75, 3.15]) boxes.push([9.6, 0.72, 3, 0, y, 0, GLASS]);
  for (const x of [-7.9, 7.9]) boxes.push([2, 0.8, 3, x, 2.75, 0, GLASS]);
  for (const x of [-5.8, 5.8]) boxes.push([1.5, 2.3, 3.02, x, 2, 0, 0xf2b01e], [1, 0.9, 3.05, x, 2.5, 0, GLASS]);
  if (isLeading) {
    boxes.push(
      [0.5, 3, 2.9, length / 2 + 0.1, 2.25, 0, 0xf2b01e], [0.3, 1.3, 2.5, length / 2 + 0.3, 2.95, 0, GLASS],
      [0.2, 0.22, 0.4, length / 2 + 0.4, 1.3, -0.95, 0xfffbe6], [0.2, 0.22, 0.4, length / 2 + 0.4, 1.3, 0.95, 0xfffbe6],
    );
  }
  return paintedBoxes(boxes);
}

class Trains {
  constructor(parent, course) {
    this.course = course;
    const trains = TRACKS.length * TRAINS_PER_TRACK;
    this.leading = movers(parent, carriageShape(true), painted(), trains * 2);
    this.middle = movers(parent, carriageShape(false), painted(), trains * (CARRIAGES - 2));
  }

  place(distance, z, isReversed) {
    const inset = TUNNEL_LENGTH / 2;
    if (distance < inset || distance > this.course.length - inset) return NOWHERE;
    const turn = this.course.turnAt(distance);
    if (isReversed) turn.multiply(ABOUT_FACE);
    return new THREE.Matrix4().compose(this.course.at(distance, z, 0.3), turn, point(1, 1, 1));
  }

  update(clock) {
    const lap = this.course.length + CARRIAGES * CARRIAGE_LENGTH + 60;
    let ends = 0;
    let middles = 0;
    for (const [i, { z, direction }] of TRACKS.entries()) {
      for (let n = 0; n < TRAINS_PER_TRACK; n++) {
        const front = wrap(clock * TRAIN_SPEED + ((n + 0.45 + i * 0.3) * lap) / TRAINS_PER_TRACK, lap);
        for (let carriage = 0; carriage < CARRIAGES; carriage++) {
          const run = front - carriage * CARRIAGE_LENGTH;
          const isLast = carriage === CARRIAGES - 1;
          const isReversed = direction < 0 !== isLast;
          const matrix = this.place(direction > 0 ? run : this.course.length - run, z, isReversed);
          if (carriage === 0 || isLast) this.leading.setMatrixAt(ends++, matrix);
          else this.middle.setMatrixAt(middles++, matrix);
        }
      }
    }
    this.leading.instanceMatrix.needsUpdate = true;
    this.middle.instanceMatrix.needsUpdate = true;
  }
}

const SKIN = 0xd9a679;
const TROUSERS = 0x2c3650;

// People on the footpath, and cyclists over on the western side.
class PathUsers {
  constructor(parent, course, random) {
    this.course = course;
    const between = ([west, east], share) => west + (east - west) * share;
    // Everyone keeps left, like the cars.
    const person = (path, speed) => {
      const direction = random() < 0.5 ? 1 : -1;
      const share = direction > 0 ? 0.2 + random() * 0.22 : 0.58 + random() * 0.22;
      return { z: between(path, share), direction, speed, start: random() * course.length };
    };
    this.walkers = Array.from({ length: WALKERS }, () => person(FOOTPATH, 1.1 + random() * 0.6));
    this.cyclists = Array.from({ length: CYCLISTS }, () => person(CYCLEWAY, 5 + random() * 2.5));
    const body = paintedBoxes([[0.26, 0.62, 0.44, 0, 1.13, 0, WHITE, 1.05], [0.22, 0.27, 0.2, 0.02, 1.62, 0, SKIN], [0.24, 0.1, 0.22, 0, 1.78, 0, 0x2a1c14]]);
    const leg = paintedBoxes([[0.17, 0.82, 0.17, 0, -0.41, 0, TROUSERS], [0.28, 0.09, 0.15, 0.06, -0.8, 0, 0xe8e6e0]]);
    const arm = paintedBoxes([[0.11, 0.3, 0.11, 0, -0.14, 0, WHITE], [0.09, 0.34, 0.09, 0, -0.44, 0, SKIN]]);
    const bike = paintedBoxes([
      [0.66, 0.66, 0.05, -0.52, 0.33, 0, TYRE], [0.66, 0.66, 0.05, 0.52, 0.33, 0, TYRE], [0.9, 0.07, 0.06, 0, 0.62, 0, 0xc8ccd0],
      [0.07, 0.5, 0.06, -0.2, 0.7, 0, 0xc8ccd0], [0.07, 0.5, 0.46, 0.42, 0.82, 0, 0x33373a], [0.3, 0.75, 0.24, -0.02, 0.72, 0, TROUSERS, 0.8],
      [0.62, 0.34, 0.4, 0.08, 1.2, 0, WHITE], [0.5, 0.1, 0.42, 0.32, 1.02, 0, SKIN], [0.24, 0.26, 0.2, 0.42, 1.46, 0, SKIN], [0.3, 0.13, 0.23, 0.4, 1.62, 0, WHITE],
    ]);
    this.bodies = movers(parent, body, painted(), WALKERS);
    this.legs = movers(parent, leg, painted(), WALKERS * 2);
    this.arms = movers(parent, arm, painted(), WALKERS * 2);
    this.bikes = movers(parent, bike, painted(), CYCLISTS);
    const pickShirt = () => new THREE.Color(SHIRTS[Math.floor(random() * SHIRTS.length)]);
    for (let i = 0; i < WALKERS; i++) {
      const shirt = pickShirt();
      this.bodies.setColorAt(i, shirt);
      for (const n of [0, 1]) this.arms.setColorAt(i * 2 + n, shirt);
    }
    for (let i = 0; i < CYCLISTS; i++) this.bikes.setColorAt(i, pickShirt());
  }

  place({ z, direction, speed, start }, clock) {
    const run = wrap(start + speed * clock, this.course.length);
    const distance = direction > 0 ? run : this.course.length - run;
    const ahead = this.course.at(distance + direction).sub(this.course.at(distance - direction));
    const turn = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -Math.atan2(ahead.z, ahead.x));
    return new THREE.Matrix4().compose(this.course.at(distance, z, 0.05), turn, point(PERSON_SCALE, PERSON_SCALE, PERSON_SCALE));
  }

  update(clock) {
    const limb = new THREE.Matrix4();
    for (const [i, walker] of this.walkers.entries()) {
      const body = this.place(walker, clock);
      const stride = walker.start + (clock * walker.speed * Math.PI) / (0.75 * PERSON_SCALE);
      this.bodies.setMatrixAt(i, body);
      for (const [n, side] of [-1, 1].entries()) {
        const swing = Math.sin(stride) * side * 0.5;
        this.legs.setMatrixAt(i * 2 + n, limb.makeRotationZ(swing).setPosition(0, 0.84, side * 0.11).premultiply(body));
        this.arms.setMatrixAt(i * 2 + n, limb.makeRotationZ(-swing * 0.8).setPosition(0, 1.4, side * 0.28).premultiply(body));
      }
    }
    for (const [i, cyclist] of this.cyclists.entries()) this.bikes.setMatrixAt(i, this.place(cyclist, clock));
    for (const mesh of [this.bodies, this.legs, this.arms, this.bikes]) mesh.instanceMatrix.needsUpdate = true;
  }
}

export class HarbourBridge {
  clock = 0;

  constructor(scene, landmarks, { harbourBridge }, terrain) {
    const bridge = new THREE.Group();
    bridge.position.set(SOUTH_END.x, 0, SOUTH_END.z);
    bridge.rotation.y = -Math.atan2(NORTH_END.z - SOUTH_END.z, NORTH_END.x - SOUTH_END.x);
    bridge.updateMatrixWorld(true);
    const groundAt = (x, z) => {
      const spot = bridge.localToWorld(point(x, 0, z));
      return terrain.heightAt(spot.x, spot.z);
    };
    const spots = [];
    for (let i = 0; i < harbourBridge.length; i += 2) spots.push(bridge.worldToLocal(point(harbourBridge[i], 0, harbourBridge[i + 1])));
    const course = new Course(spots, groundAt);
    this.flagpole = new Flagpole(FLAGPOLE);
    bridge.add(
      this.flagpole.group,
      buildDeck(course),
      buildFences(course),
      buildArch(),
      buildUnderside(course),
      buildPylons(-0.5, -1, groundAt(0, 0)),
      buildPylons(SPAN + 0.5, 1, groundAt(SPAN, 0)),
      buildTunnels(course),
    );
    landmarks.add(bridge);
    bridge.updateMatrixWorld(true);

    const traffic = new THREE.Group();
    traffic.position.copy(bridge.position);
    traffic.rotation.copy(bridge.rotation);
    scene.add(traffic);
    const random = seededRandom(31);
    this.users = [new Cars(traffic, course, random), new Trains(traffic, course), new PathUsers(traffic, course, random)];
    this.update(0);
  }

  update(dt) {
    this.clock += dt;
    for (const user of this.users) user.update(this.clock);
    this.flagpole.wave(this.clock);
  }
}
