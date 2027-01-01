import { project } from "./geo.js";
import { ROUTE_COLOURS, routeLength } from "./running.js";

const MARGIN = 16;
const FOOTER = 32;
const PLACES = [
  ["City", 151.2075, -33.868],
  ["The Rocks", 151.2083, -33.8592],
  ["Pyrmont", 151.1935, -33.8695],
  ["Ultimo", 151.1985, -33.8795],
  ["Glebe", 151.1845, -33.8785],
  ["Balmain", 151.181, -33.858],
  ["North Sydney", 151.207, -33.84],
  ["Kirribilli", 151.2175, -33.8478],
  ["Potts Point", 151.2255, -33.8695],
  ["Surry Hills", 151.2115, -33.886],
  ["Paddington", 151.2285, -33.8845],
];

// A map of the city where a tap picks a spot.
export class Picker {
  constructor(panel, city, onPick) {
    this.panel = panel;
    this.city = city;
    this.map = panel.querySelector("#map");
    this.canvas = panel.querySelector("canvas");
    this.map.addEventListener("click", (event) => {
      if (event.target !== this.canvas) return;
      const [west, north] = city.bounds;
      onPick(west + event.offsetX / this.scale, north + event.offsetY / this.scale);
    });
    for (const [name, lon, lat] of PLACES) this.addPlace(name, project(lon, lat), onPick);
    for (const run of city.runs) this.addRun(run, onPick);
  }

  get isOpen() {
    return !this.panel.hidden;
  }

  addPlace(name, { x, z }, onPick) {
    const [west, north, east, south] = this.city.bounds;
    const button = document.createElement("button");
    button.textContent = name;
    button.style.left = `${((x - west) / (east - west)) * 100}%`;
    button.style.top = `${((z - north) / (south - north)) * 100}%`;
    button.addEventListener("click", () => onPick(x, z));
    this.map.append(button);
  }

  addRun({ name, points }, onPick) {
    const button = document.createElement("button");
    const kilometres = (routeLength(points) / 1000).toFixed(1);
    button.textContent = `${name} run, ${kilometres} km`;
    button.style.setProperty("--route", ROUTE_COLOURS[name]);
    button.addEventListener("click", () => onPick(points[0], points[1]));
    this.panel.querySelector("#runs").append(button);
  }

  open(bird, packets, searchArea) {
    this.bird = bird;
    this.packets = packets;
    this.searchArea = searchArea;
    this.panel.hidden = false;
    this.draw();
  }

  close() {
    this.panel.hidden = true;
  }

  draw() {
    const [west, north, east, south] = this.city.bounds;
    const width = east - west;
    const height = south - north;
    const padding = getComputedStyle(this.panel);
    const roomX = innerWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight);
    const roomY = innerHeight - parseFloat(padding.paddingTop) - parseFloat(padding.paddingBottom);
    const headings = this.panel.querySelector("header").offsetHeight + this.panel.querySelector("#runs").offsetHeight;
    this.scale = Math.min((roomX - MARGIN * 2) / width, (roomY - headings - FOOTER) / height);
    this.map.style.width = `${width * this.scale}px`;
    this.map.style.height = `${height * this.scale}px`;
    this.canvas.width = width * this.scale * devicePixelRatio;
    this.canvas.height = height * this.scale * devicePixelRatio;

    const context = this.canvas.getContext("2d");
    const metres = this.scale * devicePixelRatio;
    context.setTransform(metres, 0, 0, metres, -west * metres, -north * metres);
    context.fillStyle = "#8fbfca";
    context.fillRect(west, north, width, height);
    this.fill(context, this.city.land, "#e9dfc6");
    this.fill(context, this.city.parks, "#a9c48a");
    this.fill(context, this.city.buildings.map(([, , rings]) => rings), "#cdbb9c");
    context.strokeStyle = "#ffffff";
    for (const [roadWidth, points] of this.city.roads) if (roadWidth >= 10) this.line(context, points, 2, roadWidth);
    for (const [roadWidth, points] of this.city.elevated) this.line(context, points, 3, roadWidth);
    this.line(context, this.city.pyrmontBridge, 2, 15);
    for (const { name, points } of this.city.runs) {
      context.strokeStyle = ROUTE_COLOURS[name];
      this.line(context, points, 2, 3.5 / this.scale);
    }
    this.drawMarkers(context);
  }

  fill(context, shapes, colour) {
    context.fillStyle = colour;
    context.beginPath();
    for (const rings of shapes) for (const ring of rings) this.trace(context, ring, 2);
    context.fill("evenodd");
  }

  line(context, points, stride, width) {
    context.lineWidth = Math.max(width, 1 / this.scale);
    context.beginPath();
    this.trace(context, points, stride);
    context.stroke();
  }

  trace(context, points, stride) {
    context.moveTo(points[0], points[stride - 1]);
    for (let i = stride; i < points.length; i += stride) context.lineTo(points[i], points[i + stride - 1]);
  }

  drawMarkers(context) {
    const pixel = 1 / this.scale;
    context.lineWidth = 1.5 * pixel;
    context.strokeStyle = "#2b1d00";
    context.fillStyle = "#ffc83d";
    for (const { packet } of this.packets) {
      context.beginPath();
      context.arc(packet.position.x, packet.position.z, 5 * pixel, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
    if (this.searchArea) {
      const { x, z, radius } = this.searchArea;
      context.fillStyle = "#ffc83d70";
      context.beginPath();
      context.arc(x, z, radius, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
    context.translate(this.bird.position.x, this.bird.position.z);
    context.rotate(this.bird.yaw);
    context.scale(pixel, pixel);
    context.fillStyle = "#d8352a";
    context.strokeStyle = "#ffffff";
    context.lineWidth = 2;
    context.fill(new Path2D("M0 -12 8 9 0 4 -8 9Z"));
    context.stroke(new Path2D("M0 -12 8 9 0 4 -8 9Z"));
  }
}
