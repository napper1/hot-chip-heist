import * as THREE from "three";
import { seededRandom } from "./geo.js";

const TILE_SIZE = 250;
const DETAIL_DISTANCE = 340;
const DISTANT = 1300;
const TEXTURE_SIZE = 256;
const UP = new THREE.Vector3(0, 1, 0);

// Shapes are one unit tall. Puffs are [x, y, z, radius] clumps of leaves.
const SPECIES = [
  {
    name: "fig",
    share: 0.5,
    height: [7, 12],
    hue: [0.22, 0.28],
    saturation: 0.58,
    lightness: [0.15, 0.23],
    bark: 0x7a6a58,
    trunk: { radius: 0.036, fork: 0.32 },
    puffs: [
      [0, 0.77, 0, 0.23], [0.27, 0.6, 0.08, 0.2], [0.07, 0.64, 0.27, 0.21], [-0.23, 0.63, 0.19, 0.2],
      [-0.27, 0.57, -0.11, 0.19], [-0.03, 0.65, -0.27, 0.21], [0.22, 0.68, -0.18, 0.19],
    ],
    leavesPerPuff: 22,
    crown: { y: 0.64, width: 0.45, height: 0.34 },
  },
  {
    name: "gum",
    share: 0.44,
    height: [9, 15],
    hue: [0.19, 0.24],
    saturation: 0.45,
    lightness: [0.18, 0.26],
    bark: 0xcfc3b0,
    trunk: { radius: 0.026, fork: 0.38 },
    puffs: [
      [0.03, 0.87, 0.02, 0.14], [0.2, 0.72, 0.05, 0.13], [-0.14, 0.77, 0.12, 0.14],
      [-0.19, 0.61, -0.06, 0.12], [0.06, 0.7, -0.19, 0.14], [0.1, 0.57, 0.19, 0.11],
    ],
    leavesPerPuff: 22,
    crown: { y: 0.72, width: 0.28, height: 0.28 },
  },
  {
    name: "pine",
    share: 0.06,
    height: [14, 21],
    hue: [0.27, 0.31],
    saturation: 0.5,
    lightness: [0.1, 0.14],
    bark: 0x6b5a4a,
    trunk: { radius: 0.016, fork: 0.97 },
    tiers: 13,
    firstTier: 0.16,
    crown: { y: 0.55, width: 0.17, height: 0.45 },
  },
];

class TreeShape {
  positions = [];
  normals = [];
  uvs = [];
  colours = [];
  indices = [];

  vertex(position, normal, u, v, shade) {
    this.positions.push(...position);
    this.normals.push(...normal);
    this.uvs.push(u, v);
    this.colours.push(shade, shade, shade);
    return this.positions.length / 3 - 1;
  }

  // Wound both ways, so neither side has its soft normals flipped.
  card(centre, across, along, normalAt, shadeAt) {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => {
      const point = centre.clone().addScaledVector(across, s).addScaledVector(along, t);
      return this.vertex(point, normalAt(point), (s + 1) / 2, (t + 1) / 2, shadeAt(point));
    });
    const [a, b, c, d] = corners;
    this.indices.push(a, b, c, a, c, d, a, c, b, a, d, c);
  }

  limb(from, to, startRadius, endRadius, sides) {
    const axis = to.clone().sub(from).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(UP, axis);
    const first = this.positions.length / 3;
    for (let i = 0; i <= sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      const normal = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)).applyQuaternion(turn);
      this.vertex(from.clone().addScaledVector(normal, startRadius), normal, 0, 0, 1);
      this.vertex(to.clone().addScaledVector(normal, endRadius), normal, 0, 0, 1);
    }
    for (let i = first; i < first + sides * 2; i += 2) this.indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

function between([low, high], amount) {
  return low + (high - low) * amount;
}

function leafyCrown({ puffs, crown }, leavesPerPuff, leafScale, random) {
  const shape = new TreeShape();
  const middle = new THREE.Vector3(0, crown.y - crown.height * 0.4, 0);
  const shadeAt = ({ x, y, z }) => {
    const depth = Math.hypot(x / crown.width, (y - crown.y) / crown.height, z / crown.width);
    const rise = (y - crown.y) / crown.height;
    return THREE.MathUtils.clamp(0.35 + depth * 0.45 + rise * 0.3, 0.3, 1.15);
  };
  for (const [x, y, z, radius] of puffs) {
    const centre = new THREE.Vector3(x, y, z);
    const normalAt = (point) => point.clone().sub(centre).normalize()
      .add(point.clone().sub(middle).normalize()).normalize();
    for (let i = 0; i < leavesPerPuff; i++) {
      const height = 1 - (2 * (i + 0.5)) / leavesPerPuff;
      const angle = i * 2.4 + random();
      const ring = Math.sqrt(1 - height * height);
      const outward = new THREE.Vector3(Math.cos(angle) * ring, height, Math.sin(angle) * ring);
      const facing = outward.clone()
        .add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.5)).normalize();
      const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), facing);
      const spin = random() * Math.PI * 2;
      const size = radius * leafScale * (0.5 + random() * 0.2);
      const across = new THREE.Vector3(Math.cos(spin), Math.sin(spin), 0).applyQuaternion(turn).multiplyScalar(size);
      const along = new THREE.Vector3(-Math.sin(spin), Math.cos(spin), 0).applyQuaternion(turn).multiplyScalar(size);
      shape.card(centre.clone().addScaledVector(outward, radius * 0.72), across, along, normalAt, shadeAt);
    }
  }
  return shape.build();
}

// Norfolk Island pines, with flat tiers of branches up a straight trunk.
function tieredCrown({ crown, firstTier }, tiers, random) {
  const shape = new TreeShape();
  for (let tier = 0; tier < tiers; tier++) {
    const rise = tier / (tiers - 1);
    const y = firstTier + rise * (0.95 - firstTier);
    const reach = crown.width * (1 - rise * 0.86);
    for (let i = 0; i < 6; i++) {
      const angle = ((i + random() * 0.4) / 6) * Math.PI * 2 + tier * 0.5;
      const outward = new THREE.Vector3(Math.cos(angle), 0.16, Math.sin(angle)).normalize();
      const side = new THREE.Vector3(-Math.sin(angle), i % 2 ? 0.55 : -0.55, Math.cos(angle)).normalize();
      const normalAt = ({ x, z }) => new THREE.Vector3(x / crown.width, 0.7, z / crown.width).normalize();
      const shadeAt = ({ x, z }) => 0.45 + 0.6 * Math.min(1, Math.hypot(x, z) / reach);
      const centre = new THREE.Vector3(0, y, 0).addScaledVector(outward, reach * 0.5);
      shape.card(centre, side.multiplyScalar(reach * 0.5), outward.clone().multiplyScalar(reach * 0.56), normalAt, shadeAt);
    }
  }
  return shape.build();
}

function woodGeometry({ trunk, puffs = [] }, sides, hasBranches) {
  const shape = new TreeShape();
  const fork = new THREE.Vector3(0, trunk.fork, 0);
  const forkRadius = puffs.length ? trunk.radius * 0.7 : 0.002;
  shape.limb(new THREE.Vector3(0, -0.06, 0), fork, trunk.radius * 1.2, forkRadius, sides);
  if (!hasBranches) return shape.build();
  for (const [x, y, z] of puffs) {
    shape.limb(fork.clone().setY(trunk.fork - 0.05), new THREE.Vector3(x, y, z), forkRadius * 0.85, trunk.radius * 0.15, 4);
  }
  return shape.build();
}

// A soft lump standing in for any crown from afar.
function distantCrown() {
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const { position, normal } = geometry.attributes;
  const point = new THREE.Vector3();
  const colours = [];
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    const shade = 0.8 + point.y * 0.2;
    colours.push(shade, shade, shade);
    point.y += 0.5;
    point.normalize();
    normal.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  return geometry;
}

function canvasTexture(paint) {
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  paint(canvas.getContext("2d"));
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

function paintLeaf(ctx, x, y, angle, length, width, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(width, length * 0.45, 0, length);
  ctx.quadraticCurveTo(-width, length * 0.45, 0, 0);
  ctx.fill();
  ctx.restore();
}

function paintSpray(ctx, name, colourOf) {
  const random = seededRandom(31);
  const half = TEXTURE_SIZE / 2;
  if (name === "pine") {
    for (let y = 4; y < TEXTURE_SIZE - 8; y += 5) {
      const reach = (half - 8) * Math.min(1, (TEXTURE_SIZE - y) / 120) * (0.8 + random() * 0.2);
      for (const side of [-1, 1]) paintLeaf(ctx, half, y, -side * 1.05, reach, 9, colourOf(random()));
    }
    return;
  }
  const isGum = name === "gum";
  for (let i = 0; i < (isGum ? 150 : 170); i++) {
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random()) * half * 0.78;
    const length = isGum ? 34 + random() * 16 : 22 + random() * 12;
    const x = half + Math.cos(angle) * distance;
    const y = half + Math.sin(angle) * distance;
    paintLeaf(ctx, x, y, angle - Math.PI / 2 + (random() - 0.5) * 2, length * 0.8, isGum ? 8 : 13, colourOf(random()));
  }
}

function leafMaterial(name) {
  const fill = (ctx, colour) => {
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  };
  const map = canvasTexture((ctx) => {
    fill(ctx, "#cccccc");
    paintSpray(ctx, name, (tone) => `hsl(70 12% ${62 + tone * 36}%)`);
  });
  map.colorSpace = THREE.SRGBColorSpace;
  const alphaMap = canvasTexture((ctx) => {
    fill(ctx, "#000000");
    paintSpray(ctx, name, () => "#ffffff");
  });
  return new THREE.MeshLambertMaterial({ map, alphaMap, alphaTest: 0.4, alphaToCoverage: true, vertexColors: true });
}

function buildKit(species) {
  const random = seededRandom(17);
  const { tiers, leavesPerPuff } = species;
  const material = leafMaterial(species.name);
  // Shrunken textures blur the leaves, so a lower cutoff keeps distant crowns full.
  const sparseMaterial = material.clone();
  sparseMaterial.alphaTest = 0.15;
  return {
    leaves: tiers ? tieredCrown(species, tiers, random) : leafyCrown(species, leavesPerPuff, 1, random),
    sparseLeaves: tiers ? tieredCrown(species, 7, random) : leafyCrown(species, 6, 1.65, random),
    wood: woodGeometry(species, 7, true),
    plainWood: woodGeometry(species, 3, false),
    leafMaterial: material,
    sparseMaterial,
    woodMaterial: new THREE.MeshLambertMaterial({ color: species.bark }),
  };
}

function pickSpecies(random) {
  let roll = random();
  return SPECIES.find(({ share }) => (roll -= share) < 0) ?? SPECIES[0];
}

function instances(geometry, material, matrices, colours) {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  colours?.forEach((colour, i) => mesh.setColorAt(i, colour));
  mesh.castShadow = true;
  return mesh;
}

// Placed relative to the tile centre, which is where LOD measures from.
function plant([x, z], species, centre, terrain, random) {
  const height = between(species.height, random());
  const girth = height * (0.85 + random() * 0.3);
  const lean = species.tiers ? 0 : 0.1;
  const rotation = new THREE.Euler((random() - 0.5) * lean, random() * Math.PI * 2, (random() - 0.5) * lean);
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(x, terrain.heightAt(x, z), z).sub(centre),
    new THREE.Quaternion().setFromEuler(rotation),
    new THREE.Vector3(girth, height, girth),
  );
  const { crown } = species;
  const crownMatrix = new THREE.Matrix4().makeScale(crown.width, crown.height, crown.width)
    .setPosition(0, crown.y, 0).premultiply(matrix);
  return {
    matrix,
    crownMatrix,
    colour: new THREE.Color().setHSL(
      between(species.hue, random()),
      species.saturation,
      between(species.lightness, random()),
    ),
  };
}

function buildTile(spots, terrain, kits, blob, random) {
  const [firstX, firstZ] = spots[0];
  const x = (Math.floor(firstX / TILE_SIZE) + 0.5) * TILE_SIZE;
  const z = (Math.floor(firstZ / TILE_SIZE) + 0.5) * TILE_SIZE;
  const centre = new THREE.Vector3(x, terrain.heightAt(x, z), z);
  const planted = new Map(SPECIES.map((species) => [species, []]));
  for (const spot of spots) {
    const species = pickSpecies(random);
    planted.get(species).push(plant(spot, species, centre, terrain, random));
  }

  const near = new THREE.Group();
  const middle = new THREE.Group();
  for (const [species, trees] of planted) {
    if (!trees.length) continue;
    const { leaves, sparseLeaves, wood, plainWood, leafMaterial, sparseMaterial, woodMaterial } = kits.get(species);
    const matrices = trees.map(({ matrix }) => matrix);
    const colours = trees.map(({ colour }) => colour);
    near.add(instances(leaves, leafMaterial, matrices, colours), instances(wood, woodMaterial, matrices));
    middle.add(instances(sparseLeaves, sparseMaterial, matrices, colours), instances(plainWood, woodMaterial, matrices));
  }
  const everyTree = [...planted.values()].flat();
  const far = instances(
    blob.geometry,
    blob.material,
    everyTree.map(({ crownMatrix }) => crownMatrix),
    everyTree.map(({ colour }) => colour),
  );
  const tile = new THREE.LOD();
  tile.position.copy(centre);
  tile.addLevel(near, 0);
  tile.addLevel(middle, DETAIL_DISTANCE, 0.08);
  tile.addLevel(far, DISTANT, 0.05);
  return tile;
}

export function addTrees(scene, spots, terrain) {
  const tiles = new Map();
  for (const spot of spots) {
    const key = `${Math.floor(spot[0] / TILE_SIZE)},${Math.floor(spot[1] / TILE_SIZE)}`;
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push(spot);
  }
  const kits = new Map(SPECIES.map((species) => [species, buildKit(species)]));
  const blob = { geometry: distantCrown(), material: new THREE.MeshLambertMaterial({ vertexColors: true }) };
  const random = seededRandom(9);
  for (const tile of tiles.values()) scene.add(buildTile(tile, terrain, kits, blob, random));
}

// One huge Moreton Bay fig, with finer leaves because the gull flies right under it.
export function buildGrandFig(height, girth) {
  const [fig] = SPECIES;
  const material = leafMaterial(fig.name);
  material.color.setHSL(0.25, 0.55, 0.2);
  const leaves = new THREE.Mesh(leafyCrown(fig, 170, 0.45, seededRandom(31)), material);
  const wood = new THREE.Mesh(woodGeometry(fig, 9, true), new THREE.MeshLambertMaterial({ color: fig.bark }));
  const tree = new THREE.Group();
  for (const mesh of [leaves, wood]) {
    mesh.castShadow = true;
    tree.add(mesh);
  }
  tree.scale.set(girth, height, girth);
  return tree;
}
