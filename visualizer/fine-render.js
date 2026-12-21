// visualizer/fine-render.js
//
// How a frame of the 3D view is drawn. While anything moves, one frame is one
// picture, as before. Once the view is still, the same picture is drawn again
// some dozens of times, each time with the lamp a little to the side and the
// sky's light from another direction, and the pictures are averaged: shadows
// get the soft edge of a real lamp, the places where things meet (under a
// slab, inside a sink, between the steps) darken as they do in a room, and
// edges are perfectly smooth. Then the drawing stops -- a still view costs
// nothing.
//
// The scene is drawn in linear light into a texture and only then turned into
// a picture (the same ACES curve as three.js), over the studio's background,
// with a soft glow around what shines (an LED strip, a fire).
//
// Where the browser cannot draw into such a texture, createFineRenderer
// returns null and three-scene.js draws straight to the canvas.
import * as THREE from '../vendor/three/three.module.js';

const SAMPLES = 72;            // pictures in one still
const SAMPLES_PHONE = 48;
const LIVE_MSAA = 4;
const FIRST_SHOWN = 10;        // the average is not shown before it has this many
const LAMP_RADIUS = 0.13;      // the lamp's half-width, as a share of its distance
const LAMP_LIVE_BLUR = 2.4;    // the lamp's shadow while things move (texels)
const BLOOM_SCALE = 4;

// ---- the shaders of three.js, extended ----------------------------------------

// The second shadow-casting directional light of a scene is not a lamp but the
// sky (createSkyLight): black, it adds no light of its own; its shadow map says
// what a point can see of the surroundings in one direction, and that much of
// the surroundings' light is let through. Averaged over directions all round,
// 4 * max(0, n . w) is 1 for a face that sees everything, whichever way it
// looks. radius 0: off.
function extendShaders() {
  const chunk = THREE.ShaderChunk;
  if (chunk.aomap_fragment.includes('skyOpen')) return;
  const lamp = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
  if (!chunk.lights_fragment_begin.includes(lamp)) throw new Error('fine-render: three.js changed its lights');
  chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(lamp,
    'if ( UNROLLED_LOOP_INDEX != 1 ) ' + lamp);
  chunk.aomap_fragment += `
#if defined( STANDARD ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
  if ( directionalLightShadows[ 1 ].shadowRadius > 0.0 && receiveShadow ) {
    float skyFacing = dot( geometryNormal, directionalLights[ 1 ].direction );
    float skyOpen = 0.0;
    if ( skyFacing > 0.0 ) skyOpen = 4.0 * skyFacing * getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowBias, 1.0, vDirectionalShadowCoord[ 1 ] );
    float skyShine = mix( 1.0, skyOpen, 0.6 );
    reflectedLight.indirectDiffuse *= skyOpen;
    reflectedLight.indirectSpecular *= skyShine;
    #if defined( USE_CLEARCOAT )
      clearcoatSpecularIndirect *= skyShine;
    #endif
  }
#endif
`;
}

export function createSkyLight(size) {
  const sky = new THREE.DirectionalLight('#000000', 1);
  sky.castShadow = true;
  sky.shadow.mapSize.set(size, size);
  sky.shadow.bias = -0.0004;
  sky.shadow.normalBias = 0.012;
  sky.shadow.radius = 0;
  return sky;
}

// ---- directions -------------------------------------------------------------------

// The R2 sequence: any first few of its points already cover the square evenly.
const r2 = (i, salt) => [(0.5 + salt + i * 0.7548776662466927) % 1, (0.5 + salt + i * 0.5698402909980532) % 1];

function skyDirection(i) {
  const [u, v] = r2(i, 0);
  const y = 1 - 2 * u, r = Math.sqrt(Math.max(0, 1 - y * y)), a = 2 * Math.PI * v;
  return [r * Math.cos(a), y, r * Math.sin(a)];
}

function diskPoint(i) {
  const [u, v] = r2(i, 0.31);
  const r = Math.sqrt(u), a = 2 * Math.PI * v;
  return [r * Math.cos(a), r * Math.sin(a)];
}

// ---- full-screen passes --------------------------------------------------------------

const PASS_VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

// The mixture on screen: the live picture, and the average as far as it is ready.
const MIXTURE = `
uniform sampler2D tLive; uniform sampler2D tSum; uniform float uCount; uniform float uMix; varying vec2 vUv;
vec4 mixture( vec2 uv ) {
  vec4 live = texture2D( tLive, uv );
  return uMix > 0.0 ? mix( live, texture2D( tSum, uv ) / uCount, uMix ) : live;
}
`;

const ADD_FRAGMENT = 'uniform sampler2D tOne; varying vec2 vUv; void main() { vec4 c = texture2D( tOne, vUv ); gl_FragColor = vec4( min( c.rgb, vec3( 16.0 ) ), c.a ); }';

const BRIGHT_FRAGMENT = MIXTURE + `
uniform vec2 uTexel;
void main() {
  vec3 c = vec3( 0.0 );
  for ( int i = 0; i < 4; i ++ ) {
    vec2 o = vec2( i < 2 ? - 1.0 : 1.0, ( i == 0 || i == 2 ) ? - 1.0 : 1.0 );
    vec3 s = min( mixture( vUv + o * uTexel ).rgb, vec3( 6.0 ) );
    float l = max( s.r, max( s.g, s.b ) );
    c += s * smoothstep( 2.4, 4.2, l );
  }
  gl_FragColor = vec4( c * 0.25, 1.0 );
}`;

const BLUR_FRAGMENT = `
uniform sampler2D tOne; uniform vec2 uStep; varying vec2 vUv;
void main() {
  vec3 c = texture2D( tOne, vUv ).rgb * 0.1964826;
  c += ( texture2D( tOne, vUv + uStep * 1.4117647 ).rgb + texture2D( tOne, vUv - uStep * 1.4117647 ).rgb ) * 0.2969069;
  c += ( texture2D( tOne, vUv + uStep * 3.2941176 ).rgb + texture2D( tOne, vUv - uStep * 3.2941176 ).rgb ) * 0.0944704;
  c += ( texture2D( tOne, vUv + uStep * 5.1764706 ).rgb + texture2D( tOne, vUv - uStep * 5.1764706 ).rgb ) * 0.0103814;
  gl_FragColor = vec4( c, 1.0 );
}`;

const SHOW_FRAGMENT = MIXTURE + `
uniform sampler2D tBloom; uniform float uBloom; uniform float uExposure; uniform vec2 uAspect;
uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uPool; uniform vec2 uPoolAt;
vec3 fit( vec3 v ) { vec3 a = v * ( v + 0.0245786 ) - 0.000090537; vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081; return a / b; }
vec3 film( vec3 c ) {
  const mat3 enter = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 );
  const mat3 leave = mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 );
  return clamp( leave * fit( enter * ( c * uExposure / 0.6 ) ), 0.0, 1.0 );
}
vec3 display( vec3 c ) { return mix( pow( c, vec3( 0.41666 ) ) * 1.055 - 0.055, c * 12.92, vec3( lessThanEqual( c, vec3( 0.0031308 ) ) ) ); }
float grain( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
void main() {
  vec4 c = mixture( vUv );
  vec3 glow = texture2D( tBloom, vUv ).rgb * uBloom;
  // The studio behind: darker toward its edges, a pool of light where the product stands.
  vec3 back = mix( uBottom, uTop, smoothstep( 0.0, 1.0, vUv.y ) );
  float d = length( ( vUv - uPoolAt ) * uAspect );
  back = mix( back, uPool, exp( - d * d * 2.6 ) );
  vec3 lit = c.a > 0.0005 ? display( film( c.rgb / c.a + glow ) ) : vec3( 0.0 );
  vec3 far = back + display( film( glow ) ) * ( 1.0 - back );
  vec3 shown = mix( far, lit, clamp( c.a, 0.0, 1.0 ) );
  shown *= 1.0 - 0.42 * smoothstep( 0.35, 1.35, d );   // the light is on the product
  gl_FragColor = vec4( shown + ( grain( gl_FragCoord.xy ) - 0.5 ) / 255.0, 1.0 );
}`;

const srgb = hex => { const c = new THREE.Color(hex).convertLinearToSRGB(); return new THREE.Vector3(c.r, c.g, c.b); };

// ---- the renderer ----------------------------------------------------------------------

// options: { background: { top, bottom, pool }, phone }
export function createFineRenderer(renderer, options) {
  const has = name => renderer.extensions.has(name);
  if (!renderer.capabilities.isWebGL2 || !(has('EXT_color_buffer_float') || has('EXT_color_buffer_half_float'))) return null;
  extendShaders();

  const total = options.phone ? SAMPLES_PHONE : SAMPLES;
  const target = (samples, depth) => new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, samples, depthBuffer: depth, generateMipmaps: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
  const live = target(LIVE_MSAA, true), one = target(0, true), sum = target(0, false);
  const glowA = target(0, false), glowB = target(0, false);

  const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({
    vertexShader: PASS_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false,
  }, extra));
  const mixing = { tLive: { value: live.texture }, tSum: { value: sum.texture }, uCount: { value: 1 }, uMix: { value: 0 } };
  const add = pass(ADD_FRAGMENT, { tOne: { value: one.texture } }, {
    transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  const bright = pass(BRIGHT_FRAGMENT, Object.assign({ uTexel: { value: new THREE.Vector2() } }, mixing));
  const blur = pass(BLUR_FRAGMENT, { tOne: { value: null }, uStep: { value: new THREE.Vector2() } });
  const show = pass(SHOW_FRAGMENT, Object.assign({
    tBloom: { value: glowA.texture }, uBloom: { value: 0.55 }, uExposure: { value: 1 }, uAspect: { value: new THREE.Vector2(1, 1) },
    uTop: { value: srgb(options.background.top) }, uBottom: { value: srgb(options.background.bottom) }, uPool: { value: srgb(options.background.pool) },
    uPoolAt: { value: new THREE.Vector2(0.5, 0.5) },
  }, mixing));

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), show);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2(), clear = new THREE.Color();

  let count = 0;             // pictures in the average
  let shadowsStale = true;   // the shadow maps are not the resting lamp's
  let lamp = null, sky = null, lampShift = null, reach = 1, centre = [0, 0, 0];

  function run(material, to) {
    quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(quadScene, quadCamera);
  }

  function setSize() {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, Math.floor(size.x)), h = Math.max(1, Math.floor(size.y));
    if (live.width === w && live.height === h) return;
    [live, one, sum].forEach(t => t.setSize(w, h));
    const gw = Math.max(1, Math.round(w / BLOOM_SCALE)), gh = Math.max(1, Math.round(h / BLOOM_SCALE));
    glowA.setSize(gw, gh); glowB.setSize(gw, gh);
    bright.uniforms.uTexel.value.set(1 / w, 1 / h);
    show.uniforms.uAspect.value.set(Math.max(1, w / h), Math.max(1, h / w));
    count = 0;
  }

  // The lamp is moved only for its shadow: its light, and so every highlight, stays where it is.
  function useLights(keyLight, skyLight) {
    lamp = keyLight; sky = skyLight;
    lamp.shadow.radius = LAMP_LIVE_BLUR;
    const own = lamp.shadow.updateMatrices.bind(lamp.shadow);
    lamp.shadow.updateMatrices = light => {
      const e = light.matrixWorld.elements;
      if (!lampShift) { own(light); return; }
      const [x, y, z] = [e[12], e[13], e[14]];
      e[12] += lampShift.x; e[13] += lampShift.y; e[14] += lampShift.z;
      own(light);
      e[12] = x; e[13] = y; e[14] = z;
    };
  }

  // The sky's shadow camera covers the product and the floor round it.
  function placeSky(bounds) {
    centre = [0, 1, 2].map(i => (bounds.min[i] + bounds.max[i]) / 2);
    reach = Math.hypot(...[0, 1, 2].map(i => bounds.max[i] - bounds.min[i])) / 2 + 0.35;
    const cam = sky.shadow.camera;
    cam.left = cam.bottom = -reach; cam.right = cam.top = reach;
    cam.near = 0.01; cam.far = reach * 4;
    cam.updateProjectionMatrix();
    sky.target.position.set(...centre);
    sky.target.updateMatrixWorld();
  }

  const toLamp = new THREE.Vector3(), side = new THREE.Vector3(), upward = new THREE.Vector3(), shift = new THREE.Vector3();
  function aim(i) {
    if (i < 0) {
      lampShift = null;
      lamp.shadow.radius = LAMP_LIVE_BLUR;
      sky.shadow.radius = 0;
      return;
    }
    toLamp.copy(lamp.position).sub(lamp.target.position);
    const far = toLamp.length();
    side.set(-toLamp.z, 0, toLamp.x).normalize();
    upward.crossVectors(toLamp, side).normalize();
    const [a, b] = diskPoint(i);
    lampShift = shift.set(0, 0, 0).addScaledVector(side, a * far * LAMP_RADIUS).addScaledVector(upward, b * far * LAMP_RADIUS);
    lamp.shadow.radius = 1;
    const d = skyDirection(i);
    sky.position.set(...centre.map((c, k) => c + d[k] * reach * 2));
    sky.shadow.radius = 1;
  }

  // The scene into `to`, on nothing: the background is put behind it at the end.
  function draw(scene, camera, to) {
    const background = scene.background, alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    scene.background = null;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(to);
    renderer.render(scene, camera);
    renderer.setClearColor(clear, alpha);
    scene.background = background;
  }

  function drawLive(scene, camera) {
    if (shadowsStale) { aim(-1); renderer.shadowMap.needsUpdate = true; shadowsStale = false; }
    draw(scene, camera, live);
    count = 0;
  }

  function drawSample(scene, camera) {
    aim(count);
    renderer.shadowMap.needsUpdate = true;
    shadowsStale = true;
    // A part of a pixel to the side: the average is smooth along every edge.
    const [u, v] = r2(count, 0.17), p = camera.projectionMatrix.elements;
    const x = p[8], y = p[9];
    p[8] += (2 * u - 1) / live.width; p[9] += (2 * v - 1) / live.height;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    draw(scene, camera, one);
    p[8] = x; p[9] = y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const auto = renderer.autoClear, alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = count === 0;
    run(add, sum);
    renderer.autoClear = auto;
    renderer.setClearColor(clear, alpha);
    count++;
    aim(-1);
  }

  function present(mix) {
    mixing.uCount.value = Math.max(1, count);
    mixing.uMix.value = mix;
    show.uniforms.uExposure.value = renderer.toneMappingExposure;
    run(bright, glowA);
    [1, 2.2].forEach(k => {
      blur.uniforms.tOne.value = glowA.texture; blur.uniforms.uStep.value.set(k / glowA.width, 0); run(blur, glowB);
      blur.uniforms.tOne.value = glowB.texture; blur.uniforms.uStep.value.set(0, k / glowA.height); run(blur, glowA);
    });
    run(show, null);
  }

  const ease = t => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

  return {
    live, setSize, useLights, placeSky,
    // Shapes moved: the shadow maps are to be drawn again.
    shadowsChanged() { shadowsStale = true; },
    // Where on the canvas (0..1 from the bottom left) the product stands: the pool of light behind it.
    setPool(x, y) { show.uniforms.uPoolAt.value.set(x, y); },
    // One frame. `moved`: anything at all is different from the last one. False once there is nothing left to draw.
    frame(scene, camera, moved) {
      if (moved) { drawLive(scene, camera); present(0); return true; }
      if (count >= total) return false;
      drawSample(scene, camera);
      present(ease((count - FIRST_SHOWN) / (total - FIRST_SHOWN)));
      return true;
    },
    // A finished picture at once (the passport's): on the canvas when it returns.
    still(scene, camera) {
      setSize();
      count = 0;
      const pictures = options.phone ? 16 : 40;
      for (let i = 0; i < pictures; i++) drawSample(scene, camera);
      present(1);
      count = 0;
      shadowsStale = true;
    },
    dispose() {
      [live, one, sum, glowA, glowB].forEach(t => t.dispose());
      [add, bright, blur, show].forEach(m => m.dispose());
      quad.geometry.dispose();
    },
  };
}
