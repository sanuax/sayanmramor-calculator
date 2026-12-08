// visualizer/photo-fit-render.js
//
// «Примерить на фото»: draws the chosen stone on the client's photo, piece by
// piece (photo-fit-math.js piecesFor: every part's top, a curve by its points,
// and its edge under the front), each in its own perspective: a matrix taking
// the photo's pixels to the plan in millimetres, so the stone lies there in
// the size it has in life (MaterialAdapter patternSizeM), mirrored at its ends
// (a bookmatch), the grain along each part's long side; the edge goes on with
// the top's pattern past the front, a little darker; a seam is a thin darker
// line. The photo's own light stays on the stone: its soft shading (the
// photo's luminance, blurred, over the tops' mean) and its highlights (spots
// clearly brighter than their surroundings), so it reads as lying there, not
// pasted on. The stone photo is prepared as for the 3D (three-scene.js
// photoTexture: the same crop, exposure lift, contrast and saturation). Where
// the mask is painted the photo shows through (a kettle, a tap brought back by
// the client).
//
// A wall, a floor or a panno also gets the look of the type chosen (setLook, as
// the 3D): the joints of its tiles or panels by the module, a border or a
// medallion of the stone turned 90°, a backlight lighter at the edges; a panno's
// frame, inlay, or the glow of its backlight around it.
//
// Plain WebGL 1, no three.js: the photo first over the whole frame, then a
// backlit panno's glow, then the pieces' triangles. Loaded only from photo-fit.js, itself loaded only on the
// tap. Nothing here keeps the photo anywhere but in the textures and canvases
// it is given; dispose() lets them go.
import './photo-fit-math.js';

const PF = window.PhotoFitMath;
const BLUR_DIVISOR = 16;       // the shading map: the photo at 1/16
const STONE_W = 1024, STONE_H = 512;   // power of two: mipmaps for far, small parts
const JPEG_QUALITY = 0.85;
const SEAM_MM = 1.5;           // a seam: this much darker stone either side of its line
const JOINT_MM = 2;            // a joint between tiles or panels
const BORDER_MM = 150;         // a floor's border («По рисунку»)
const FRAME_MM = 60;           // a panno's frame («Декоративное»)
const MEDALLION_K = 0.2;       // a medallion / an inlay: its radius against the shorter side
const GLOW_MM = 150;           // how far a backlit panno's glow goes past its edge
const LAYOUTS = { grid: 1, diagonal: 2, panels: 3 };
const MOTIFS = { border: 1, medallion: 2 };
const PANELS = { framed: 1, inlay: 2, backlit: 3 };

// aPos in the photo's pixels
const VERT = `
attribute vec2 aPos;
uniform vec2 uSize;
void main() { gl_Position = vec4(aPos.x / uSize.x * 2.0 - 1.0, 1.0 - aPos.y / uSize.y * 2.0, 0.0, 1.0); }
`;

const FRAG = `
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision highp float;
uniform vec2 uSize;
uniform sampler2D uPhoto;
uniform sampler2D uShade;
uniform sampler2D uStone;
uniform sampler2D uMask;
uniform float uHasMask;
// 0: the photo; 1: a piece of stone
uniform float uMode;
uniform float uMeanLum;
// the piece: photo px -> its part's plan, mm
uniform mat3 uInv;
uniform float uBand;
// the grain across the plan's x (a part deeper than long)
uniform float uSwap;
// a seam: the line a*x + b*y + c = 0 in the plan, w: on
uniform vec4 uSeam;
// the pattern's span in mm: x along the grain, y across
uniform vec2 uPattern;
// the part's plan box, mm: x0 y0 x1 y1
uniform vec4 uExtent;
// 0 none, 1 grid, 2 diagonal, 3 panels (joints along x only)
uniform float uLayout;
uniform float uModule;
// 0 none, 1 border, 2 medallion
uniform float uMotif;
// 1: lighter towards the edges (a backlit wall or panno)
uniform float uGlow;
// 0 plain, 1 framed, 2 inlay, 3 backlit
uniform float uPanel;
// the stone's mean light: a border, a frame, a medallion go lighter on a dark stone, darker on a light one
uniform float uStoneLum;

float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float mirror(float t) { return 1.0 - abs(mod(t, 2.0) - 1.0); }
vec3 stoneAt(vec2 mm) { return texture2D(uStone, vec2(mirror(mm.x / uPattern.x), mirror(mm.y / uPattern.y))).rgb; }
// a line JOINT_MM wide where d (mm) is 0; w: how many mm a pixel spans; far off it
// fades to a faint line instead of a grey wash
float lineAt(float d, float w) {
  // at least about a pixel wide, fainter as the joint gets thinner than a pixel
  float hw = max(${(JOINT_MM / 2).toFixed(1)}, 0.6 * w);
  return (1.0 - smoothstep(hw - 0.5 * w, hw + 0.5 * w, abs(d))) * clamp(${JOINT_MM.toFixed(1)} / w, 0.35, 1.0);
}
float joint(float x, float m, float w) { return lineAt((fract(x / m + 0.5) - 0.5) * m, w); }
float hash(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  vec2 t = p / uSize;
  vec3 photo = texture2D(uPhoto, t).rgb;
  if (uMode < 0.5) { gl_FragColor = vec4(photo, 1.0); return; }
  vec3 q = uInv * vec3(p, 1.0);
  vec2 plan = q.xy / q.z;
  vec2 mm = uSwap > 0.5 ? plan.yx : plan;
  // how many mm one pixel spans here (for the joints' smoothing)
  float w = 1.0;
#ifdef GL_OES_standard_derivatives
  w = max(length(fwidth(plan)), 1e-3);
#endif
  vec2 at = plan - uExtent.xy, size = uExtent.zw - uExtent.xy;
  // past the edge (mm; 0 inside): a backlit panno's glow on the photo around it
  if (uMode > 1.5) {
    vec2 out2 = max(max(-at, at - size), 0.0);
    float glow = (1.0 - smoothstep(0.0, ${GLOW_MM.toFixed(1)}, length(out2))) * 0.6;
    gl_FragColor = vec4(min(photo + vec3(1.0, 0.92, 0.78) * glow, 1.0), 1.0);
    return;
  }
  vec3 stone = stoneAt(mm);
  if (uBand > 0.5) stone *= 0.85;
  else {
    float edge = min(min(at.x, size.x - at.x), min(at.y, size.y - at.y));
    float lines = 0.0;
    bool field = true;
    float tone = uStoneLum < 0.4 ? 1.35 : 0.8;
    // a panno's frame or a floor's border: a band along the edge, its stone turned 90°
    float bandW = uPanel > 0.5 && uPanel < 1.5 ? ${FRAME_MM.toFixed(1)} : (uMotif > 0.5 && uMotif < 1.5 ? ${BORDER_MM.toFixed(1)} : 0.0);
    if (bandW > 0.0) {
      if (edge < bandW) { stone = min(stoneAt(mm.yx + 977.0) * tone, 1.0); field = false; }
      lines = max(lines, lineAt(edge - bandW, w));
    }
    // a medallion (floor «Художественная») or an inlay (panno «Художественное»): a circle
    // in the middle of another cut of the stone, a darker ring round it
    if (uMotif > 1.5 || (uPanel > 1.5 && uPanel < 2.5)) {
      float r = ${MEDALLION_K.toFixed(1)} * min(size.x, size.y);
      float d = length(at - 0.5 * size);
      if (d < r) {
        // the stone turned, in the motif's tone; its middle the field's own stone again
        vec2 c = (at - 0.5 * size).yx;
        stone = d < 0.8 * r ? stoneAt(c + vec2(1300.0, 700.0)) : min(stoneAt(c * 1.6 + vec2(600.0, 500.0)) * tone, 1.0);
        field = false;
      }
      lines = max(lines, lineAt(d - r, w));
      lines = max(lines, lineAt(d - 0.8 * r, w) * step(d, r));
    }
    // the joints of the tiles (from the part's corner) or of full-height panels
    if (field && uLayout > 0.5 && uModule > 0.0) {
      vec2 g = uLayout > 1.5 && uLayout < 2.5 ? vec2(at.x + at.y, at.x - at.y) * 0.70710678 : at;
      // every tile (panel) its own cut of the slab, as they are cut in life
      vec2 tile = floor(g / uModule);
      if (uLayout > 2.5) tile.y = 0.0;
      float hsh = hash(tile);
      stone = stoneAt(mm + vec2(hsh * 1700.0, fract(hsh * 7.31) * 900.0));
      lines = max(lines, joint(g.x, uModule, w));
      if (uLayout < 2.5) lines = max(lines, joint(g.y, uModule, w));
    }
    // the joints: the grey of the grout, seen on a light stone and a dark one
    stone = mix(stone, vec3(0.42), 0.75 * lines);
    if (uGlow > 0.5) stone = mix(stone, min(stone * 1.3 + 0.12, 1.0), 1.0 - smoothstep(0.0, 400.0, edge));
  }
  if (uSeam.w > 0.5) {
    float d = abs(dot(uSeam.xy, plan) + uSeam.z) / max(length(uSeam.xy), 1e-6);
    float w = ${SEAM_MM.toFixed(1)};
#ifdef GL_OES_standard_derivatives
    w = max(w, fwidth(d));
#endif
    stone *= mix(0.72, 1.0, smoothstep(0.0, w, d));
  }
  // the photo's light, gently: its soft shading over its mean (compressed,
  // so a lamp's reflection on a dark top does not blow the stone out), the
  // glow of spots far brighter than the surface (lamps, a window), and its
  // fine sharp highlights
  float soft = lum(texture2D(uShade, t).rgb);
  float ratio = soft / max(uMeanLum, 0.02);
  float shade = clamp(pow(ratio, 0.4), 0.6, 1.2);
  float glow = smoothstep(1.4, 3.0, ratio) * 0.45;
  float here = lum(photo);
  float highlight = smoothstep(0.08, 0.25, here - soft) * smoothstep(0.55, 0.9, here) * 0.5;
  vec3 color = clamp(stone * shade + vec3(glow + highlight), 0.0, 1.0);
  if (uHasMask > 0.5) color = mix(color, photo, texture2D(uMask, t).a);
  gl_FragColor = vec4(color, 1.0);
}
`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('photo-fit shader: ' + gl.getShaderInfoLog(s));
  return s;
}

function texture(gl, mipmaps) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

function upload(gl, tex, source, mipmaps) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
}

function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

const luminance = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

// The stone photo as the 3D prepares it: the crop, the exposure lift of a
// light stone shot too dark, the character's contrast and saturation.
let c0lum = 0.5;   // the last stone's mean light (stoneCanvas)
function stoneCanvas(img, material) {
  const MA = window.MaterialAdapter;
  const crop = material.imageCrop || 0;
  const sx = img.naturalWidth * crop, sy = img.naturalHeight * crop;
  const sw = img.naturalWidth - 2 * sx, sh = img.naturalHeight - 2 * sy;
  const probe = canvas2d(8, 8);
  const pc = probe.getContext('2d');
  pc.drawImage(img, sx, sy, sw, sh, 0, 0, 8, 8);
  const d = pc.getImageData(0, 0, 8, 8).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += luminance(d[i], d[i + 1], d[i + 2]);
  const gain = MA ? MA.photoExposure(material, sum / 64) : 1;
  c0lum = Math.min(1, (sum / 64) * gain);
  const c = canvas2d(STONE_W, STONE_H);
  const ctx = c.getContext('2d');
  const filters = [];
  if (gain !== 1) filters.push(`brightness(${gain})`);
  if (material.contrast && material.contrast !== 1) filters.push(`contrast(${material.contrast})`);
  if (material.saturation && material.saturation !== 1) filters.push(`saturate(${material.saturation})`);
  if (filters.length) ctx.filter = filters.join(' ');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, STONE_W, STONE_H);
  return c;
}

export function createPhotoFitRenderer(canvas) {
  // antialias: the pieces' borders are triangle edges now, smoothed by the multisampling
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: true, alpha: false, premultipliedAlpha: false });
  if (!gl) throw new Error('photo-fit: no WebGL');
  gl.getExtension('OES_standard_derivatives');
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('photo-fit program: ' + gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const u = name => gl.getUniformLocation(program, name);
  const tex = { photo: texture(gl, false), shade: texture(gl, false), stone: texture(gl, true), mask: texture(gl, false) };
  [['uPhoto', 0], ['uShade', 1], ['uStone', 2], ['uMask', 3]].forEach(([n, i]) => gl.uniform1i(u(n), i));
  // the far end of a long top is seen at a grazing angle: anisotropic filtering keeps its veins
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) {
    gl.bindTexture(gl.TEXTURE_2D, tex.stone);
    gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }

  let shadeCanvas = null;   // the photo at 1/16: the soft light, and the mean under the tops
  let shadeData = null;
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, tex.mask);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  let pieces = [];          // { inv (column by column), band, swap, seam, tris: photo px, x y x y ... }
  let showStone = true;
  let hasMask = false;
  let pattern = [2400, 1412];
  let size = [1, 1];
  let lookNow = null;

  // the photo's mean light under the tops: the 1/16 map's pixels inside their outlines
  function meanUnder(polys) {
    if (!shadeCanvas || !polys.length) return 0.5;
    const w = shadeCanvas.width, h = shadeCanvas.height;
    const d = shadeData;
    const k = canvas.width / w;
    const inside = (poly, [x, y]) => {
      let on = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) on = !on;
      }
      return on;
    };
    let sum = 0, n = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = [(x + 0.5) * k, (y + 0.5) * k];
        if (!polys.some(poly => inside(poly, p))) continue;
        const i = (y * w + x) * 4;
        sum += luminance(d[i], d[i + 1], d[i + 2]); n++;
      }
    }
    return n ? sum / n : 0.5;
  }

  const api = {
    // An ImageBitmap (or image / canvas); drawn at most 2048 px on its long side.
    setPhoto(source) {
      const { w, h } = PF.fitSize(source.width, source.height);
      canvas.width = w; canvas.height = h;
      const photo = canvas2d(w, h);
      photo.getContext('2d').drawImage(source, 0, 0, w, h);
      gl.activeTexture(gl.TEXTURE0);
      upload(gl, tex.photo, photo, false);
      shadeCanvas = canvas2d(Math.max(1, Math.round(w / BLUR_DIVISOR)), Math.max(1, Math.round(h / BLUR_DIVISOR)));
      const sc = shadeCanvas.getContext('2d', { willReadFrequently: true });
      sc.filter = 'blur(1px)';
      sc.drawImage(photo, 0, 0, shadeCanvas.width, shadeCanvas.height);
      shadeData = sc.getImageData(0, 0, shadeCanvas.width, shadeCanvas.height).data;
      gl.activeTexture(gl.TEXTURE1);
      upload(gl, tex.shade, shadeCanvas, false);
      photo.width = photo.height = 0;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(u('uSize'), w, h);
      size = [w, h];
      return { w, h };
    },
    // material: MaterialAdapter.resolveMaterial(stone); image: the loaded stone photo.
    setStone(material, image) {
      const c = stoneCanvas(image, material);
      gl.uniform1f(u('uStoneLum'), c0lum);
      gl.activeTexture(gl.TEXTURE2);
      upload(gl, tex.stone, c, true);
      c.width = c.height = 0;
      const span = material.patternSizeM || [2.4, 1.412];
      pattern = [span[0] * 1000, span[1] * 1000];
    },
    // PF.piecesFor(...): { photo, plan, poly, band, seam, part }, photo in setPhoto's pixels.
    setPieces(list) {
      // each part's plan box (its tops together: a radius wall is 16 strips), and the
      // grain along its long side
      const box = {};
      (list || []).forEach(pc => {
        if (pc.band) return;
        const b = box[pc.part] || (box[pc.part] = [Infinity, Infinity, -Infinity, -Infinity]);
        pc.plan.forEach(([x, y]) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); });
      });
      pieces = [];
      (list || []).forEach(pc => {
        const inv = PF.quadToQuad(pc.photo, pc.plan);
        if (!inv || !inv.every(Number.isFinite) || !pc.poly || pc.poly.length < 3) return;
        const tris = [];
        PF.triangulate(pc.poly).forEach(i => tris.push(pc.poly[i][0], pc.poly[i][1]));
        if (!tris.length || !tris.every(Number.isFinite)) return;
        pieces.push({
          // GLSL mat3 is column by column
          inv: new Float32Array([inv[0], inv[3], inv[6], inv[1], inv[4], inv[7], inv[2], inv[5], inv[8]]),
          band: !!pc.band, seam: pc.seam || null, tris,
          box: box[pc.part] || [0, 0, 0, 0],
          swap: !!box[pc.part] && box[pc.part][2] - box[pc.part][0] < box[pc.part][3] - box[pc.part][1],
          toPhoto: pc.band ? null : PF.quadToQuad(pc.plan, pc.photo),
        });
      });
      gl.uniform1f(u('uMeanLum'), meanUnder((list || []).filter(pc => !pc.band && pc.poly).map(pc => pc.poly)));
    },
    // shape.look: { pattern, moduleMm, motif, light, panel } (photo-fit-math.js), or null.
    setLook(look) {
      lookNow = look || null;
    },
    setMask(maskCanvas) {
      hasMask = !!maskCanvas;
      if (hasMask) { gl.activeTexture(gl.TEXTURE3); upload(gl, tex.mask, maskCanvas, false); }
    },
    setShowStone(on) { showStone = !!on; },
    render() {
      const [w, h] = size;
      const verts = [0, 0, w, 0, 0, h, w, 0, w, h, 0, h];
      const ranges = [], halos = [];
      const look = lookNow || {};
      // a backlit panno: its glow on the photo, past each edge by GLOW_MM
      if (showStone && look.panel === 'backlit') pieces.forEach(pc => {
        if (pc.band || !pc.toPhoto) return;
        const [x0, y0, x1, y1] = pc.box, G = GLOW_MM;
        const quad = [[x0 - G, y0 - G], [x1 + G, y0 - G], [x1 + G, y1 + G], [x0 - G, y1 + G]].map(c => PF.apply(pc.toPhoto, c));
        if (!quad.every(c => Number.isFinite(c[0]) && Number.isFinite(c[1])) || !PF.isConvexQuad(quad)) return;
        halos.push([verts.length / 2, 6, pc]);
        [0, 1, 2, 0, 2, 3].forEach(i => verts.push(quad[i][0], quad[i][1]));
      });
      if (showStone) pieces.forEach(pc => { ranges.push([verts.length / 2, pc.tris.length / 2, pc]); verts.push(...pc.tris); });
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(u('uPattern'), pattern[0], pattern[1]);
      gl.uniform1f(u('uHasMask'), hasMask ? 1 : 0);
      [tex.photo, tex.shade, tex.stone, tex.mask].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
      gl.uniform1f(u('uMode'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.uniform1f(u('uLayout'), LAYOUTS[look.pattern] || 0);
      gl.uniform1f(u('uModule'), look.moduleMm || 0);
      gl.uniform1f(u('uMotif'), MOTIFS[look.motif] || 0);
      gl.uniform1f(u('uPanel'), PANELS[look.panel] || 0);
      gl.uniform1f(u('uGlow'), look.light || look.panel === 'backlit' ? 1 : 0);
      gl.uniform1f(u('uMode'), 2);
      halos.forEach(([first, count, pc]) => {
        gl.uniformMatrix3fv(u('uInv'), false, pc.inv);
        gl.uniform4f(u('uExtent'), pc.box[0], pc.box[1], pc.box[2], pc.box[3]);
        gl.drawArrays(gl.TRIANGLES, first, count);
      });
      gl.uniform1f(u('uMode'), 1);
      ranges.forEach(([first, count, pc]) => {
        gl.uniform4f(u('uExtent'), pc.box[0], pc.box[1], pc.box[2], pc.box[3]);
        gl.uniformMatrix3fv(u('uInv'), false, pc.inv);
        gl.uniform1f(u('uBand'), pc.band ? 1 : 0);
        gl.uniform1f(u('uSwap'), pc.swap ? 1 : 0);
        const sm = pc.seam;
        gl.uniform4f(u('uSeam'), sm ? sm[0] : 0, sm ? sm[1] : 0, sm ? sm[2] : 0, sm ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, first, count);
      });
    },
    // A JPEG made from the canvas: no Exif, no location, nothing but the picture.
    toJpegBlob({ withStone }) {
      const was = showStone;
      showStone = !!withStone;
      api.render();
      return new Promise(resolve => canvas.toBlob(blob => {
        showStone = was;
        api.render();
        resolve(blob);
      }, 'image/jpeg', JPEG_QUALITY));
    },
    dispose() {
      Object.values(tex).forEach(t => gl.deleteTexture(t));
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
      if (shadeCanvas) shadeCanvas.width = shadeCanvas.height = 0;
      shadeCanvas = null;
      shadeData = null;
      pieces = [];
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      canvas.width = canvas.height = 0;
    },
  };
  return api;
}
