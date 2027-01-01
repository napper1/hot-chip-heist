import * as THREE from "three";
import { Album } from "./album.js";
import { Benny } from "./benny.js";
import { Bird } from "./bird.js";
import { ChipHunt } from "./chips.js";
import { buildCity } from "./city.js";
import { Environment } from "./environment.js";
import { project } from "./geo.js";
import { HarbourBridge } from "./harbour-bridge.js";
import { buildLandmarks } from "./landmarks.js";
import { keepForOffline } from "./offline.js";
import { Picker } from "./picker.js";
import { PooDrop } from "./poo.js";
import { PyrmontBridge } from "./pyrmont.js";
import { loadFound, Quest, saveFound } from "./quest.js";
import { RunningRoutes } from "./running.js";
import { SECRETS, withoutBlockingTrees } from "./secrets.js";
import { Terrain } from "./terrain.js";
import { Thermals } from "./thermals.js";
import { TouchControls } from "./touch.js";
import { Wind } from "./wind.js";

const MAX_STEP = 1 / 30;
const EDGE_MARGIN = 150;
const MIN_HALF_WIDTH = Math.tan(THREE.MathUtils.degToRad(24));
const DIRECT_HITS = [
  "Direct hit! That was a new shirt.",
  "Splat! There goes their personal best.",
  "Bullseye! They say it's good luck.",
  "Got one! Strava will hear about this.",
];
const element = (id) => document.getElementById(id);

const keys = new Set();
const pressed = (...codes) => codes.some((code) => keys.has(code));

class Game {
  state = "ready";
  elapsed = 0;
  inverted = false;
  knowsThermals = false;
  cameraYaw = 0;
  launch = { ...project(151.2215, -33.8555), y: 75, yaw: -1.75 };

  constructor(city) {
    this.bounds = city.bounds;
    this.renderer = new THREE.WebGLRenderer({ canvas: element("view"), antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.5, 9000);
    this.environment = new Environment(this.scene);
    const terrain = new Terrain(city.terrain);
    this.collider = buildCity(this.scene, withoutBlockingTrees(city), terrain);
    const landmarks = buildLandmarks(this.scene, city, terrain);
    this.benny = new Benny(this.scene, landmarks, terrain);
    this.harbourBridge = new HarbourBridge(this.scene, landmarks, city, terrain);
    this.pyrmontBridge = new PyrmontBridge(this.scene, landmarks, city, terrain);
    this.running = new RunningRoutes(this.scene, landmarks, city, terrain);
    const found = loadFound();
    this.quests = SECRETS.map((details) => (
      new Quest(details, new details.Place(this.scene, landmarks, terrain), found.includes(details.id))
    ));
    this.bird = new Bird(this.scene, this.collider, landmarks);
    this.chips = new ChipHunt(this.scene, this.collider);
    this.poo = new PooDrop(this.scene, this.collider, this.running.runners, [
      landmarks,
      this.benny.seal,
      ...this.environment.ferries.map(({ ferry }) => ferry),
      ...this.pyrmontBridge.boats.map(({ model }) => model),
    ]);
    this.album = new Album(element("album"), (quest) => this.takePhoto(quest), (quest) => this.choose(quest));
    this.thermals = new Thermals(this.scene);
    this.wind = new Wind();
    this.touch = new TouchControls(element("view"), element("stick"), document.querySelectorAll("[data-key]"), keys);
    this.picker = new Picker(element("picker"), city, (x, z) => this.teleport(x, z));
    this.resize();
    this.reset();
  }

  get quest() {
    return this.quests.find(({ active }) => active);
  }

  reset() {
    this.chips.reset();
    this.benny.reset();
    this.running.runners.reset();
    this.poo.reset();
    this.elapsed = 0;
    this.placeBird();
  }

  placeBird({ x, y, z, yaw } = this.launch) {
    this.bird.reset(new THREE.Vector3(x, y, z), yaw);
    this.cameraYaw = this.bird.yaw;
    this.bird.animate(0);
    this.placeCamera(1, true);
    this.updateHud();
  }

  // Chips already stolen and the clock carry over mid-game.
  teleport(mapX, mapZ) {
    if (this.state === "won") this.reset();
    const [west, north, east, south] = this.bounds;
    const inset = EDGE_MARGIN + 50;
    const x = THREE.MathUtils.clamp(mapX, west + inset, east - inset);
    const z = THREE.MathUtils.clamp(mapZ, north + inset, south - inset);
    const y = Math.max(75, this.bird.skylineAt(x, z) + 20);
    // Facing the nearest chips would give a quest away.
    const target = this.quest ? null : this.chips.nearest(new THREE.Vector3(x, y, z)).packet.position;
    this.launch = { x, y, z, yaw: target ? Math.atan2(target.x - x, z - target.z) : this.bird.yaw };
    this.placeBird();
    this.start();
  }

  openPicker() {
    this.pause();
    this.picker.open(this.bird, this.quest ? [] : this.chips.remaining, this.quest?.searchArea);
  }

  openAlbum() {
    this.pause();
    this.album.open(this.quests);
  }

  choose(quest) {
    if (quest.active) this.start();
    else this.startQuest(quest);
  }

  startQuest(quest) {
    if (this.state === "won") this.reset();
    this.quest?.stop();
    quest.start();
    this.showQuest();
    const [x, z, yaw] = quest.details.launch;
    this.placeBird({ x, y: Math.max(75, this.bird.skylineAt(x, z) + 20), z, yaw });
    this.start();
  }

  leaveQuest() {
    this.quest.stop();
    this.showQuest();
    this.updateHud();
    this.start();
  }

  // The seventeen packets and their clock wait while a quest is on.
  showQuest() {
    const { quest } = this;
    document.body.classList.toggle("questing", Boolean(quest));
    this.chips.group.visible = !quest;
    element("arrow").toggleAttribute("hidden", Boolean(quest));
    element("clue").textContent = quest ? quest.clues.join(" ") : "";
  }

  finishQuest(quest) {
    saveFound(this.quests);
    this.poo.reload();
    this.showQuest();
    this.updateHud();
    this.state = "paused";
    const left = this.quests.filter(({ found }) => !found).length;
    const message = left ? `The postcard is in your Secret Sydney album. Secrets left: ${left}.` : "That's every secret in Sydney. For now.";
    this.showMenu("You found it", message, "Back to the heist");
    this.album.open(this.quests, quest);
  }

  restart() {
    if (this.quest) this.startQuest(this.quest);
    else this.reset();
  }

  start() {
    if (this.state === "won") this.reset();
    this.picker.close();
    this.album.close();
    this.state = "flying";
    this.wind.start();
    element("menu").hidden = true;
  }

  pause() {
    if (this.state !== "flying") return;
    this.state = "paused";
    const message = this.quest ? this.quest.clues.join(" ") : "The chips aren't going anywhere.";
    this.showMenu("Paused", message, "Keep flying");
  }

  win() {
    this.state = "won";
    this.showMenu("Every last chip", `You cleaned out Sydney in ${formatTime(this.elapsed)}${describeVictims(this.poo.victims)}.`, "Fly again");
  }

  showMenu(title, message, action) {
    element("title").textContent = title;
    element("message").textContent = message;
    element("start").textContent = action;
    element("restart").hidden = this.state !== "paused";
    element("leave").hidden = !this.quest;
    element("menu").hidden = false;
    element("start").focus();
  }

  controls() {
    const up = pressed("KeyW", "ArrowUp") ? 1 : 0;
    const down = pressed("KeyS", "ArrowDown") ? 1 : 0;
    const left = pressed("KeyA", "ArrowLeft") ? 1 : 0;
    const right = pressed("KeyD", "ArrowRight") ? 1 : 0;
    const clamp = (value) => THREE.MathUtils.clamp(value, -1, 1);
    return {
      climb: clamp(up - down + this.touch.climb) * (this.inverted ? -1 : 1),
      turn: clamp(right - left + this.touch.turn),
      flap: pressed("Space"),
      dive: pressed("ShiftLeft", "ShiftRight"),
    };
  }

  toggleInvert() {
    this.inverted = !this.inverted;
    element("invert").textContent = this.inverted ? "Drag up: dive" : "Drag up: climb";
  }

  toggleSound() {
    this.wind.muted = !this.wind.muted;
    element("sound").textContent = this.wind.muted ? "Sound: off" : "Sound: on";
  }

  step(dt) {
    if (this.state === "flying") {
      if (!this.quest) this.elapsed += dt;
      const lift = this.thermals.liftAt(this.bird.position);
      this.bird.update(dt, this.controls(), lift);
      this.keepInBounds(dt);
      const stolen = this.quest ? null : this.chips.update(dt, this.bird.position);
      if (this.benny.update(dt, this.bird.position)) this.showToast("You found Benny the seal!");
      for (const landing of this.poo.update(dt)) this.land(landing);
      if (stolen) this.celebrate(stolen);
      if (lift && !this.knowsThermals) this.explainThermals();
      this.updateHud();
      if (this.quest) this.followQuest(this.quest, dt);
    }
    this.thermals.update(dt);
    const sceneryStep = this.state === "paused" ? 0 : dt;
    this.harbourBridge.update(sceneryStep);
    this.pyrmontBridge.update(sceneryStep);
    this.running.update(sceneryStep, this.bird.position);
    for (const { hideout } of this.quests) hideout.update(sceneryStep, this.bird.position);
    this.placeCamera(dt);
    this.environment.update(dt, this.camera, this.bird.position);
    this.wind.update(this.bird.speed, this.state !== "flying");
  }

  followQuest(quest, dt) {
    const news = quest.update(dt, this.bird.position);
    if (!news) return;
    if (news === "found") return this.finishQuest(quest);
    this.showQuest();
    if (news === "map") this.showToast("Your map now shows where to search");
    else this.showToast(document.body.classList.contains("touch") ? "New hint: pause to read it" : "You've got a new hint");
  }

  dropPoo() {
    if (this.state !== "flying") return;
    if (!this.poo.drop(this.bird)) this.showToast("All out of poo. Eat more chips!");
  }

  land({ target, position }) {
    this.wind.splat(position.distanceTo(this.bird.position));
    if (target === "jogger") this.showToast(DIRECT_HITS[(this.poo.victims - 1) % DIRECT_HITS.length]);
  }

  explainThermals() {
    // Wait for any toast already showing to finish.
    if (element("toast").getAnimations().length) return;
    this.knowsThermals = true;
    this.showToast("Thermal! Circle here to climb for free");
  }

  celebrate({ name }) {
    this.poo.reload();
    this.wind.chime();
    this.showToast(`Chips stolen: ${name}`);
    if (!this.chips.remaining.length) this.win();
  }

  showToast(text) {
    const toast = element("toast");
    toast.textContent = text;
    toast.classList.remove("show");
    void toast.offsetWidth;
    toast.classList.add("show");
  }

  keepInBounds(dt) {
    const { position } = this.bird;
    const [west, north, east, south] = this.bounds;
    const outside = position.x < west + EDGE_MARGIN || position.x > east - EDGE_MARGIN
      || position.z < north + EDGE_MARGIN || position.z > south - EDGE_MARGIN;
    element("edge").hidden = !outside;
    if (!outside) return;
    const home = Math.atan2((west + east) / 2 - position.x, position.z - (north + south) / 2);
    const turn = Math.atan2(Math.sin(home - this.bird.yaw), Math.cos(home - this.bird.yaw));
    this.bird.yaw += THREE.MathUtils.clamp(turn, -1, 1) * 2.4 * dt;
    position.x = THREE.MathUtils.clamp(position.x, west, east);
    position.z = THREE.MathUtils.clamp(position.z, north, south);
  }

  placeCamera(dt, snap = false) {
    const { position, yaw, pitch, bank, speed } = this.bird;
    const ease = (rate) => (snap ? 1 : 1 - Math.exp(-rate * dt));
    this.cameraYaw += (yaw - this.cameraYaw) * ease(4);
    const distance = 8 + speed * 0.05;
    const target = new THREE.Vector3(
      position.x - Math.sin(this.cameraYaw) * distance,
      position.y + 2.6 - Math.sin(pitch) * distance * 0.7,
      position.z + Math.cos(this.cameraYaw) * distance,
    );
    this.collider.resolve(target, 0.8);
    target.y = Math.max(target.y, this.collider.floorAt(target.x, target.z) + 1);
    // Following the bird's own motion first keeps it from drifting off at speed.
    if (this.lastPosition) this.camera.position.add(position.clone().sub(this.lastPosition));
    this.lastPosition = position.clone();
    this.camera.position.lerp(target, ease(7));
    const ahead = this.bird.forward().multiplyScalar(7).add(position);
    this.camera.lookAt(ahead.x, ahead.y + 1, ahead.z);
    this.camera.rotateZ(-bank * 0.22);
    // Upright phones need a taller view to keep a usable width.
    const narrowFov = THREE.MathUtils.radToDeg(2 * Math.atan(MIN_HALF_WIDTH / this.camera.aspect));
    this.camera.fov += (Math.max(60 + Math.min(speed, 70) * 0.32, narrowFov) - this.camera.fov) * ease(3);
    this.camera.updateProjectionMatrix();
  }

  updateHud() {
    const { position, speed, yaw } = this.bird;
    element("count").textContent = `${this.chips.total - this.chips.remaining.length} / ${this.chips.total}`;
    for (const count of document.querySelectorAll(".ammo")) count.textContent = this.poo.ammo;
    element("time").textContent = formatTime(this.elapsed);
    element("speed").textContent = Math.round(speed * 3.6);
    element("altitude").textContent = Math.round(position.y);
    if (this.quest) {
      const { words, strength } = this.quest.scent(position);
      element("compass").hidden = false;
      element("target").textContent = words;
      element("distance").textContent = "●".repeat(strength) + "○".repeat(5 - strength);
      return;
    }
    const nearest = this.chips.nearest(position);
    element("compass").hidden = !nearest;
    if (!nearest) return;
    const offset = nearest.packet.position.clone().sub(position);
    element("target").textContent = nearest.name;
    element("distance").textContent = `${Math.round(nearest.distance)} m`;
    element("arrow").style.transform = `rotate(${Math.atan2(offset.x, -offset.z) - yaw}rad)`;
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    if (this.picker.isOpen) this.picker.draw();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
    this.renderPooCam();
  }

  // Draws into the corner of the game's canvas, then copies it before the next frame.
  takePhoto(quest) {
    const camera = quest.photoCamera();
    const { renderer } = this;
    const width = Math.floor(Math.min(innerWidth, innerHeight * camera.aspect));
    const height = Math.floor(width / camera.aspect);
    this.environment.update(0, camera, quest.hideout.centre);
    renderer.setViewport(0, 0, width, height);
    renderer.render(this.scene, camera);
    const photo = document.createElement("canvas");
    photo.width = width * renderer.getPixelRatio();
    photo.height = height * renderer.getPixelRatio();
    photo.getContext("2d").drawImage(renderer.domElement, 0, photo.height - renderer.domElement.height);
    renderer.setViewport(0, 0, innerWidth, innerHeight);
    return photo;
  }

  renderPooCam() {
    const frame = element("poocam");
    frame.hidden = this.state !== "flying" || !this.poo.watched;
    if (frame.hidden) return;
    const { renderer } = this;
    const { left, bottom, width, height } = frame.getBoundingClientRect();
    const area = [left, innerHeight - bottom, width, height];
    this.poo.camera.aspect = width / height;
    this.poo.camera.updateProjectionMatrix();
    renderer.setViewport(...area);
    renderer.setScissor(...area);
    renderer.setScissorTest(true);
    renderer.shadowMap.autoUpdate = false;
    renderer.render(this.scene, this.poo.camera);
    renderer.shadowMap.autoUpdate = true;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, innerWidth, innerHeight);
  }
}

function formatTime(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function describeVictims(count) {
  return count ? ` and ruined ${count} ${count === 1 ? "run" : "runs"}` : "";
}

function bindInput(game) {
  addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey) return;
    if (game.state === "flying" && /^(Space|Arrow)/.test(event.code)) event.preventDefault();
    keys.add(event.code);
    if (event.repeat) return;
    if (game.picker.isOpen) {
      if (event.code === "Escape" || event.code === "KeyT") game.picker.close();
      return;
    }
    if (game.album.isOpen) {
      if (event.code === "Escape") game.album.close();
      return;
    }
    if (event.code === "KeyT") game.openPicker();
    if (event.code === "Escape" || event.code === "KeyP") game.state === "paused" ? game.start() : game.pause();
    if (event.code === "KeyR" && game.state === "flying") game.restart();
    if (event.code === "KeyF") game.dropPoo();
    if (event.code === "KeyI") game.toggleInvert();
    if (event.code === "KeyM") game.toggleSound();
  });
  addEventListener("keyup", (event) => keys.delete(event.code));
  const suspend = () => {
    keys.clear();
    game.touch.release();
    game.pause();
  };
  addEventListener("blur", suspend);
  document.addEventListener("visibilitychange", () => document.hidden && suspend());
  addEventListener("resize", () => game.resize());
  element("start").addEventListener("click", () => game.start());
  element("spot").addEventListener("click", () => game.openPicker());
  element("secrets").addEventListener("click", () => game.openAlbum());
  element("leave").addEventListener("click", () => game.leaveQuest());
  element("album-back").addEventListener("click", () => game.album.close());
  element("back").addEventListener("click", () => game.picker.close());
  element("poo").addEventListener("pointerdown", () => game.dropPoo());
  element("pause").addEventListener("click", () => game.pause());
  element("sound").addEventListener("click", () => game.toggleSound());
  element("invert").addEventListener("click", () => game.toggleInvert());
  element("restart").addEventListener("click", () => {
    game.restart();
    game.start();
  });
  addEventListener("pointerdown", (event) => event.pointerType === "touch" && showTouchControls());
}

const showTouchControls = () => document.body.classList.add("touch");

async function main() {
  if (matchMedia("(pointer: coarse)").matches) showTouchControls();
  const response = await fetch("data/city.json");
  if (!response.ok) throw new Error(`City data failed to load (${response.status})`);
  const game = new Game(await response.json());
  window.game = game;
  bindInput(game);
  element("start").disabled = false;
  element("spot").disabled = false;
  element("secrets").disabled = false;
  element("start").textContent = "Take off";
  element("start").focus();

  let last = performance.now();
  game.renderer.setAnimationLoop(() => {
    const now = performance.now();
    game.step(Math.min((now - last) / 1000, MAX_STEP));
    last = now;
    game.render();
  });
  // The game plays fine without offline support, so a failure only needs a note.
  keepForOffline().catch((error) => console.warn("Not saved for offline play:", error));
}

main().catch((error) => {
  element("message").textContent = `The game couldn't start: ${error.message}`;
  throw error;
});
