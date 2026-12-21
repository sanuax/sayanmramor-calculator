// visualizer/three-scene.js
//
// Renderer only. What to draw and where comes from SceneLayout
// (visualizer/scene-layout.js); how to frame it from CameraFraming
// (visualizer/camera-framing.js) -- both pure, both unit-tested. This file
// turns layout parts into meshes and owns the look: studio environment,
// lighting, soft shadows, a display floor and the stone material.
import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { createFineRenderer, createSkyLight } from './fine-render.js';

let renderer, scene, camera, controls, productGroup, currentCanvas, resizeObserver;
let keyLight, fillLight, rimLight, hemiLight, skyLight;
let fine = null;         // fine-render.js: the picture that settles once the view is still; null: drawn straight to the canvas
let moved = true;        // something is different from the last frame drawn
const touch = () => { moved = true; };
let frameId = null;
let renderLoop = null;   // animate(), kept so AR can pause and resume it
let cameraPresetTracker = null;
let lastBounds = null;
let lastLayout = null;
let lastModel = null;
let lastProductKey = null;
let hasModel = false;
// True once the client orbits/zooms by hand -- until then, a canvas resize
// (e.g. entering the Result layout) reframes the model automatically.
let userAdjusted = false;
// The client's «reduce motion» setting: views, sizes and stones change at once.
const reducedMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
let cameraMove = null;   // a glide to a new view: { spring, goal }
let motion = null;       // the model on its way from one product to the next (see startMotion)
let lastFrameTime = 0;
// «Студия» / «День» / «Вечер» and the furniture fronts' colour (RoomLayout).
let roomMode = 'studio';
let facadeId = null;
let roomLights = [];   // the evening's lamps and bounce light, only while shown
let textures = null;

const FOV_DEG = 32;
let framePadding = 0.1;
const BACKGROUND_TOP = '#212725';      // the site's green-graphite, lit from above (2026-10-10)
const BACKGROUND_BOTTOM = '#121514';
const BACKGROUND_POOL = '#414a48';     // the light behind the product (fine-render.js)
// Lighter than the studio behind it, so even a near-black stone has a
// silhouette against the floor it stands on.
const FLOOR_COLOR = '#3f4749';

// ---- procedural textures (no external assets) ----------------------------

// Deterministic, tileable value noise -- same seed, same texture, every run.
function noiseCanvas(size, cells, octaves, lo, hi) {
  let seed = 1234567;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const layers = [];
  for (let o = 0; o < octaves; o++) {
    const n = cells << o;
    const grid = new Float32Array(n * n);
    for (let i = 0; i < grid.length; i++) grid[i] = rand();
    layers.push({ n, grid, weight: 1 / (1 << o) });
  }
  const totalWeight = layers.reduce((s, l) => s + l.weight, 0);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const smooth = t => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0;
      layers.forEach(({ n, grid, weight }) => {
        const fx = (x / size) * n, fy = (y / size) * n;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = smooth(fx - x0), ty = smooth(fy - y0);
        const g = (i, j) => grid[((j % n + n) % n) * n + ((i % n + n) % n)];
        const a = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * tx;
        const b = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * tx;
        v += (a + (b - a) * ty) * weight;
      });
      const c = Math.round(lo + (hi - lo) * (v / totalWeight));
      const k = (y * size + x) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = c;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function repeatTexture(canvas, repeat, colorSpace) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  if (colorSpace) t.colorSpace = colorSpace;
  return t;
}

function buildTextures() {
  // Fine grain: micro-roughness/bump so light breaks up like on real stone.
  const grain = noiseCanvas(256, 48, 2, 150, 255);
  const bg = document.createElement('canvas');
  bg.width = 2; bg.height = 256;
  const g = bg.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, BACKGROUND_TOP);
  grad.addColorStop(1, BACKGROUND_BOTTOM);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const fade = document.createElement('canvas');
  fade.width = fade.height = 128;
  const f = fade.getContext('2d');
  const radial = f.createRadialGradient(64, 64, 0, 64, 64, 64);
  radial.addColorStop(0, '#ffffff');
  radial.addColorStop(0.35, '#d0d0d0');
  radial.addColorStop(0.7, '#4a4a4a');
  radial.addColorStop(1, '#000000');
  f.fillStyle = radial;
  f.fillRect(0, 0, 128, 128);
  const background = new THREE.CanvasTexture(bg);
  background.colorSpace = THREE.SRGBColorSpace;
  return {
    grain: repeatTexture(grain, 1.5),
    background,
    floorFade: new THREE.CanvasTexture(fade),
  };
}

// A soft photo-studio environment for reflections (clear coat, steel,
// glass): a dark warm room with a large overhead softbox and a warm key
// panel on the room side. Built from plain meshes -- no HDR file. For the
// view's renderer, or AR's own (ar-view.js).
function buildEnvironment(target) {
  const pmrem = new THREE.PMREMGenerator(target);
  const env = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 10, 20), new THREE.MeshBasicMaterial({ color: '#2a241e', side: THREE.BackSide }));
  env.add(room);
  const panel = (w, h, color, position, lookAt) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(...position);
    m.lookAt(...lookAt);
    env.add(m);
  };
  panel(8, 8, new THREE.Color(1.3, 1.22, 1.1), [0, 4.8, 0], [0, 0, 0]);
  panel(5, 3.5, new THREE.Color(1.1, 1.0, 0.86), [9.8, 2.5, 3], [0, 1, 0]);
  panel(4, 3, new THREE.Color(0.35, 0.38, 0.42), [-9.8, 2, -2], [0, 1, 0]);
  // A long light high behind the product, brightest in its middle: what a polished top turned
  // to the client shows as a sheen running along it.
  [[1.7, 1.1], [1.0, 1.6], [0.4, 2.2]].forEach(([h, k], i) => {
    panel(13 - 2 * i, h, new THREE.Color(k, k * 0.97, k * 0.92), [-8.6 + 0.05 * i, 4.4 - 0.03 * i, 0], [0, 0.5, 0]);
  });
  // A window on the near left (2026-11-04, the audit's «отражения»): a bright field in a dark frame
  // with two mullions and a transom, so polished stone, steel and chrome reflect a shape, not a blur.
  {
    const at = new THREE.Vector3(-7.5, 2.4, 6.5), look = new THREE.Vector3(0, 1, 0);
    const d = look.clone().sub(at).normalize(), right = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize();
    panel(4.4, 2.8, new THREE.Color(1.5, 1.45, 1.34), at.toArray(), look.toArray());
    const bar = (w, h, dx, dy) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.06, 0.055, 0.05), side: THREE.DoubleSide }));
      m.position.copy(at).addScaledVector(d, 0.06).addScaledVector(right, dx).add(new THREE.Vector3(0, dy, 0));
      m.lookAt(look);
      env.add(m);
    };
    bar(0.14, 2.8, -0.75, 0); bar(0.14, 2.8, 0.75, 0); bar(4.4, 0.14, 0, 0.45);
  }
  const texture = pmrem.fromScene(env, 0.03).texture;
  env.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  pmrem.dispose();
  return texture;
}

// ---- stone photos (loaded on demand, cached) ------------------------------

// Only the selected stone's photo is ever loaded -- never the catalog. A
// few recent ones stay cached so switching back is instant; older ones are
// released from the GPU.
const STONE_CACHE_LIMIT = 6;
// The studio light is warm (the scene's art direction). A photo already
// carries the stone's true color, so it gets a faint cool tint that
// cancels the warm cast on the stone only -- a beige travertine stays
// beige instead of turning to honey-colored wood.
const PHOTO_TINT = '#eef1f6';
const stoneTextures = new Map(); // imageUrl -> { promise, entry, lastUsed }
let stoneUseCounter = 0;

// The photo as a texture: a thin border cropped off, the stone's tone
// adjusted by the descriptor (calm stones slightly softer), mirrored past
// its edges -- a bookmatch, never a visible tile grid.
// Mean color (sRGB 0..1) and luminance of an image, from an 8x8 probe.
function meanColor(source, sx, sy, sw, sh) {
  const probe = document.createElement('canvas');
  probe.width = probe.height = 8;
  const p = probe.getContext('2d');
  p.drawImage(source, sx, sy, sw, sh, 0, 0, 8, 8);
  const data = p.getImageData(0, 0, 8, 8).data;
  const mean = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) { mean[0] += data[i]; mean[1] += data[i + 1]; mean[2] += data[i + 2]; }
  const color = mean.map(c => c / (data.length / 4) / 255);
  return { color, luminance: 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2] };
}

function photoTexture(img, desc) {
  const crop = desc.imageCrop || 0;
  const sx = img.naturalWidth * crop, sy = img.naturalHeight * crop;
  const sw = img.naturalWidth - 2 * sx, sh = img.naturalHeight - 2 * sy;
  const gain = window.MaterialAdapter.photoExposure(desc, meanColor(img, sx, sy, sw, sh).luminance);
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round(1024 * sh / sw);
  const ctx = canvas.getContext('2d');
  const filters = [];
  if (gain !== 1) filters.push(`brightness(${gain})`);
  if (desc.contrast !== 1) filters.push(`contrast(${desc.contrast})`);
  if (desc.saturation !== 1) filters.push(`saturate(${desc.saturation})`);
  if (filters.length) ctx.filter = filters.join(' ');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  // Mean color of the finished photo: seams, and dark-stone lighting.
  return Object.assign({ texture }, meanColor(canvas, 0, 0, canvas.width, canvas.height));
}

function loadStonePhoto(desc) {
  const cached = stoneTextures.get(desc.imageUrl);
  if (cached) { cached.lastUsed = ++stoneUseCounter; return cached.promise; }
  const record = { entry: null, lastUsed: ++stoneUseCounter };
  record.promise = new Promise(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      // The renderer may have been disposed while the photo was loading.
      if (!renderer) { resolve(null); return; }
      try {
        record.entry = photoTexture(img, desc);
        // Uploaded now, while nothing moves, not in a fade's first frame.
        renderer.initTexture(record.entry.texture);
      } catch (e) { record.entry = null; }
      resolve(record.entry);
    };
    // A missing or broken photo: the procedural stone stays -- no error UI.
    img.onerror = () => resolve(null);
    img.src = desc.imageUrl;
  });
  stoneTextures.set(desc.imageUrl, record);
  evictStonePhotos(desc.imageUrl);
  return record.promise;
}

function evictStonePhotos(keepUrl) {
  if (stoneTextures.size <= STONE_CACHE_LIMIT) return;
  const oldest = [...stoneTextures.entries()]
    .filter(([url, r]) => url !== keepUrl && r.entry)
    .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  while (stoneTextures.size > STONE_CACHE_LIMIT && oldest.length) {
    const [url, r] = oldest.shift();
    r.entry.texture.dispose();
    stoneTextures.delete(url);
  }
}

// ---- materials -----------------------------------------------------------

// The procedural stone's color map, one per pattern/amount (a handful at
// most), built on first use: soft clouding or a fine speckle, both from the
// deterministic noise above, lightest at 255 so the stone keeps its color.
const proceduralMaps = new Map();
function proceduralMap({ pattern, amount }) {
  const key = pattern + ':' + amount;
  if (!proceduralMaps.has(key)) {
    const lo = Math.round(255 * (1 - amount));
    const canvas = pattern === 'speckle' ? noiseCanvas(256, 64, 2, lo, 255) : noiseCanvas(256, 3, 4, lo, 255);
    proceduralMaps.set(key, repeatTexture(canvas, 1, THREE.SRGBColorSpace));
  }
  return proceduralMaps.get(key);
}

// Per-material copy of a shared procedural texture at the stone's pattern
// scale (the copy shares the pixels; only its repeat differs).
function scaledTexture(source, perMetre, desc) {
  const t = source.clone();
  t.repeat.set(perMetre * desc.patternSizeM[0], perMetre * desc.patternSizeM[1]);
  t.needsUpdate = true;
  return t;
}

// (Re)dresses the stone material for a descriptor: finish first (instant),
// then the stone's photo once it is loaded. The procedural look -- the
// stone's listed color over soft mottling -- is shown meanwhile and stays
// for a stone without a usable photo.
//
// Another stone on the same model: the stone on screen stays
// until the new one's photo is ready, then the new one fades in over it
// (STONE_FADE_S) -- no flash of the procedural look between two photos. A
// photo that takes long (PHOTO_WAIT_S) fades in the procedural look first.
const STONE_FADE_S = 0.35;
const PHOTO_WAIT_S = 0.6;

// A look: the map and tint on the stone, and its whole finish.
const baseFinish = desc => ({ roughness: desc.roughness, metalness: desc.metalness || 0, bumpScale: desc.bumpScale });

function proceduralLook(materials, desc) {
  return { ...baseFinish(desc), map: materials.cloud, color: new THREE.Color(desc.fallbackColor), envMapIntensity: desc.envMapIntensity,
    clearcoat: desc.clearcoat || 0, clearcoatRoughness: desc.clearcoatRoughness, tiles: null,
    seam: new THREE.Color(desc.fallbackColor).multiplyScalar(0.62) };
}

function photoLook(materials, desc, photo) {
  const tuned = window.MaterialAdapter.adjustForLuminance(desc, photo.luminance);
  const tiles = materials.tiled && window.MaterialAdapter.tileParams(materials.tiled.tiling, materials.tiled.projection, desc.patternSizeM);
  return { ...baseFinish(desc), map: photo.texture, color: new THREE.Color(PHOTO_TINT), envMapIntensity: tuned.envMapIntensity,
    clearcoat: tuned.clearcoat, clearcoatRoughness: tuned.clearcoatRoughness, tiles: tiles || null,
    seam: new THREE.Color().setRGB(...photo.color, THREE.SRGBColorSpace).multiplyScalar(0.62) };
}

// The finish numbers a fade moves between.
const FADED = ['roughness', 'metalness', 'clearcoat', 'clearcoatRoughness', 'bumpScale', 'envMapIntensity'];
const finishOf = stone => Object.fromEntries(FADED.map(k => [k, stone[k]]));

// What is on screen now becomes the "before" a fade starts from: its photo
// (or procedural map) with its placement, tint, tiling, finish and UVs.
// Mid-fade, the nearer of the two looks is kept.
function holdCurrentLook(materials) {
  const stone = materials.stone, u = stone.userData.tileUniforms;
  if (materials.fade && u.stoneMix.value < 0.5) return;
  stone.map.updateMatrix();
  u.stonePrevMap.value = stone.map;
  u.stonePrevTransform.value.copy(stone.map.matrix);
  u.stonePrevColor.value.copy(stone.color);
  u.stonePrevTileOn.value = u.stoneTileOn.value;
  u.stonePrevTileCell.value.copy(u.stoneTileCell.value);
  u.stonePrevTileRoom.value.copy(u.stoneTileRoom.value);
  u.stonePrevTileSplit.value.copy(u.stoneTileSplit.value);
  productGroup.userData.stoneMeshes.forEach(({ mesh, geometry }) => {
    const before = g => { const uv = g.getAttribute('uv'); g.setAttribute('stoneUvPrev', uv); };
    before(geometry);
    if (mesh.geometry !== geometry) before(mesh.geometry);
  });
  materials.heldFinish = finishOf(stone);
}

// Puts a look on the material: at once, or fading in over the held one.
function showLook(materials, look, fade) {
  const stone = materials.stone, u = stone.userData.tileUniforms;
  stone.color.copy(look.color);
  stone.map = look.map;
  FADED.forEach(k => { stone[k] = look[k]; });
  u.stoneTileOn.value = look.tiles ? 1 : 0;
  if (look.tiles) {
    u.stoneTileCell.value.set(...look.tiles.cell);
    u.stoneTileRoom.value.set(...look.tiles.room);
    u.stoneTileSplit.value.set(...look.tiles.split);
  }
  stone.needsUpdate = true;
  touch();
  // A joint is a shadow line: darker than the stone's own colour (which AR takes it from).
  materials.seam.userData.stone = look.seam.clone();
  materials.seam.color.copy(look.seam).multiplyScalar(0.42);
  materials.pending = null;
  if (fade && materials.heldFinish) {
    materials.fade = { start: null, from: materials.heldFinish, to: finishOf(stone) };
    Object.assign(stone, materials.heldFinish);
    u.stoneMix.value = 0;
  } else {
    materials.fade = { to: finishOf(stone) };
    finishFade(materials);
  }
}

function finishFade(materials) {
  const stone = materials.stone, u = stone.userData.tileUniforms;
  if (materials.fade) Object.assign(stone, materials.fade.to);
  touch();
  materials.fade = null;
  u.stoneMix.value = 1;
  u.stonePrevMap.value = stone.map;
  (materials.retired || []).forEach(t => t.dispose());
  materials.retired = [];
}

// One frame of a running fade; a look held for a loading photo waits.
function stepFade(materials) {
  const fade = materials.fade;
  if (!fade || materials.pending) return;
  touch();
  // The fade runs from the first frame that draws it.
  if (fade.start === null) fade.start = performance.now();
  const t = window.Motion.fadeAt((performance.now() - fade.start) / 1000, STONE_FADE_S);
  if (t >= 1) { finishFade(materials); return; }
  const stone = materials.stone;
  FADED.forEach(k => { stone[k] = fade.from[k] + (fade.to[k] - fade.from[k]) * t; });
  stone.userData.tileUniforms.stoneMix.value = t;
}

// `fade`: the caller has held the look on screen (holdCurrentLook) and the
// new stone fades in over it.
function applyStone(materials, desc, fade) {
  const stone = materials.stone;
  // The old maps go once nothing shows them any more.
  materials.retired = (materials.retired || []).concat(materials.owned || []);
  if (!fade) { materials.retired.forEach(t => t.dispose()); materials.retired = []; }
  const grain = scaledTexture(textures.grain, 1.5, desc);
  const cloud = scaledTexture(proceduralMap(desc.procedural), desc.procedural.pattern === 'speckle' ? 2.5 : 0.6, desc);
  materials.owned = [grain, cloud];
  materials.cloud = cloud;
  materials.descriptor = desc;
  stone.roughness = desc.roughness;
  stone.roughnessMap = desc.microGrain ? grain : null;
  stone.metalness = desc.metalness || 0;
  stone.clearcoat = desc.clearcoat || 0;
  stone.clearcoatRoughness = desc.clearcoatRoughness;
  stone.bumpMap = desc.bumpScale > 0 ? grain : null;
  stone.bumpScale = desc.bumpScale;
  stone.envMapIntensity = desc.envMapIntensity;
  stone.userData.tileUniforms.stoneGlow.value = desc.translucent ? 0.24 : 0;
  const current = () => materials.descriptor === desc && productGroup && productGroup.userData.materials === materials;

  const cached = desc.source === 'image' && stoneTextures.get(desc.imageUrl);
  if (cached && cached.entry) {
    cached.lastUsed = ++stoneUseCounter;
    showLook(materials, photoLook(materials, desc, cached.entry), fade);
    return;
  }
  if (desc.source !== 'image' || !fade) {
    showLook(materials, proceduralLook(materials, desc), fade);
  } else {
    // The stone on screen (its finish too) stays while the photo loads.
    materials.pending = desc;
    materials.fade = { from: materials.heldFinish, to: finishOf(stone) };
    Object.assign(stone, materials.heldFinish);
    stone.userData.tileUniforms.stoneMix.value = 0;
    stone.needsUpdate = true;
    setTimeout(() => {
      if (current() && materials.pending === desc) showLook(materials, proceduralLook(materials, desc), true);
    }, PHOTO_WAIT_S * 1000);
  }
  if (desc.source !== 'image') return;
  loadStonePhoto(desc).then(photo => {
    // Only if this stone is still the one on screen.
    if (!photo || !current()) return;
    const smoothly = !reducedMotion.matches;
    if (smoothly && !materials.pending) holdCurrentLook(materials);
    showLook(materials, photoLook(materials, desc, photo), smoothly);
  });
}

// Tiled surfaces (see MaterialAdapter.tileCoords): the photo is sampled
// per tile -- each tile its own region, chosen by a fixed hash of the tile's
// grid cell. textureGrad keeps the mip level continuous across the joints.
// During a fade the stone shown before is sampled the same way, from its
// own photo, UVs and tiling (the stonePrev* uniforms), and mixed under it;
// at rest (stoneMix 1) only the stone on screen is sampled.
const STONE_TILE_VERTEX = `
attribute vec2 stoneTile;
varying vec2 vStoneTile;
attribute vec2 stoneUvPrev;
uniform mat3 stonePrevTransform;
varying vec2 vStonePrevUv;
`;
const STONE_TILE_FRAGMENT = `
uniform float stoneGlow;
uniform float stoneTileOn;
uniform vec2 stoneTileCell;
uniform vec2 stoneTileRoom;
uniform vec2 stoneTileSplit;
varying vec2 vStoneTile;
uniform float stoneMix;
uniform sampler2D stonePrevMap;
uniform vec3 stonePrevColor;
uniform float stonePrevTileOn;
uniform vec2 stonePrevTileCell;
uniform vec2 stonePrevTileRoom;
uniform vec2 stonePrevTileSplit;
varying vec2 vStonePrevUv;
vec4 stoneSample(sampler2D tex, vec2 baseUv, float tileOn, vec2 tileCell, vec2 tileRoom, vec2 tileSplit) {
  vec2 stoneUv = baseUv;
  vec2 stoneGx = dFdx(baseUv), stoneGy = dFdy(baseUv);
  vec2 tileGx = dFdx(vStoneTile) * tileCell, tileGy = dFdy(vStoneTile) * tileCell;
  if (tileOn > 0.5 && vStoneTile.x > -1000.0) {
    vec2 cell = floor(vStoneTile) * tileSplit;
    vec2 pick = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453);
    // Split axes restart the photo in every tile; a joint-free axis runs on.
    stoneUv = mix(vStoneTile, fract(vStoneTile), tileSplit) * tileCell + pick * tileRoom;
    stoneGx = tileGx;
    stoneGy = tileGy;
  }
  return textureGrad(tex, stoneUv, stoneGx, stoneGy);
}
`;
// Side faces and the underside of a stone are a little duller than its polished top (the audit's
// «разная шероховатость»): the roughness up and the clear coat down where the face does not look up.
const STONE_EDGE_ROUGHNESS = `
  float stoneUp = dot(normalize(vNormal), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  float stoneSide = 1.0 - smoothstep(0.55, 0.9, stoneUp);
  roughnessFactor = min(1.0, roughnessFactor + 0.18 * stoneSide);
`;
const STONE_EDGE_COAT = `
#ifdef USE_CLEARCOAT
  material.clearcoat *= 1.0 - 0.6 * stoneSide;
#endif
`;
// A translucent stone (onyx, agate) glows a little from within: its own picture lent back as light.
const STONE_GLOW = `
  totalEmissiveRadiance += diffuseColor.rgb * stoneGlow;
`;
const STONE_TILE_MAP = `
#ifdef USE_MAP
  vec4 stoneNow = stoneSample(map, vMapUv, stoneTileOn, stoneTileCell, stoneTileRoom, stoneTileSplit);
  if (stoneMix < 1.0) {
    vec4 stoneBefore = vec4(stonePrevColor, diffuseColor.a) * stoneSample(stonePrevMap, vStonePrevUv, stonePrevTileOn, stonePrevTileCell, stonePrevTileRoom, stonePrevTileSplit);
    diffuseColor = mix(stoneBefore, diffuseColor * stoneNow, stoneMix);
  } else {
    diffuseColor *= stoneNow;
  }
#endif
`;

function buildStoneMaterial(desc) {
  const stone = new THREE.MeshPhysicalMaterial({ color: desc.fallbackColor });
  const uniforms = {
    stoneTileOn: { value: 0 },
    stoneTileCell: { value: new THREE.Vector2(1, 1) },
    stoneTileRoom: { value: new THREE.Vector2(0, 0) },
    stoneTileSplit: { value: new THREE.Vector2(1, 1) },
    stoneGlow: { value: 0 },
    stoneMix: { value: 1 },
    stonePrevMap: { value: null },
    stonePrevTransform: { value: new THREE.Matrix3() },
    stonePrevColor: { value: new THREE.Color() },
    stonePrevTileOn: { value: 0 },
    stonePrevTileCell: { value: new THREE.Vector2(1, 1) },
    stonePrevTileRoom: { value: new THREE.Vector2(0, 0) },
    stonePrevTileSplit: { value: new THREE.Vector2(1, 1) },
  };
  stone.userData.tileUniforms = uniforms;
  stone.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = STONE_TILE_VERTEX + shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n  vStoneTile = stoneTile;\n  vStonePrevUv = (stonePrevTransform * vec3(stoneUvPrev, 1.0)).xy;');
    shader.fragmentShader = STONE_TILE_FRAGMENT + shader.fragmentShader
      .replace('#include <map_fragment>', STONE_TILE_MAP)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + String.fromCharCode(10) + STONE_EDGE_ROUGHNESS)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + String.fromCharCode(10) + STONE_GLOW)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>' + String.fromCharCode(10) + STONE_EDGE_COAT);
  };
  stone.customProgramCacheKey = () => 'stone-tiles';
  return stone;
}

// A soft dark band for the places where things meet (a top and its backsplash or wall): black,
// most opaque at its first edge (u = 0), fading to nothing. One texture for the page's life.
let contactRamp = null;
function contactRampTexture() {
  if (contactRamp) return contactRamp;
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 4;
  const g = canvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 128, 0);
  for (let i = 0; i <= 8; i++) grad.addColorStop(i / 8, 'rgba(0,0,0,' + (0.46 * Math.pow(1 - i / 8, 2.2)).toFixed(3) + ')');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 4);
  contactRamp = new THREE.CanvasTexture(canvas);
  return contactRamp;
}
// The fire's textures, one each for the page's life: a flame (a teardrop, yellow core to orange
// edge) and a round soft glow.
let flameTex = null, glowTex = null;
function flameTexture() {
  if (flameTex) return flameTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  const body = new Path2D();
  body.moveTo(64, 4);
  body.bezierCurveTo(70, 70, 118, 110, 106, 190);
  body.bezierCurveTo(100, 236, 28, 236, 22, 190);
  body.bezierCurveTo(14, 130, 54, 100, 64, 4);
  const grad = g.createRadialGradient(64, 196, 6, 64, 170, 110);
  grad.addColorStop(0, 'rgba(255,250,200,0.95)');
  grad.addColorStop(0.35, 'rgba(255,190,70,0.8)');
  grad.addColorStop(0.75, 'rgba(240,90,20,0.45)');
  grad.addColorStop(1, 'rgba(200,40,10,0)');
  g.filter = 'blur(2px)';
  g.fillStyle = grad;
  g.fill(body);
  flameTex = new THREE.CanvasTexture(c);
  flameTex.colorSpace = THREE.SRGBColorSpace;
  return flameTex;
}
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  // Falls off as light does; the view adds it up in linear light, where a straight ramp ends in a rim.
  for (let i = 0; i <= 10; i++) {
    const u = i / 10, a = 0.75 * Math.pow(1 - u, 2.6);
    grad.addColorStop(u, `rgba(255,${Math.round(165 - 60 * u)},${Math.round(78 - 40 * u)},${a.toFixed(4)})`);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}
const SEAM_OPACITY = 0.7;
const contactMaterial = () => new THREE.MeshBasicMaterial({
  color: '#000000', map: contactRampTexture(), transparent: true, depthWrite: false,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
});

// One set for the page's life: a new size or a new part is new meshes, not new
// materials (each would be compiled again, a stall in the middle of a movement).
let kit = null;
const LIGHT_COLOR = new THREE.Color('#ffd7a3').multiplyScalar(3.2);   // brighter than white: it glows (fine-render.js)
function productMaterials(desc) {
  if (!kit) kit = buildMaterials(desc);
  return kit;
}

function buildMaterials(desc) {
  const stone = buildStoneMaterial(desc);
  return {
    contact: contactMaterial(),
    stone,
    metal: new THREE.MeshStandardMaterial({ color: '#9a9ea2', metalness: 0.85, roughness: 0.32, envMapIntensity: 1.1, side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#0d0d0e', roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 }),
    // A sink's brushed stainless steel (lighter and less mirror-like than «metal», so its inside
    // reads under the studio light), a tap's polished chrome, and the dark of a drain's opening.
    steel: new THREE.MeshStandardMaterial({ color: '#b4b9be', metalness: 0.7, roughness: 0.38, envMapIntensity: 1.0, side: THREE.DoubleSide }),
    chrome: new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.88, roughness: 0.16, envMapIntensity: 3.2 }),
    hole: new THREE.MeshBasicMaterial({ color: '#08090a' }),
    // A fireplace's firebox: soot-dark inside (seen through the opening), logs, and the fire.
    firebox: new THREE.MeshStandardMaterial({ color: '#17120f', roughness: 0.95, metalness: 0, side: THREE.BackSide }),
    log: new THREE.MeshStandardMaterial({ color: '#3b2619', roughness: 0.9, metalness: 0 }),
    ember: new THREE.MeshBasicMaterial({ color: '#ff6a1f' }),
    flame: new THREE.MeshBasicMaterial({ map: flameTexture(), color: new THREE.Color(1.5, 1.05, 0.7), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    emberGlow: new THREE.MeshBasicMaterial({ map: glowTexture(), color: new THREE.Color(1.3, 0.55, 0.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    // The firebox insert's door (2026-12-07): a black cast-iron frame and a clear glass with a
    // faint dark tint and a glossy reflection, the fire seen through it.
    'insert-frame': new THREE.MeshStandardMaterial({ color: '#151515', roughness: 0.55, metalness: 0.55, envMapIntensity: 0.8 }),
    'insert-glass': new THREE.MeshPhysicalMaterial({ color: '#2a2622', roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 1.4 }),
    // Stair structure (concrete) -- visibly not stone, so stone risers read.
    body: new THREE.MeshStandardMaterial({ color: '#66686a', roughness: 0.95, metalness: 0, envMapIntensity: 0.35 }),
    // Warm plaster: lighter than the studio so a wall reads as a wall, darker
    // than any stone so the product stays the brightest thing in view.
    context: new THREE.MeshStandardMaterial({ color: '#6f675d', roughness: 0.95, metalness: 0, envMapIntensity: 0.4 }),
    'context-glass': new THREE.MeshPhysicalMaterial({ color: '#5f676c', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.45, envMapIntensity: 1.3 }),
    seam: new THREE.LineBasicMaterial({ color: desc.fallbackColor, transparent: true, opacity: SEAM_OPACITY }),
    seamComing: new THREE.LineBasicMaterial({ color: desc.fallbackColor, transparent: true, opacity: 0 }),
    burner: new THREE.MeshBasicMaterial({ color: '#4d4a47' }),
    // Backlight (a panel or wall «с подсветкой»): a warm LED glow, unlit.
    light: new THREE.MeshBasicMaterial({ color: LIGHT_COLOR }),
  };
}

// ---- geometry ------------------------------------------------------------

// A stone prism is a solid with its real edge profile (EdgeProfile, a UMD
// script on window): the profile only along the edges open to the room, the
// plan its exact size, smooth where the stone is curved.
const toVec2 = pts => pts.map(p => new THREE.Vector2(p.x, p.y));
// `faces`: how the flat faces are cut into triangles, one list per face --
// filled in when empty, followed when given, so that two sizes of one part are
// the same triangles and can be moved one into the other (startMotion).
function buildStoneSolid(part, faces) {
  const follow = faces && faces.length ? faces : null;
  let k = 0;
  const solid = window.EdgeProfile.buildSolid(part, {
    triangulate: (contour, holes) => {
      const count = contour.length + holes.reduce((n, h) => n + h.length, 0);
      if (follow) {
        const face = follow[k++];
        if (!face || face.count !== count) throw new Error('another shape');
        return face.triangles;
      }
      const triangles = THREE.ShapeUtils.triangulateShape(toVec2(contour), holes.map(toVec2));
      if (faces) faces.push({ count, triangles });
      return triangles;
    },
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(solid.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(solid.normals, 3));
  return geometry;
}

function buildPrismGeometry(part) {
  // Shape lives in (x, -z); rotating -90deg about X maps shape-y to world -Z
  // and the extrusion to world +Y.
  const shape = new THREE.Shape();
  part.outline.forEach(([x, z], i) => (i === 0 ? shape.moveTo(x, -z) : shape.lineTo(x, -z)));
  shape.closePath();
  (part.holes || []).forEach(h => {
    const path = new THREE.Path();
    if (h.rect) {
      const { x, z, w, l } = h.rect;
      path.moveTo(x - w / 2, -(z - l / 2));
      path.lineTo(x - w / 2, -(z + l / 2));
      path.lineTo(x + w / 2, -(z + l / 2));
      path.lineTo(x + w / 2, -(z - l / 2));
      path.closePath();
    } else {
      path.absarc(h.circle.x, -h.circle.z, h.circle.r, 0, Math.PI * 2, true);
    }
    shape.holes.push(path);
  });
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, part.y1 - part.y0), bevelEnabled: false, curveSegments: 20 });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, part.y0, 0);
  return geometry;
}

function addMesh(group, geometry, material, position, cast) {
  const mesh = new THREE.Mesh(geometry, material);
  if (position) mesh.position.set(...position);
  mesh.castShadow = cast !== false;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

// Integrated sink: a real hollow stone bowl under the slab's opening --
// stone walls of real thickness around the cavity and a stone floor -- so
// its inner faces are there from any camera angle. (Built from single-sided
// planes, as the steel basins are, the walls faced outward and vanished
// when looking into the bowl.) The cavity is flush with the opening's
// straight face, which is the cut itself (EdgeProfile: the profile goes into
// the stone).
//
// No seam (2026-10-10): the slab's profile rounds its opening at the bottom
// too, and a bowl that began at the slab's underside left that rounding as
// a groove all round the bowl -- a line where the bowl met the slab. So the
// walls rise inside the opening up to where its top rounding begins, a
// hair inside it (STONE_BOWL_OVERLAP_M) so they alone are seen: from the
// countertop, the stone turns over the softened rim straight down into the
// bowl. (The bowl also takes the slab's own piece of stone -- see
// buildProductGroup -- so the veins run on into it.)
const STONE_BOWL_WALL_M = 0.02;
const STONE_BOWL_OVERLAP_M = 0.0005;
function buildStoneBowl(group, part, materials) {
  const [cx, top, cz] = part.center;
  const [sx, depth, sz] = part.size;
  const slabM = part.slabThicknessM || 0;
  const rounding = window.EdgeProfile.profile(window.EdgeProfile.holeEdge(part.edge), 0, slabM).topSize;
  const rise = Math.max(0, slabM - rounding);   // from the slab's underside to where its top rounding begins
  const w = sx / 2 - STONE_BOWL_OVERLAP_M, l = sz / 2 - STONE_BOWL_OVERLAP_M, t = STONE_BOWL_WALL_M;
  const shape = new THREE.Shape();
  shape.moveTo(-w - t, -l - t); shape.lineTo(w + t, -l - t); shape.lineTo(w + t, l + t); shape.lineTo(-w - t, l + t); shape.closePath();
  const cavity = new THREE.Path();
  cavity.moveTo(-w, -l); cavity.lineTo(-w, l); cavity.lineTo(w, l); cavity.lineTo(w, -l); cavity.closePath();
  shape.holes.push(cavity);
  const walls = new THREE.ExtrudeGeometry(shape, { depth: depth + rise, bevelEnabled: false });
  walls.rotateX(-Math.PI / 2);
  addMesh(group, walls, materials.stone, [cx, top - depth, cz]);
  addMesh(group, new THREE.BoxGeometry(2 * (w + t), t, 2 * (l + t)), materials.stone, [cx, top - depth - t / 2, cz]);
  const drain = new THREE.CircleGeometry(Math.min(w, l) * 0.18, 32);
  drain.rotateX(-Math.PI / 2);
  addMesh(group, drain, materials.metal, [cx, top - depth + 0.0008, cz], false);
}

function buildBasin(group, part, material) {
  const [cx, top, cz] = part.center;
  const [sx, depth, sz] = part.size;
  const bottom = new THREE.PlaneGeometry(sx, sz);
  bottom.rotateX(-Math.PI / 2);
  addMesh(group, bottom, material, [cx, top - depth, cz]);
  [[sx, 0, sz / 2, 0], [sx, 0, -sz / 2, Math.PI], [sz, sx / 2, 0, Math.PI / 2], [sz, -sx / 2, 0, -Math.PI / 2]].forEach(([w, dx, dz, rot]) => {
    const wall = new THREE.PlaneGeometry(w, depth);
    const mesh = addMesh(group, wall, material, [cx + dx, top - depth / 2, cz + dz]);
    mesh.rotation.y = rot;
  });
}

// A steel sink as one is (2026-11-04, the owner: «мойка и смеситель»): a drawn bowl, not a box --
// rounded corners standing up the walls, a rounded floor, a drain with its basket. The bowl is a
// loft of rounded rectangles from its rim down: walls straight, then a quarter-round into the floor.
const SINK_CORNER_M = 0.02;     // the walls' vertical corners
const SINK_FLOOR_ROUND_M = 0.028;   // where the walls turn into the floor
const SINK_DRAIN_R_M = 0.036;
function roundedRectOutline(hw, hl, r, perCorner) {
  const pts = [];
  [[1, 1, 0], [-1, 1, 0.5], [-1, -1, 1], [1, -1, 1.5]].forEach(([sx, sz, quarter]) => {
    for (let i = 0; i <= perCorner; i++) {
      const a = (quarter + i / perCorner * 0.5) * Math.PI;
      pts.push([sx * (hw - r) + Math.cos(a) * r, sz * (hl - r) + Math.sin(a) * r]);
    }
  });
  return pts;
}
function sinkBowlGeometry(sx, depth, sz) {
  const hw = sx / 2, hl = sz / 2;
  const rb = Math.min(SINK_FLOOR_ROUND_M, depth / 2, hw * 0.4, hl * 0.4);
  const levels = [[0, 0], [0, -(depth - rb)]];
  for (let k = 1; k <= 5; k++) {
    const a = k / 5 * Math.PI / 2;
    levels.push([rb * (1 - Math.cos(a)), -(depth - rb) - rb * Math.sin(a)]);
  }
  const rings = levels.map(([inset]) => roundedRectOutline(hw - inset, hl - inset, Math.max(SINK_CORNER_M - inset, 0.004), 5));
  const n = rings[0].length;
  const positions = [], index = [];
  rings.forEach((ring, i) => ring.forEach(([x, z]) => positions.push(x, levels[i][1], z)));
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j, b = i * n + (j + 1) % n, c = (i + 1) * n + j, d = (i + 1) * n + (j + 1) % n;
      index.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return { geometry: g, floorInset: rb };
}
function buildSteelSink(group, part, materials) {
  const [cx, top, cz] = part.center;
  const [sx0, depth, sz0] = part.size;
  const sx = sx0 - 0.002, sz = sz0 - 0.002;   // a hair inside the opening's walls: no flicker where they meet
  const { geometry, floorInset } = sinkBowlGeometry(sx, depth, sz);
  addMesh(group, geometry, materials.steel, [cx, top, cz]);
  // The floor: its rounded rectangle with the drain's round opening.
  const hw = sx / 2 - floorInset, hl = sz / 2 - floorInset;
  const floor = new THREE.Shape(roundedRectOutline(hw, hl, Math.max(SINK_CORNER_M - floorInset, 0.004), 5).map(([x, z]) => new THREE.Vector2(x, z)));
  const opening = new THREE.Path();
  opening.absarc(0, 0, SINK_DRAIN_R_M, 0, Math.PI * 2, true);
  floor.holes.push(opening);
  const plate = new THREE.ShapeGeometry(floor, 8);
  plate.rotateX(-Math.PI / 2);
  const floorY = top - depth;
  addMesh(group, plate, materials.steel, [cx, floorY, cz], false);
  // The drain: its dark opening a little below, a polished collar round it, the basket's rings.
  const dark = new THREE.CircleGeometry(SINK_DRAIN_R_M, 32);
  dark.rotateX(-Math.PI / 2);
  addMesh(group, dark, materials.hole, [cx, floorY - 0.012, cz], false);
  const ring = (r0, r1, y, mat) => {
    const g = new THREE.RingGeometry(r0, r1, 40);
    g.rotateX(-Math.PI / 2);
    addMesh(group, g, mat, [cx, floorY + y, cz], false);
  };
  ring(SINK_DRAIN_R_M - 0.004, SINK_DRAIN_R_M + 0.009, 0.0012, materials.chrome);
  ring(0.0215, 0.0245, -0.004, materials.chrome);
  ring(0.0105, 0.0125, -0.004, materials.chrome);
  const knob = new THREE.CircleGeometry(0.0055, 20);
  knob.rotateX(-Math.PI / 2);
  addMesh(group, knob, materials.chrome, [cx, floorY - 0.004, cz], false);
}

// A mixer tap: a round base and body, a gooseneck arching over the sink, an aerator at its tip and a
// single lever on the side. Built along +X (where its spout points), turned to `dir` and set on
// the hole; every piece is baked into its own geometry, so the group stays flat for AR.
function buildFaucet(group, part, materials) {
  const [cx, top, cz] = part.center;
  const s = part.scale || 1;
  const turn = Math.atan2(-part.dir[1], part.dir[0]);
  const put = (geometry, material) => {
    geometry.rotateY(turn);
    geometry.translate(cx, top, cz);
    return addMesh(group, geometry, material, null, true);
  };
  const cylinder = (rTop, rBottom, h, y, material) => {
    const g = new THREE.CylinderGeometry(rTop * s, rBottom * s, h * s, 32);
    g.translate(0, (y + h / 2) * s, 0);
    return put(g, material);
  };
  cylinder(0.027, 0.029, 0.007, 0, materials.chrome);       // the base plate over the hole
  cylinder(0.0185, 0.0215, 0.14, 0.007, materials.chrome);  // the body
  cylinder(0.0175, 0.0185, 0.006, 0.147, materials.chrome); // its cap
  // The gooseneck: straight up, then a round arch that comes down over the sink.
  const R = 0.085, y0 = 0.2;
  const path = [new THREE.Vector3(0, 0.15 * s, 0), new THREE.Vector3(0, y0 * s, 0)];
  const end = -20 * Math.PI / 180;
  for (let i = 1; i <= 22; i++) {
    const phi = Math.PI + (end - Math.PI) * i / 22;
    path.push(new THREE.Vector3((R + R * Math.cos(phi)) * s, (y0 + R * Math.sin(phi)) * s, 0));
  }
  const neck = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path, false, 'centripetal'), 72, 0.0105 * Math.sqrt(s), 20, false);
  put(neck, materials.chrome);
  // The aerator at the tip, along the arch's direction there.
  const tip = path[path.length - 1], dirEnd = new THREE.Vector3(Math.sin(end), -Math.cos(end), 0).normalize();
  const aerator = new THREE.CylinderGeometry(0.0125 * Math.sqrt(s), 0.0125 * Math.sqrt(s), 0.03 * s, 24);
  aerator.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirEnd));
  aerator.translate(tip.x + dirEnd.x * 0.012 * s, tip.y + dirEnd.y * 0.012 * s, 0);
  put(aerator, materials.chrome);
  // The lever on the body's side: a boss, then a rounded bar angled a little up.
  const boss = new THREE.CylinderGeometry(0.0085 * s, 0.0085 * s, 0.024 * s, 20);
  boss.rotateX(Math.PI / 2);
  boss.translate(0, 0.118 * s, 0.0205 * s);
  put(boss, materials.chrome);
  const lever = new THREE.CapsuleGeometry(0.0058 * s, 0.07 * s, 6, 14);
  lever.translate(0, (0.035 + 0.0058) * s, 0);
  lever.rotateX(65 * Math.PI / 180);
  lever.translate(0, 0.118 * s, 0.032 * s);
  put(lever, materials.chrome);
}

// A fireplace's firebox (2026-11-04, the audit's «огонь в камине»): the dark box seen from inside
// through its open front (+X), two logs, a bed of embers and a fire of crossed flames. Lit by its
// own colour only -- no extra light, so the stone's shaders stay as they are.
function buildFirebox(group, part, materials) {
  const [cx, cy, cz] = part.center, [sx, sy, sz] = part.size;
  addMesh(group, new THREE.BoxGeometry(sx, sy, sz), materials.firebox, [cx, cy, cz], false);
  const floor = cy - sy / 2, back = cx - sx / 2;
  const r = Math.min(0.05, sy * 0.1);
  [-0.17, 0.12].forEach((k, i) => {
    const log = new THREE.CylinderGeometry(r, r * 0.9, sz * 0.72, 12);
    log.rotateX(Math.PI / 2);
    log.rotateY(i ? 0.12 : -0.1);
    addMesh(group, log, materials.log, [cx + k * sx * 0.5, floor + r, cz], false);
  });
  const bed = new THREE.PlaneGeometry(sx * 0.6, sz * 0.6);
  bed.rotateX(-Math.PI / 2);
  addMesh(group, bed, materials.emberGlow, [cx, floor + 0.01, cz], false);
  const back2 = new THREE.PlaneGeometry(sz * 0.8, sy * 0.7);
  back2.rotateY(Math.PI / 2);
  addMesh(group, back2, materials.emberGlow, [back + 0.01, floor + sy * 0.3, cz], false);
  [[-0.22, 0.6], [0, 0.85], [0.22, 0.55]].forEach(([k, h], i) => {
    const w = Math.min(0.2, sz * 0.3), height = Math.min(0.5, sy * 0.62) * h;
    [0, Math.PI / 2].forEach(rot => {
      const flame = new THREE.PlaneGeometry(w, height);
      flame.translate(0, height / 2, 0);
      flame.rotateY(rot + 0.35 * (i - 1));
      addMesh(group, flame, materials.flame, [cx, floor + r * 1.4, cz + k * sz * 0.5], false);
    });
  });
}

// A soap dispenser in its hole: a collar, a chrome post, a pump head and a short spout toward the sink.
function buildDispenser(group, part, materials) {
  const [cx, top, cz] = part.center;
  const turn = Math.atan2(-part.dir[1], part.dir[0]);
  const put = (geometry, material) => {
    geometry.rotateY(turn);
    geometry.translate(cx, top, cz);
    return addMesh(group, geometry, material, null, true);
  };
  const cyl = (rTop, rBottom, h, y) => { const g = new THREE.CylinderGeometry(rTop, rBottom, h, 24); g.translate(0, y + h / 2, 0); return g; };
  put(cyl(0.0185, 0.02, 0.005, 0), materials.chrome);
  put(cyl(0.0105, 0.012, 0.08, 0.005), materials.chrome);
  put(cyl(0.0125, 0.0125, 0.018, 0.085), materials.chrome);
  const spout = new THREE.CylinderGeometry(0.0045, 0.0045, 0.045, 12);
  spout.rotateZ(-Math.PI / 2);
  spout.translate(0.0225, 0.099, 0);
  put(spout, materials.chrome);
  const tip = new THREE.CylinderGeometry(0.0045, 0.0045, 0.016, 12);
  tip.translate(0.045, 0.092, 0);
  put(tip, materials.chrome);
}

// A flush socket: a steel round plate a hair over the stone with two dark sockets in it.
function buildSocket(group, part, materials) {
  const [cx, top, cz] = part.center;
  const plate = new THREE.CylinderGeometry(0.0235, 0.0235, 0.003, 36);
  addMesh(group, plate, materials.chrome, [cx, top + 0.0015, cz], false);
  [-0.0095, 0.0095].forEach(dz => {
    const g = new THREE.CircleGeometry(0.0042, 16);
    g.rotateX(-Math.PI / 2);
    addMesh(group, g, materials.hole, [cx, top + 0.0033, cz + dz], false);
  });
}

// An induction hob as one is (2026-11-04, the owner: «чуть реалистичнее»): a thin black glass
// plate with rounded corners and a polished bevel, its zones printed as fine rings -- two large,
// two small -- and the touch controls along the front edge (+X, away from the wall): the power
// key, a slider 0..9, a timer. The print is a canvas drawn once at the plate's size.
const COOKTOP_PX_PER_M = 1800;
const COOKTOP_CORNER_M = 0.008;
const COOKTOP_BEVEL_M = 0.0012;
const cooktopPrints = new Map();   // 'sx x sz' -> its texture, for the page's life
function cooktopPrint(sx, sz, zoneCount) {
  const key = sx.toFixed(3) + 'x' + sz.toFixed(3) + 'x' + zoneCount;
  if (cooktopPrints.has(key)) return cooktopPrints.get(key);
  // The canvas as seen from the front: across it the run (left to right), down it the depth (wall to front).
  const k = COOKTOP_PX_PER_M, w = Math.round(sz * k), h = Math.round(sx * k);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  g.fillStyle = '#0a0a0b';
  g.fillRect(0, 0, w, h);
  const m = v => v * k;
  // The controls take a band along the front edge; the zones are laid out in the rest of the depth, so a
  // smaller plate (a narrow top, a compact two-zone hob: the owner, 2026-11-17) never has a burner under its
  // controls. Four zones: large front-left and back-right, small back-left and front-right; two: a large and a
  // small side by side. [across the run 0..1, from the wall in m, radius in m]
  const strip = Math.min(0.076, sx * 0.25), pad = 0.015;
  const usable = sx - strip - 2 * pad;
  const rows = zoneCount === 2 ? 1 : 2, rowH = usable / rows;
  const rBig = Math.min(0.095, rowH * 0.48, sz * 0.23), rSmall = rBig * 0.74;
  const yBack = pad + rowH / 2, yFront = pad + rowH * (rows - 0.5);
  const zones = zoneCount === 2
    ? [[0.27, yBack, rBig], [0.73, yBack, rSmall]]
    : [[0.27, yFront, rBig], [0.27, yBack, rSmall], [0.73, yBack, rBig], [0.73, yFront, rSmall]];
  zones.forEach(([u, d, r]) => {
    const x = u * w, y = m(d), R = m(r);
    g.strokeStyle = 'rgba(150, 150, 146, 0.55)';
    g.lineWidth = m(0.0022);
    g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(150, 150, 146, 0.22)';
    g.lineWidth = m(0.0012);
    g.beginPath(); g.arc(x, y, R * 0.62, 0, Math.PI * 2); g.stroke();
    // Four short ticks at the ring's quarters, as hobs mark a zone's middle.
    g.strokeStyle = 'rgba(150, 150, 146, 0.5)';
    g.lineWidth = m(0.0018);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
      g.beginPath(); g.moveTo(x + c * (R + m(0.005)), y + s * (R + m(0.005))); g.lineTo(x + c * (R + m(0.011)), y + s * (R + m(0.011))); g.stroke();
    }
  });
  // The controls, a strip along the front edge.
  const cy = h - m(strip / 2), ink = 'rgba(205, 205, 200, 0.78)';
  g.strokeStyle = ink; g.fillStyle = ink; g.lineCap = 'round';
  // Power: an open ring and its stroke.
  const px = m(0.055), pr = m(0.0075);
  g.lineWidth = m(0.0016);
  g.beginPath(); g.arc(px, cy, pr, -Math.PI / 2 + 0.55, Math.PI * 1.5 - 0.55); g.stroke();
  g.beginPath(); g.moveTo(px, cy - pr - m(0.002)); g.lineTo(px, cy - m(0.001)); g.stroke();
  // The slider: a line with its steps, the numbers over it.
  const half = Math.min(0.11, Math.max(0.03, sz / 2 - 0.09));   // the slider keeps clear of the power key and the timer on a narrow plate
  const s0 = w / 2 - m(half), s1 = w / 2 + m(half);
  g.lineWidth = m(0.0012);
  g.beginPath(); g.moveTo(s0, cy + m(0.004)); g.lineTo(s1, cy + m(0.004)); g.stroke();
  g.font = '500 ' + Math.round(m(0.0085)) + 'px Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (let i = 0; i <= 9; i++) {
    const x = s0 + (s1 - s0) * i / 9;
    g.beginPath(); g.moveTo(x, cy + m(0.001)); g.lineTo(x, cy + m(0.007)); g.stroke();
    g.fillText(String(i), x, cy - m(0.003));
  }
  // Timer: a dial with two hands.
  const tx = w - m(0.055), tr = m(0.0075);
  g.lineWidth = m(0.0016);
  g.beginPath(); g.arc(tx, cy, tr, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(tx, cy - tr * 0.6); g.lineTo(tx, cy); g.lineTo(tx + tr * 0.45, cy + tr * 0.2); g.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  cooktopPrints.set(key, texture);
  return texture;
}
function roundedRect(sx, sz, r) {
  const shape = new THREE.Shape(), x = sx / 2, y = sz / 2;
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y); shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r); shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y); shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r); shape.quadraticCurveTo(-x, -y, -x + r, -y);
  return shape;
}
function buildCooktop(group, part, materials) {
  const [cx, top, cz] = part.center;
  // The plate is built facing +X (its front), then turned to face part.front: on a wing the plate stands a
  // quarter-turn, its footprint's x and z swapped, and its controls face the room, the person at the hob.
  const front = part.front || [1, 0];
  const turnY = Math.atan2(-front[1], front[0]);
  const quarter = Math.abs(front[1]) > Math.abs(front[0]);
  const [sx, sy, sz] = quarter ? [part.size[2], part.size[1], part.size[0]] : part.size;
  // The plate: its flat top the shape, the bevel round it out to the full size.
  const b = COOKTOP_BEVEL_M, flat = roundedRect(sx - 2 * b, sz - 2 * b, COOKTOP_CORNER_M);
  const plate = new THREE.ExtrudeGeometry(flat, { depth: Math.max(0.001, sy - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 6 });
  plate.rotateX(-Math.PI / 2);
  plate.translate(0, b, 0);
  plate.rotateY(turnY);
  addMesh(group, plate, materials.glass, [cx, top, cz]);
  // The print on its top, just over the glass, its own glossy black.
  const printed = cooktopPrint(sx, sz, part.zones || 4);
  if (!materials.cooktop) {
    materials.cooktop = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', map: printed, roughness: 0.06, metalness: 0, envMapIntensity: 1.1,
    });
  }
  materials.cooktop.map = printed;
  const print = new THREE.ShapeGeometry(flat, 6);
  print.rotateX(-Math.PI / 2);
  // Seen from the front (+X): the canvas's left is +Z, its top the wall side (-X).
  const pos = print.attributes.position, uv = print.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (sz / 2 - pos.getZ(i)) / sz, 1 - (pos.getX(i) + sx / 2) / sx);
  uv.needsUpdate = true;
  print.rotateY(turnY);
  addMesh(group, print, materials.cooktop, [cx, top + sy + 0.0004, cz], false);
}

function buildFloor(group, layout, materials) {
  const { min, max } = layout.bounds;
  const radius = Math.max(max[0] - min[0], max[2] - min[2]) * 1.0 + 1.6;
  if (!materials.floor) {
    materials.floor = new THREE.MeshStandardMaterial({
      color: FLOOR_COLOR, roughness: 0.86, metalness: 0, alphaMap: textures.floorFade, transparent: true, envMapIntensity: 0.55,
    });
  }
  const floorMaterial = materials.floor;
  floorMaterial.opacity = 1;
  floorMaterial.depthWrite = true;
  const disc = new THREE.CircleGeometry(radius, 72);
  disc.rotateX(-Math.PI / 2);
  const mesh = addMesh(group, disc, floorMaterial, [(min[0] + max[0]) / 2, layout.floorY - 0.0005, (min[2] + max[2]) / 2], false);
  mesh.receiveShadow = true;
  group.userData.floorDisc = mesh;
  group.userData.floorRadius = radius;
}

// Layout-space vertex positions/normals of a stone mesh, kept so its UVs
// can be re-projected for another stone without rebuilding the geometry.
function captureStoneMesh(mesh, part, index) {
  mesh.updateMatrix();
  const { position, normal } = mesh.geometry.attributes;
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrix);
  const positions = new Float32Array(position.count * 3);
  const normals = new Float32Array(position.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrix);
    positions[i * 3] = v.x; positions[i * 3 + 1] = v.y; positions[i * 3 + 2] = v.z;
    v.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
    normals[i * 3] = v.x; normals[i * 3 + 1] = v.y; normals[i * 3 + 2] = v.z;
  }
  const projection = window.MaterialAdapter.partProjection(part, index);
  const tiles = window.MaterialAdapter.tileCoords(positions, normals, part.tiling, projection);
  mesh.geometry.setAttribute('stoneTile', new THREE.BufferAttribute(tiles, 2));
  // `geometry`: the part's own; while it is on its way the mesh shows another (startMotion).
  return { mesh, geometry: mesh.geometry, positions, normals, projection, tiling: part.tiling || null };
}

// Which piece of the photo a stone part is cut from. By what the part is, not
// by its place in the list, so that adding a wing or a sink never changes the
// stone of the parts already there.
const PIECES = { main: 0, wing: 1, backsplash: 3, 'wall-panel': 4, island: 5, bar: 6, 'bar-leg': 7, curb: 9 };
function pieceOf(part, order, index) {
  if (part.name === 'tread' || part.name === 'landing') return order * 2;
  if (part.name === 'riser') return order * 2 + 1;
  return part.name in PIECES ? PIECES[part.name] + order : index;
}

// Every stone part is its own piece of stone at the stone's physical
// pattern size (see MaterialAdapter.partProjection).
function projectStoneUVs(group, desc) {
  group.userData.stoneMeshes.forEach(({ geometry, positions, normals, projection }) => {
    const uv = new THREE.BufferAttribute(window.MaterialAdapter.stoneUVs(positions, normals, { projection, patternSizeM: desc.patternSizeM }), 2);
    geometry.setAttribute('uv', uv);
    // The UVs a fade samples the stone shown before with (holdCurrentLook).
    if (!geometry.getAttribute('stoneUvPrev')) geometry.setAttribute('stoneUvPrev', uv);
  });
  group.userData.patternSizeM = desc.patternSizeM.join('x');
  if (motion) projectMotion(desc);
}

const APRON_NAMES = ['wrap', 'wing-wrap'];
function buildProductGroup(layout, materialDescriptor) {
  const group = new THREE.Group();
  const materials = productMaterials(materialDescriptor);
  group.userData.materials = materials;
  group.userData.stoneMeshes = [];
  let stoneIndex = 0;
  let mainStone = null;   // the countertop's own slab: { part, index }
  let lastSlab = null;    // the stone part drawn last, apart from aprons
  group.userData.partMeshes = [];   // per part of the layout: what it is drawn with
  group.userData.partFaces = [];
  const orders = {};
  layout.parts.forEach((part, partIndex) => {
    const before = group.children.length;
    const faces = [];
    buildPart(group, part, materials, faces);
    group.userData.partMeshes[partIndex] = group.children.slice(before);
    group.userData.partFaces[partIndex] = faces;
    if (part.role === 'stone') {
      const order = orders[part.name] = (part.name in orders ? orders[part.name] + 1 : 0);
      const index = pieceOf(part, order, stoneIndex++);
      if (part.name === 'main' && !mainStone) mainStone = { part, index, partIndex };
      // An integrated sink is the countertop's own stone, not a piece of its own:
      // the bowl takes the slab's projection, so the veins run on into it unbroken.
      // So does a «подгиб камнем» apron (laid out right after its slab): the
      // stone folds over the edge, the veins run down the edge and the apron.
      const apron = APRON_NAMES.includes(part.name) && lastSlab;
      const own = part.kind === 'basin' && mainStone ? mainStone : (apron ? lastSlab : { part, index, partIndex });
      if (!apron) lastSlab = own;
      group.children.slice(before).forEach(mesh => {
        if (!mesh.isMesh) return;
        group.userData.stoneMeshes.push(captureStoneMesh(mesh, own.part, own.index));
        mesh.userData.part = part;
        mesh.userData.stoneOwn = own;
      });
    }
  });
  // A soft dark band on the top where the backsplash stands on it.
  layout.parts.forEach(part => {
    if (part.name !== 'backsplash' || part.kind !== 'box') return;
    const [cx, cy, cz] = part.center, [sx, sy, sz] = part.size;
    const g = new THREE.PlaneGeometry(0.07, sz);
    g.rotateX(-Math.PI / 2);
    group.userData.contact = addMesh(group, g, materials.contact, [cx + sx / 2 + 0.035, cy - sy / 2 + 0.0008, cz], false);
  });
  if (layout.bounds) buildFloor(group, layout, materials);
  const tiled = group.userData.stoneMeshes.find(m => m.tiling);
  materials.tiled = tiled ? { tiling: tiled.tiling, projection: tiled.projection } : null;
  projectStoneUVs(group, materialDescriptor);
  applyStone(materials, materialDescriptor);
  return group;
}

function buildPart(group, part, materials, faces) {
  {
    const cast = part.role !== 'context-glass' && part.role !== 'light';
    if (part.kind === 'prism') {
      addMesh(group, part.role === 'stone' ? buildStoneSolid(part, faces) : buildPrismGeometry(part), materials[part.role], null, cast);
    } else if (part.kind === 'box' && part.name === 'firebox') {
      buildFirebox(group, part, materials);
    } else if (part.kind === 'box') {
      addMesh(group, new THREE.BoxGeometry(...part.size), materials[part.role], part.center, cast);
    } else if (part.kind === 'basin' && part.role === 'stone') {
      buildStoneBowl(group, part, materials);
    } else if (part.kind === 'basin' && part.role === 'metal') {
      buildSteelSink(group, part, materials);
    } else if (part.kind === 'basin') {
      buildBasin(group, part, materials[part.role]);
    } else if (part.kind === 'faucet') {
      buildFaucet(group, part, materials);
    } else if (part.kind === 'dispenser') {
      buildDispenser(group, part, materials);
    } else if (part.kind === 'socket') {
      buildSocket(group, part, materials);
    } else if (part.kind === 'cooktop') {
      buildCooktop(group, part, materials);
    } else if (part.kind === 'seams') {
      const positions = new Float32Array(part.segments.flat());
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      group.add(new THREE.LineSegments(geometry, materials.seam));
    }
  }
}

// Every material of the product is made ready for the graphics card soon after
// the first model is up, off the main thread where the browser can: the first
// sink or hob a client adds then comes in without a stall.
function warmUp() {
  if (!renderer || !kit) return;
  if (!kit.cooktop) buildCooktop(new THREE.Group(), { center: [0, 0, 0], size: [0.51, 0.006, 0.58] }, kit);
  const all = new THREE.Scene(), grain = new THREE.PlaneGeometry(0.01, 0.01);
  Object.values(kit).forEach(m => {
    if (m && m.isMaterial) all.add(m.isLineBasicMaterial ? new THREE.LineSegments(grain, m) : new THREE.Mesh(grain, m));
  });
  if (fine) renderer.setRenderTarget(fine.live);
  const ready = renderer.compileAsync ? renderer.compileAsync(all, camera, scene) : (renderer.compile(all, camera, scene), Promise.resolve());
  renderer.setRenderTarget(null);
  const done = () => grain.dispose();
  ready.then(done, done);
}

function disposeGroup(group) {
  group.traverse(obj => { if (obj.geometry) obj.geometry.dispose(); });
}

// Photo textures belong to the cache, not to a material; only the material's own scaled copies go here.
function disposeMaterials(materials) {
  if (!materials) return;
  (materials.owned || []).concat(materials.retired || []).forEach(t => t.dispose());
  Object.values(materials).forEach(m => { if (m && m.isMaterial) m.dispose(); });
}

// ---- lights --------------------------------------------------------------

// Soft architectural light, placed relative to the model so a 0.4 m step
// and a 5 m kitchen get the same quality of light and shadow.
function placeLights(bounds) {
  const c = [0, 1, 2].map(i => (bounds.min[i] + bounds.max[i]) / 2);
  const size = Math.max(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2], 0.5);
  const at = (light, dir, dist) => {
    light.position.set(c[0] + dir[0] * dist, c[1] + dir[1] * dist, c[2] + dir[2] * dist);
    light.target.position.set(c[0], c[1], c[2]);
    light.target.updateMatrixWorld();
  };
  // A standing face (a panel, a wall, a fireplace) is lit across from the side, a top from high in front.
  const standing = bounds.max[1] - bounds.min[1] > 1.2 * (bounds.max[0] - bounds.min[0]);
  at(keyLight, standing ? [1.15, 0.95, 0.85] : [0.62, 1.25, 0.8], size * 2.5);
  at(fillLight, [1, 0.35, -0.8], size * 2.5);
  at(rimLight, [-1, 0.55, 0.35], size * 2.5);
  const cam = keyLight.shadow.camera;
  const half = size * 1.1 + 0.6;
  cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
  cam.near = 0.1; cam.far = size * 6 + 2;
  cam.updateProjectionMatrix();
  if (fine) { fine.placeSky(bounds); fine.shadowsChanged(); }
  touch();
}

// ---- the room: «Студия», «День», «Вечер» -----------------------------------

// «Студия» is the plain studio, as before. «День» and «Вечер» stand the
// product in a room (RoomLayout: a wall and a floor, kitchen cabinets, a
// wall-hung vanity with a mirror, a wall along a stair) under daylight or
// warm evening lamps. The room is built only when it is first shown, as a
// part of the product's group (so it eases with a new size), and never
// appears in a passport shot.
function facadeColor() {
  const list = window.RoomLayout.FACADES;
  return (list.find(f => f.id === facadeId) || list[0]).hex;
}

// The room fades in and out, so its materials are see-through from the start
// (at full opacity they draw as solid ones).
let roomKit = null;   // one set for the page's life, as the product's (productMaterials)
function roomMaterials() {
  if (!roomKit) roomKit = buildRoomMaterials();
  return roomKit;
}
function buildRoomMaterials() {
  const flat = (color, roughness) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, envMapIntensity: 0.3, transparent: true, opacity: 0 });
  const { wall, floor } = window.RoomLayout.ROOM_COLORS;
  return {
    wall: flat(wall, 0.95), floor: flat(floor, 0.7),
    front: flat('#ffffff', 0.6), carcass: flat('#ffffff', 0.88), plinth: flat('#ffffff', 0.88),
    // Pulls of brushed steel; the things on the top (2026-11-04): a board, ceramic, lemons, leaves, a towel.
    handle: new THREE.MeshStandardMaterial({ color: '#8d9195', roughness: 0.38, metalness: 0.8, envMapIntensity: 1.0, transparent: true, opacity: 0 }),
    wood: flat('#a77a4f', 0.55), ceramic: flat('#ebe6dc', 0.3), lemon: flat('#e9c93c', 0.5), plant: flat('#56693f', 0.7), towel: flat('#f2f0ea', 0.95),
    ao: new THREE.MeshBasicMaterial({ color: '#000000', map: contactRampTexture(), transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    // A mirror reflects the room: the studio's dark surroundings would make it
    // a black panel, so it shows a soft, light reflection instead.
    mirror: new THREE.MeshStandardMaterial({ color: '#e4e7ea', roughness: 0.18, metalness: 0.9, envMapIntensity: 2.4, transparent: true, opacity: 0 }),
    glow: new THREE.MeshBasicMaterial({ color: '#ffd7a3', transparent: true, opacity: 0 }),
    // Bar stools: dark satin metal.
    stool: new THREE.MeshStandardMaterial({ color: '#2c2b29', roughness: 0.4, metalness: 0.6, envMapIntensity: 0.8, transparent: true, opacity: 0 }),
  };
}

// The fronts in the given colour; the carcass and plinth a shade darker, so
// the gaps between the fronts read.
function paintFacades(materials, color) {
  const c = color || new THREE.Color(facadeColor());
  materials.front.color.copy(c);
  materials.carcass.color.copy(c).multiplyScalar(0.8);
  materials.plinth.color.copy(c).multiplyScalar(0.55);
}

// The things on the top (room-layout topProps): a board, a vase with a few stems, a bowl of
// lemons, a folded towel -- plain, quiet shapes, a little larger than a hand.
function buildRoomProp(room, p) {
  const m = room.materials, group = room.group, [cx, cy, cz] = p.center;
  if (p.kind === 'board') {
    addMesh(group, new THREE.BoxGeometry(...p.size), m.wood, p.center);
  } else if (p.kind === 'towel') {
    [[0, 0.9], [1, 0.8]].forEach(([i, k]) => addMesh(group, new THREE.BoxGeometry(p.size[0] * k, p.size[1] / 2 - 0.002, p.size[2] * k), m.towel, [cx, cy - p.size[1] / 4 + i * (p.size[1] / 2), cz]));
  } else if (p.kind === 'vase') {
    const r = p.r, h = p.h;
    const profile = [[0.001, 0], [0.5, 0], [0.86, 0.08], [1, 0.38], [0.88, 0.66], [0.42, 0.88], [0.36, 0.96], [0.46, 1], [0.38, 1]]
      .map(([x, y]) => new THREE.Vector2(x * r, y * h));
    addMesh(group, new THREE.LatheGeometry(profile, 32), m.ceramic, [cx, cy, cz]);
    [[0, 0.6, 1.5], [0.35, -0.5, 1.3], [-0.3, -0.7, 1.7]].forEach(([tilt, dz, len]) => {
      const stem = new THREE.CylinderGeometry(0.0025, 0.0025, h * len, 6);
      stem.translate(0, h * len / 2, 0);
      stem.rotateZ(tilt * 0.5); stem.rotateX(dz * 0.18);
      addMesh(group, stem, m.plant, [cx, cy + h * 0.9, cz]);
      const bud = new THREE.SphereGeometry(0.016, 10, 8);
      bud.scale(1, 1.3, 1);
      bud.translate(Math.sin(-tilt * 0.5) * h * len, Math.cos(tilt * 0.5) * h * len, Math.sin(dz * 0.18) * h * len);
      addMesh(group, bud, m.plant, [cx, cy + h * 0.9, cz]);
    });
  } else if (p.kind === 'bowl') {
    const r = p.r;
    const profile = [[0.001, 0], [0.3, 0.01], [0.55, 0.08], [0.8, 0.25], [0.95, 0.45], [1, 0.62], [0.97, 0.625], [0.9, 0.46], [0.76, 0.26], [0.52, 0.1], [0.28, 0.04], [0.001, 0.035]]
      .map(([x, y]) => new THREE.Vector2(x * r, y * r));
    addMesh(group, new THREE.LatheGeometry(profile, 36), m.ceramic, [cx, cy, cz]);
    [[0, 0, 0.012], [0.04, 0.028, 0.026], [-0.036, 0.03, 0.03], [0.012, -0.045, 0.03], [-0.016, 0.0, 0.052]].forEach(([dx, dz, up]) => {
      const lemon = new THREE.SphereGeometry(0.034, 14, 10);
      lemon.scale(1.25, 0.95, 0.95);
      addMesh(group, lemon, m.lemon, [cx + dx, cy + 0.02 + up, cz + dz]);
    });
  }
}

function buildRoom(group) {
  const data = window.RoomLayout.buildRoom(lastLayout, lastProductKey);
  const room = { data, group: new THREE.Group(), materials: roomMaterials(), stone: [], replaced: [] };
  paintFacades(room.materials, shown.front);
  (data ? data.boxes : []).forEach(b => {
    const size = [0, 1, 2].map(i => b.max[i] - b.min[i]);
    const center = [0, 1, 2].map(i => (b.min[i] + b.max[i]) / 2);
    if (b.role === 'stone') { roomStone(group, room, b, size, center); return; }
    const flat = b.role === 'floor' || b.role === 'glow' || b.role === 'mirror';
    const mesh = addMesh(room.group, new THREE.BoxGeometry(...size), room.materials[b.role], center, !flat);
    mesh.userData.role = b.role;
  });
  ((data && data.props) || []).forEach(p => buildRoomProp(room, p));
  ((data && data.decals) || []).forEach(d => {
    const g = new THREE.PlaneGeometry(d.x1 - d.x0, d.z1 - d.z0);
    g.rotateX(-Math.PI / 2);
    addMesh(room.group, g, room.materials.ao, [(d.x0 + d.x1) / 2, d.y, (d.z0 + d.z1) / 2], false);
  });
  group.add(room.group);
  group.userData.room = room;
  if (motion) applyMotion(motion.seconds);
  if (fine) fine.shadowsChanged();
  return room;
}

// The product's stone carried on into the room (a bar's end panels down to
// the floor): the same stone material and piece of stone as the part it
// stands in for, so its pattern follows a new stone. Stone does not fade --
// it takes over from the part at the middle of the room's fade
// (applyRoomState).
function roomStone(group, room, b, size, center) {
  const part = lastLayout.parts[b.replaces];
  const replaced = group.children.filter(m => m.isMesh && m.userData.part === part);
  if (!replaced.length) return;
  const own = replaced[0].userData.stoneOwn;
  const mesh = addMesh(room.group, new THREE.BoxGeometry(...size), group.userData.materials.stone, center);
  mesh.visible = false;
  const record = captureStoneMesh(mesh, own.part, own.index);
  group.userData.stoneMeshes.push(record);
  const uv = new THREE.BufferAttribute(window.MaterialAdapter.stoneUVs(record.positions, record.normals,
    { projection: record.projection, patternSizeM: group.userData.materials.descriptor.patternSizeM }), 2);
  mesh.geometry.setAttribute('uv', uv);
  mesh.geometry.setAttribute('stoneUvPrev', uv);
  room.stone.push(mesh);
  room.replaced.push(...replaced);
}

// A switch of mode or front colour fades (ROOM_FADE_S, the colour faster):
// the lights, the exposure, the room's opacity (and the studio floor disc's,
// the other way), the mirror's glow, the evening's lamps and bounce light,
// and the fronts' colour all move together from what is on screen to the new
// mode. At the end of a fade to «Студия» the room is hidden and the lamps go:
// the studio is exactly as before. Reduced motion: at once.
const ROOM_FADE_S = 0.6;
const FACADE_FADE_S = 0.35;
let shown = { room: 0, glow: 0, lamps: 0, front: null };   // what the scene shows now, between modes
let roomFade = null;     // { from, to, start, duration }
let lampsLayout = null;  // the layout the lamps were placed for

function roomTarget(mode) {
  const L = window.RoomLayout.LIGHTS[mode];
  return {
    key: [new THREE.Color(L.key[0]), L.key[1]], fill: [new THREE.Color(L.fill[0]), L.fill[1]], rim: [new THREE.Color(L.rim[0]), L.rim[1]],
    hemi: [new THREE.Color(L.hemi[0]), new THREE.Color(L.hemi[1]), L.hemi[2]], exposure: L.exposure,
    room: mode === 'studio' ? 0 : 1, glow: mode === 'evening' ? 1 : 0, lamps: L.lamp ? 1 : 0,
    front: new THREE.Color(facadeColor()),
  };
}

function roomCurrent() {
  return {
    key: [keyLight.color.clone(), keyLight.intensity], fill: [fillLight.color.clone(), fillLight.intensity], rim: [rimLight.color.clone(), rimLight.intensity],
    hemi: [hemiLight.color.clone(), hemiLight.groundColor.clone(), hemiLight.intensity], exposure: renderer.toneMappingExposure,
    room: shown.room, glow: shown.glow, lamps: shown.lamps, front: (shown.front || new THREE.Color(facadeColor())).clone(),
  };
}

function mixRoom(a, b, t) {
  const n = (x, y) => x + (y - x) * t, c = (x, y) => x.clone().lerp(y, t);
  return {
    key: [c(a.key[0], b.key[0]), n(a.key[1], b.key[1])], fill: [c(a.fill[0], b.fill[0]), n(a.fill[1], b.fill[1])], rim: [c(a.rim[0], b.rim[0]), n(a.rim[1], b.rim[1])],
    hemi: [c(a.hemi[0], b.hemi[0]), c(a.hemi[1], b.hemi[1]), n(a.hemi[2], b.hemi[2])], exposure: n(a.exposure, b.exposure),
    room: n(a.room, b.room), glow: n(a.glow, b.glow), lamps: n(a.lamps, b.lamps), front: c(a.front, b.front),
  };
}

// The evening's bounce light and lamps for the current model (off).
function makeLampLights() {
  const E = window.RoomLayout.LIGHTS.evening, b = lastBounds;
  const [color, strength, dir] = E.bounce;
  const bounce = new THREE.DirectionalLight(color, 0);
  const c = [0, 1, 2].map(i => (b.min[i] + b.max[i]) / 2);
  bounce.position.set(c[0] + dir[0] * 5, c[1] + dir[1] * 5, c[2] + dir[2] * 5);
  bounce.target.position.set(...c);
  bounce.target.updateMatrixWorld();
  bounce.userData.strength = strength;
  const lamps = window.RoomLayout.lampsFor(lastLayout, lastProductKey).map(lamp => {
    const light = new THREE.PointLight(E.lamp[0], 0, 0, 2);
    light.position.set(...lamp.position);
    light.userData.strength = lamp.kind === 'mirror' ? E.lamp[1] * 0.6 : E.lamp[1];
    return light;
  });
  return [bounce].concat(lamps);
}

// The evening's lights at `weight` of their strength: placed for the
// current model, gone at 0.
function setLamps(weight) {
  if (weight <= 0 || lampsLayout !== lastLayout) {
    roomLights.forEach(l => { scene.remove(l); if (l.target) scene.remove(l.target); });
    roomLights = [];
    lampsLayout = null;
  }
  if (weight <= 0 || !lastLayout) return;
  if (!roomLights.length) {
    roomLights = makeLampLights();
    roomLights.forEach(l => { scene.add(l); if (l.target) scene.add(l.target); });
    lampsLayout = lastLayout;
  }
  roomLights.forEach(l => { l.intensity = l.userData.strength * weight; });
}

function applyRoomState(S) {
  touch();
  keyLight.color.copy(S.key[0]); keyLight.intensity = S.key[1];
  fillLight.color.copy(S.fill[0]); fillLight.intensity = S.fill[1];
  rimLight.color.copy(S.rim[0]); rimLight.intensity = S.rim[1];
  hemiLight.color.copy(S.hemi[0]); hemiLight.groundColor.copy(S.hemi[1]); hemiLight.intensity = S.hemi[2];
  renderer.toneMappingExposure = S.exposure;
  shown = { room: S.room, glow: S.glow, lamps: S.lamps, front: S.front.clone() };
  setLamps(S.lamps);
  if (!productGroup) return;
  let room = productGroup.userData.room;
  if (S.room > 0 && !room) room = buildRoom(productGroup);
  if (room) {
    if (room.group.visible !== S.room > 0 && fine) fine.shadowsChanged();
    room.group.visible = S.room > 0;
    const stoneInRoom = S.room >= 0.5;
    room.stone.forEach(m => { m.visible = stoneInRoom; });
    room.replaced.forEach(m => { m.visible = !stoneInRoom; });
    Object.entries(room.materials).forEach(([role, m]) => { m.opacity = role === 'glow' ? S.room * S.glow : S.room; });
    room.group.children.forEach(m => { if (m.userData.role === 'glow') m.visible = S.glow > 0; });
    paintFacades(room.materials, S.front);
  }
  const disc = productGroup.userData.floorDisc;
  if (disc) {
    const opacity = room && room.data ? 1 - S.room : 1;
    disc.material.opacity = opacity;
    // Fading, it must not hide the room's floor below it.
    disc.material.depthWrite = opacity >= 1;
    disc.visible = opacity > 0;
  }
}

function fadeRoomTo(to, duration) {
  if (reducedMotion.matches || !hasModel) {
    roomFade = null;
    applyRoomState(to);
    return;
  }
  const fade = roomFade = { from: roomCurrent(), to, start: null, duration, ready: false };
  // The room and the lamps the fade brings in are new to the GPU: their
  // shaders (and the stone's, with more lights) are compiled first, off the
  // main thread where the browser can, so the fade runs without a stall.
  const go = () => { if (roomFade === fade) fade.ready = true; };
  if (to.room > 0 && productGroup && !productGroup.userData.room) buildRoom(productGroup).group.visible = false;
  if (!renderer.compileAsync) { go(); return; }
  const target = new THREE.Scene();
  target.environment = scene.environment;
  if (to.lamps > 0 && !roomLights.length && lastLayout) makeLampLights().forEach(l => target.add(l));
  // (as they are drawn: into the fine picture's texture, or onto the canvas)
  if (fine) renderer.setRenderTarget(fine.live);
  const compiled = renderer.compileAsync(scene, camera, target);
  renderer.setRenderTarget(null);
  compiled.then(go, go);
}

function stepRoomFade() {
  if (!roomFade || !roomFade.ready) return;
  // The fade runs from the first frame that draws it.
  if (roomFade.start === null) roomFade.start = performance.now();
  const t = window.Motion.fadeAt((performance.now() - roomFade.start) / 1000, roomFade.duration);
  if (t >= 1) {
    const { to } = roomFade;
    roomFade = null;
    applyRoomState(to);
    return;
  }
  applyRoomState(mixRoom(roomFade.from, roomFade.to, t));
}

// The current mode on a new model, at once (it arrives with the model).
function showRoom() {
  if (roomFade) { const { to } = roomFade; roomFade = null; applyRoomState(to); return; }
  if (roomMode !== 'studio') applyRoomState(roomTarget(roomMode));
}

// `mode`: 'studio' | 'day' | 'evening'; `facade`: a RoomLayout.FACADES id.
function setRoom({ mode, facade }) {
  const modeChanged = !!mode && window.RoomLayout.MODES.includes(mode) && mode !== roomMode;
  if (modeChanged) roomMode = mode;
  const facadeChanged = !!facade && facade !== facadeId;
  if (facadeChanged) facadeId = facade;
  if (!modeChanged && !facadeChanged) return;
  fadeRoomTo(roomTarget(roomMode), modeChanged ? ROOM_FADE_S : FACADE_FADE_S);
}

// What the room offers for the current product: a room at all, and fronts
// to colour.
function roomOptions() {
  const data = hasModel && window.RoomLayout.buildRoom(lastLayout, lastProductKey);
  return { hasRoom: !!data, hasFacades: !!(data && data.hasFacades) };
}

// ---- «Размеры» --------------------------------------------------------------

// The entered sizes on the model (Dimensions3d), shown by the «Размеры»
// button and off by default: thin lines with ticks at their ends, drawn over
// the model, and their labels as page text over the canvas (crisp at any
// zoom), following the model as the camera moves. They fade in and out
// (DIMS_FADE_S), are part of the product's group (so they ease with a new
// size), and never appear in a passport shot.
const DIMS_FADE_S = 0.25;
const DIMS_TICK_M = 0.022;
const DIMS_COLOR = '#ece6da';
let dimsOn = false;
let dimsShown = 0;          // 0..1, the fade
let dimsFade = null;        // { from, to, start }
let dimsLabels = null;      // the overlay element over the canvas
const dimsWorld = new THREE.Vector3();

// A size just changed is shown for a moment on its own, even with «Размеры»
// off: its line grows with the stone and its number counts up to the new one.
const PEEK_S = 1.7;
let peek = null;            // { fields: Set, left: seconds once the model is still }

function buildDims(group) {
  const dims = window.Dimensions3d.build(lastModel, lastLayout).filter(d => dimsOn || !peek || peek.fields.has(d.field));
  const points = [];
  const seg = (a, b) => points.push(...a, ...b);
  const norm = v => { const l = Math.hypot(...v) || 1; return v.map(c => c / l); };
  dims.forEach(d => {
    // The line (a curve for an arc), its extension lines, and a short slash
    // across each end, as on a drawing.
    d.line.slice(1).forEach((p, i) => seg(d.line[i], p));
    d.extensions.forEach(([a, b]) => seg(a, b));
    const last = d.line.length - 1;
    [[d.line[0], d.line[1], d.tickOut[0]], [d.line[last], d.line[last - 1], d.tickOut[1]]].forEach(([p, q, out]) => {
      const dir = norm([0, 1, 2].map(i => p[i] - q[i])), o = norm(out);
      const slash = [0, 1, 2].map(i => (dir[i] + o[i]) * DIMS_TICK_M / Math.SQRT2);
      seg([0, 1, 2].map(i => p[i] - slash[i]), [0, 1, 2].map(i => p[i] + slash[i]));
    });
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const material = new THREE.LineBasicMaterial({ color: DIMS_COLOR, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
  const lines = new THREE.LineSegments(geometry, material);
  lines.renderOrder = 10;
  group.add(lines);
  dimsLabels.replaceChildren(...dims.map(d => {
    const el = document.createElement('span');
    el.className = 'viewer-dim-label';
    el.textContent = d.label;
    return el;
  }));
  group.userData.dims = { dims, lines };
  return group.userData.dims;
}

function disposeDims(group) {
  const d = group.userData.dims;
  if (!d) return;
  d.lines.geometry.dispose();
  d.lines.material.dispose();
}

function applyDims(shownNow) {
  dimsShown = shownNow;
  touch();
  if (!productGroup) return;
  let d = productGroup.userData.dims;
  if (shownNow > 0 && !d && lastModel) {
    d = buildDims(productGroup);
    if (motion) applyMotion(motion.seconds);
  }
  if (d) {
    d.lines.visible = shownNow > 0;
    d.lines.material.opacity = 0.9 * shownNow;
  }
  dimsLabels.style.opacity = String(shownNow);
  dimsLabels.hidden = shownNow <= 0;
}

// The labels follow their points on screen, kept whole inside the view.
const DIMS_EDGE_PX = 4;
function placeDimLabels() {
  const d = productGroup && productGroup.userData.dims;
  if (!d || dimsShown <= 0) return;
  const w = currentCanvas.clientWidth, h = currentCanvas.clientHeight;
  d.lines.updateMatrixWorld();
  camera.updateMatrixWorld();
  [...dimsLabels.children].forEach((el, i) => {
    dimsWorld.set(...d.dims[i].labelAt).applyMatrix4(d.lines.matrixWorld).project(camera);
    const visible = dimsWorld.z < 1;
    el.style.visibility = visible ? 'visible' : 'hidden';
    if (!visible) return;
    const hw = el.offsetWidth / 2 + DIMS_EDGE_PX, hh = el.offsetHeight / 2 + DIMS_EDGE_PX;
    const x = Math.min(w - hw, Math.max(hw, (dimsWorld.x + 1) / 2 * w));
    const y = Math.min(h - hh, Math.max(hh, (1 - dimsWorld.y) / 2 * h));
    el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%, -50%)';
  });
}

function stepDims() {
  if (dimsFade) {
    if (dimsFade.start === null) dimsFade.start = performance.now();
    const t = window.Motion.fadeAt((performance.now() - dimsFade.start) / 1000, DIMS_FADE_S);
    applyDims(dimsFade.from + (dimsFade.to - dimsFade.from) * t);
    if (t >= 1) dimsFade = null;
  }
  placeDimLabels();
}

function fadeDimsTo(to) {
  if (reducedMotion.matches) { dimsFade = null; applyDims(to); placeDimLabels(); return; }
  dimsFade = { from: dimsShown, to, start: null };
}

// The dimensions are drawn anew: all of them, or only the size just changed.
function redrawDims() {
  if (!productGroup || !productGroup.userData.dims) return;
  productGroup.remove(productGroup.userData.dims.lines);
  disposeDims(productGroup);
  productGroup.userData.dims = null;
}

function setDimensions(on) {
  const next = !!on && canShowDimensions();
  if (next === dimsOn) return;
  dimsOn = next;
  if (dimsOn && peek) { peek = null; redrawDims(); }
  fadeDimsTo(dimsOn ? 1 : 0);
}

const dimValues = (model, layout) => Object.fromEntries(window.Dimensions3d.build(model, layout).map(d => [d.field, d.valueMm]));

// After a change of the same product: the sizes that are different now.
function startPeek(before) {
  if (dimsOn) return;
  const now = dimValues(lastModel, lastLayout);
  const fields = new Set(Object.keys(now).filter(f => before[f] && before[f] !== now[f]));
  if (!fields.size || fields.size > 3) { if (peek) { peek = null; dimsFade = null; applyDims(0); } return; }
  peek = { fields, left: PEEK_S };
  fadeDimsTo(1);
}

function stepPeek(dt) {
  if (motion) return;
  peek.left -= dt;
  if (peek.left > 0 || (dimsFade && dimsFade.to === 1)) return;
  if (!dimsFade) fadeDimsTo(0);
  if (dimsShown <= 0) { peek = null; dimsFade = null; redrawDims(); }
}

function canShowDimensions() {
  return !!(hasModel && lastModel && window.Dimensions3d.build(lastModel, lastLayout).length);
}

// ---- camera --------------------------------------------------------------

function currentDirection() {
  const d = camera.position.clone().sub(controls.target);
  return d.lengthSq() > 1e-9 ? [d.x, d.y, d.z] : [1, 0.8, 1];
}

// Where the camera goes to show the whole product from `direction`.
// «Сцена»: with focus insets the product is fitted into the free part of the
// canvas (its aspect and a field of view narrowed to its height); the view
// offset (applyFocus) moves the picture there. `whole`: the whole canvas
// (the passport picture).
function fitView(direction, whole) {
  const f = whole ? null : focusShape;
  const fovDeg = f ? (2 * Math.atan(Math.tan((FOV_DEG * Math.PI) / 360) * f.heightFraction) * 180) / Math.PI : FOV_DEG;
  const fit = window.CameraFraming.fitCamera({ bounds: lastBounds, direction, fovDeg, aspect: f ? f.aspect : camera.aspect, padding: framePadding });
  return {
    target: fit.target, position: fit.position,
    near: Math.max(0.01, fit.distance / 100), far: fit.distance * 40,
    minDistance: fit.distance * 0.3, maxDistance: fit.distance * 3.5,
  };
}

function placeCamera(view) {
  controls.target.set(...view.target);
  camera.position.set(...view.position);
  camera.near = view.near;
  camera.far = view.far;
  camera.updateProjectionMatrix();
  controls.minDistance = view.minDistance;
  controls.maxDistance = view.maxDistance;
  controls.update();
}

// `smooth`: the camera glides there (moveCamera) instead of jumping.
function frame(direction, smooth) {
  if (!lastBounds) return;
  moveCamera(fitView(direction), smooth);
}

// The camera glides to a new view around the model, never through it: the
// target, the angles around it (as OrbitControls has them: azimuth about the
// vertical, tilt from straight above -- so a glide into the top view turns
// the picture smoothly instead of snapping at the end) and the distance (on
// a log scale, so a close look and a whole kitchen move alike) each ease
// toward the view (Motion, a critically damped spring); a new view mid-way
// is picked up without a jump. Grabbing the model stops the glide.
function cameraValues(target, position) {
  const d = [position[0] - target[0], position[1] - target[1], position[2] - target[2]];
  const dist = Math.hypot(d[0], d[1], d[2]) || 1e-6;
  const azimuth = Math.atan2(d[0], d[2]);
  const tilt = Math.acos(Math.max(-1, Math.min(1, d[1] / dist)));
  return [target[0], target[1], target[2], azimuth, tilt, Math.log(dist)];
}

// The goal's azimuth the short way round from where the camera is.
function nearAzimuth(values, from) {
  const turn = 2 * Math.PI;
  values[3] = from + ((((values[3] - from) % turn) + turn + Math.PI) % turn) - Math.PI;
  return values;
}

function moveCamera(view, smooth) {
  if (!smooth || reducedMotion.matches || !hasModel) {
    cameraMove = null;
    placeCamera(view);
    return;
  }
  if (!cameraMove) {
    cameraMove = { spring: window.Motion.createSpring(cameraValues(controls.target.toArray(), camera.position.toArray())) };
  }
  cameraMove.goal = view;
  window.Motion.retarget(cameraMove.spring, nearAzimuth(cameraValues(view.target, view.position), cameraMove.spring.x[3]));
}

function stepCamera(dt) {
  const { spring, goal } = cameraMove;
  if (window.Motion.step(spring, dt, 2e-4)) {
    cameraMove = null;
    placeCamera(goal);
    return;
  }
  const [tx, ty, tz, azimuth, tilt, logDist] = spring.x;
  const dist = Math.exp(logDist);
  controls.target.set(tx, ty, tz);
  camera.position.set(tx + dist * Math.sin(tilt) * Math.sin(azimuth), ty + dist * Math.cos(tilt), tz + dist * Math.sin(tilt) * Math.cos(azimuth));
  camera.lookAt(controls.target);
  camera.near = Math.max(0.005, dist / 100);
  camera.far = Math.max(goal.far, dist * 40);
  camera.updateProjectionMatrix();
}

// The client takes over mid-glide: the camera stays where it is, and the
// zoom limits leave room for that distance.
function stopCameraMove() {
  if (!cameraMove) return;
  const { goal } = cameraMove;
  cameraMove = null;
  const dist = camera.position.distanceTo(controls.target);
  controls.minDistance = Math.min(goal.minDistance, dist);
  controls.maxDistance = Math.max(goal.maxDistance, dist);
}

// The direction the camera is looking from -- or, mid-glide, going to.
function viewDirection() {
  if (!cameraMove) return currentDirection();
  const g = cameraMove.goal;
  return [g.position[0] - g.target[0], g.position[1] - g.target[1], g.position[2] - g.target[2]];
}

// ---- from one product to the next -------------------------------------------

// What moves, from where and when is LayoutMotion's plan (pure, unit-tested);
// here its parts are the meshes. A stone part that changes its shape is built
// twice, as it was and as it will be, in the same triangles, and every vertex
// goes from the one to the other -- the slab really gets longer, its pattern
// stays at its scale, a sink's opening travels along it. Other parts are
// carried: moved, scaled, set down. At the end every mesh is exactly the one
// built for the new product.
//
//   motion = { plan, seconds, actors, leaving (the parts that go), bounds,
//              floor, counts (the dimensions' numbers before) }
const layoutStates = () => window.LayoutMotion.statesAt(lastLayout.parts, motion && motion.plan, motion ? motion.seconds : 0);

// The bounds on screen now, between two sizes.
function shownBounds() {
  if (!motion || !motion.bounds) return lastBounds;
  return window.LayoutMotion.boundsAt(motion.bounds.from, motion.bounds.to, motion.seconds);
}

const vertices = ({ attributes: { position, normal } }) => ({ position: position.array, normal: normal ? normal.array : null });

// The geometry of a part in layout space, for a part that changes its shape.
function partGeometry(part, faces) {
  if (part.kind === 'seams') return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(part.segments.flat()), 3));
  if (part.kind === 'box') return new THREE.BoxGeometry(...part.size).translate(...part.center);
  return part.role === 'stone' ? buildStoneSolid(part, faces) : buildPrismGeometry(part);
}

const sameGrain = (a, b) => a.grain[0] === b.grain[0] && a.grain[1] === b.grain[1] && a.upright === b.upright && a.fold === b.fold;

// A part on its way. `ownFrom`, `ownTo`: the parts whose stone it is cut from, before and after.
function makeActor(item, meshes, own, ownFrom, ownTo, faces) {
  const actor = { item, meshes, homes: meshes.map(m => m.position.clone()), last: null };
  if (!item.reshape || !meshes.length) return actor;
  const mesh = meshes[0];
  // Built again in every frame: a slab whose openings travel, open and close (its flat
  // faces are cut into other triangles), a stone too thin at first for its whole profile.
  const everyFrame = () => {
    const M = window.MaterialAdapter, index = own ? own.index : 0, to = M.partProjection(ownTo, index);
    let from = item.enters ? to : M.partProjection(ownFrom, index);
    if (!sameGrain(from, to)) from = to;
    actor.stone = { from, to };
    actor.anew = true;
    actor.final = mesh.geometry;
    mesh.position.set(0, 0, 0);
    return actor;
  };
  if ((item.from.part.holes || []).length || (item.to.part.holes || []).length) return everyFrame();
  const finalFaces = item.to.part === item.part ? faces : [];
  let a = null, b = null;
  try {
    b = partGeometry(item.to.part, finalFaces);
    a = partGeometry(item.from.part, finalFaces);
  } catch (e) { a = null; }
  if (!a || a.attributes.position.count !== b.attributes.position.count) {
    [a, b].forEach(g => { if (g) g.dispose(); });
    if (item.part.role === 'stone' && item.part.kind === 'prism') return everyFrame();
    // Another shape altogether: at once.
    actor.still = true;
    return actor;
  }
  const A = vertices(a), B = vertices(b);
  const shown = new THREE.BufferGeometry();
  const put = (name, array, n) => shown.setAttribute(name, new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage));
  if (b.index) shown.setIndex(b.index);
  put('position', new Float32Array(A.position), 3);
  actor.pairs = [['position', A.position, B.position]];
  if (B.normal) { put('normal', new Float32Array(A.normal), 3); actor.pairs.push(['normal', A.normal, B.normal]); }
  if (item.part.role === 'stone') {
    const M = window.MaterialAdapter, index = own ? own.index : 0;
    const to = M.partProjection(ownTo, index);
    let from = item.enters ? to : M.partProjection(ownFrom, index);
    if (!sameGrain(from, to)) from = to;
    const tiles = [M.tileCoords(A.position, A.normal, item.from.part.tiling, from), M.tileCoords(B.position, B.normal, item.to.part.tiling, to)];
    put('stoneTile', new Float32Array(tiles[0]), 2);
    actor.pairs.push(['stoneTile', tiles[0], tiles[1]]);
    actor.stone = { from, to };
    put('uv', new Float32Array(A.position.length / 3 * 2), 2);
    shown.setAttribute('stoneUvPrev', shown.getAttribute('uv'));
  }
  actor.geometry = shown;
  actor.final = mesh.geometry;
  mesh.geometry = shown;
  mesh.position.set(0, 0, 0);
  return actor;
}

// The stone's pattern on the parts on their way.
function projectActor(actor, desc) {
  if (!actor.stone) return;
  if (actor.anew) { actor.last = null; return; }
  const uv = (k, projection) => window.MaterialAdapter.stoneUVs(actor.pairs[0][k], actor.pairs[1][k], { projection, patternSizeM: desc.patternSizeM });
  actor.pairs = actor.pairs.filter(p => p[0] !== 'uv').concat([['uv', uv(1, actor.stone.from), uv(2, actor.stone.to)]]);
  actor.last = null;
}
function projectMotion(desc) {
  motion.actors.concat(motion.goers).forEach(a => projectActor(a, desc));
  applyMotion(motion.seconds);
}

// A slab with openings at progress t, as a mesh's geometry of its own.
function slabAt(actor, t) {
  const M = window.MaterialAdapter, part = window.LayoutMotion.stateAt(actor.item, Math.min(t, 0.99999)).part;
  const g = buildStoneSolid(part), p = g.attributes.position.array, n = g.attributes.normal.array;
  const patternSizeM = kit.descriptor.patternSizeM;
  const uv = M.stoneUVs(p, n, { projection: actor.stone.from, patternSizeM });
  if (actor.stone.to !== actor.stone.from) {
    const end = M.stoneUVs(p, n, { projection: actor.stone.to, patternSizeM });
    for (let i = 0; i < uv.length; i++) uv[i] += (end[i] - uv[i]) * t;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('stoneUvPrev', g.getAttribute('uv'));
  g.setAttribute('stoneTile', new THREE.BufferAttribute(M.tileCoords(p, n, part.tiling, actor.stone.to), 2));
  return g;
}

const placeAt = new THREE.Vector3();
function applyActor(actor, seconds) {
  const L = window.LayoutMotion, { item } = actor;
  const t = L.progress(item, seconds);
  if (t === actor.last) return;
  actor.last = t;
  if (item.fade) {
    actor.meshes.forEach(m => { m.material.opacity = SEAM_OPACITY * t; m.visible = t > 0; });
    return;
  }
  if (item.part.role === 'light') kit.light.color.copy(LIGHT_COLOR).multiplyScalar(item.from.glow + (item.to.glow - item.from.glow) * t);
  if (actor.still) return;
  if (actor.anew) {
    if (actor.geometry) actor.geometry.dispose();
    actor.geometry = actor.meshes[0].geometry = slabAt(actor, t);
    return;
  }
  if (actor.geometry) {
    actor.pairs.forEach(([name, a, b]) => {
      const attribute = actor.geometry.getAttribute(name), out = attribute.array;
      for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * t;
      attribute.needsUpdate = true;
    });
    return;
  }
  if (item.reshape) return;
  const { shift, grow } = L.carryAt(item, t), foot = L.footOf(item.to.part);
  actor.meshes.forEach((m, k) => {
    const home = actor.homes[k];
    placeAt.set(...[home.x, home.y, home.z].map((v, i) => foot[i] + (v - foot[i]) * grow[i] + shift[i]));
    m.position.copy(placeAt);
    m.scale.set(...grow);
  });
}

function applyMotion(seconds) {
  motion.seconds = seconds;
  motion.actors.forEach(a => applyActor(a, seconds));
  motion.goers.forEach(a => applyActor(a, seconds));
  if (motion.bounds) {
    const shown = shownBounds(), own = lastBounds;
    const fit = [0, 1, 2].map(i => {
      const size = own.max[i] - own.min[i], k = size > 1e-6 ? (shown.max[i] - shown.min[i]) / size : 1;
      return [k, shown.min[i] - k * own.min[i]];
    });
    // The room keeps its heights and goes along in plan; the dimension lines go along whole.
    const room = productGroup.userData.room, dims = productGroup.userData.dims;
    if (room) { room.group.scale.set(fit[0][0], 1, fit[2][0]); room.group.position.set(fit[0][1], 0, fit[2][1]); }
    if (dims) {
      dims.lines.scale.set(...fit.map(f => f[0]));
      dims.lines.position.set(...fit.map(f => f[1]));
      const t = window.LayoutMotion.glide(seconds / window.LayoutMotion.RESIZE_S);
      dims.dims.forEach((d, i) => {
        const was = motion.counts && motion.counts[d.field];
        if (!was || was === d.valueMm) return;
        const text = d.label.replace(String(d.valueMm), String(Math.round(was + (d.valueMm - was) * t)));
        if (dimsLabels.children[i] && dimsLabels.children[i].textContent !== text) dimsLabels.children[i].textContent = text;
      });
    }
    placeLights(shown);
  }
  if (motion.floor) {
    const disc = productGroup.userData.floorDisc, t = window.LayoutMotion.glide(seconds / window.LayoutMotion.RESIZE_S);
    if (disc) {
      disc.position.y = motion.floor.y + (motion.floor.toY - motion.floor.y) * t;
      const k = motion.floor.k + (1 - motion.floor.k) * t;
      disc.scale.set(k, 1, k);
    }
  }
  if (fine) fine.shadowsChanged();
  touch();
}

// `before`: what was on screen -- { states, group, bounds, floorY, floorRadius,
// counts } of the same product, or null: the product comes in whole.
function startMotion(before) {
  const plan = window.LayoutMotion.plan(before ? before.states : null, lastLayout.parts);
  if (!plan.duration) return;
  const data = productGroup.userData;
  const fromPart = {};
  plan.items.forEach(it => { fromPart[it.index] = it.from.part; });
  const ownOf = mesh => (mesh && mesh.userData.stoneOwn) || null;

  motion = { plan, seconds: 0, start: null, actors: [], goers: [], leaving: new THREE.Group(), bounds: null, floor: null, counts: before && before.counts };
  if (before && before.bounds && lastBounds) {
    motion.bounds = { from: before.bounds, to: lastBounds };
    motion.floor = { y: before.floorY - 0.0005, toY: lastLayout.floorY - 0.0005, k: before.floorRadius / data.floorRadius };
  }
  motion.actors = plan.items.map(it => {
    const meshes = data.partMeshes[it.index], own = ownOf(meshes[0]);
    if (it.fade) {
      kit.seamComing.color.copy(kit.seam.color);
      meshes.forEach(m => { m.material = kit.seamComing; });
      return { item: it, meshes, homes: [], last: null };
    }
    const ownPart = own ? own.part : it.part;
    const ownFrom = own && own.partIndex in fromPart ? fromPart[own.partIndex] : ownPart;
    return makeActor(it, meshes, own, ownFrom, ownPart, data.partFaces[it.index]);
  });
  // The parts that go are the old product's own meshes, on their way out.
  motion.goers = plan.gone.map(it => {
    const meshes = before.group.userData.partMeshes[it.index], own = ownOf(meshes[0]);
    meshes.forEach(m => { motion.leaving.add(m); });
    const actor = makeActor(it, meshes, own, own ? own.part : it.part, own ? own.part : it.part, []);
    return actor;
  });
  scene.add(motion.leaving);
  // Its bounds are the ones it was made with: drawn, and shading, wherever it is now.
  motion.actors.concat(motion.goers).forEach(a => a.meshes.forEach(m => { m.frustumCulled = false; }));
  if (data.contact) data.contact.visible = false;
  projectMotion(kit.descriptor);
}

function finishMotion() {
  if (!motion) return;
  const done = motion;
  applyMotion(done.plan.duration + 1);
  motion = null;
  done.actors.forEach(a => {
    a.meshes.forEach((m, k) => {
      m.frustumCulled = true;
      if (a.item.fade) { m.material = kit.seam; m.visible = true; return; }
      m.position.copy(a.homes[k]);
      m.scale.set(1, 1, 1);
    });
    if (a.geometry) { a.meshes[0].geometry = a.final; a.geometry.dispose(); }
  });
  scene.remove(done.leaving);
  disposeGroup(done.leaving);
  done.goers.forEach(a => { if (a.final) a.final.dispose(); });
  kit.light.color.copy(LIGHT_COLOR);
  const { contact, room, dims, floorDisc } = productGroup.userData;
  if (contact) contact.visible = true;
  if (room) { room.group.scale.set(1, 1, 1); room.group.position.set(0, 0, 0); }
  if (dims) { dims.lines.scale.set(1, 1, 1); dims.lines.position.set(0, 0, 0); }
  if (floorDisc) { floorDisc.scale.set(1, 1, 1); floorDisc.position.y = lastLayout.floorY - 0.0005; }
  if (lastBounds) placeLights(lastBounds);
  touch();
}

// The movement runs from the first frame that draws it; a frame that comes late
// (a slow phone, a stone just loaded) makes it longer, never jumpy.
function stepMotion(dt) {
  const next = motion.seconds + (motion.start === null ? 0 : Math.min(dt, 0.05));
  motion.start = 0;
  if (next >= motion.plan.duration) { finishMotion(); return; }
  applyMotion(next);
}

function init(canvasEl) {
  currentCanvas = canvasEl;
  // CameraPresetTracker lives in visualizer/camera-preset-tracker.js (a UMD
  // script, not an ES module, so it can't be `import`ed here) -- read it off
  // the global it already attaches to `window`.
  cameraPresetTracker = window.CameraPresetTracker.createCameraPresetTracker();
  renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));   // resize() then keeps the full-screen canvas within its points budget
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;

  textures = buildTextures();
  scene = new THREE.Scene();
  scene.background = textures.background;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const phone = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  fine = createFineRenderer(renderer, { background: { top: BACKGROUND_TOP, bottom: BACKGROUND_BOTTOM, pool: BACKGROUND_POOL }, phone });
  scene.environment = buildEnvironment(renderer);

  camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.01, 100);
  camera.position.set(1.5, 1.2, 1.5);

  hemiLight = new THREE.HemisphereLight();
  scene.add(hemiLight);
  keyLight = new THREE.DirectionalLight();
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.0003;
  keyLight.shadow.normalBias = 0.015;
  fillLight = new THREE.DirectionalLight();
  rimLight = new THREE.DirectionalLight();
  skyLight = fine ? createSkyLight(phone ? 512 : 1024) : null;
  // The sky second of the two that throw shadows (fine-render.js counts on it).
  [keyLight, skyLight, fillLight, rimLight].forEach(l => { if (l) { scene.add(l); scene.add(l.target); } });
  if (fine) {
    fine.useLights(keyLight, skyLight);
    renderer.shadowMap.autoUpdate = false;
  }
  applyRoomState(roomTarget('studio'));

  controls = new OrbitControls(camera, canvasEl);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.addEventListener('start', () => { userAdjusted = true; stopCameraMove(); });

  dimsLabels = document.createElement('div');
  dimsLabels.className = 'viewer-dims';
  dimsLabels.hidden = true;
  dimsLabels.setAttribute('aria-hidden', 'true');
  canvasEl.parentElement.appendChild(dimsLabels);

  document.addEventListener('visibilitychange', touch);
  canvasEl.addEventListener('webglcontextrestored', touch);
  resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(canvasEl.parentElement);
  resize();

  function animate(now) {
    frameId = requestAnimationFrame(animate);
    const dt = lastFrameTime && now ? (now - lastFrameTime) / 1000 : 0;
    lastFrameTime = now || 0;
    if (motion) stepMotion(dt);
    if (productGroup) stepFade(productGroup.userData.materials);
    stepRoomFade();
    if (cameraMove) stepCamera(dt);
    else controls.update();
    if (peek) stepPeek(dt);
    draw();
  }
  renderLoop = animate;
  animate();
}

// One frame, if there is anything to draw: a view that stands still settles
// into its finished picture (fine-render.js) and is then left alone.
const seenFrom = new Float64Array(23);
function cameraMoved() {
  const now = [...camera.position.toArray(), ...camera.quaternion.toArray(), ...camera.projectionMatrix.elements];
  let changed = false;
  now.forEach((v, i) => { if (Math.abs(v - seenFrom[i]) > 1e-5) changed = true; });
  if (changed) now.forEach((v, i) => { seenFrom[i] = v; });
  return changed;
}

const poolAt = new THREE.Vector3();
function placePool() {
  if (!fine) return;
  if (!lastBounds) { fine.setPool(0.5, 0.5); return; }
  camera.updateMatrixWorld();
  poolAt.set(...[0, 1, 2].map(i => (lastBounds.min[i] + lastBounds.max[i]) / 2)).project(camera);
  const inside = v => Math.min(0.85, Math.max(0.15, (v + 1) / 2));
  fine.setPool(inside(poolAt.x), inside(poolAt.y));
}

function draw() {
  const changed = cameraMoved() || moved;
  moved = false;
  if (changed || dimsFade) stepDims();
  if (changed) placePool();
  if (fine) fine.frame(scene, camera, changed);
  else if (changed) renderer.render(scene, camera);
}

// «Сцена» (2026-12-08): how much of each canvas edge the glass panels cover
// (css px). Zero everywhere: no view offset, the frame as before.
let focusInsets = null;
let focusShape = null;   // CameraFraming.focusFrame(...) or null

function applyFocus(width, height) {
  const i = focusInsets;
  const any = i && ((i.top || 0) + (i.right || 0) + (i.bottom || 0) + (i.left || 0)) > 0;
  focusShape = any ? window.CameraFraming.focusFrame({ width, height, insets: i }) : null;
  if (focusShape) camera.setViewOffset(width, height, focusShape.offsetX, focusShape.offsetY, width, height);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

function setFocusInsets(insets) {
  const next = insets ? { top: insets.top || 0, right: insets.right || 0, bottom: insets.bottom || 0, left: insets.left || 0 } : null;
  if (JSON.stringify(next) === JSON.stringify(focusInsets)) return;
  focusInsets = next;
  if (!renderer || !camera) return;
  userAdjusted = false;   // a new free area: show the whole product in it
  resize();
}

function resize() {
  if (!renderer || !currentCanvas.parentElement) return;
  const { clientWidth, clientHeight } = currentCanvas.parentElement;
  if (clientWidth === 0 || clientHeight === 0) return;
  renderer.setPixelRatio(window.CameraFraming.canvasPixelRatio({ dpr: window.devicePixelRatio || 1, width: clientWidth, height: clientHeight }));
  renderer.setSize(clientWidth, clientHeight, false);
  camera.aspect = clientWidth / clientHeight;
  applyFocus(clientWidth, clientHeight);
  // A new canvas shape (Result layout, rotating a phone) changes what fits:
  // reframe, unless the client is currently looking around by hand.
  if (hasModel && !userAdjusted) frame(viewDirection(), !!cameraMove);
  // A resized canvas is empty until it is drawn: at once, not in the next frame.
  if (fine) fine.setSize();
  touch();
  draw();
}

// Only sizes changed (the same product, parts and choices): while a size is
// being typed digit by digit the model would pass through 1 mm, 15 mm, ...
// so the 3D waits for a pause (RESIZE_SETTLE_MS) and then eases straight to
// the size typed. Anything else changes at once.
const RESIZE_SETTLE_MS = 280;
let pendingResize = null;   // { geometryModel, materialDescriptor, timer }
const shapeOf = geometryModel => JSON.stringify(geometryModel, (k, v) => (typeof v === 'number' ? 0 : v));

function flushResize() {
  if (!pendingResize) return;
  const { geometryModel, materialDescriptor, timer } = pendingResize;
  clearTimeout(timer);
  pendingResize = null;
  rebuild(geometryModel, materialDescriptor);
}

function update(geometryModel, materialDescriptor) {
  if (pendingResize) { clearTimeout(pendingResize.timer); pendingResize = null; }
  // Same geometry, another stone (or the same one again): only the stone
  // material changes -- meshes, lights, camera and controls stay as they are.
  const geometryKey = JSON.stringify(geometryModel);
  if (productGroup && productGroup.userData.geometryKey === geometryKey) {
    const materials = productGroup.userData.materials;
    const previous = materials.descriptor;
    if (previous && JSON.stringify(previous) === JSON.stringify(materialDescriptor)) return;
    const fade = !reducedMotion.matches && !!materials.stone.map;
    if (fade) holdCurrentLook(materials);
    if (productGroup.userData.patternSizeM !== materialDescriptor.patternSizeM.join('x')) projectStoneUVs(productGroup, materialDescriptor);
    applyStone(materials, materialDescriptor, fade);
    return;
  }
  if (productGroup && !reducedMotion.matches && productGroup.userData.shape === shapeOf(geometryModel)) {
    pendingResize = { geometryModel, materialDescriptor, timer: setTimeout(flushResize, RESIZE_SETTLE_MS) };
    return;
  }
  rebuild(geometryModel, materialDescriptor);
}

function rebuild(geometryModel, materialDescriptor) {
  const layout = window.SceneLayout.buildSceneLayout(geometryModel);
  const smooth = !reducedMotion.matches && !!layout.bounds;
  // The same product on screen now: the new one grows out of it (startMotion).
  const before = smooth && productGroup && lastBounds && lastProductKey === geometryModel.productKey ? {
    states: layoutStates(), group: productGroup, bounds: shownBounds(),
    floorY: productGroup.userData.floorDisc.position.y + 0.0005,
    floorRadius: productGroup.userData.floorRadius * productGroup.userData.floorDisc.scale.x,
    counts: dimValues(lastModel, lastLayout),
  } : null;
  finishMotion();
  lastModel = geometryModel;
  const previous = productGroup;
  productGroup = buildProductGroup(layout, materialDescriptor);
  productGroup.userData.geometryKey = JSON.stringify(geometryModel);
  productGroup.userData.shape = shapeOf(geometryModel);
  scene.add(productGroup);
  if (layout.bounds) placeLights(layout.bounds);

  // Every update() adopts the current product's own default -- switching
  // products immediately changes what "Сбросить вид" returns to.
  const previousPreset = cameraPresetTracker.getDefaultPreset();
  cameraPresetTracker.setDefaultFromGeometryModel(geometryModel);

  const action = window.CameraFraming.decideCameraAction({
    hasPrevious: hasModel,
    previousProductKey: lastProductKey,
    nextProductKey: geometryModel.productKey,
    previousBounds: lastBounds,
    nextBounds: layout.bounds,
    previousPreset,
    nextPreset: cameraPresetTracker.getDefaultPreset(),
  });
  lastBounds = layout.bounds;
  lastLayout = layout;
  framePadding = layout.framePadding;
  lastProductKey = geometryModel.productKey;
  if (smooth) startMotion(before);
  if (previous) {
    scene.remove(previous);
    disposeDims(previous);
    disposeGroup(previous);
  }
  showRoom();
  if (before) startPeek(before.counts);
  else if (peek) { peek = null; dimsFade = null; applyDims(dimsOn ? 1 : 0); }
  if (dimsOn || dimsShown > 0) applyDims(dimsShown);
  touch();
  const first = !hasModel;
  hasModel = true;
  if (first) setTimeout(warmUp, 1200);
  if (action === 'reset') setView(cameraPresetTracker.getDefaultPreset(), !first);
  else if (action === 'refit') { frame(viewDirection(), true); userAdjusted = false; }
}

// The view buttons glide (`smooth` unless false); the first model is
// placed at once.
function setView(presetName, smooth) {
  // CAMERA_PRESETS lives in visualizer/constants.js -- one source of truth
  // for the view directions.
  const presetsByName = window.VisualizerConstants.CAMERA_PRESETS;
  const preset = presetsByName[presetName] || presetsByName.iso;
  frame(preset.direction, smooth !== false);
  userAdjusted = false;
}

// «Кромка»: up close to the chosen edge profile (CameraFraming.edgeCloseup).
// The client may orbit and zoom on from there; a canvas resize keeps it.
function showEdge() {
  const view = canShowEdge() && window.CameraFraming.edgeCloseup(lastLayout);
  if (!view) return;
  const limits = cameraMove ? cameraMove.goal : { minDistance: controls.minDistance, maxDistance: controls.maxDistance };
  moveCamera({
    target: view.target, position: view.position,
    near: Math.max(0.005, view.distance / 100), far: camera.far,
    minDistance: Math.min(limits.minDistance, view.distance * 0.4), maxDistance: limits.maxDistance,
  }, true);
  userAdjusted = true;
}

function canShowEdge() {
  return !!(hasModel && lastLayout && window.CameraFraming.edgeCloseup(lastLayout));
}

function resetView() {
  // Deliberately NOT "the last view the user manually picked" -- always the
  // current product's own declared default, tracked separately from manual
  // setView() calls. See visualizer/camera-preset-tracker.js.
  setView(cameraPresetTracker.getDefaultPreset(), true);
}

// A still of the current product from a preset view, for the passport: the
// canvas is resized, framed, drawn and read in one go -- the drawing buffer is
// read before the browser can clear it (no preserveDrawingBuffer) and before
// it paints, so the client never sees it -- then everything is put back. The
// client's own view (userAdjusted) is not touched.
function capture(presetName, { width, height }) {
  if (!renderer || !hasModel || !lastBounds) return null;
  flushResize();
  finishMotion();
  const presets = window.VisualizerConstants.CAMERA_PRESETS;
  const preset = presets[presetName] || presets.iso;
  const size = renderer.getSize(new THREE.Vector2());
  const saved = {
    pixelRatio: renderer.getPixelRatio(), aspect: camera.aspect, near: camera.near, far: camera.far,
    position: camera.position.clone(), target: controls.target.clone(),
    minDistance: controls.minDistance, maxDistance: controls.maxDistance,
  };
  let url = null;
  const onScreen = roomCurrent();
  const studio = onScreen.room === 0 && onScreen.lamps === 0 && !roomFade;
  try {
    if (!studio) applyRoomState(roomTarget('studio'));
    const dimLines = productGroup.userData.dims && productGroup.userData.dims.lines;
    if (dimLines) dimLines.visible = false;
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.clearViewOffset();
    placeCamera(fitView(preset.direction, true));
    placePool();
    if (fine) fine.still(scene, camera);
    else renderer.render(scene, camera);
    url = renderer.domElement.toDataURL('image/jpeg', 0.9);
  } finally {
    if (!studio) applyRoomState(onScreen);
    if (productGroup.userData.dims) productGroup.userData.dims.lines.visible = dimsShown > 0;
    restoreView(saved, size);
  }
  return url;
}

function restoreView(saved, size) {
  renderer.setPixelRatio(saved.pixelRatio);
  renderer.setSize(size.x, size.y, false);
  camera.aspect = saved.aspect;
  camera.near = saved.near;
  camera.far = saved.far;
  camera.position.copy(saved.position);
  controls.target.copy(saved.target);
  controls.minDistance = saved.minDistance;
  controls.maxDistance = saved.maxDistance;
  applyFocus(size.x, size.y);
  controls.update();
  if (fine) fine.setSize();
  touch();
  draw();
}

function dispose() {
  if (frameId !== null) cancelAnimationFrame(frameId);
  if (pendingResize) { clearTimeout(pendingResize.timer); pendingResize = null; }
  if (resizeObserver) resizeObserver.disconnect();
  document.removeEventListener('visibilitychange', touch);
  finishMotion();
  if (productGroup) { disposeDims(productGroup); disposeGroup(productGroup); }
  disposeMaterials(kit);
  disposeMaterials(roomKit);
  kit = roomKit = null;
  if (fine) fine.dispose();
  if (dimsLabels) dimsLabels.remove();
  if (controls) controls.dispose();
  if (scene && scene.environment) scene.environment.dispose();
  if (textures) Object.values(textures).forEach(t => t.dispose());
  stoneTextures.forEach(r => { if (r.entry) r.entry.texture.dispose(); });
  stoneTextures.clear();
  proceduralMaps.forEach(t => t.dispose());
  proceduralMaps.clear();
  if (renderer) renderer.dispose();
  renderer = scene = camera = controls = productGroup = currentCanvas = resizeObserver = renderLoop = null;
  keyLight = fillLight = rimLight = hemiLight = skyLight = fine = null;
  roomLights = []; roomFade = null; lampsLayout = null;
  dimsLabels = null; dimsOn = false; dimsShown = 0; dimsFade = null; lastModel = null;
  shown = { room: 0, glow: 0, lamps: 0, front: null };
  cameraPresetTracker = null;
  textures = null;
  lastBounds = null; lastLayout = null; lastProductKey = null; hasModel = false; userAdjusted = false;
  cameraMove = null; motion = null; peek = null; moved = true; lastFrameTime = 0;
}

// ---- AR («Поставить у себя в комнате», the owner, 2026-10-22) -------------
//
// Everything of AR is in ar-view.js (and the USDZ exporter it loads for
// Quick Look), imported only here, on the tap: until then AR costs the page
// nothing -- not a file, not a line in a frame. Every product, facades too
// (the owner, 2026-10-23) -- but not one still drawn at placeholder sizes.
function canShowAr() {
  if (!hasModel || !lastModel) return false;
  return !(lastModel.facade && lastModel.facade.placeholder) && !(lastModel.fireplace && lastModel.fireplace.placeholder);
}

// The product as configured, for AR, once its stone photo is on: the sizes
// typed last, a stone fade finished. ar-view.js keeps only the product's own
// meshes -- not the room, the floor disc, the dimensions or the context
// (a window's wall).
function arProduct() {
  flushResize();
  finishMotion();
  const materials = productGroup.userData.materials;
  const desc = materials.descriptor;
  const photo = desc && desc.source === 'image' ? loadStonePhoto(desc) : Promise.resolve();
  return photo.then(() => {
    if (materials.fade && !materials.pending) finishFade(materials);
    return { group: productGroup, productKey: lastProductKey, model: lastModel, materials, environment: buildEnvironment };
  });
}

// While the AR session runs the view is not drawn.
const viewRendering = {
  pause() { if (frameId !== null) cancelAnimationFrame(frameId); frameId = null; },
  resume() { if (renderer && frameId === null) { lastFrameTime = 0; touch(); renderLoop(); } },
};

// mode: WebglSupport.arMode(). Resolves once AR is open (Quick Look, or the
// AR session running); rejects if it could not start.
function startAr(mode) {
  if (!canShowAr()) return Promise.reject(new Error('no product for AR'));
  if (mode !== 'webxr') return Promise.all([import('./ar-view.js'), arProduct()]).then(([ar, product]) => ar.quickLook(product));
  // A WebXR session has to be asked for within the tap itself; the page
  // over the camera (dom-overlay) is filled by ar-view.js.
  const overlay = document.createElement('div');
  overlay.style.display = 'none';
  document.body.appendChild(overlay);
  const session = navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'], domOverlay: { root: overlay } });
  return Promise.all([import('./ar-view.js'), arProduct()])
    .then(([ar, product]) => session.then(s => ar.webXr(s, product, overlay, viewRendering)))
    .catch(e => {
      overlay.remove();
      session.then(s => s.end()).catch(() => {});
      viewRendering.resume();
      throw e;
    });
}

// «Примерить на фото» (photo-fit.js, loaded on the tap): the product as the
// 3D has it -- its key, its model (sizes, wings) and its stone's material.
function photoFitInput() {
  const materials = productGroup && productGroup.userData.materials;
  return { productKey: lastProductKey, model: lastModel, material: materials ? materials.descriptor : null };
}

const ThreeScene = { init, update, setFocusInsets, setView, resetView, showEdge, canShowEdge, setRoom, roomOptions, setDimensions, canShowDimensions, canShowAr, startAr, photoFitInput, capture, dispose };
window.ThreeScene = ThreeScene;
export default ThreeScene;
