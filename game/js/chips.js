import * as THREE from "three";
import { GROUND_Y, project } from "./geo.js";

const COLLECT_RADIUS = 11;
const LOCATIONS = [
  ["Opera House forecourt", 151.2148, -33.85816, 12],
  ["Under the Harbour Bridge", 151.21068, -33.85228, 28],
  ["Top of the Harbour Bridge", 151.21068, -33.85228, 146],
  ["Luna Park", 151.2098, -33.8478, 26],
  ["Circular Quay", 151.2111, -33.8604, 16],
  ["Fort Denison", 151.22566, -33.85475, 26],
  ["Mrs Macquarie's Chair", 151.2226, -33.8597, 16],
  ["Royal Botanic Garden", 151.2165, -33.864, 16],
  ["Hyde Park", 151.2118, -33.871, 16],
  ["Sydney Tower", 151.20925, -33.8705, 282],
  ["Darling Harbour", 151.2005, -33.8705, 19],
  ["Barangaroo Reserve", 151.201, -33.8572, 20],
  ["Pirrama Park, Pyrmont", 151.1915, -33.8642, 16],
  ["Anzac Bridge", 151.18542, -33.86914, 60],
  ["Sydney Fish Market", 151.1905, -33.8743, 16],
  ["Jubilee Park, Glebe", 151.1787, -33.8737, 16],
  ["Powerhouse Museum, Ultimo", 151.1995, -33.8784, 20],
];

export function buildPacket() {
  const packet = new THREE.Group();
  const red = new THREE.MeshLambertMaterial({ color: 0xd8352a });
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const gold = new THREE.MeshLambertMaterial({ color: 0xf6c445, emissive: 0x6b4700 });
  for (let i = 0; i < 6; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3.4, 2), i % 2 ? white : red);
    stripe.position.x = (i - 2.5) * 0.7;
    packet.add(stripe);
  }
  for (let i = 0; i < 14; i++) {
    const chip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.6, 0.42), gold);
    chip.position.set(((i % 7) - 3) * 0.56, 2 + (i % 3) * 0.35, i < 7 ? -0.45 : 0.45);
    chip.rotation.z = ((i % 5) - 2) * 0.09;
    packet.add(chip);
  }
  return packet;
}

function buildBeam() {
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.6, 1.6, 500, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffc83d, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, fog: false }),
  );
  beam.position.y = 255;
  return beam;
}

export class ChipHunt {
  group = new THREE.Group();

  constructor(scene, collider) {
    scene.add(this.group);
    this.packets = LOCATIONS.map(([name, lon, lat, height]) => {
      const { x, z } = project(lon, lat);
      const packet = buildPacket().add(buildBeam());
      const hill = Math.max(0, collider.floorAt(x, z) - GROUND_Y);
      packet.position.set(x, Math.max(height + hill, collider.roofAt(x, z) + 7), z);
      this.group.add(packet);
      return { name, packet };
    });
    this.reset();
  }

  get total() {
    return this.packets.length;
  }

  get remaining() {
    return this.packets.filter(({ packet }) => packet.visible);
  }

  reset() {
    for (const { packet } of this.packets) packet.visible = true;
  }

  nearest(position) {
    return this.remaining
      .map((chips) => ({ ...chips, distance: chips.packet.position.distanceTo(position) }))
      .sort((a, b) => a.distance - b.distance)[0];
  }

  update(dt, position) {
    for (const { packet } of this.packets) packet.rotation.y += dt * 1.4;
    const nearest = this.nearest(position);
    if (!nearest || nearest.distance > COLLECT_RADIUS) return null;
    nearest.packet.visible = false;
    return nearest;
  }
}
