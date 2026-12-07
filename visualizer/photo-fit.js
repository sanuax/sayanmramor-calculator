// visualizer/photo-fit.js
//
// «Примерить на фото» (2026-12-07, the owner): the window. The client picks a
// photo of their room (or takes one), moves four points onto the corners of the
// countertop or sill, and the stone chosen in the configurator lies there
// (photo-fit-render.js). A kettle or a tap the stone now covers is brought back
// with a brush; «До / После» shows the photo as it was; the picture can be kept
// («Сохранить картинку») or sent to the masters with a request («Отправить мастерам»,
// only while the box «Приложить фото к заявке» stays ticked).
//
// The photo lives only in this open window: in an ImageBitmap, the renderer's
// textures and canvases, the mask. Nothing goes to a store, an address, the
// passport; closing the window (or the tab), or a request that went, lets it all go. Loaded with
// import() only on the tap of «Примерить на фото» (like ar-view.js).
import './photo-fit-math.js';
import { createPhotoFitRenderer } from './photo-fit-render.js';

const PF = window.PhotoFitMath;

const TEXT = {
  title: 'Примерить на фото',
  pick: 'Выбрать фото',
  pickAgain: 'Другое фото',
  privacy: 'Фото обрабатывается на вашем устройстве и никуда не загружается. Лучше снимать без людей в кадре.',
  pickLead: 'Сфотографируйте кухню, ванную или окно так, чтобы поверхность была видна целиком, или выберите готовое фото.',
  corners: 'Поставьте точки на углы: две у стены, две у края. Квадратик под краем - толщина кромки.',
  crossed: 'Углы перепутаны: передвиньте точки',
  typical: 'Рисунок по типичным размерам: размеры изделия ещё не введены',
  close: 'Закрыть',
  closeAsk: 'Закрыть? Фото не сохранится',
  modeCorners: 'Углы',
  modeRestore: 'Вернуть предметы',
  modeErase: 'Стереть',
  brush: 'Кисть',
  undo: 'Отменить',
  compare: 'До / После',
  addPart: '+ ещё часть',
  save: 'Сохранить картинку',
  send: 'Отправить мастерам',
  loading: 'Готовлю камень...',
  failed: 'Не получилось открыть фото. Попробуйте другое.',
  sendLead: 'Оставьте телефон или почту: мастер посчитает изделие и свяжется с вами.',
  phone: 'Телефон',
  email: 'Почта',
  name: 'Имя (по желанию)',
  attach: 'Приложить фото к заявке',
  attachNote: 'Его увидят только наши мастера, чтобы точнее посчитать изделие. Фото не публикуется и не передаётся третьим лицам.',
  sendGo: 'Отправить',
  sending: 'Отправляем...',
  back: 'Назад',
  done: 'Заявка отправлена. Фото удалено с этой страницы.',
  doneLead: 'Мастер свяжется с вами, уточнит детали и подготовит расчёт.',
  sendFailed: 'Не получилось отправить заявку. Попробуйте ещё раз или позвоните нам: +7 (495) 215-51-45.',
};
const FILE_NAME = 'sayanmramor-primerka.jpg';

const STYLE = `
.pfit { position: fixed; inset: 0; z-index: 2000; display: flex; flex-direction: column; background: var(--dark-bg, #1e2320); color: var(--dark-text, #e9e7e1); font: 15px/1.4 var(--font, sans-serif); }
.pfit-head { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--dark-border, #343b36); }
.pfit-title { flex: 1; margin: 0; font-size: 16px; font-weight: 600; }
.pfit-note { margin: 0; font-size: 13px; color: var(--dark-text-muted, #a3a89f); }
.pfit button, .pfit .pfit-file { font: inherit; color: inherit; cursor: pointer; }
.pfit label { display: inline-flex; align-items: center; margin: 0; font: inherit; text-transform: none; letter-spacing: normal; color: inherit; }
.pfit-x { width: 40px; height: 40px; border: 1px solid var(--dark-border, #343b36); border-radius: 6px; background: transparent; font-size: 22px; line-height: 1; }
.pfit-stage { position: relative; flex: 1; min-height: 0; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; }
.pfit-pick { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 24px; text-align: center; }
.pfit-pick p { max-width: 460px; margin: 0; }
.pfit-view { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.pfit-view canvas, .pfit-view svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.pfit-view svg { overflow: visible; }
.pfit-line { fill: rgba(127, 166, 152, 0.08); stroke: #fff; stroke-width: 1.5; vector-effect: non-scaling-stroke; pointer-events: none; }
.pfit-line.bad { stroke: #e8a07a; }
.pfit-band { fill: none; stroke: #fff; stroke-dasharray: 4 3; stroke-width: 1; vector-effect: non-scaling-stroke; pointer-events: none; }
.pfit-dot { fill: rgba(30, 35, 32, 0.35); stroke: #fff; stroke-width: 2; vector-effect: non-scaling-stroke; }
.pfit-hit { fill: transparent; cursor: grab; }
.pfit-loupe { position: fixed; width: 120px; height: 120px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 6px 20px rgba(0,0,0,.5); pointer-events: none; z-index: 2001; }
.pfit-hint { min-height: 20px; margin: 0; padding: 6px 14px 0; font-size: 13px; color: var(--dark-text-muted, #a3a89f); }
.pfit-hint.bad { color: #e8a07a; }
.pfit-bar { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px 14px calc(10px + env(safe-area-inset-bottom)); border-top: 1px solid var(--dark-border, #343b36); }
.pfit-bar[hidden], .pfit-pick[hidden], .pfit-hint[hidden] { display: none; }
.pfit-btn { min-height: 40px; padding: 0 14px; border: 1px solid var(--dark-border, #343b36); border-radius: 6px; background: var(--dark-bg-2, #262c28); }
.pfit-btn[aria-pressed="true"] { border-color: var(--dark-accent, #7fa698); box-shadow: inset 0 0 0 1px var(--dark-accent, #7fa698); }
.pfit-btn:disabled { opacity: .5; cursor: default; }
.pfit-main { border-color: var(--dark-accent, #7fa698); background: transparent; }
.pfit-size { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--dark-text-muted, #a3a89f); }
.pfit-size[hidden] { display: none; }
.pfit-file { display: inline-flex; align-items: center; min-height: 44px; padding: 0 20px; border: 1px solid var(--dark-accent, #7fa698); border-radius: 6px; }
.pfit-file input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.pfit-spacer { flex: 1; }
.pfit-send { position: absolute; top: 0; right: 0; bottom: 0; width: min(400px, 100%); box-sizing: border-box; overflow: auto; display: flex; flex-direction: column; gap: 12px; margin: 0; padding: 18px; background: var(--dark-bg, #1e2320); border-left: 1px solid var(--dark-border, #343b36); }
.pfit-send[hidden], .pfit-done[hidden] { display: none; }
.pfit-send-title { margin: 0; font-size: 16px; font-weight: 600; }
.pfit .pfit-field { display: flex; flex-direction: column; align-items: stretch; gap: 4px; font-size: 13px; color: var(--dark-text-muted, #a3a89f); }
.pfit .pfit-input { box-sizing: border-box; width: 100%; min-height: 44px; margin: 0; padding: 0 12px; border: 1px solid var(--dark-border, #343b36); border-radius: 6px; background: var(--dark-bg-2, #262c28); color: var(--dark-text, #e9e7e1); font: 16px/1.2 var(--font, sans-serif); }
.pfit .pfit-input:focus { background: var(--dark-bg-2, #262c28); color: var(--dark-text, #e9e7e1); border-color: var(--dark-accent, #7fa698); outline: none; box-shadow: none; }
.pfit .pfit-input[aria-invalid="true"] { border-color: #e8a07a; }
.pfit .pfit-check { display: flex; align-items: flex-start; gap: 10px; font-size: 14px; cursor: pointer; }
.pfit-check input { flex: none; width: 20px; height: 20px; margin: 1px 0 0; accent-color: var(--dark-accent, #7fa698); }
.pfit-check input[aria-invalid="true"] { outline: 2px solid #e8a07a; outline-offset: 1px; }
.pfit-check a { color: var(--dark-accent, #7fa698); }
.pfit-indent { margin-left: 30px; }
.pfit-trap { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }
.pfit-status { min-height: 20px; margin: 0; font-size: 13px; }
.pfit-status.bad { color: #e8a07a; }
.pfit-row { display: flex; justify-content: flex-end; gap: 8px; }
.pfit-done { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 24px; text-align: center; }
.pfit-done-title { margin: 0; font-size: 18px; }
`;

function el(tag, props, children) {
  const n = document.createElement(tag);
  Object.entries(props || {}).forEach(([k, v]) => {
    if (k === 'text') n.textContent = v;
    else if (k in n && typeof v !== 'string') n[k] = v;
    else n.setAttribute(k, v);
  });
  (children || []).forEach(c => n.append(c));
  return n;
}
const SVG = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => {
  const n = document.createElementNS(SVG, tag);
  Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
  return n;
};
const loadImage = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

// opts.input: ThreeScene.photoFitInput() -- { productKey, model, material };
// opts.send: optional, the request from the window (the page's photoFitSend):
//   { ready() -> Promise<{ contactProblem(phone, email), failed }>, submit(request) -> Promise<boolean> }.
// Resolves when the window closes.
export function openPhotoFit(opts) {
  const input = opts.input;
  const fit = PF.inputFrom(input.model, input.productKey);
  const material = input.material;
  const opener = document.activeElement;

  const style = el('style', { text: STYLE });
  const fileInput = el('input', { type: 'file', accept: 'image/*' });
  const pickLabel = el('label', { class: 'pfit-file' }, [TEXT.pick, fileInput]);
  const pickError = el('p', { class: 'pfit-note', role: 'status' });
  const pick = el('div', { class: 'pfit-pick' }, [
    el('p', { text: TEXT.pickLead }), pickLabel, el('p', { class: 'pfit-note', text: TEXT.privacy }), pickError,
  ]);
  const canvas = el('canvas');
  const svg = svgEl('svg');
  const view = el('div', { class: 'pfit-view', hidden: true }, [canvas, svg]);
  const stage = el('div', { class: 'pfit-stage' }, [pick, view]);
  const hint = el('p', { class: 'pfit-hint', 'aria-live': 'polite', hidden: true });
  const xBtn = el('button', { type: 'button', class: 'pfit-x', 'aria-label': TEXT.close, text: '×' });
  const head = el('div', { class: 'pfit-head' }, [el('h2', { class: 'pfit-title', text: TEXT.title }), xBtn]);

  const modeBtns = {};
  const modeBtn = (mode, label) => (modeBtns[mode] = el('button', { type: 'button', class: 'pfit-btn', 'aria-pressed': 'false', text: label }));
  const sizeInput = el('input', { type: 'range', min: '10', max: '90', value: '30', 'aria-label': TEXT.brush });
  const size = el('label', { class: 'pfit-size', hidden: true }, [TEXT.brush, sizeInput]);
  const undoBtn = el('button', { type: 'button', class: 'pfit-btn', text: TEXT.undo, hidden: true });
  const compareBtn = el('button', { type: 'button', class: 'pfit-btn', text: TEXT.compare });
  const addBtn = el('button', { type: 'button', class: 'pfit-btn', text: TEXT.addPart });
  const againInput = el('input', { type: 'file', accept: 'image/*' });
  const againLabel = el('label', { class: 'pfit-file pfit-btn' }, [TEXT.pickAgain, againInput]);
  const saveBtn = el('button', { type: 'button', class: 'pfit-btn pfit-main', text: TEXT.save });
  const sendBtn = opts.send ? el('button', { type: 'button', class: 'pfit-btn pfit-main', text: TEXT.send }) : null;
  const bar = el('div', { class: 'pfit-bar', hidden: true }, [
    modeBtn('corners', TEXT.modeCorners), modeBtn('restore', TEXT.modeRestore), modeBtn('erase', TEXT.modeErase),
    size, undoBtn, compareBtn, addBtn, againLabel, el('span', { class: 'pfit-spacer' }), saveBtn,
  ].concat(sendBtn ? [sendBtn] : []));
  const root = el('div', { class: 'pfit', role: 'dialog', 'aria-modal': 'true', 'aria-label': TEXT.title }, [head, stage, hint, bar]);
  const loupe = el('canvas', { class: 'pfit-loupe', width: '120', height: '120', hidden: true });

  document.head.append(style);
  document.body.append(root, loupe);
  const bodyOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  xBtn.focus();

  let renderer = null;
  let bitmap = null;
  let photo = null;           // { w, h } of the working photo
  let stoneImage = null;
  let parts = [];             // { quad, bandK, lengthMm, depthMm, thicknessMm }
  let mask = null;            // canvas: alpha 1 = the photo shows through
  let strokes = [];           // { erase, width, points } -- redrawn on undo
  let mode = 'corners';
  let showStone = true;
  let frame = 0;
  let fitScale = 1, zoom = 1, tx = 0, ty = 0;
  let closed = false;
  let resolveClosed;
  const closedPromise = new Promise(r => { resolveClosed = r; });

  // ---- drawing ---------------------------------------------------------------
  const bandOf = p => PF.edgeBand(p.quad, { depthMm: p.depthMm, thicknessMm: p.thicknessMm * p.bandK });
  function draw() {
    frame = 0;
    if (!renderer || closed) return;
    renderer.setParts(parts.map(p => ({ quad: p.quad, band: bandOf(p), lengthMm: p.lengthMm, depthMm: p.depthMm, thicknessMm: p.thicknessMm })));
    renderer.setShowStone(showStone);
    renderer.render();
    drawHandles();
  }
  const redraw = () => { if (!frame) frame = requestAnimationFrame(draw); };

  const scale = () => fitScale * zoom;
  function drawHandles() {
    svg.replaceChildren();
    if (mode !== 'corners' || !showStone) return;
    const r = 9 / scale(), hit = 24 / scale();
    let bad = false;
    parts.forEach((p, pi) => {
      const ok = PF.isConvexQuad(p.quad, photo);
      bad = bad || !ok;
      const pts = q => q.map(c => c.join(',')).join(' ');
      svg.append(svgEl('polygon', { class: 'pfit-line' + (ok ? '' : ' bad'), points: pts(p.quad) }));
      const band = bandOf(p);
      svg.append(svgEl('polygon', { class: 'pfit-band', points: pts(band) }));
      p.quad.forEach((c, ci) => {
        svg.append(svgEl('circle', { class: 'pfit-dot', cx: c[0], cy: c[1], r }));
        svg.append(svgEl('circle', { class: 'pfit-hit', cx: c[0], cy: c[1], r: hit, 'data-part': pi, 'data-corner': ci }));
      });
      const mx = (band[2][0] + band[3][0]) / 2, my = (band[2][1] + band[3][1]) / 2, s = 7 / scale();
      svg.append(svgEl('rect', { class: 'pfit-dot', x: mx - s, y: my - s, width: 2 * s, height: 2 * s }));
      svg.append(svgEl('circle', { class: 'pfit-hit', cx: mx, cy: my, r: hit, 'data-part': pi, 'data-band': '1' }));
    });
    showHint(bad ? TEXT.crossed : (fit.typical ? TEXT.corners + ' ' + TEXT.typical : TEXT.corners), bad);
  }
  function showHint(text, bad) {
    hint.hidden = !text;
    hint.textContent = text || '';
    hint.classList.toggle('bad', !!bad);
  }

  // ---- the view: fit, zoom, pan -------------------------------------------------
  function layout() {
    if (!photo) return;
    const box = stage.getBoundingClientRect();
    fitScale = Math.min(box.width / photo.w, box.height / photo.h);
    view.style.width = photo.w * fitScale + 'px';
    view.style.height = photo.h * fitScale + 'px';
    clampPan();
    applyView();
  }
  function clampPan() {
    const box = stage.getBoundingClientRect();
    const w = photo.w * scale(), h = photo.h * scale();
    tx = w <= box.width ? (box.width - w) / 2 : Math.min(0, Math.max(box.width - w, tx));
    ty = h <= box.height ? (box.height - h) / 2 : Math.min(0, Math.max(box.height - h, ty));
  }
  function applyView() {
    view.style.transform = `translate(${tx}px, ${ty}px) scale(${zoom})`;
    drawHandles();
  }
  function zoomAt(clientX, clientY, k) {
    const box = stage.getBoundingClientRect();
    const nz = Math.min(6, Math.max(1, zoom * k));
    const sx = clientX - box.left, sy = clientY - box.top;
    tx = sx - (sx - tx) * nz / zoom;
    ty = sy - (sy - ty) * nz / zoom;
    zoom = nz;
    clampPan();
    applyView();
  }
  // client px -> photo px
  function toPhoto(clientX, clientY) {
    const r = view.getBoundingClientRect();
    return [(clientX - r.left) / r.width * photo.w, (clientY - r.top) / r.height * photo.h];
  }

  function showLoupe(clientX, clientY, at) {
    const ctx = loupe.getContext('2d');
    const src = 48 * photo.w / (photo.w * scale()) ;   // 48 screen px of the photo, as large as 120
    ctx.clearRect(0, 0, 120, 120);
    ctx.drawImage(canvas, at[0] - src / 2, at[1] - src / 2, src, src, 0, 0, 120, 120);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(60, 48); ctx.lineTo(60, 72); ctx.moveTo(48, 60); ctx.lineTo(72, 60); ctx.stroke();
    loupe.hidden = false;
    loupe.style.left = clientX - 60 + 'px';
    loupe.style.top = Math.max(4, clientY - 170) + 'px';
  }

  // ---- the brush ----------------------------------------------------------------
  function paint(stroke, from) {
    const ctx = mask.getContext('2d');
    ctx.save();
    ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
    ctx.strokeStyle = ctx.fillStyle = '#000';
    ctx.lineWidth = stroke.width;
    ctx.lineCap = ctx.lineJoin = 'round';
    const pts = stroke.points;
    ctx.beginPath();
    const start = Math.max(0, from - 1);
    ctx.moveTo(pts[start][0], pts[start][1]);
    for (let i = start; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (pts.length === 1) { ctx.arc(pts[0][0], pts[0][1], stroke.width / 2, 0, Math.PI * 2); ctx.fill(); } else ctx.stroke();
    ctx.restore();
  }
  function repaintMask() {
    mask.getContext('2d').clearRect(0, 0, mask.width, mask.height);
    strokes.forEach(s => paint(s, 0));
    renderer.setMask(strokes.length ? mask : null);
    undoBtn.disabled = !strokes.length;
    redraw();
  }

  // ---- pointers -----------------------------------------------------------------
  const pointers = new Map();
  let drag = null;            // { part, corner } | { part, band } | { stroke } | { pan } | { pinch }
  // the send block lies over the photo: its fields, boxes and scroll are its own
  const onPanel = e => !!(e.target.closest && e.target.closest('.pfit-send, .pfit-done'));
  stage.addEventListener('pointerdown', e => {
    if (!photo || view.hidden || onPanel(e)) return;
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      drag = { pinch: true, dist: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      if (strokes.length && strokes[strokes.length - 1].live) { strokes.pop(); repaintMask(); }
      return;
    }
    const target = e.target;
    if (mode === 'corners' && target.dataset && target.dataset.part !== undefined) {
      drag = target.dataset.band ? { part: +target.dataset.part, band: true } : { part: +target.dataset.part, corner: +target.dataset.corner };
      return;
    }
    if (mode === 'restore' || mode === 'erase') {
      const stroke = { erase: mode === 'erase', width: +sizeInput.value / scale(), points: [toPhoto(e.clientX, e.clientY)], live: true };
      strokes.push(stroke);
      paint(stroke, 0);
      renderer.setMask(mask);
      redraw();
      drag = { stroke };
      return;
    }
    drag = { pan: [e.clientX, e.clientY] };
  });
  stage.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (!drag) return;
    if (drag.pinch && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      tx += mid[0] - drag.mid[0]; ty += mid[1] - drag.mid[1];
      zoomAt(mid[0], mid[1], dist / drag.dist);
      drag.dist = dist; drag.mid = mid;
      return;
    }
    const at = toPhoto(e.clientX, e.clientY);
    at[0] = Math.min(photo.w, Math.max(0, at[0]));
    at[1] = Math.min(photo.h, Math.max(0, at[1]));
    if (drag.corner !== undefined) {
      parts[drag.part].quad[drag.corner] = at;
      redraw();
      showLoupe(e.clientX, e.clientY, at);
    } else if (drag.band) {
      // the band's height: how far below the near side the finger is, against its 1x height
      const p = parts[drag.part];
      const base = PF.edgeBand(p.quad, { depthMm: p.depthMm, thicknessMm: p.thicknessMm });
      const top = [(base[0][0] + base[1][0]) / 2, (base[0][1] + base[1][1]) / 2];
      const one = [(base[2][0] + base[3][0]) / 2 - top[0], (base[2][1] + base[3][1]) / 2 - top[1]];
      const len2 = one[0] * one[0] + one[1] * one[1];
      if (len2 > 1e-6) p.bandK = Math.min(12, Math.max(0, ((at[0] - top[0]) * one[0] + (at[1] - top[1]) * one[1]) / len2));
      redraw();
    } else if (drag.stroke) {
      drag.stroke.points.push(at);
      paint(drag.stroke, drag.stroke.points.length - 1);
      renderer.setMask(mask);
      redraw();
    } else if (drag.pan && zoom > 1) {
      tx += e.clientX - drag.pan[0]; ty += e.clientY - drag.pan[1];
      drag.pan = [e.clientX, e.clientY];
      clampPan(); applyView();
    }
  });
  const up = e => {
    pointers.delete(e.pointerId);
    if (drag && drag.stroke) { delete drag.stroke.live; undoBtn.disabled = false; }
    if (!pointers.size) drag = null;
    loupe.hidden = true;
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', e => { if (!photo || view.hidden || onPanel(e)) return; e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

  // ---- controls -----------------------------------------------------------------
  function setMode(m) {
    mode = m;
    Object.entries(modeBtns).forEach(([k, b]) => b.setAttribute('aria-pressed', String(k === m)));
    size.hidden = undoBtn.hidden = m === 'corners';
    undoBtn.disabled = !strokes.length;
    if (m !== 'corners') showHint('', false);
    drawHandles();
  }
  Object.entries(modeBtns).forEach(([m, b]) => b.addEventListener('click', () => setMode(m)));
  undoBtn.addEventListener('click', () => { strokes.pop(); repaintMask(); });
  const compare = on => { showStone = !on; compareBtn.setAttribute('aria-pressed', String(on)); redraw(); };
  compareBtn.addEventListener('pointerdown', () => compare(true));
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => compareBtn.addEventListener(t, () => compare(false)));
  compareBtn.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') compare(true); });
  compareBtn.addEventListener('keyup', () => compare(false));

  function newPart(i) {
    const src = fit.parts[i] || fit.parts[0];
    const q = PF.initialQuad(photo.w, photo.h);
    // a further part starts a little apart, so its points do not hide the first ones
    const shift = i * 0.08 * photo.h;
    return { quad: q.map(([x, y]) => [x, Math.max(0, y - shift)]), bandK: 1, lengthMm: src.lengthMm, depthMm: src.depthMm, thicknessMm: fit.thicknessMm };
  }
  addBtn.addEventListener('click', () => {
    if (parts.length >= PF.MAX_PARTS) return;
    parts.push(newPart(parts.length));
    addBtn.disabled = parts.length >= PF.MAX_PARTS;
    setMode('corners');
    redraw();
  });

  saveBtn.addEventListener('click', () => {
    saveBtn.disabled = true;
    renderer.toJpegBlob({ withStone: true }).then(blob => {
      const file = new File([blob], FILE_NAME, { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        return navigator.share({ files: [file] }).catch(() => {});
      }
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: FILE_NAME });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return null;
    }).finally(() => { saveBtn.disabled = false; });
  });
  // ---- «Отправить мастерам»: the request straight from here -----------------------------
  // The site's request code (via opts.send) comes down on the first open of the block. The pictures are
  // made from the canvas only on «Отправить» and only while the box is ticked; they go with the request
  // and nowhere else. One tap, one request; a failure keeps the photo and says so.
  let hideSend = null;
  if (sendBtn) {
    const field = (label, input) => el('label', { class: 'pfit-field' }, [el('span', { text: label }), input]);
    const phoneInput = el('input', { type: 'tel', class: 'pfit-input', name: 'phone', autocomplete: 'tel', inputmode: 'tel', placeholder: '+7 (___) ___-__-__' });
    const emailInput = el('input', { type: 'email', class: 'pfit-input', name: 'email', autocomplete: 'email', placeholder: 'name@mail.ru' });
    const nameInput = el('input', { type: 'text', class: 'pfit-input', name: 'name', autocomplete: 'name' });
    const trap = el('input', { type: 'text', name: 'website', class: 'pfit-trap', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' });
    const attach = el('input', { type: 'checkbox', checked: true });
    const consent = el('input', { type: 'checkbox', checked: false, required: true });
    // the consent and the policy open beside: the photo here stays
    const consentText = el('span', {}, [
      'Даю своё согласие на ',
      el('a', { href: '/sayanmramor-site/soglasie.html', target: '_blank', rel: 'noopener', text: 'обработку моих персональных данных' }),
      ' (',
      el('a', { href: '/sayanmramor-site/privacy.html', target: '_blank', rel: 'noopener', text: 'политика конфиденциальности' }),
      ')',
    ]);
    const status = el('p', { class: 'pfit-status', role: 'status' });
    const goBtn = el('button', { type: 'submit', class: 'pfit-btn pfit-main', text: TEXT.sendGo });
    const backBtn = el('button', { type: 'button', class: 'pfit-btn', text: TEXT.back });
    const form = el('form', { class: 'pfit-send', novalidate: '', hidden: true }, [
      el('h3', { class: 'pfit-send-title', text: TEXT.send }),
      el('p', { class: 'pfit-note', text: TEXT.sendLead }),
      field(TEXT.phone, phoneInput), field(TEXT.email, emailInput), field(TEXT.name, nameInput), trap,
      el('label', { class: 'pfit-check' }, [attach, el('span', { text: TEXT.attach })]),
      el('p', { class: 'pfit-note pfit-indent', text: TEXT.attachNote }),
      el('label', { class: 'pfit-check' }, [consent, consentText]),
      status,
      el('div', { class: 'pfit-row' }, [backBtn, goBtn]),
    ]);
    const done = el('div', { class: 'pfit-done', hidden: true }, [
      el('p', { class: 'pfit-done-title', text: TEXT.done }), el('p', { class: 'pfit-note', text: TEXT.doneLead }),
    ]);
    stage.append(form, done);

    let helper = null;
    const ready = () => helper || (helper = opts.send.ready().catch(err => { helper = null; throw err; }));
    const say = (text, bad) => { status.textContent = text || ''; status.classList.toggle('bad', !!bad); };
    sendBtn.addEventListener('click', () => {
      form.hidden = false;
      bar.hidden = true;
      hint.hidden = true;
      ready().catch(() => {});
      phoneInput.focus();
    });
    hideSend = () => {
      if (form.hidden) return false;
      form.hidden = true;
      bar.hidden = false;
      say('');
      drawHandles();             // the corners' hint comes back
      sendBtn.focus();
      return true;
    };
    backBtn.addEventListener('click', hideSend);
    const pictures = () => renderer.toJpegBlob({ withStone: true })
      .then(photoBlob => renderer.toJpegBlob({ withStone: false }).then(room => ({ photo: photoBlob, room })));
    const send = PF.oneAtATime(() => {
      say('');
      [phoneInput, emailInput, consent].forEach(i => i.removeAttribute('aria-invalid'));
      return ready().then(h => {
        const values = { name: nameInput.value.trim(), phone: phoneInput.value.trim(), email: emailInput.value.trim(), consent: consent.checked };
        const problem = PF.sendProblem(values, h.contactProblem);
        if (problem) {
          say(problem.message, true);
          const bad = { phone: phoneInput, email: emailInput, consent }[problem.field];
          if (bad) { bad.setAttribute('aria-invalid', 'true'); bad.focus(); }
          return null;
        }
        goBtn.disabled = true;
        goBtn.textContent = TEXT.sending;
        const withPhoto = attach.checked;
        return (withPhoto ? pictures() : Promise.resolve({}))
          .then(pics => opts.send.submit({
            name: values.name, phone: values.phone, email: values.email, website: trap.value,
            withPhoto, photo: pics.photo, room: pics.room,
          }))
          .then(ok => {
            if (closed) return;
            if (!ok) { say(h.failed || TEXT.sendFailed, true); return; }
            // it went: the photo leaves this page, the window says so
            letGo();
            [form, view, pick, bar, hint].forEach(n => { n.hidden = true; });
            hideSend = null;
            done.hidden = false;
            xBtn.focus();
          }, () => say(h.failed || TEXT.sendFailed, true))
          .finally(() => { goBtn.disabled = false; goBtn.textContent = TEXT.sendGo; });
      }, () => say(TEXT.sendFailed, true));
    });
    form.addEventListener('submit', e => { e.preventDefault(); send(); });
  }

  // ---- the photo --------------------------------------------------------------
  function takePhoto(file) {
    if (!file) return;
    pickError.textContent = '';
    showHint(TEXT.loading, false);
    const stone = stoneImage ? Promise.resolve(stoneImage) : loadImage(material.imageUrl).then(img => (stoneImage = img));
    Promise.all([createImageBitmap(file, { imageOrientation: 'from-image' }), stone]).then(([bmp]) => {
      if (closed) { bmp.close(); return; }
      if (bitmap) bitmap.close();
      bitmap = bmp;
      if (!renderer) renderer = createPhotoFitRenderer(canvas);
      photo = renderer.setPhoto(bitmap);
      bitmap.close();          // the renderer keeps its own copy in a texture
      bitmap = null;
      renderer.setStone(material, stoneImage);
      if (!mask) mask = el('canvas');
      mask.width = photo.w; mask.height = photo.h;
      strokes = [];
      renderer.setMask(null);
      svg.setAttribute('viewBox', `0 0 ${photo.w} ${photo.h}`);
      parts = [newPart(0)];
      addBtn.disabled = false;
      zoom = 1; tx = ty = 0;
      pick.hidden = true;
      view.hidden = false;
      bar.hidden = false;
      layout();
      setMode('corners');
      draw();
    }).catch(() => {
      showHint('', false);
      pickError.textContent = TEXT.failed;
    });
  }
  fileInput.addEventListener('change', () => { takePhoto(fileInput.files[0]); fileInput.value = ''; });
  againInput.addEventListener('change', () => { takePhoto(againInput.files[0]); againInput.value = ''; });

  // ---- closing: everything of the photo goes ----------------------------------------
  function letGo() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (bitmap) bitmap.close();
    bitmap = null;
    if (renderer) renderer.dispose();
    renderer = null;
    if (mask) mask.width = mask.height = 0;
    mask = null;
    strokes = [];
    parts = [];
    photo = null;
    stoneImage = null;
  }
  function close(force) {
    if (closed) return;
    if (!force && photo && !window.confirm(TEXT.closeAsk)) return;
    closed = true;
    letGo();
    window.removeEventListener('resize', layout);
    document.removeEventListener('keydown', onKey);
    root.remove();
    loupe.remove();
    style.remove();
    document.body.style.overflow = bodyOverflow;
    if (opener && opener.focus) opener.focus();
    resolveClosed();
  }
  const onKey = e => { if (e.key === 'Escape' && !(hideSend && hideSend())) close(false); };
  xBtn.addEventListener('click', () => close(false));
  window.addEventListener('resize', layout);
  document.addEventListener('keydown', onKey);

  return closedPromise;
}
