import * as THREE from "three";
import { layerMaterial } from "./city.js";
import { seededRandom } from "./geo.js";

const SIZE = 512;
const TILE_METRES = 6;

// Calls paint for each copy needed so the texture repeats without seams.
function wrapped(x, y, reach, paint) {
  for (const dx of [-SIZE, 0, SIZE]) {
    for (const dy of [-SIZE, 0, SIZE]) {
      const isVisible = x + dx > -reach && x + dx < SIZE + reach && y + dy > -reach && y + dy < SIZE + reach;
      if (isVisible) paint(x + dx, y + dy);
    }
  }
}

// Values are brightness, with mid grey leaving the grass colour unchanged.
function repeatingTexture(paint) {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d");
  context.fillStyle = "#808080";
  context.fillRect(0, 0, SIZE, SIZE);
  paint(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function bladesTexture() {
  const random = seededRandom(11);
  return repeatingTexture((context) => {
    context.lineCap = "round";
    for (let i = 0; i < 16000; i++) {
      const shade = 65 + random() * 125;
      const angle = random() * Math.PI * 2;
      const length = 5 + random() * 11;
      context.strokeStyle = `rgb(${shade + random() * 14}, ${shade}, ${shade - random() * 18})`;
      context.lineWidth = 0.8 + random() * 1.3;
      wrapped(random() * SIZE, random() * SIZE, length, (x, y) => {
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
        context.stroke();
      });
    }
  });
}

function patchesTexture() {
  const random = seededRandom(23);
  return repeatingTexture((context) => {
    for (let i = 0; i < 900; i++) {
      const radius = 10 + random() ** 2 * 75;
      const shade = random() < 0.5 ? 0 : 255;
      wrapped(random() * SIZE, random() * SIZE, radius, (x, y) => {
        const glow = context.createRadialGradient(x, y, 0, x, y, radius);
        glow.addColorStop(0, `rgba(${shade}, ${shade}, ${shade}, 0.16)`);
        glow.addColorStop(1, `rgba(${shade}, ${shade}, ${shade}, 0)`);
        context.fillStyle = glow;
        context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      });
    }
  });
}

// Blades up close, with patches at three sizes so the repeats don't show from the air.
const GRASS_SHADER = `
  vec3 blades = texture2D(map, vMapUv).rgb * 2.0;
  float clumps = texture2D(patches, vMapUv * 0.31).g;
  float worn = texture2D(patches, vMapUv.yx * 0.083).g;
  float broad = texture2D(patches, vMapUv * 0.019).g;
  float dryness = smoothstep(0.36, 0.64, worn * 0.55 + broad * 0.45);
  vec3 tint = mix(vec3(0.66, 0.8, 0.72), vec3(1.3, 1.06, 1.12), dryness);
  diffuseColor.rgb *= blades * tint * (0.5 + clumps);
`;

export function grassMaterial() {
  const material = layerMaterial(-2);
  material.map = bladesTexture();
  material.map.repeat.setScalar(1 / TILE_METRES);
  const patches = { value: patchesTexture() };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.patches = patches;
    shader.fragmentShader = `uniform sampler2D patches;\n${shader.fragmentShader.replace("#include <map_fragment>", GRASS_SHADER)}`;
  };
  return material;
}
