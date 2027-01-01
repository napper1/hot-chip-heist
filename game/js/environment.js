import * as THREE from "three";
import { GROUND_Y, project } from "./geo.js";

const HORIZON = new THREE.Color(0xd3e8ef);
const ZENITH = new THREE.Color(0x1f74c4);
// Northern sun, as in Sydney.
const SUN_DIRECTION = new THREE.Vector3(0.6, 0.6, -0.5).normalize();
const SHADOW_RANGE = 380;

const FERRY_ROUTES = [
  [[151.211, -33.8597], [151.2125, -33.8555], [151.2185, -33.8525], [151.2375, -33.851]],
  [[151.2105, -33.8597], [151.2122, -33.856], [151.2105, -33.8525], [151.2035, -33.8515], [151.196, -33.852]],
  [[151.2117, -33.8597], [151.2135, -33.854], [151.222, -33.8525], [151.231, -33.845]],
];

function buildSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { horizon: { value: HORIZON }, zenith: { value: ZENITH }, sun: { value: SUN_DIRECTION } },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 horizon;
      uniform vec3 zenith;
      uniform vec3 sun;
      varying vec3 direction;
      void main() {
        vec3 d = normalize(direction);
        vec3 colour = mix(horizon, zenith, pow(clamp(d.y, 0.0, 1.0), 0.55));
        float glow = max(dot(d, sun), 0.0);
        colour += vec3(1.0, 0.85, 0.6) * (pow(glow, 900.0) * 2.0 + pow(glow, 12.0) * 0.18);
        gl_FragColor = vec4(colour, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 16), material);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

function buildWater(fogDensity) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      horizon: { value: HORIZON },
      sun: { value: SUN_DIRECTION },
      fogDensity: { value: fogDensity },
    },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      uniform vec3 horizon;
      uniform vec3 sun;
      uniform float fogDensity;
      varying vec3 world;
      vec2 wave(vec2 p, vec2 dir, float freq, float speed) {
        return dir * cos(dot(p, dir) * freq + time * speed);
      }
      void main() {
        vec3 toEye = cameraPosition - world;
        float distance = length(toEye);
        vec3 view = toEye / distance;
        vec2 p = world.xz;
        vec2 slope = wave(p, vec2(0.8, 0.6), 0.11, 1.1) * 0.5
          + wave(p, vec2(-0.5, 0.87), 0.23, 1.6) * 0.4
          + wave(p + slope_offset(p), vec2(0.96, -0.28), 0.61, 2.3) * 0.35 * exp(-distance * 0.004)
          + wave(p, vec2(0.2, 0.98), 1.3, 3.1) * 0.25 * exp(-distance * 0.01);
        slope *= 0.13 / (1.0 + distance * 0.0025);
        vec3 normal = normalize(vec3(slope.x, 1.0, slope.y));
        float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(normal, view), 0.0), 5.0);
        vec3 deep = vec3(0.012, 0.13, 0.19);
        vec3 shallow = vec3(0.03, 0.25, 0.29);
        vec3 colour = mix(deep, shallow, 0.5 + 4.0 * slope.x);
        colour = mix(colour, horizon * 0.85, clamp(fresnel, 0.0, 0.75));
        colour += vec3(1.0, 0.9, 0.7) * pow(max(dot(reflect(-view, normal), sun), 0.0), 220.0) * 1.3;
        float fog = 1.0 - exp(-fogDensity * fogDensity * distance * distance);
        gl_FragColor = vec4(mix(colour, horizon, fog), 1.0);
        #include <colorspace_fragment>
      }`.replace("vec2 wave(", `vec2 slope_offset(vec2 p) {
        return vec2(sin(p.y * 0.07), cos(p.x * 0.05)) * 4.0;
      }
      vec2 wave(`),
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000), material);
  water.rotation.x = -Math.PI / 2;
  return water;
}

function buildFerry() {
  const green = new THREE.MeshLambertMaterial({ color: 0x1f5a3c });
  const cream = new THREE.MeshLambertMaterial({ color: 0xf0e2b6 });
  const ferry = new THREE.Group();
  const block = (width, height, length, y, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), material);
    mesh.position.y = y;
    mesh.castShadow = true;
    ferry.add(mesh);
  };
  block(9, 3, 34, 1.2, green);
  block(8, 3, 27, 4.2, cream);
  block(7, 2.6, 20, 7, cream);
  block(4, 2.4, 4, 9.4, green);
  return ferry;
}

function buildFerries(scene) {
  return FERRY_ROUTES.map((route, i) => {
    const points = route.map(([lon, lat]) => {
      const { x, z } = project(lon, lat);
      return new THREE.Vector3(x, 0, z);
    });
    const curve = new THREE.CatmullRomCurve3(points);
    const ferry = buildFerry();
    scene.add(ferry);
    return { ferry, curve, progress: i * 0.6, rate: 9 / curve.getLength() };
  });
}

export class Environment {
  constructor(scene) {
    scene.fog = new THREE.FogExp2(HORIZON, 0.00032);
    this.sky = buildSky();
    this.water = buildWater(scene.fog.density);
    this.ferries = buildFerries(scene);
    this.sun = new THREE.DirectionalLight(0xfff0d6, 3.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    Object.assign(this.sun.shadow.camera, {
      left: -SHADOW_RANGE, right: SHADOW_RANGE, top: SHADOW_RANGE, bottom: -SHADOW_RANGE, near: 10, far: 2200,
    });
    scene.add(this.sky, this.water, this.sun, this.sun.target, new THREE.HemisphereLight(0xcfe6f5, 0xa08f74, 1.5));
  }

  update(dt, camera, focus) {
    this.sky.position.copy(camera.position);
    this.water.material.uniforms.time.value += dt;
    // Snapping stops shadow edges crawling as the bird moves.
    this.sun.target.position.set(Math.round(focus.x / 20) * 20, GROUND_Y, Math.round(focus.z / 20) * 20);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIRECTION, 1100);
    for (const boat of this.ferries) {
      boat.progress = (boat.progress + boat.rate * dt) % 2;
      const outbound = boat.progress < 1;
      const t = outbound ? boat.progress : 2 - boat.progress;
      boat.ferry.position.copy(boat.curve.getPointAt(t));
      const tangent = boat.curve.getTangentAt(t);
      boat.ferry.rotation.y = Math.atan2(tangent.x, tangent.z) + (outbound ? 0 : Math.PI);
    }
  }
}
