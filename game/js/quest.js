import * as THREE from "three";

const HINT_DELAY = 120;
const FIND_RADIUS = 5.5;
const SAVE_KEY = "secret-sydney";
// How the smell grows, as [distance, words, strength out of 5].
const SCENTS = [
  [25, "Right under your beak", 5],
  [70, "Hot chips, very close", 4],
  [150, "Strong smell of chips", 3],
  [280, "Smells like chips", 2],
  [450, "A faint whiff of chips", 1],
  [Infinity, "No chips on the breeze", 0],
];

// Browsers that block storage still get to play; the album just won't be kept.
export function loadFound() {
  try {
    return (localStorage.getItem(SAVE_KEY) ?? "").split(",");
  } catch {
    return [];
  }
}

export function saveFound(quests) {
  try {
    localStorage.setItem(SAVE_KEY, quests.filter(({ found }) => found).map(({ details }) => details.id).join(","));
  } catch {
    console.warn("Secret Sydney couldn't be saved in this browser.");
  }
}

export class Quest {
  active = false;
  elapsed = 0;

  constructor(details, hideout, found) {
    this.details = details;
    this.hideout = hideout;
    this.found = found;
  }

  get clues() {
    return [this.details.clue, ...this.details.hints.slice(0, this.help)];
  }

  // Each stretch without success earns a hint, then a circle on the map.
  get help() {
    return Math.min(Math.floor(this.elapsed / HINT_DELAY), this.details.hints.length + 1);
  }

  get searchArea() {
    return this.active && this.help > this.details.hints.length ? this.details.searchArea : null;
  }

  start() {
    this.active = true;
    this.elapsed = 0;
    this.hideout.showTreasure(true);
  }

  stop() {
    this.active = false;
    this.hideout.showTreasure(false);
  }

  scent({ x, z }) {
    const { centre } = this.hideout;
    const distance = Math.hypot(x - centre.x, z - centre.z);
    const [, words, strength] = SCENTS.find(([reach]) => distance < reach);
    return { words, strength };
  }

  // Returns "found", "hint", "map" or null.
  update(dt, gull) {
    if (this.hideout.prize.distanceTo(gull) < FIND_RADIUS) {
      this.found = true;
      this.stop();
      return "found";
    }
    const helpBefore = this.help;
    this.elapsed += dt;
    if (this.help === helpBefore) return null;
    return this.searchArea ? "map" : "hint";
  }

  photoCamera() {
    const { from, to } = this.details.photo;
    const ground = this.hideout.centre.y;
    const camera = new THREE.PerspectiveCamera(70, 1.6, 0.5, 9000);
    camera.position.set(from[0], ground + from[1], from[2]);
    camera.lookAt(to[0], ground + to[1], to[2]);
    return camera;
  }
}
