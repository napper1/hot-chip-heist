import * as THREE from "three";
import { GROUND_Y, insideRing, nearestEdge, seededRandom } from "./geo.js";
import { splitEdges } from "./terrain.js";

const CHUNK_SIZE = 700;
const CELL_SIZE = 60;
const TOWER_HEIGHT = 45;
const GLASS_COLOURS = [0xc3dbe6, 0xdfe6e6, 0xa9cadb, 0xf0eee6, 0xd6d3cb, 0xa3bdc6, 0xe0cfb4];
const MASONRY_COLOURS = [0xd9bd94, 0xcfa679, 0xe6d8bf, 0xb9765a, 0xd8c8b4, 0xa9654c, 0xece4d4];
const ROOF_COLOURS = [0xb5aea3, 0xa39c94, 0xc4bcae, 0x8f8b87];
const GRANITE = new THREE.Color(0xcdb995);
const TERRACOTTA = [0xb8623f, 0xa85536, 0xc27350];

export class MeshBuilder {
  positions = [];
  normals = [];
  uvs = [];
  colours = [];
  indices = [];

  vertex(x, y, z, normal, u, v, colour) {
    this.positions.push(x, y, z);
    this.normals.push(...normal);
    this.uvs.push(u, v);
    this.colours.push(colour.r, colour.g, colour.b);
    return this.positions.length / 3 - 1;
  }

  quad(a, b, c, d) {
    this.indices.push(a, b, c, a, c, d);
  }

  polygon(rings, colour, heightAt, normalAt) {
    const { points, triangles } = triangulate(rings);
    const first = this.positions.length / 3;
    for (const [x, z] of points) this.vertex(x, heightAt(x, z), z, normalAt(x, z), 0, 0, colour);
    for (const corners of triangles) this.indices.push(...corners.map((corner) => first + corner));
  }

  flatPolygon(rings, y, colour) {
    this.polygon(rings, colour, () => y, () => [0, 1, 0]);
  }

  // Ring orientation varies, so the winding sign decides which way is out.
  walls(ring, bottom, top, colour, isHole = false) {
    const topAt = typeof top === "function" ? top : () => top;
    const outward = (signedArea(ring) > 0 ? 1 : -1) * (isHole ? -1 : 1);
    let travelled = 0;
    for (let j = 0; j < ring.length; j += 2) {
      const i = (j + 2) % ring.length;
      const dx = ring[i] - ring[j];
      const dz = ring[i + 1] - ring[j + 1];
      const length = Math.hypot(dx, dz);
      if (length < 0.05) continue;
      const normal = [(dz / length) * outward, 0, (-dx / length) * outward];
      const u0 = travelled / 3.6;
      travelled += length;
      const u1 = travelled / 3.6;
      const a = this.vertex(ring[j], bottom, ring[j + 1], normal, u0, 0, colour);
      const b = this.vertex(ring[i], bottom, ring[i + 1], normal, u1, 0, colour);
      const topC = topAt(ring[i], ring[i + 1]);
      const topD = topAt(ring[j], ring[j + 1]);
      const c = this.vertex(ring[i], topC, ring[i + 1], normal, u1, (topC - bottom) / 3.6, colour);
      const d = this.vertex(ring[j], topD, ring[j + 1], normal, u0, (topD - bottom) / 3.6, colour);
      if (outward > 0) this.quad(a, d, c, b);
      else this.quad(a, b, c, d);
    }
  }

  build(material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.setIndex(this.indices);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    return mesh;
  }
}

// Splits a polygon into upward-facing triangles.
function triangulate(rings) {
  const [outline, ...holes] = rings.map(toVectors);
  const points = [outline, ...holes].flat().map(({ x, y }) => [x, y]);
  const triangles = THREE.ShapeUtils.triangulateShape(outline, holes).map(([a, b, c]) => {
    const turn = (points[b][0] - points[a][0]) * (points[c][1] - points[a][1])
      - (points[b][1] - points[a][1]) * (points[c][0] - points[a][0]);
    return turn > 0 ? [a, c, b] : [a, b, c];
  });
  return { points, triangles };
}

function toVectors(ring) {
  const points = [];
  for (let i = 0; i < ring.length; i += 2) points.push(new THREE.Vector2(ring[i], ring[i + 1]));
  return points;
}

function signedArea(ring) {
  let area = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    area += ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
  }
  return area;
}

function windowTexture(paint) {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  paint(canvas.getContext("2d"));
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function glassTexture() {
  return windowTexture((ctx) => {
    ctx.fillStyle = "#f4f4f0";
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = "#86a9bd";
    ctx.fillRect(3, 14, 27, 46);
    ctx.fillStyle = "#9abccd";
    ctx.fillRect(34, 14, 27, 46);
  });
}

function masonryTexture() {
  return windowTexture((ctx) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = "#75828a";
    ctx.fillRect(20, 16, 24, 30);
    ctx.fillStyle = "#e6e0d6";
    ctx.fillRect(17, 46, 30, 4);
  });
}

function addGround(scene, city, terrain) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const ground = new MeshBuilder();
  const landColour = new THREE.Color(0xc9c0ae);
  const wallColour = new THREE.Color(0xb39a72);
  terrain.addGround(ground, landColour);
  const heightAt = (x, z) => terrain.heightAt(x, z);
  for (const rings of city.land) {
    rings.forEach((ring, i) => ground.walls(splitEdges(ring, 12), -4, heightAt, wallColour, i > 0));
  }
  scene.add(ground.build(material));

  const parks = new MeshBuilder();
  const parkColour = new THREE.Color(0x7f9f55);
  for (const rings of city.parks) {
    const { points, triangles } = triangulate(rings);
    for (const corners of triangles) terrain.drape(parks, ...corners.map((corner) => points[corner]), 0.25, parkColour);
  }
  scene.add(parks.build(layerMaterial(-2)));

  const roads = new MeshBuilder();
  const roadColour = new THREE.Color(0x77797b);
  for (const [width, points] of city.roads) addRoad(roads, terrain, width / 2, points, roadColour);
  scene.add(roads.build(layerMaterial(-4)));
}

function layerMaterial(offset) {
  return new THREE.MeshLambertMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: offset,
    polygonOffsetUnits: offset * 4,
  });
}

function addRoad(builder, terrain, halfWidth, points, colour) {
  for (let i = 2; i < points.length; i += 2) {
    const dx = points[i] - points[i - 2];
    const dz = points[i + 1] - points[i - 1];
    const length = Math.hypot(dx, dz) || 1;
    const ux = (dx / length) * halfWidth;
    const uz = (dz / length) * halfWidth;
    const x0 = points[i - 2] - ux * 0.5;
    const z0 = points[i - 1] - uz * 0.5;
    const x1 = points[i] + ux * 0.5;
    const z1 = points[i + 1] + uz * 0.5;
    const a = [x0 - uz, z0 + ux];
    const b = [x1 - uz, z1 + ux];
    const c = [x1 + uz, z1 - ux];
    const d = [x0 + uz, z0 - ux];
    terrain.drape(builder, a, b, c, 0.5, colour);
    terrain.drape(builder, a, c, d, 0.5, colour);
  }
}

// Ground-level walls reach below the lowest ground so none float on a slope.
function verticalSpan([height, base, , , level, lowest]) {
  return { bottom: GROUND_Y + (base ? level + base : lowest - 1), top: GROUND_Y + level + height };
}

function addBuildings(scene, buildings) {
  const random = seededRandom(42);
  const pick = (colours) => new THREE.Color(colours[Math.floor(random() * colours.length)]);
  const chunks = new Map();
  for (const building of buildings) {
    const [height, , rings, isStone] = building;
    const { bottom, top } = verticalSpan(building);
    const key = `${Math.floor(rings[0][0] / CHUNK_SIZE)},${Math.floor(rings[0][1] / CHUNK_SIZE)}`;
    if (!chunks.has(key)) {
      chunks.set(key, { glass: new MeshBuilder(), masonry: new MeshBuilder(), roof: new MeshBuilder() });
    }
    const chunk = chunks.get(key);
    const isTower = height > TOWER_HEIGHT;
    const isHouse = height < 9;
    const walls = isStone ? chunk.roof : isTower ? chunk.glass : chunk.masonry;
    const colour = isStone ? GRANITE : pick(isTower ? GLASS_COLOURS : MASONRY_COLOURS);
    rings.forEach((ring, i) => walls.walls(ring, bottom, top, colour, i > 0));
    chunk.roof.flatPolygon(rings, top, pick(isHouse ? TERRACOTTA : ROOF_COLOURS));
  }
  const materials = {
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, map: glassTexture(), roughness: 0.35, metalness: 0.1 }),
    masonry: new THREE.MeshLambertMaterial({ vertexColors: true, map: masonryTexture() }),
    roof: new THREE.MeshLambertMaterial({ vertexColors: true }),
  };
  for (const chunk of chunks.values()) {
    for (const [name, builder] of Object.entries(chunk)) {
      if (!builder.indices.length) continue;
      const mesh = builder.build(materials[name]);
      mesh.castShadow = true;
      scene.add(mesh);
    }
  }
}

function addTrees(scene, trees, terrain) {
  const chunks = new Map();
  for (const tree of trees) {
    const key = `${Math.floor(tree[0] / CHUNK_SIZE)},${Math.floor(tree[1] / CHUNK_SIZE)}`;
    if (!chunks.has(key)) chunks.set(key, []);
    chunks.get(key).push(tree);
  }
  const random = seededRandom(9);
  const crown = new THREE.IcosahedronGeometry(1, 0);
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  for (const chunk of chunks.values()) scene.add(buildTrees(chunk, terrain, crown, material, random));
}

function buildTrees(trees, terrain, crown, material, random) {
  const mesh = new THREE.InstancedMesh(crown, material, trees.length);
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const colour = new THREE.Color();
  trees.forEach(([x, z], i) => {
    const size = 2.8 + random() * 3.8;
    rotation.setFromEuler(new THREE.Euler(random() * 6, random() * 6, 0));
    matrix.compose(
      new THREE.Vector3(x, terrain.heightAt(x, z) + size * 0.8, z),
      rotation,
      new THREE.Vector3(size, size * (0.8 + random() * 0.4), size),
    );
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, colour.setHSL(0.24 + random() * 0.07, 0.3, 0.25 + random() * 0.1));
  });
  mesh.castShadow = true;
  return mesh;
}

class Collider {
  cells = new Map();
  wallNormal = new THREE.Vector3();

  constructor(buildings, land, terrain) {
    this.land = land;
    this.terrain = terrain;
    for (const building of buildings) {
      const { bottom, top } = verticalSpan(building);
      this.add(building[2][0], bottom, top);
    }
  }

  add(ring, bottom, top) {
    const solid = { ring, bottom, top };
    const xs = ring.filter((_, i) => i % 2 === 0);
    const zs = ring.filter((_, i) => i % 2 === 1);
    for (let cx = cellOf(Math.min(...xs) - 2); cx <= cellOf(Math.max(...xs) + 2); cx++) {
      for (let cz = cellOf(Math.min(...zs) - 2); cz <= cellOf(Math.max(...zs) + 2); cz++) {
        const key = `${cx},${cz}`;
        if (!this.cells.has(key)) this.cells.set(key, []);
        this.cells.get(key).push(solid);
      }
    }
  }

  near(x, z) {
    return this.cells.get(`${cellOf(x)},${cellOf(z)}`) ?? [];
  }

  floorAt(x, z) {
    return this.land.some(([outline]) => insideRing(outline, x, z)) ? this.terrain.heightAt(x, z) : 0;
  }

  roofAt(x, z) {
    const tops = this.near(x, z).filter(({ ring }) => insideRing(ring, x, z)).map(({ top }) => top);
    return Math.max(this.floorAt(x, z), ...tops);
  }

  // Moves position out of any building and returns "roof", "wall" or null.
  resolve(position, radius) {
    let contact = null;
    for (const { ring, bottom, top } of this.near(position.x, position.z)) {
      if (position.y > top + radius || position.y < bottom - radius) continue;
      const inside = insideRing(ring, position.x, position.z);
      if (inside && position.y > top - 2.5) {
        position.y = top + radius;
        contact ??= "roof";
        continue;
      }
      const edge = nearestEdge(ring, position.x, position.z);
      if (!inside && (edge.distance > radius || position.y > top)) continue;
      const sign = inside ? -1 : 1;
      const scale = (sign * (radius + 0.05)) / (edge.distance || 1);
      const pushX = (position.x - edge.x) * scale;
      const pushZ = (position.z - edge.z) * scale;
      position.x = edge.x + pushX;
      position.z = edge.z + pushZ;
      this.wallNormal.set(pushX, 0, pushZ).normalize();
      contact = "wall";
    }
    return contact;
  }
}

function cellOf(value) {
  return Math.floor(value / CELL_SIZE);
}

export function buildCity(scene, city, terrain) {
  addGround(scene, city, terrain);
  addBuildings(scene, city.buildings);
  addTrees(scene, city.trees, terrain);
  return new Collider(city.buildings, city.land, terrain);
}
