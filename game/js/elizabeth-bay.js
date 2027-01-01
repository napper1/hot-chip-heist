import * as THREE from "three";
import { seededRandom } from "./geo.js";
import { boulder, fuse, Hideout, lambert, solid } from "./hideout.js";

const POND = { x: 1272, z: 1089, width: 7.5, length: 15 };
const BRIDGE = { span: 20, opening: 9, arch: 5.6, width: 4.5 };
const KOI = 14;
const KOI_COLOURS = [0xe8641f, 0xf3efe4, 0xf0a030, 0xd8401c];
export const RESERVE_CLEARINGS = [[1272, 1080, 11], [1272, 1098, 11]];

// A stone bridge with a round arch, seen side on.
function bridgeShape() {
  const { span, opening, arch } = BRIDGE;
  const shape = new THREE.Shape();
  shape.moveTo(-span / 2, -4);
  shape.lineTo(-opening / 2, -4);
  shape.lineTo(-opening / 2, arch - opening / 2);
  shape.absarc(0, arch - opening / 2, opening / 2, Math.PI, 0, true);
  shape.lineTo(opening / 2, -4);
  shape.lineTo(span / 2, -4);
  shape.lineTo(span / 2, 2.6);
  shape.quadraticCurveTo(span / 4, arch + 1.3, 0, arch + 1.3);
  shape.quadraticCurveTo(-span / 4, arch + 1.3, -span / 2, 2.6);
  return shape;
}

export class ElizabethBay extends Hideout {
  constructor(scene, landmarks, terrain) {
    super(scene, terrain, POND.x, POND.z);
    // The hill falls away to the east, so the pond sits level with its uphill edge.
    this.waterLevel = terrain.heightAt(POND.x - POND.width, POND.z + 6) + 0.2;
    this.stone = new THREE.MeshLambertMaterial({ color: 0xbfa67e, flatShading: true });
    const reserve = new THREE.Group();
    reserve.add(this.buildWater(), this.buildBanks(), this.buildBridge());
    landmarks.add(fuse(reserve));
    this.koi = this.buildKoi();
    scene.add(this.koi, this.buildLilies());
    this.hide(new THREE.Vector3(POND.x, this.waterLevel + 1.5, POND.z), [[1266, 1064], [1290, 1094], [1278, 1118]]);
    this.treasure.add(solid(new THREE.CylinderGeometry(1.5, 1.7, 0.7, 9), this.stone, POND.x, this.waterLevel + 0.1, POND.z));
    this.animate();
  }

  buildWater() {
    const water = solid(new THREE.CircleGeometry(1, 40), lambert(0x35655f), POND.x, this.waterLevel, POND.z);
    water.rotation.x = -Math.PI / 2;
    water.scale.set(POND.width, POND.length, 1);
    water.castShadow = false;
    return water;
  }

  buildBanks() {
    const banks = new THREE.Group();
    const ring = new THREE.CylinderGeometry(1.04, 1.1, 6, 40, 1, true);
    const wall = solid(ring, this.stone, POND.x, this.waterLevel - 2.8, POND.z);
    wall.scale.set(POND.width, 1, POND.length);
    banks.add(wall);
    for (let i = 0; i < 34; i++) {
      const angle = (i / 34) * Math.PI * 2;
      const x = POND.x + Math.cos(angle) * (POND.width + 0.4);
      const z = POND.z + Math.sin(angle) * (POND.length + 0.4);
      const size = 0.7 + ((i * 5) % 4) * 0.15;
      banks.add(boulder(i, [size * 1.5, size * 0.8, size * 1.4], this.stone, x, this.waterLevel + 0.1, z));
    }
    return banks;
  }

  buildBridge() {
    const { width } = BRIDGE;
    const geometry = new THREE.ExtrudeGeometry(bridgeShape(), { depth: width, bevelEnabled: false, curveSegments: 14 });
    return solid(geometry, this.stone, POND.x, this.waterLevel, POND.z - width / 2);
  }

  buildKoi() {
    const random = seededRandom(88);
    const body = new THREE.SphereGeometry(1, 10, 6).scale(0.28, 0.06, 0.9);
    const koi = new THREE.InstancedMesh(body, lambert(0xffffff), KOI);
    koi.frustumCulled = false;
    this.swimmers = Array.from({ length: KOI }, (_, i) => {
      koi.setColorAt(i, new THREE.Color(KOI_COLOURS[i % KOI_COLOURS.length]));
      return { reach: 0.3 + random() * 0.55, pace: (0.12 + random() * 0.16) * (i % 2 ? 1 : -1), start: random() * Math.PI * 2 };
    });
    return koi;
  }

  buildLilies() {
    const random = seededRandom(7);
    const pad = new THREE.CircleGeometry(1, 14, 0.3, Math.PI * 2 - 0.6).rotateX(-Math.PI / 2);
    const lilies = new THREE.InstancedMesh(pad, lambert(0x5d8a3c), 26);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < lilies.count; i++) {
      const angle = (i % 2 ? 0.5 : 1.5) * Math.PI + (random() - 0.5) * 1.7;
      const reach = 0.65 + random() * 0.25;
      const size = 0.6 + random() * 0.6;
      matrix.makeRotationY(random() * 6).scale(new THREE.Vector3(size, 1, size)).setPosition(
        POND.x + Math.cos(angle) * POND.width * reach,
        this.waterLevel + 0.09 + i * 0.002,
        POND.z + Math.sin(angle) * POND.length * reach,
      );
      lilies.setMatrixAt(i, matrix);
    }
    return lilies;
  }

  animate() {
    const matrix = new THREE.Matrix4();
    this.swimmers.forEach(({ reach, pace, start }, i) => {
      const angle = start + this.clock * pace;
      const x = Math.cos(angle) * POND.width * reach;
      const z = Math.sin(angle) * POND.length * reach;
      const ahead = Math.sign(pace);
      const heading = Math.atan2(-Math.sin(angle) * POND.width * ahead, Math.cos(angle) * POND.length * ahead);
      matrix.makeRotationY(heading + Math.sin(this.clock * 5 + start) * 0.15).setPosition(POND.x + x, this.waterLevel + 0.04, POND.z + z);
      this.koi.setMatrixAt(i, matrix);
    });
    this.koi.instanceMatrix.needsUpdate = true;
  }
}
