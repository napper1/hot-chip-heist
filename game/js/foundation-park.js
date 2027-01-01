import * as THREE from "three";
import { boulder, box, fuse, Hideout, lambert } from "./hideout.js";

const CENTRE = { x: -460.5, z: -189.5 };
// Turns the row of houses to run along the cliff, with the harbour side in front.
const FACING = 0.841;
const ROOM = 7;
const ROOMS_PER_ROW = 4;
const STEP_UP = 3;
const DINING_ROOM = 2;
export const RUINS_CLEARINGS = [[CENTRE.x, CENTRE.z, 16]];

export class FoundationPark extends Hideout {
  constructor(scene, landmarks, terrain) {
    super(scene, terrain, CENTRE.x, CENTRE.z);
    this.sandstone = new THREE.MeshLambertMaterial({ color: 0xc79a62, flatShading: true });
    this.steel = lambert(0x4b5358);
    const ruins = new THREE.Group();
    ruins.position.copy(this.centre);
    ruins.rotation.y = FACING;
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < ROOMS_PER_ROW; i++) ruins.add(this.buildRoom(row, i));
    }
    ruins.add(...this.buildCliff());
    landmarks.add(fuse(ruins));
    const plate = new THREE.Vector3(this.roomX(DINING_ROOM), this.floorOf(1) + 4.4, -ROOM / 2);
    this.hide(ruins.localToWorld(plate), [[-444, -194], [-452, -172], [-437, -180]]);
  }

  roomX(i) {
    return (i - (ROOMS_PER_ROW - 1) / 2) * ROOM;
  }

  floorOf(row) {
    return 1 + row * STEP_UP;
  }

  // The back row of houses stands a storey higher, against the cliff.
  buildRoom(row, i) {
    const room = new THREE.Group();
    const depth = 7;
    room.position.set(this.roomX(i), this.floorOf(row), row ? -ROOM / 2 : ROOM / 2);
    const broken = (n) => 1.3 + ((row * 5 + i * 3 + n * 7) % 5) * 0.45;
    const wall = 0.6;
    const half = ROOM / 2;
    room.add(box(ROOM, depth, ROOM, lambert(0xa8947a), 0, -depth / 2, 0));
    // Each side wall is two stubs of different heights, like a wall that fell.
    for (const [n, z] of [[0, -half / 2], [1, half / 2]]) {
      const height = broken(n);
      room.add(box(wall, height, half, this.sandstone, -half, height / 2, z));
    }
    if (i === ROOMS_PER_ROW - 1) room.add(box(wall, broken(2), ROOM, this.sandstone, half, broken(2) / 2, 0));
    for (const side of [-1, 1]) {
      const height = broken(side + 3) * 0.7;
      room.add(box(2.3, height, wall, this.sandstone, side * 2.35, height / 2, half));
    }
    if (row && i === DINING_ROOM) room.add(...this.buildTable());
    else if ((row + i) % 2) room.add(...this.buildDresser());
    else room.add(...this.buildChair(0.5, -0.5, 1.3));
    return room;
  }

  buildTable() {
    const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => box(0.22, 2.6, 0.22, this.steel, x * 1.9, 1.3, z * 1.1));
    return [box(4.4, 0.25, 2.8, this.steel, 0, 2.7, 0), ...legs, ...this.buildChair(-2.4, 2.2, 1), ...this.buildChair(2.4, -2.2, 1)];
  }

  buildChair(x, z, size) {
    const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dz]) => (
      box(0.16, 1.5 * size, 0.16, this.steel, x + dx * 0.6 * size, 0.75 * size, z + dz * 0.6 * size)
    ));
    return [
      box(1.4 * size, 0.18, 1.4 * size, this.steel, x, 1.5 * size, z),
      box(1.4 * size, 1.9 * size, 0.16, this.steel, x, 2.5 * size, z - 0.65 * size),
      ...legs,
    ];
  }

  buildDresser() {
    return [
      box(3, 1.7, 1, this.steel, 0.6, 0.85, -2.3),
      box(3, 0.15, 0.7, this.steel, 0.6, 2.7, -2.5),
      box(3, 0.15, 0.7, this.steel, 0.6, 3.6, -2.5),
      box(0.15, 2.1, 0.7, this.steel, -0.85, 2.7, -2.5),
      box(0.15, 2.1, 0.7, this.steel, 2.05, 2.7, -2.5),
    ];
  }

  buildCliff() {
    return Array.from({ length: 21 }, (_, i) => {
      const layer = Math.floor(i / 7);
      const size = [3.4, 2.5, 2.6 - layer * 0.3];
      return boulder(i + 20, size, this.sandstone, ((i % 7) - 3) * 4.6 + (layer % 2) * 1.6, 2.5 + layer * 3, -ROOM - 2.4);
    });
  }
}
