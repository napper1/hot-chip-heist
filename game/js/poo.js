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
const FACING = new THREE.Vector3(0, 0, 1);

function splatGeometry() {
  const points = Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2;
    const radius = i % 2 ? 0.8 : 1.2 + Math.sin(i * 2.3) * 0.35;
    return new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
  });
  const outline = new THREE.CatmullRomCurve3(points, true).getPoints(90);
  return new THREE.ShapeGeometry(new THREE.Shape(outline));
}

export class PooDrop {
  falling = [];
  splats = [];
  splashes = [];
  watched = null;
  camera = new THREE.PerspectiveCamera(32, 1, 0.5, 1500);
  raycaster = new THREE.Raycaster();
  blobShape = new THREE.SphereGeometry(0.35, 10, 8).scale(1, 1.4, 1);
  splatShape = splatGeometry();
  splashShape = new THREE.RingGeometry(0.75, 1, 24).rotateX(-Math.PI / 2);
  white = new THREE.MeshLambertMaterial({ color: 0xfaf8ef, side: THREE.DoubleSide });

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
    const mesh = new THREE.Mesh(this.blobShape, this.white);
    mesh.position.copy(position).y -= 0.6;
    mesh.castShadow = true;
    this.scene.add(mesh);
    const poo = { mesh, velocity: velocity.clone(), sinceLanding: 0 };
    this.falling.push(poo);
    this.watched = poo;
    this.aimCamera(poo);
    return true;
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
    splat.position.copy(point).addScaledVector(normal, lift);
    splat.quaternion.setFromUnitVectors(FACING, normal);
    splat.rotateZ(Math.random() * Math.PI * 2);
    splat.scale.setScalar(0.9 + Math.random() * 0.5);
    splat.receiveShadow = true;
    // The gull shouldn't bump into it.
    splat.raycast = () => {};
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
