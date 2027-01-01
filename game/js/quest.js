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

const ANGEL_PLACE = {
  id: "angel-place",
  title: "Forgotten Songs",
  place: "Angel Place, Sydney CBD",
  clue: "Over a hundred cages hang above a city laneway, and there isn't a bird in any of them. But one cage isn't empty.",
  hints: [
    "The laneway runs beside a concert hall, just north of Martin Place.",
    "Look between George Street and Pitt Street. Somebody has dropped chips at both ends.",
  ],
  story: "More than a hundred empty birdcages hang over this laneway. They remember fifty kinds of birds once heard in central Sydney. The artwork by Michael Thomas Hill and his collaborators first went up for a few months in 2009, then came back for good in 2012.",
  visit: "Walk in from George Street or Pitt Street, just north of Martin Place. Speakers play the birds' calls, and the night birds take over after dark.",
  launch: { lon: 151.2111, lat: -33.8612, yaw: Math.PI },
  // Off centre, so the circle doesn't give the spot away.
  searchArea: { x: -430, z: 760, radius: 150 },
  photo: { from: [-494, 6.5, 795.2], to: [-474, 12, 797.3] },
};

// Browsers that block storage still get to play; the album just won't be kept.
function loadFound() {
  try {
    return localStorage.getItem(SAVE_KEY) === ANGEL_PLACE.id;
  } catch {
    return false;
  }
}

function saveFound() {
  try {
    localStorage.setItem(SAVE_KEY, ANGEL_PLACE.id);
  } catch {
    console.warn("Secret Sydney couldn't be saved in this browser.");
  }
}

export class Quest {
  details = ANGEL_PLACE;
  active = false;
  elapsed = 0;
  found = loadFound();

  constructor(scenery) {
    this.scenery = scenery;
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
    this.scenery.showTreasure(true);
  }

  stop() {
    this.active = false;
    this.scenery.showTreasure(false);
  }

  scent({ x, z }) {
    const { centre } = this.scenery;
    const distance = Math.hypot(x - centre.x, z - centre.z);
    const [, words, strength] = SCENTS.find(([reach]) => distance < reach);
    return { words, strength };
  }

  // Returns "found", "hint", "map" or null.
  update(dt, gull) {
    if (!this.active) return null;
    const packet = this.scenery.treasure.position.clone();
    packet.y -= 2.5;
    if (packet.distanceTo(gull) < FIND_RADIUS) {
      this.found = true;
      saveFound();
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
    const ground = this.scenery.centre.y;
    const camera = new THREE.PerspectiveCamera(70, 1.6, 0.5, 9000);
    camera.position.set(from[0], ground + from[1], from[2]);
    camera.lookAt(to[0], ground + to[1], to[2]);
    return camera;
  }
}
