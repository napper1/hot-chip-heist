const LAT0 = -33.86;
const LON0 = 151.213;
const METRES_PER_LAT = 110922;
const METRES_PER_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180);

export const GROUND_Y = 3;

// x is east, z is south, in metres from Circular Quay.
export function project(lon, lat) {
  return { x: (lon - LON0) * METRES_PER_LON, z: -(lat - LAT0) * METRES_PER_LAT };
}

export function insideRing(ring, x, z) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const zi = ring[i + 1];
    const zj = ring[j + 1];
    if (zi > z !== zj > z && x < ((ring[j] - ring[i]) * (z - zi)) / (zj - zi) + ring[i]) inside = !inside;
  }
  return inside;
}

export function nearestEdge(ring, x, z) {
  let best = { distance: Infinity, x: 0, z: 0 };
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const dx = ring[i] - ring[j];
    const dz = ring[i + 1] - ring[j + 1];
    const along = ((x - ring[j]) * dx + (z - ring[j + 1]) * dz) / (dx * dx + dz * dz || 1);
    const t = Math.min(1, Math.max(0, along));
    const px = ring[j] + dx * t;
    const pz = ring[j + 1] + dz * t;
    const distance = Math.hypot(x - px, z - pz);
    if (distance < best.distance) best = { distance, x: px, z: pz };
  }
  return best;
}

export function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}
