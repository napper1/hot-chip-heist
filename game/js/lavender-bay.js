import * as THREE from "three";
import { addRoad, layerMaterial, MeshBuilder } from "./city.js";
import { seededRandom } from "./geo.js";
import { box, fuse, Hideout, lambert, solid } from "./hideout.js";
import { Beams } from "./landmarks.js";
import { buildGrandFig } from "./trees.js";

const FIG = { x: -398, z: -1776, height: 27, girth: 34 };
const BENCH = { x: -398, z: -1770.5 };
// Winding tracks across the slope, as x, z pairs.
const PATHS = [
  [-448, -1793, -436, -1790, -424, -1793, -412, -1789, -402, -1791, -390, -1788, -378, -1792, -366, -1786, -352, -1774],
  [-440, -1780, -428, -1776, -416, -1778, -408, -1767, -398, -1766, -388, -1766, -376, -1770, -364, -1761],
  [-424, -1793, -421, -1785, -428, -1776],
  [-378, -1792, -374, -1781, -376, -1770],
];
const FLOWER_COLOURS = [0xe25b3c, 0xf2b632, 0xc65aa5, 0xf5efe2, 0x8a62c4, 0xee7f9b];
const POST_GAP = 2.6;
export const LAVENDER_CLEARINGS = [[FIG.x, FIG.z, 17]];

export class LavenderBay extends Hideout {
  constructor(scene, landmarks, terrain) {
    super(scene, terrain, FIG.x, FIG.z);
    this.bark = new THREE.MeshLambertMaterial({ color: 0x8a7b68, flatShading: true });
    const garden = new THREE.Group();
    garden.add(this.buildTrunk(), this.buildBench(), this.buildBust(-421, -1786), this.buildBust(-374, -1776));
    landmarks.add(fuse(garden));
    const fig = buildGrandFig(FIG.height, FIG.girth);
    fig.position.copy(this.centre);
    scene.add(fig, this.buildPaths(), this.buildRails(), this.buildFlowers());
    const seat = terrain.heightAt(BENCH.x, BENCH.z);
    this.hide(new THREE.Vector3(BENCH.x, seat + 2.5, BENCH.z), [[-428, -1772], [-370, -1766], [-398, -1750]]);
  }

  // Moreton Bay figs stand on tall fins of root.
  buildTrunk() {
    const trunk = new THREE.Group();
    trunk.add(solid(new THREE.CylinderGeometry(1.1, 2, 12, 11), this.bark, 0, 4, 0));
    const fin = new THREE.Shape();
    fin.moveTo(0, -2);
    fin.lineTo(5.2, -2);
    fin.lineTo(5, 0);
    fin.quadraticCurveTo(2, 0.8, 1.2, 5);
    fin.lineTo(0, 6);
    const root = new THREE.ExtrudeGeometry(fin, { depth: 0.55, bevelEnabled: false }).translate(0, 0, -0.27);
    for (let i = 0; i < 9; i++) {
      const mesh = solid(root, this.bark);
      mesh.rotation.y = i * 0.7 + Math.sin(i * 5) * 0.15;
      mesh.scale.setScalar(0.72 + ((i * 3) % 4) * 0.1);
      trunk.add(mesh);
    }
    trunk.position.copy(this.centre);
    return trunk;
  }

  buildBench() {
    const timber = lambert(0x8b6a45);
    const bench = new THREE.Group();
    bench.add(
      box(4, 0.25, 1.4, timber, 0, 1.2, 0),
      box(0.4, 2.4, 1.2, timber, -1.5, 0, 0),
      box(0.4, 2.4, 1.2, timber, 1.5, 0, 0),
    );
    bench.position.set(BENCH.x, this.terrain.heightAt(BENCH.x, BENCH.z), BENCH.z);
    return bench;
  }

  buildBust(x, z) {
    const bronze = lambert(0x6b5230);
    const bust = new THREE.Group();
    const head = solid(new THREE.SphereGeometry(0.62, 14, 12), bronze, 0, 4.3, 0);
    head.scale.set(0.85, 1.15, 1);
    bust.add(
      box(1.4, 4, 1.4, lambert(0xb8a888), 0, 1, 0),
      solid(new THREE.CylinderGeometry(0.3, 0.75, 0.9, 10), bronze, 0, 3.4, 0),
      head,
    );
    bust.position.set(x, this.terrain.heightAt(x, z), z);
    return bust;
  }

  buildPaths() {
    const paths = new MeshBuilder();
    const sandstone = new THREE.Color(0xcbb086);
    for (const points of PATHS) addRoad(paths, this.terrain, 1.3, points, sandstone, 0.4);
    return paths.build(layerMaterial(-6));
  }

  // Rough bush poles down one side of each path.
  buildRails() {
    const rails = new Beams();
    for (const points of PATHS) {
      const posts = [];
      for (let i = 2; i < points.length; i += 2) {
        const [x0, z0, x1, z1] = points.slice(i - 2, i + 2);
        const length = Math.hypot(x1 - x0, z1 - z0);
        const count = Math.round(length / POST_GAP);
        for (let n = 0; n < count; n++) {
          const x = x0 + ((x1 - x0) * n) / count - ((z1 - z0) / length) * 1.7;
          const z = z0 + ((z1 - z0) * n) / count + ((x1 - x0) / length) * 1.7;
          posts.push(new THREE.Vector3(x, this.terrain.heightAt(x, z), z));
        }
      }
      posts.forEach((post, i) => {
        rails.add(post, new THREE.Vector3(post.x + 0.05, post.y + 1.8, post.z), 0.2);
        if (!i) return;
        for (const height of [0.9, 1.7]) {
          rails.add(posts[i - 1].clone().setY(posts[i - 1].y + height), post.clone().setY(post.y + height), 0.15);
        }
      });
    }
    return rails.build(0x8b6a45);
  }

  buildFlowers() {
    const random = seededRandom(92);
    const spots = PATHS.flatMap((points) => points.flatMap((x, i) => (i % 2 ? [] : [[x, points[i + 1]]])));
    const perSpot = 44;
    const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), lambert(0xffffff), spots.length * perSpot);
    const matrix = new THREE.Matrix4();
    spots.forEach(([x, z], spot) => {
      for (let i = 0; i < perSpot; i++) {
        const angle = random() * Math.PI * 2;
        const reach = 2.3 + random() * 2.6;
        const px = x + Math.cos(angle) * reach;
        const pz = z + Math.sin(angle) * reach;
        const isLeaf = i % 2 === 0;
        const size = isLeaf ? 0.5 + random() * 0.6 : 0.13 + random() * 0.14;
        matrix.makeScale(size, size, size).setPosition(px, this.terrain.heightAt(px, pz) + (isLeaf ? 0.3 : 0.9), pz);
        const index = spot * perSpot + i;
        flowers.setMatrixAt(index, matrix);
        flowers.setColorAt(index, new THREE.Color(isLeaf ? 0x4f7a35 : FLOWER_COLOURS[(spot + (i >> 3)) % FLOWER_COLOURS.length]));
      }
    });
    flowers.castShadow = true;
    return flowers;
  }
}
