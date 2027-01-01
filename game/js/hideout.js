import * as THREE from "three";
import { buildPacket } from "./chips.js";
import { seededRandom } from "./geo.js";
import { Beams } from "./landmarks.js";

const AWAKE_RADIUS = 250;
const CHIPS_PER_CRUMB = 7;

export const lambert = (colour) => new THREE.MeshLambertMaterial({ color: colour });

export function solid(geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function box(width, height, depth, material, x, y, z) {
  return solid(new THREE.BoxGeometry(width, height, depth), material, x, y, z);
}

// A lumpy boulder with flat faces, sized by its half widths.
export function boulder(seed, [width, height, depth], material, x, y, z) {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const { position } = geometry.attributes;
  const corner = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    corner.fromBufferAttribute(position, i);
    // The same corner appears in several faces, so its shift depends only on where it is.
    const shift = Math.sin(corner.x * 12.9 + corner.y * 78.2 + corner.z * 37.7 + seed) * 0.14;
    corner.multiplyScalar(1 + shift);
    position.setXYZ(i, corner.x * width, corner.y * height, corner.z * depth);
  }
  geometry.computeVertexNormals();
  return solid(geometry, material, x, y, z);
}

// Bakes a group's plain meshes into one mesh per colour, to save draw calls.
export function fuse(group) {
  group.updateMatrixWorld(true);
  const fused = new THREE.Group();
  const batches = new Map();
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { material } = mesh;
    if (mesh.isInstancedMesh || Array.isArray(material)) {
      const copy = mesh.clone();
      mesh.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
      fused.add(copy);
      return;
    }
    const key = `${material.color.getHex()},${material.flatShading}`;
    if (!batches.has(key)) batches.set(key, { material, positions: [], normals: [] });
    const batch = batches.get(key);
    const baked = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld);
    for (const value of baked.attributes.position.array) batch.positions.push(value);
    for (const value of baked.attributes.normal.array) batch.normals.push(value);
  });
  for (const { material, positions, normals } of batches.values()) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    fused.add(solid(geometry, material));
  }
  fused.updateMatrixWorld(true);
  return fused;
}

// A secret place with a packet of chips that only shows during its quest.
export class Hideout {
  centre = new THREE.Vector3();
  prize = new THREE.Vector3();
  treasure = new THREE.Group();
  clock = 0;

  constructor(scene, terrain, x, z) {
    this.scene = scene;
    this.terrain = terrain;
    this.centre.set(x, terrain.heightAt(x, z), z);
    this.treasure.visible = false;
    scene.add(this.treasure);
  }

  // Crumbs are scatters of dropped chips, as [x, z].
  hide(prize, crumbs) {
    this.prize.copy(prize);
    this.packet = buildPacket();
    this.packet.scale.setScalar(0.34);
    this.packet.position.copy(prize);
    this.treasure.add(this.packet, this.buildCrumbs(crumbs));
  }

  buildCrumbs(spots) {
    const random = seededRandom(17);
    const crumbs = new Beams();
    for (const [x, z] of spots) {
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
  }

  update(dt, gull) {
    if (gull.distanceTo(this.centre) > AWAKE_RADIUS) return;
    this.clock += dt;
    this.packet.rotation.y = this.clock * 0.7;
    this.animate(dt, gull);
  }

  animate() {}
}
