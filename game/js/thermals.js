import * as THREE from "three";
import { project, seededRandom } from "./geo.js";

const RADIUS = 65;
const CEILING = 480;
const STRENGTH = 11;
const PARTICLES = 90;
const LOCATIONS = [
  [151.2075, -33.8655],
  [151.2112, -33.8735],
  [151.2165, -33.866],
  [151.2015, -33.8625],
  [151.2145, -33.8588],
  [151.207, -33.842],
  [151.2055, -33.879],
  [151.226, -33.874],
  [151.2005, -33.8825],
  [151.1865, -33.8785],
  [151.1935, -33.8695],
];

function wispTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, "#ffffff");
  glow.addColorStop(0.4, "#ffffff80");
  glow.addColorStop(1, "#ffffff00");
  context.fillStyle = glow;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Thermals {
  constructor(scene) {
    const random = seededRandom(5);
    this.columns = LOCATIONS.map(([lon, lat]) => project(lon, lat));
    this.seeds = this.columns.flatMap((column) =>
      Array.from({ length: PARTICLES }, () => ({
        column,
        radius: Math.sqrt(random()) * RADIUS * 0.85,
        angle: random() * Math.PI * 2,
        height: random() * CEILING,
      })),
    );
    const geometry = new THREE.BufferGeometry();
    this.attribute = new THREE.BufferAttribute(new Float32Array(this.seeds.length * 3), 3);
    geometry.setAttribute("position", this.attribute);
    const material = new THREE.PointsMaterial({ map: wispTexture(), size: 7, transparent: true, opacity: 0.5, depthWrite: false });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    scene.add(points);
  }

  liftAt(position) {
    const distances = this.columns.map(({ x, z }) => Math.hypot(position.x - x, position.z - z));
    const closeness = 1 - Math.min(...distances) / RADIUS;
    const fade = THREE.MathUtils.clamp((CEILING - position.y) / 60, 0, 1);
    return closeness > 0 ? STRENGTH * Math.min(1, closeness * 2) * fade : 0;
  }

  update(dt) {
    this.seeds.forEach((seed, i) => {
      seed.height = (seed.height + dt * 14) % CEILING;
      seed.angle += dt * 0.35;
      this.attribute.setXYZ(
        i,
        seed.column.x + Math.cos(seed.angle) * seed.radius,
        seed.height,
        seed.column.z + Math.sin(seed.angle) * seed.radius,
      );
    });
    this.attribute.needsUpdate = true;
  }
}
