import * as THREE from "three";
import { castSolid, GRAVITY } from "./bird.js";

const STARTING_AMMO = 2;
const AMMO_PER_PACKET = 5;
const MAX_SPLATS = 120;
const SPLAT_LIFT = 0.2;
// Roads and running paths are drawn up to 0.6 m above the terrain.
const GROUND_LIFT = 0.65;
const STEP_LENGTH = 0.5;
const SPLASH_TIME = 0.7;
const WATCH_TIME = 2.5;
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const FACING = new THREE.Vector3(0, 0, 1);

export const POO_WHITE = 0xf1efe4;
export const POO_DARK = 0x4a4527;
// Radius of the runny white part at each height, from the leading glob up to the tail.
const PROFILE = [[0, -0.5], [0.16, -0.46], [0.27, -0.32], [0.3, -0.14], [0.22, 0.06], [0.15, 0.24], [0.17, 0.42], [0.1, 0.62], [0.05, 0.85], [0.065, 1.02], [0.025, 1.25], [0, 1.45]];
const DROPLETS = [[0.3, 0.35, 0.1, 0.075], [-0.26, 0.7, -0.12, 0.06], [0.14, 1.15, -0.16, 0.05], [-0.1, 1.7, 0.05, 0.06], [0.06, 2, -0.04, 0.035]];
const SPLAT_DROPS = [[1.75, 0.5, 0.16], [-1.5, 1.15, 0.13], [-1.85, -0.35, 0.2], [0.55, -1.8, 0.14], [1.3, -1.35, 0.09], [0.2, 1.95, 0.1], [-0.9, -1.7, 0.08]];

const sway = (y) => Math.sin(y * 4.2) * 0.07 * Math.max(0, y + 0.3);

// How much dark solid shows through, from 0 to 1, in blotches that thin out up the tail.
function solidsAt(angle, y) {
  const blotches = Math.sin(angle + y * 5) + Math.sin(angle * 2 - y * 9 + 1) * 0.6 + Math.sin(angle * 5 + y * 17) * 0.25;
  return THREE.MathUtils.smoothstep(blotches - Math.abs(y + 0.05) * 0.9, 0.35, 0.75);
}

function runnyGeometry() {
  const profile = new THREE.SplineCurve(PROFILE.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(70);
  const geometry = new THREE.LatheGeometry(profile, 48);
  const { position, normal } = geometry.attributes;
  const colours = [];
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const angle = Math.atan2(z, x);
    const solids = solidsAt(angle, y);
    const lump = 1 + Math.sin(angle * 2 + y * 7) * 0.13 + Math.sin(angle * 3 - y * 11) * 0.08 + solids * 0.1;
    position.setXYZ(i, x * lump + sway(y), y, z * lump);
    colours.push(...new THREE.Color(POO_WHITE).lerp(new THREE.Color(POO_DARK), solids));
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  // The first and last columns meet, so they share normals to hide the seam.
  const lastColumn = position.count - profile.length;
  for (let i = 0; i < profile.length; i++) {
    const shared = new THREE.Vector3().fromBufferAttribute(normal, i).add(new THREE.Vector3().fromBufferAttribute(normal, lastColumn + i)).normalize();
    normal.setXYZ(i, ...shared);
    normal.setXYZ(lastColumn + i, ...shared);
  }
  return geometry;
}

// A blob whose edge runs out into uneven streaks.
function blotch(x, y, radius, streaks) {
  const points = streaks.flatMap((reach, i) => {
    const at = (turn, distance) => {
      const angle = ((i + turn) / streaks.length) * Math.PI * 2;
      return new THREE.Vector2(x + Math.cos(angle) * distance * radius, y + Math.sin(angle) * distance * radius);
    };
    return [at(0, 0.8), at(0.4, reach), at(0.6, reach)];
  });
  return new THREE.Shape(new THREE.SplineCurve([...points, points[0]]).getPoints(points.length * 5));
}

function splatGeometry() {
  const drops = SPLAT_DROPS.map(([x, y, radius]) => new THREE.Shape().absarc(x, y, radius, 0, Math.PI * 2));
  return new THREE.ShapeGeometry([blotch(0, 0, 1, [1.25, 0.95, 1.6, 1.05, 1.2, 1.75, 0.95, 1.35, 1.1, 1.5, 1]), ...drops], 8);
}

function smearGeometry() {
  return new THREE.ShapeGeometry([
    blotch(0.08, 0.05, 0.42, [1.3, 0.8, 1.5, 0.9, 1.1, 1.6, 0.9]),
    blotch(-0.5, 0.28, 0.14, [1.2, 0.9, 1.5, 1]),
    blotch(0.35, -0.55, 0.11, [1.4, 0.9, 1.1, 1]),
  ]).translate(0, 0, 0.03);
}

export class PooDrop {
  falling = [];
  splats = [];
  splashes = [];
  watched = null;
  camera = new THREE.PerspectiveCamera(32, 1, 0.5, 1500);
  raycaster = new THREE.Raycaster();
  runnyShape = runnyGeometry();
  dropletShape = new THREE.SphereGeometry(1, 8, 6).scale(1, 1.5, 1);
  splatShape = splatGeometry();
  smearShape = smearGeometry();
  splashShape = new THREE.RingGeometry(0.75, 1, 24).rotateX(-Math.PI / 2);
  white = new THREE.MeshPhongMaterial({ color: POO_WHITE, specular: 0x555555, shininess: 60, side: THREE.DoubleSide });
  runny = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x555555, shininess: 60 });
  dark = new THREE.MeshPhongMaterial({ color: POO_DARK, specular: 0x444444, shininess: 50 });

  constructor(scene, collider, runners, solids) {
    this.scene = scene;
    this.collider = collider;
    this.runners = runners;
    this.solids = solids;
    this.reset();
  }

  reset() {
    for (const { mesh } of [...this.falling, ...this.splashes]) mesh.removeFromParent();
    for (const splat of this.splats) splat.removeFromParent();
    this.falling = [];
    this.splashes = [];
    this.splats = [];
    this.watched = null;
    this.ammo = STARTING_AMMO;
    this.victims = 0;
  }

  reload() {
    this.ammo += AMMO_PER_PACKET;
  }

  // Returns false when there is nothing left to drop.
  drop({ position, velocity }) {
    if (!this.ammo) return false;
    this.ammo--;
    const mesh = this.buildDropping();
    mesh.position.copy(position).y -= 0.6;
    this.pointAlong(mesh, velocity);
    this.scene.add(mesh);
    const poo = { mesh, velocity: velocity.clone(), sinceLanding: 0 };
    this.falling.push(poo);
    this.watched = poo;
    this.aimCamera(poo);
    return true;
  }

  buildDropping() {
    const dropping = new THREE.Group();
    dropping.add(new THREE.Mesh(this.runnyShape, this.runny));
    for (const [x, y, z, radius] of DROPLETS) {
      const droplet = new THREE.Mesh(this.dropletShape, this.white);
      droplet.position.set(x, y, z);
      droplet.scale.setScalar(radius);
      dropping.add(droplet);
    }
    for (const part of dropping.children) part.castShadow = true;
    return dropping;
  }

  // The glob leads and the tail streams out behind.
  pointAlong(mesh, velocity) {
    mesh.quaternion.setFromUnitVectors(DOWN, velocity.clone().normalize());
  }

  // Returns where each poo landed this frame, as "jogger", "water" or "solid".
  update(dt) {
    const landings = [];
    for (const poo of [...this.falling]) {
      const target = this.fall(poo, dt);
      if (!target) continue;
      this.falling.splice(this.falling.indexOf(poo), 1);
      poo.mesh.removeFromParent();
      if (target === "jogger") this.victims++;
      landings.push({ target, position: poo.mesh.position });
    }
    this.spreadSplashes(dt);
    this.follow(dt);
    return landings;
  }

  fall({ mesh, velocity }, dt) {
    velocity.y -= GRAVITY * dt;
    this.pointAlong(mesh, velocity);
    const start = mesh.position.clone();
    const end = mesh.position.addScaledVector(velocity, dt);
    const path = new THREE.Line3(start, end);
    if (this.runners.hit(path)) return "jogger";

    const hit = castSolid(this.raycaster, this.solids, start, velocity.clone().normalize(), path.distance());
    if (hit) return this.splat(hit.point, hit.normal, SPLAT_LIFT, hit.object);

    const steps = Math.ceil(path.distance() / STEP_LENGTH);
    for (let i = 1; i <= steps; i++) {
      const point = path.at(i / steps, new THREE.Vector3());
      const contact = this.collider.resolve(point, 0.1);
      if (contact) return this.splat(point, contact === "roof" ? UP : this.collider.wallNormal, SPLAT_LIFT);
    }

    const floor = this.collider.floorAt(end.x, end.z);
    if (end.y > floor) return null;
    end.y = floor;
    if (!floor) return this.splash(end);
    return this.splat(end, new THREE.Vector3(...this.collider.terrain.normalAt(end.x, end.z)), GROUND_LIFT);
  }

  // Sticks to whatever it hit, so splats ride along on ferries.
  splat(point, normal, lift, surface = this.scene) {
    const splat = new THREE.Mesh(this.splatShape, this.white);
    splat.add(new THREE.Mesh(this.smearShape, this.dark));
    splat.position.copy(point).addScaledVector(normal, lift);
    splat.quaternion.setFromUnitVectors(FACING, normal);
    splat.rotateZ(Math.random() * Math.PI * 2);
    splat.scale.setScalar(0.9 + Math.random() * 0.5);
    for (const layer of [splat, ...splat.children]) {
      layer.receiveShadow = true;
      // The gull shouldn't bump into it.
      layer.raycast = () => {};
    }
    surface.attach(splat);
    this.splats.push(splat);
    if (this.splats.length > MAX_SPLATS) this.splats.shift().removeFromParent();
    return "solid";
  }

  splash(point) {
    const mesh = new THREE.Mesh(this.splashShape, this.white);
    mesh.position.copy(point).y = 0.3;
    this.scene.add(mesh);
    this.splashes.push({ mesh, age: 0 });
    return "water";
  }

  spreadSplashes(dt) {
    for (const splash of this.splashes) {
      splash.age += dt;
      splash.mesh.scale.setScalar(0.5 + splash.age * 5);
      if (splash.age > SPLASH_TIME) splash.mesh.removeFromParent();
    }
    this.splashes = this.splashes.filter(({ age }) => age <= SPLASH_TIME);
  }

  // Chases the latest poo down, then lingers where it landed.
  follow(dt) {
    if (!this.watched) return;
    if (this.falling.includes(this.watched)) return this.aimCamera(this.watched);
    this.watched.sinceLanding += dt;
    if (this.watched.sinceLanding > WATCH_TIME) this.watched = null;
  }

  aimCamera({ mesh, velocity }) {
    const behind = new THREE.Vector3(-velocity.x, 0, -velocity.z).setLength(6);
    this.camera.position.copy(mesh.position).add(behind);
    this.camera.position.y += 9;
    this.camera.lookAt(mesh.position);
  }
}
