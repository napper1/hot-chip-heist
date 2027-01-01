import * as THREE from "three";

export const GRAVITY = 14;
const DRAG = 0.0034;
const STALL_SPEED = 10;
const MAX_ALTITUDE = 620;
const RADIUS = 1.1;
// Ground this far above the bird is a cliff, not a slope to skim up.
const CLIFF = 4;
const MODEL_SCALE = 1.5;

const damp = (current, target, rate, dt) => THREE.MathUtils.lerp(current, target, 1 - Math.exp(-rate * dt));

function wingGeometry(points) {
  const geometry = new THREE.BufferGeometry();
  const positions = [];
  for (let i = 1; i < points.length - 1; i++) positions.push(...points[0], ...points[i], ...points[i + 1]);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function buildModel() {
  const material = (color) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const white = material(0xffffff);
  const grey = material(0xaab4bb);
  const black = material(0x24272a);
  const orange = material(0xe2572b);
  const model = new THREE.Group();
  const add = (parent, geometry, colour, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, colour);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  add(model, new THREE.SphereGeometry(0.2, 16, 12), white).scale.set(1, 0.95, 2.5);
  add(model, new THREE.SphereGeometry(0.15, 14, 10), white, 0, 0.1, -0.5);
  add(model, new THREE.ConeGeometry(0.045, 0.2, 8), orange, 0, 0.08, -0.72).rotation.x = -Math.PI / 2;
  for (const side of [-1, 1]) add(model, new THREE.SphereGeometry(0.024, 8, 6), black, side * 0.11, 0.14, -0.58);
  add(model, wingGeometry([[0, 0.02, 0.3], [-0.2, 0, 0.82], [0, 0.02, 0.88], [0.2, 0, 0.82]]), white);

  const wings = [-1, 1].map((side) => {
    const inner = new THREE.Group();
    inner.position.set(side * 0.12, 0.08, -0.1);
    add(inner, wingGeometry([[0, 0, -0.24], [side * 0.72, 0, -0.34], [side * 0.72, 0, 0.1], [0, 0, 0.26]]), grey);
    const outer = new THREE.Group();
    outer.position.x = side * 0.72;
    add(outer, wingGeometry([[0, 0, -0.34], [side * 0.55, 0, -0.2], [side * 0.5, 0, 0.05], [0, 0, 0.1]]), grey);
    add(outer, wingGeometry([[side * 0.55, 0, -0.2], [side * 0.92, 0, 0.12], [side * 0.5, 0, 0.05]]), black);
    inner.add(outer);
    model.add(inner);
    return { side, inner, outer };
  });
  model.scale.setScalar(MODEL_SCALE);
  return { model, wings };
}

// The nearest surface along a ray, with its normal facing back at the start.
export function castSolid(raycaster, solids, origin, direction, distance) {
  raycaster.set(origin, direction);
  raycaster.far = distance;
  const [hit] = raycaster.intersectObjects(solids, true);
  if (!hit) return null;
  const normal = hit.face.normal.clone();
  if (hit.instanceId !== undefined) {
    const matrix = new THREE.Matrix4();
    hit.object.getMatrixAt(hit.instanceId, matrix);
    normal.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(matrix));
  }
  normal.transformDirection(hit.object.matrixWorld);
  if (normal.dot(direction) > 0) normal.negate();
  return { point: hit.point, normal, object: hit.object };
}

export class Bird {
  position = new THREE.Vector3();
  velocity = new THREE.Vector3();
  flapPhase = 0;
  flapStrength = 0;
  tuck = 0;

  constructor(scene, collider, landmarks) {
    this.collider = collider;
    this.landmarks = landmarks;
    this.raycaster = new THREE.Raycaster();
    const { model, wings } = buildModel();
    this.model = model;
    this.model.rotation.order = "YXZ";
    this.wings = wings;
    scene.add(model);
  }

  reset(position, yaw) {
    this.position.copy(position);
    this.yaw = yaw;
    this.pitch = 0;
    this.bank = 0;
    this.speed = 24;
  }

  forward() {
    const level = Math.cos(this.pitch);
    return new THREE.Vector3(Math.sin(this.yaw) * level, Math.sin(this.pitch), -Math.cos(this.yaw) * level);
  }

  // Returns "wall", "roof", "ground", "water" or null.
  update(dt, controls, lift) {
    const { climb, turn, flap, dive } = controls;
    const stalled = this.speed < STALL_SPEED;
    const restingPitch = flap ? 0.1 : -0.06;
    let targetPitch = climb ? climb * (climb > 0 ? 0.75 : 0.95) : restingPitch;
    if (dive) targetPitch = Math.min(targetPitch, -0.85);
    if (stalled) targetPitch = Math.min(targetPitch, -0.4);
    this.pitch = damp(this.pitch, targetPitch, stalled ? 1.8 : 2.6, dt);
    this.bank = damp(this.bank, turn * 1.05, turn ? 3.6 : 4.5, dt);
    this.yaw += Math.min(1.15, (GRAVITY * 1.3) / Math.max(this.speed, 14)) * Math.tan(this.bank) * dt;

    this.tuck = damp(this.tuck, dive ? 1 : 0, 5, dt);
    this.flapStrength = damp(this.flapStrength, flap && !dive ? 1 : 0, 6, dt);
    const thrust = this.flapStrength * Math.max(0, 13 - this.speed * 0.28);
    const drag = DRAG * this.speed ** 2 * (1 - this.tuck * 0.45) * (1 + Math.abs(this.bank) * 0.3);
    this.speed = Math.max(5, this.speed + (thrust - drag - Math.sin(this.pitch) * GRAVITY) * dt);

    this.velocity.copy(this.forward()).multiplyScalar(this.speed);
    this.velocity.y += lift * (1 - this.tuck) - Math.max(0, STALL_SPEED + 2 - this.speed) * 0.7;
    if (this.position.y > MAX_ALTITUDE) this.velocity.y = Math.min(this.velocity.y, -2);

    const contact = this.move(dt);
    this.animate(dt);
    return contact;
  }

  move(dt) {
    const travel = this.velocity.length() * dt;
    const direction = this.velocity.clone().normalize();
    const hit = castSolid(this.raycaster, [this.landmarks], this.position, direction, travel + RADIUS);
    let contact = null;
    let wallNormal = this.collider.wallNormal;
    if (hit) {
      const normal = hit.normal;
      this.velocity.addScaledVector(normal, -this.velocity.dot(normal));
      this.position.copy(hit.point).addScaledVector(normal, RADIUS + 0.1);
      contact = normal.y > 0.6 ? "roof" : "wall";
      wallNormal = normal;
    }
    this.position.addScaledVector(this.velocity, dt);

    const buildingContact = this.collider.resolve(this.position, RADIUS);
    if (buildingContact) {
      contact = buildingContact;
      wallNormal = this.collider.wallNormal;
    }
    const floor = this.collider.floorAt(this.position.x, this.position.z);
    if (floor - this.position.y > CLIFF) {
      this.position.x -= this.velocity.x * dt;
      this.position.z -= this.velocity.z * dt;
      contact = "wall";
      wallNormal = new THREE.Vector3(-this.velocity.x, 0, -this.velocity.z).normalize();
    } else if (this.position.y < floor + RADIUS) {
      this.position.y = floor + RADIUS;
      contact ??= floor > 0 ? "ground" : "water";
    }
    if (contact === "wall") {
      this.speed = Math.max(13, this.speed * Math.exp(-3 * dt));
      this.glanceOff(wallNormal, dt);
    } else if (contact) this.pitch = Math.max(this.pitch, 0.03);
    return contact;
  }

  // Swings the bird along the wall so it never sticks nose-first.
  glanceOff(normal, dt) {
    const heading = Math.atan2(normal.x, -normal.z);
    const away = Math.atan2(Math.sin(heading - this.yaw), Math.cos(heading - this.yaw));
    if (Math.abs(away) > Math.PI / 2 - 0.15) this.yaw += Math.sign(away) * 5 * dt;
  }

  // Height of the tallest thing within about 120 m.
  skylineAt(x, z) {
    const down = new THREE.Vector3(0, -1, 0);
    let top = this.collider.roofAt(x, z);
    for (const radius of [0, 20, 45, 80, 120]) {
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
        const px = x + Math.sin(angle) * radius;
        const pz = z + Math.cos(angle) * radius;
        this.raycaster.set(new THREE.Vector3(px, MAX_ALTITUDE, pz), down);
        this.raycaster.far = MAX_ALTITUDE;
        const [hit] = this.raycaster.intersectObject(this.landmarks, true);
        top = Math.max(top, this.collider.roofAt(px, pz), hit ? hit.point.y : 0);
      }
    }
    return top;
  }

  animate(dt) {
    this.flapPhase += dt * (7 + this.flapStrength * 7);
    const beat = Math.sin(this.flapPhase);
    const lag = Math.sin(this.flapPhase - 0.9);
    const glide = 1 - this.flapStrength;
    for (const { side, inner, outer } of this.wings) {
      inner.rotation.z = side * (0.14 * glide + beat * (0.02 + 0.62 * this.flapStrength));
      outer.rotation.z = side * (-0.2 * glide + lag * (0.02 + 0.5 * this.flapStrength));
      inner.rotation.y = side * -0.55 * this.tuck;
      outer.rotation.y = side * -0.95 * this.tuck;
    }
    this.model.position.copy(this.position);
    this.model.rotation.set(this.pitch, -this.yaw, -this.bank);
  }
}
