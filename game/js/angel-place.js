import * as THREE from "three";
import { buildPacket } from "./chips.js";
import { addRoad, layerMaterial, MeshBuilder } from "./city.js";
import { seededRandom } from "./geo.js";
import { Beams } from "./landmarks.js";

// The middle of the laneway between City Recital Hall and its southern neighbour.
const WEST = new THREE.Vector2(-494, 795.2);
const EAST = new THREE.Vector2(-455, 799.3);
const HALF_WIDTH = 3.7;
const ROWS = 19;
const CAGES_PER_ROW = 6;
const LOWEST_CAGE = 9;
const CAGE_COLOURS = [0x3a3a3c, 0xb08a3e, 0xd9d4c6, 0x5d4a38, 0x7d8a86];
const GUST_RADIUS = 9;
const AWAKE_RADIUS = 250;
// Scatters of dropped chips where the laneway meets the streets, as [x, z].
const CRUMBS = [[-501, 777], [-502, 790], [-515, 788], [-446.5, 786], [-446, 770], [-432, 772]];
const CHIPS_PER_CRUMB = 7;

function barsTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  for (let x = 0; x < 256; x += 16) context.fillRect(x, 0, 4, 128);
  for (const y of [0, 40, 84, 122]) context.fillRect(0, y, 256, 6);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

// A cage hanging from the origin, as [radius, drop] down its side.
function cageGeometry(profile, sides) {
  return new THREE.LatheGeometry(profile.map(([radius, drop]) => new THREE.Vector2(radius, -drop)), sides);
}

const CAGE_SHAPES = [
  cageGeometry([[0.5, 1.9], [0.55, 1], [0.45, 0.6], [0.25, 0.35], [0.02, 0.2]], 16),
  cageGeometry([[0.4, 2.2], [0.4, 0.9], [0.3, 0.55], [0.02, 0.2]], 12),
  cageGeometry([[0.62, 1.5], [0.62, 0.7], [0.02, 0.25]], 4),
];

function cageMaterial(colour) {
  return new THREE.MeshLambertMaterial({ color: colour, emissive: 0x3d3020, map: barsTexture(), alphaTest: 0.35, side: THREE.DoubleSide });
}

export class AngelPlace {
  centre = new THREE.Vector3();
  clock = 0;

  constructor(scene, terrain) {
    this.terrain = terrain;
    const middle = this.along(0.5, 0);
    this.centre.set(middle.x, terrain.heightAt(middle.x, middle.y), middle.y);
    this.cages = this.placeCages();
    this.meshes = CAGE_SHAPES.map((geometry, shape) => this.buildCages(geometry, shape));
    this.treasure = this.buildTreasure();
    this.crumbs = this.buildCrumbs();
    scene.add(...this.meshes, this.buildWires(), this.buildPaving(), this.treasure, this.crumbs);
    this.showTreasure(false);
    this.sway(0, null);
  }

  // A point part way along the laneway, offset from its middle towards the south.
  along(progress, side) {
    const direction = EAST.clone().sub(WEST).normalize();
    return WEST.clone().lerp(EAST, progress).add(new THREE.Vector2(-direction.y, direction.x).multiplyScalar(side));
  }

  placeCages() {
    const random = seededRandom(50);
    const cages = [];
    for (let row = 0; row < ROWS; row++) {
      for (let i = 0; i < CAGES_PER_ROW; i++) {
        const spot = this.along((row + 0.3 + random() * 0.4) / ROWS, ((i + 0.5) / CAGES_PER_ROW - 0.5) * 2 * (HALF_WIDTH - 0.7));
        const size = 0.8 + random() * 0.5;
        const wire = this.wireHeight(row);
        cages.push({
          position: new THREE.Vector3(spot.x, this.centre.y + LOWEST_CAGE + 2.5 + random() * (wire - LOWEST_CAGE - 2.7), spot.y),
          wire: this.centre.y + wire,
          scale: new THREE.Vector3(size, size, size),
          shape: Math.floor(random() * CAGE_SHAPES.length),
          colour: new THREE.Color(CAGE_COLOURS[Math.floor(random() * CAGE_COLOURS.length)]),
          phase: random() * Math.PI * 2,
          turn: random() * Math.PI,
          gust: 0,
        });
      }
    }
    return cages;
  }

  wireHeight(row) {
    return 14.5 + (row % 3) * 0.9;
  }

  buildCages(geometry, shape) {
    const cages = this.cages.filter((cage) => cage.shape === shape);
    const mesh = new THREE.InstancedMesh(geometry, cageMaterial(0xffffff), cages.length);
    cages.forEach(({ colour }, i) => mesh.setColorAt(i, colour));
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.userData.cages = cages;
    return mesh;
  }

  buildWires() {
    const wires = new Beams();
    for (let row = 0; row < ROWS; row++) {
      const ends = [-1, 1].map((side) => {
        const { x, y } = this.along((row + 0.5) / ROWS, side * (HALF_WIDTH + 0.3));
        return new THREE.Vector3(x, this.centre.y + this.wireHeight(row), y);
      });
      wires.add(...ends, 0.06);
    }
    for (const { position, wire } of this.cages) {
      // Nudged sideways because a perfectly vertical beam has no "up".
      wires.add(position, new THREE.Vector3(position.x + 0.01, wire, position.z), 0.04);
    }
    return wires.build(0x2b2b2d);
  }

  buildPaving() {
    const paving = new MeshBuilder();
    addRoad(paving, this.terrain, HALF_WIDTH, [WEST.x, WEST.y, EAST.x, EAST.y], new THREE.Color(0x8d8478), 0.6);
    return paving.build(layerMaterial(-6));
  }

  buildTreasure() {
    const treasure = new THREE.Group();
    const cage = new THREE.Mesh(CAGE_SHAPES[0], cageMaterial(0xe0a92e));
    cage.scale.setScalar(2.1);
    const packet = buildPacket();
    packet.scale.setScalar(0.34);
    packet.position.y = -3.1;
    treasure.add(cage, packet);
    treasure.position.copy(this.centre).setY(this.centre.y + LOWEST_CAGE + 1.5);
    return treasure;
  }

  buildCrumbs() {
    const random = seededRandom(17);
    const crumbs = new Beams();
    for (const [x, z] of CRUMBS) {
      for (let i = 0; i < CHIPS_PER_CRUMB; i++) {
        const from = new THREE.Vector3(x + (random() - 0.5) * 4, 0, z + (random() - 0.5) * 4);
        from.y = this.terrain.heightAt(from.x, from.z) + 0.75;
        const angle = random() * Math.PI * 2;
        crumbs.add(from, from.clone().add(new THREE.Vector3(Math.cos(angle) * 1.1, 0, Math.sin(angle) * 1.1)), 0.24);
      }
    }
    return crumbs.build(0xffc83d);
  }

  showTreasure(isShown) {
    this.treasure.visible = isShown;
    this.crumbs.visible = isShown;
  }

  update(dt, gull) {
    if (gull.distanceTo(this.centre) < AWAKE_RADIUS) this.sway(dt, gull);
  }

  // Cages drift in the breeze and swing hard when the gull rushes by.
  sway(dt, gull) {
    this.clock += dt;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const tilt = new THREE.Euler();
    for (const mesh of this.meshes) {
      mesh.userData.cages.forEach((cage, i) => {
        const isClose = gull && cage.position.distanceTo(gull) < GUST_RADIUS;
        cage.gust = isClose ? Math.min(0.55, cage.gust + dt * 3) : cage.gust * Math.exp(-0.9 * dt);
        const swing = this.clock * 2.6 + cage.phase;
        tilt.set(Math.sin(swing) * (0.04 + cage.gust), cage.turn, Math.cos(swing * 0.8) * (0.03 + cage.gust * 0.5));
        mesh.setMatrixAt(i, matrix.compose(cage.position, turn.setFromEuler(tilt), cage.scale));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.treasure.rotation.y = this.clock * 0.7;
  }
}
