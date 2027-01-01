import * as THREE from "three";

// Utzon cut every shell from a sphere of one size, so they all share this radius.
const SPHERE_RADIUS = 75;
const THICKNESS = 1.4;
const RIB_WIDTH = 3.2;
const RIDGE_STEPS = 24;
const RIB_STEPS = 18;
const GLASS_COLUMNS = 14;
// How far back along the ridge the glass meets the shell, leaving the rim overhanging.
const GLASS_SETBACK = 0.1;
const MULLION_GAP = 2.4;

function repeatingTexture(paint) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  paint(canvas.getContext("2d"));
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// Glossy white chevrons edged in matte cream, one rib wide.
function tileTexture() {
  return repeatingTexture((ctx) => {
    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = "#eee6d6";
    ctx.lineWidth = 9;
    for (const y of [-64, 64, 192]) {
      ctx.beginPath();
      ctx.moveTo(0, y + 32);
      ctx.lineTo(64, y - 32);
      ctx.lineTo(128, y + 32);
      ctx.stroke();
    }
    ctx.fillStyle = "#e4dac8";
    ctx.fillRect(0, 0, 4, 128);
    ctx.fillRect(124, 0, 4, 128);
  });
}

function concreteTexture() {
  return repeatingTexture((ctx) => {
    const shade = ctx.createLinearGradient(0, 0, 128, 0);
    shade.addColorStop(0, "#8f8578");
    shade.addColorStop(0.3, "#ffffff");
    shade.addColorStop(0.7, "#ffffff");
    shade.addColorStop(1, "#8f8578");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 128, 128);
  });
}

function glassTexture() {
  return repeatingTexture((ctx) => {
    ctx.fillStyle = "#6f7f86";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#c9a47c";
    ctx.fillRect(0, 0, 14, 128);
    ctx.fillStyle = "#4b4640";
    ctx.fillRect(0, 0, 128, 7);
  });
}

export function sailMaterials() {
  return {
    tiles: new THREE.MeshStandardMaterial({ color: 0xfaf5e9, map: tileTexture(), roughness: 0.35, side: THREE.DoubleSide }),
    concrete: new THREE.MeshLambertMaterial({ color: 0xcdbfae, map: concreteTexture(), side: THREE.DoubleSide }),
    glass: new THREE.MeshStandardMaterial({ color: 0xb0a08e, map: glassTexture(), roughness: 0.2, side: THREE.DoubleSide }),
  };
}

// Joins rows of points into a smooth sheet. Each row needs the same number of points.
function sheet(rows, uvAt) {
  const columns = rows[0].length;
  const positions = rows.flat().flatMap((point) => point.toArray());
  const uvs = rows.flatMap((row, i) => row.flatMap((point, j) => uvAt(i, j, point)));
  const indices = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < columns - 1; j++) {
      const a = i * columns + j;
      indices.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// The centre of the sphere through three points, on the side facing away from outward.
function sphereCentre(a, b, c, outward) {
  const ab = b.clone().sub(a);
  const ac = c.clone().sub(a);
  const normal = ab.clone().cross(ac);
  const toCentre = ac.clone().multiplyScalar(ab.lengthSq()).sub(ab.clone().multiplyScalar(ac.lengthSq()));
  const circumcentre = a.clone().add(normal.clone().cross(toCentre).divideScalar(-2 * normal.lengthSq()));
  const circumradius = circumcentre.distanceTo(a);
  normal.normalize();
  if (normal.dot(outward) < 0) normal.negate();
  return circumcentre.addScaledVector(normal, -Math.sqrt(SPHERE_RADIUS ** 2 - circumradius ** 2));
}

// Half a sail. Its ribs fan out from one foot to a ridge that both halves share.
class HalfShell {
  constructor(side, height, halfWidth, length, lean) {
    this.peak = new THREE.Vector3(0, height, -lean);
    this.tail = new THREE.Vector3(0, 0, length);
    this.foot = new THREE.Vector3(side * halfWidth, 0, length * 0.3);
    this.centre = sphereCentre(this.peak, this.foot, this.tail, new THREE.Vector3(side, 0.6, 0));
  }

  // Follows the sphere down the middle of the sail, from the peak (0) to the tail (1).
  ridge(t, radius) {
    const { x, y, z } = this.centre;
    const angleOf = (point) => Math.atan2(point.y - y, point.z - z);
    const angle = THREE.MathUtils.lerp(angleOf(this.peak), angleOf(this.tail), t);
    const reach = Math.sqrt(radius ** 2 - x ** 2);
    return new THREE.Vector3(0, y + Math.sin(angle) * reach, z + Math.cos(angle) * reach);
  }

  rib(t, radius = SPHERE_RADIUS) {
    const start = this.foot.clone().sub(this.centre).setLength(radius);
    const end = this.ridge(t, radius).sub(this.centre);
    const angle = start.angleTo(end);
    return Array.from({ length: RIB_STEPS + 1 }, (_, i) => {
      const along = i / RIB_STEPS;
      return start.clone().multiplyScalar(Math.sin((1 - along) * angle))
        .addScaledVector(end, Math.sin(along * angle))
        .divideScalar(Math.sin(angle))
        .add(this.centre);
    });
  }

  surface(radius) {
    const rows = Array.from({ length: RIDGE_STEPS + 1 }, (_, i) => this.rib(i / RIDGE_STEPS, radius));
    const ribCount = Math.round(this.peak.distanceTo(this.tail) / RIB_WIDTH);
    return sheet(rows, (i, j, point) => [(i / RIDGE_STEPS) * ribCount, point.distanceTo(rows[i][0]) / RIB_WIDTH]);
  }

  rim() {
    return sheet([this.rib(0), this.rib(0, SPHERE_RADIUS - THICKNESS)], () => [0.5, 0]);
  }

  // Closes the gap between the back edge and the podium.
  skirt() {
    const edge = this.rib(1);
    return sheet([edge, edge.map(({ x, z }) => new THREE.Vector3(x, -0.5, z))], (i, j, { y, z }) => [z / MULLION_GAP, y / 4]);
  }
}

// Hangs from just inside the rim and swells forward towards the podium.
function glassWall(half, halfWidth) {
  const edge = half.rib(GLASS_SETBACK, SPHERE_RADIUS - THICKNESS / 2);
  const top = edge.at(-1).y;
  const rows = edge.map(({ x, y, z }) => Array.from({ length: GLASS_COLUMNS + 1 }, (_, i) => {
    const across = (i / GLASS_COLUMNS) * 2 - 1;
    const swell = halfWidth * 0.6 * (1 - across ** 2) * Math.max(0, 1 - y / top) ** 1.5;
    return new THREE.Vector3(x * across, y, z - swell);
  }));
  return sheet(rows, (i, j, { x, y }) => [x / MULLION_GAP, y / 4]);
}

// A sail facing -z, standing on y = 0.
export function buildSail(materials, height, halfWidth, length, lean) {
  const sail = new THREE.Group();
  const add = (geometry, material, isSolid = true) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    if (!isSolid) mesh.raycast = () => {};
    sail.add(mesh);
  };
  const halves = [-1, 1].map((side) => new HalfShell(side, height, halfWidth, length, lean));
  for (const half of halves) {
    add(half.surface(SPHERE_RADIUS), materials.tiles);
    add(half.surface(SPHERE_RADIUS - THICKNESS), materials.concrete, false);
    add(half.rim(), materials.concrete, false);
    add(half.skirt(), materials.glass);
  }
  add(glassWall(halves[1], halfWidth), materials.glass);
  return sail;
}
