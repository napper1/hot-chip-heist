import * as THREE from "three";
import { seededRandom } from "./geo.js";
import { boulder, box, fuse, Hideout, lambert, solid } from "./hideout.js";
import { Beams } from "./landmarks.js";

const LAKE = { x: -945, z: 1840, width: 17, length: 24 };
const CAVE = { x: -945, z: 1805, width: 8, height: 7.5, depth: 9 };
const DRAGON_WALL = { x: -973, z: 1846, length: 18, height: 7 };
const PAVILION = { x: -919, z: 1806 };
const WALL_HEIGHT = 4.5;
// The garden's boundary, as x, z pairs, starting and ending at its gate.
const BOUNDARY = [
  [-1021, 1852], [-1020, 1822], [-1016, 1813], [-1009, 1808], [-997, 1803], [-988, 1793], [-981, 1785], [-977, 1777],
  [-966, 1771], [-937, 1778], [-900, 1786], [-908, 1849], [-913, 1866], [-925, 1881], [-943, 1885], [-963, 1885],
  [-1021, 1885], [-1021, 1862],
];
export const GARDEN_CLEARINGS = [[-945, 1830, 19], [-945, 1848, 19], [-945, 1806, 12], [-919, 1806, 9], [-970, 1846, 11]];

function waterfallTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  const random = seededRandom(64);
  context.fillStyle = "#d3e6ea80";
  context.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 260; i++) {
    const x = random() * 128;
    const start = random() * 256;
    const length = 30 + random() * 130;
    context.fillStyle = random() < 0.65 ? "#ffffff70" : "#8fb9c670";
    // Drawn twice so the streaks carry on across the repeat.
    for (const y of [start, start - 256]) context.fillRect(x, y, 0.8 + random() * 1.8, length);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function paintDragon(context, colour, flip) {
  const spine = Array.from({ length: 60 }, (_, i) => {
    const along = i / 59;
    return [512 + flip * (70 + along * 400), 190 + Math.sin(along * 11) * (80 - along * 25), 30 * (1 - along * 0.8)];
  });
  context.fillStyle = colour;
  for (const [x, y, size] of spine) {
    context.beginPath();
    context.arc(x, y, size, 0, Math.PI * 2);
    context.fill();
  }
  context.strokeStyle = "#f3d36b";
  context.lineWidth = 5;
  for (const [x, y, size] of spine.filter((_, i) => i % 3 === 0)) {
    context.beginPath();
    context.arc(x, y, size * 0.65, Math.PI, Math.PI * 2);
    context.stroke();
  }
  context.strokeStyle = colour;
  context.lineWidth = 12;
  for (const i of [14, 24, 36, 46]) {
    const [x, y] = spine[i];
    for (const reach of [-22, 0, 22]) {
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + reach, y + 75);
      context.stroke();
    }
  }
  const [headX, headY] = spine[0];
  context.fillStyle = colour;
  context.fillRect(headX - 40, headY - 36, 80, 62);
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.arc(headX - flip * 12, headY - 12, 11, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#201510";
  context.beginPath();
  context.arc(headX - flip * 15, headY - 12, 5, 0, Math.PI * 2);
  context.fill();
}

function dragonTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 384;
  const context = canvas.getContext("2d");
  context.fillStyle = "#d9a441";
  context.fillRect(0, 0, 1024, 384);
  context.fillStyle = "#3f8f7d";
  context.fillRect(0, 320, 1024, 64);
  context.strokeStyle = "#f6e6b8";
  context.lineWidth = 6;
  for (let x = 0; x < 1024; x += 64) {
    context.beginPath();
    context.arc(x + 32, 330, 30, Math.PI, Math.PI * 2);
    context.stroke();
  }
  paintDragon(context, "#2456a8", -1);
  paintDragon(context, "#7a4522", 1);
  context.fillStyle = "#e5482d";
  context.beginPath();
  context.arc(512, 150, 26, 0, Math.PI * 2);
  context.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class ChineseGarden extends Hideout {
  constructor(scene, landmarks, terrain) {
    super(scene, terrain, LAKE.x, CAVE.z);
    this.waterLevel = terrain.heightAt(LAKE.x + LAKE.width, LAKE.z + LAKE.length * 0.7) + 0.3;
    this.rock = new THREE.MeshLambertMaterial({ color: 0x9a948a, flatShading: true });
    const garden = new THREE.Group();
    garden.add(this.buildLake(), this.buildShore(), this.buildCave(), this.buildDragonWall(), this.buildPavilion(), ...this.buildBoundary());
    landmarks.add(fuse(garden));
    this.waterfall = this.buildWaterfall();
    scene.add(this.waterfall);
    this.hide(new THREE.Vector3(CAVE.x, this.waterLevel + 2.6, CAVE.z + 0.5), [[-945, 1776], [-980, 1850], [-920, 1838], [-985, 1862]]);
  }

  buildLake() {
    const lake = solid(new THREE.CircleGeometry(1, 48), lambert(0x3f7468), LAKE.x, this.waterLevel, LAKE.z);
    lake.rotation.x = -Math.PI / 2;
    lake.scale.set(LAKE.width, LAKE.length, 1);
    lake.castShadow = false;
    return lake;
  }

  buildShore() {
    const shore = new THREE.Group();
    for (let i = 0; i < 46; i++) {
      const angle = (i / 46) * Math.PI * 2;
      const size = 1.1 + ((i * 7) % 5) * 0.22;
      const x = LAKE.x + Math.cos(angle) * (LAKE.width + 0.6);
      const z = LAKE.z + Math.sin(angle) * (LAKE.length + 0.6);
      // Leaves the way in to the waterfall open.
      if (Math.abs(x - CAVE.x) < CAVE.width / 2 && z < LAKE.z) continue;
      shore.add(boulder(i, [size * 1.5, size, size * 1.3], this.rock, x, this.waterLevel - 0.3, z));
    }
    return shore;
  }

  buildCave() {
    const { x, z, width, height, depth } = CAVE;
    const floor = this.waterLevel;
    const cave = new THREE.Group();
    const side = width / 2 + 3.2;
    const dark = lambert(0x5d5850);
    cave.add(
      // A plain shell keeps the gull inside; the boulders only dress it.
      box(1, height + 3, depth, dark, x - width / 2 - 0.5, floor + height / 2 - 1.5, z),
      box(1, height + 3, depth, dark, x + width / 2 + 0.5, floor + height / 2 - 1.5, z),
      box(width + 2, height + 3, 1, dark, x, floor + height / 2 - 1.5, z - depth / 2 - 0.5),
      box(width + 2, 1, depth, dark, x, floor + height + 0.5, z),
      box(width, 1, depth, dark, x, floor - 0.6, z),
      boulder(1, [3, 6.5, 6], this.rock, x - side, floor + 2, z),
      boulder(2, [3, 7.5, 6], this.rock, x + side, floor + 2.5, z),
      boulder(3, [7, 7.5, 3.2], this.rock, x, floor + 3, z - depth / 2 - 3),
      boulder(4, [6.5, 2.4, 5], this.rock, x - 1, floor + height + 2.6, z - 0.5),
      boulder(6, [1.5, 5.2, 1.7], this.rock, x - width / 2 - 0.9, floor + 2.6, z + depth / 2 + 0.2),
      boulder(7, [1.6, 5.4, 1.7], this.rock, x + width / 2 + 1, floor + 2.6, z + depth / 2 + 0.2),
      boulder(8, [5.9, 1.5, 1.9], this.rock, x, floor + height + 1, z + depth / 2 + 0.2),
      boulder(5, [3.4, 3, 3], this.rock, x + 2.5, floor + height + 4.2, z - 2),
    );
    return cave;
  }

  // Only light and water, so the gull can fly straight through.
  buildWaterfall() {
    this.water = waterfallTexture();
    const material = new THREE.MeshBasicMaterial({ map: this.water, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(CAVE.width, CAVE.height + 1), material);
    fall.position.set(CAVE.x, this.waterLevel + CAVE.height / 2 + 0.4, CAVE.z + CAVE.depth / 2 + 0.1);
    return fall;
  }

  buildDragonWall() {
    const { x, z, length, height } = DRAGON_WALL;
    const ground = this.terrain.heightAt(x, z);
    const wall = new THREE.Group();
    const tiles = lambert(0xc98b2c);
    const face = new THREE.MeshLambertMaterial({ map: dragonTexture() });
    const plain = lambert(0xd9a441);
    wall.add(
      solid(new THREE.BoxGeometry(length, height, 1), [plain, plain, plain, plain, face, face], 0, height / 2 + 0.8, 0),
      box(length + 1, 2.4, 1.6, lambert(0xb9b2a4), 0, 0, 0),
      box(length + 1.6, 0.5, 2.6, tiles, 0, height + 1, 0),
      box(length + 0.6, 0.6, 1.5, tiles, 0, height + 1.5, 0),
    );
    wall.position.set(x, ground, z);
    wall.rotation.y = Math.PI / 2;
    return wall;
  }

  buildPavilion() {
    const { x, z } = PAVILION;
    const pavilion = new THREE.Group();
    const red = lambert(0xa5301f);
    const gold = lambert(0xd89b2b);
    pavilion.add(solid(new THREE.CylinderGeometry(6.5, 7, 3, 6), this.rock, 0, 1, 0));
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      pavilion.add(solid(new THREE.CylinderGeometry(0.28, 0.28, 5.5, 8), red, Math.sin(angle) * 4.4, 5.2, Math.cos(angle) * 4.4));
    }
    pavilion.add(
      solid(new THREE.CylinderGeometry(3, 7, 2, 6), gold, 0, 8.8, 0),
      solid(new THREE.CylinderGeometry(2.8, 2.8, 1.8, 6), red, 0, 10.6, 0),
      solid(new THREE.CylinderGeometry(0.3, 4.8, 2.8, 6), gold, 0, 12.8, 0),
      solid(new THREE.SphereGeometry(0.5, 10, 8), gold, 0, 14.5, 0),
    );
    pavilion.position.set(x, this.terrain.heightAt(x, z), z);
    return pavilion;
  }

  buildBoundary() {
    const render = new Beams();
    const coping = new Beams();
    const corners = BOUNDARY.map(([x, z]) => new THREE.Vector3(x, this.terrain.heightAt(x, z), z));
    for (let i = 1; i < corners.length; i++) {
      const lifted = (height) => [corners[i - 1], corners[i]].map((corner) => corner.clone().setY(corner.y + height));
      render.add(...lifted(WALL_HEIGHT / 2 - 0.5), 0.7, WALL_HEIGHT + 1);
      coping.add(...lifted(WALL_HEIGHT + 0.2), 1.5, 0.5);
    }
    return [render.build(0xf0ece2), coping.build(0x4d5a55)];
  }

  animate(dt) {
    this.water.offset.y = (this.water.offset.y + dt * 0.9) % 1;
  }
}
