import { GROUND_Y } from "./geo.js";

const LAND = "1";
const TOLERANCE = 0.2;
const SMALLEST_PIECE = 6;
const LARGEST_PIECE = 50;

// Hills as a height grid, flat within each triangle. Heights are ignored over water.
export class Terrain {
  constructor({ west, north, cell, columns, decimetres, cells, shore }) {
    Object.assign(this, { west, north, cell, columns, cells, shore });
    this.heights = Float32Array.from(decimetres, (value) => GROUND_Y + value / 10);
    this.rows = decimetres.length / columns;
  }

  heightAt(x, z) {
    const column = Math.min(Math.max((x - this.west) / this.cell, 0), this.columns - 1.001);
    const row = Math.min(Math.max((z - this.north) / this.cell, 0), this.rows - 1.001);
    const i = Math.floor(column);
    const j = Math.floor(row);
    const u = column - i;
    const v = row - j;
    const corner = j * this.columns + i;
    const b = this.heights[corner + 1];
    const c = this.heights[corner + this.columns];
    if (u + v < 1) {
      const a = this.heights[corner];
      return a + (b - a) * u + (c - a) * v;
    }
    const d = this.heights[corner + this.columns + 1];
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  normalAt(x, z) {
    const reach = this.cell;
    const slopeX = (this.heightAt(x - reach, z) - this.heightAt(x + reach, z)) / (reach * 2);
    const slopeZ = (this.heightAt(x, z - reach) - this.heightAt(x, z + reach)) / (reach * 2);
    const length = Math.hypot(slopeX, 1, slopeZ);
    return [slopeX / length, 1 / length, slopeZ / length];
  }

  addGround(builder, colour) {
    const vertices = new Map();
    const vertex = (i, j) => {
      const key = j * this.columns + i;
      if (!vertices.has(key)) vertices.set(key, this.addVertex(builder, [this.west + i * this.cell, this.north + j * this.cell], 0, colour));
      return vertices.get(key);
    };
    for (let j = 0; j < this.rows - 1; j++) {
      for (let i = 0; i < this.columns - 1; i++) {
        if (this.cells[j * (this.columns - 1) + i] !== LAND) continue;
        const b = vertex(i + 1, j);
        const c = vertex(i, j + 1);
        builder.indices.push(vertex(i, j), c, b, vertex(i + 1, j + 1), b, c);
      }
    }
    for (const rings of this.shore) builder.polygon(rings, colour, (x, z) => this.heightAt(x, z), (x, z) => this.normalAt(x, z));
  }

  // Texture coordinates are in metres.
  addVertex(builder, [x, z], lift, colour) {
    return builder.vertex(x, this.heightAt(x, z) + lift, z, this.normalAt(x, z), x, z, colour);
  }

  // Lays an upward-facing triangle over the hills, splitting it until it hugs them.
  drape(builder, a, b, c, lift, colour) {
    const lengths = [distance(a, b), distance(b, c), distance(c, a)];
    const longest = Math.max(...lengths);
    if (longest > SMALLEST_PIECE && (longest > LARGEST_PIECE || this.bulge(a, b, c) > TOLERANCE)) {
      const [p, q, r] = longest === lengths[0] ? [a, b, c] : longest === lengths[1] ? [b, c, a] : [c, a, b];
      const middle = midpoint(p, q);
      this.drape(builder, p, middle, r, lift, colour);
      this.drape(builder, middle, q, r, lift, colour);
      return;
    }
    builder.indices.push(...[a, b, c].map((point) => this.addVertex(builder, point, lift, colour)));
  }

  bulge(a, b, c) {
    const [ya, yb, yc] = [a, b, c].map(([x, z]) => this.heightAt(x, z));
    const gap = (point, flat) => Math.abs(this.heightAt(...point) - flat);
    return Math.max(
      gap(midpoint(a, b), (ya + yb) / 2),
      gap(midpoint(b, c), (yb + yc) / 2),
      gap(midpoint(c, a), (yc + ya) / 2),
      gap([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], (ya + yb + yc) / 3),
    );
  }
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

// Adds points along long edges so a wall top can follow the hills.
export function splitEdges(ring, longest) {
  const result = [];
  for (let i = 0; i < ring.length; i += 2) {
    const next = (i + 2) % ring.length;
    const pieces = Math.ceil(Math.hypot(ring[next] - ring[i], ring[next + 1] - ring[i + 1]) / longest) || 1;
    for (let n = 0; n < pieces; n++) {
      result.push(ring[i] + ((ring[next] - ring[i]) * n) / pieces, ring[i + 1] + ((ring[next + 1] - ring[i + 1]) * n) / pieces);
    }
  }
  return result;
}
