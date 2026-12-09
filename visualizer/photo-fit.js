// visualizer/photo-fit.js
//
// «Примерить на фото» (2026-12-07, the owner): the window. The client picks a
// photo of their room (or takes one), moves the points onto the corners of the
// countertop or sill (as many as its shape has: 4 for a straight one, 6 for Г,
// 8 for П, the corners of a bay; 2026-12-08), and the stone chosen in the
// configurator lies there, part by part (photo-fit-render.js). A kettle or a tap the stone now covers is brought back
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
  corners: 'Поставьте точки на углы: две у стены, две у края. Язычок под краем - толщина кромки.',
  cornersAll: 'Поставьте точки на все углы столешницы, которые видно. Язычок под краем - толщина кромки.',
  cornersAllSill: 'Поставьте точки на все углы подоконника, которые видно. Язычок под краем - толщина кромки.',
  arcMid: 'Ромб - середина дуги.',
  cornersArea: 'Поставьте точки на четыре угла участка.',
  cornersPanno: 'Поставьте точки на четыре угла панно.',
  arcMids: 'Ромбы - середины дуг сверху и снизу.',
  crossed: 'Углы перепутаны: передвиньте точки',
  mismatch: 'Размеры не сходятся с фото: проверьте длину крыла',
  typical: 'Рисунок по типичным размерам: размеры изделия ещё не введены',
  close: 'Закрыть',
  closeAsk: 'Закрыть? Фото не сохранится',
  modeCorners: 'Углы',
  modeRestore: 'Вернуть предметы',
  modeErase: 'Стереть',
  brush: 'Кисть',
  undo: 'Отменить',
  compare: 'До / После',
  extrasToggle: 'Части из заказа',
  extrasShort: 'Части',
  modes: 'Что делаем с фото',
  restoreShort: 'Вернуть',
  compareShort: 'До/После',
  saveShort: 'Сохранить',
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
.pfit { --pf-ink: var(--dark-text, #e9e7e1); --pf-muted: var(--dark-text-muted, #a3a89f); --pf-acc: #a9d1c2; --pf-verde: var(--accent, #2a5446); --pf-warm: #f0a77f; --pf-ease: cubic-bezier(0.23, 1, 0.32, 1); --pf-drawer: cubic-bezier(0.32, 0.72, 0, 1);
  position: fixed; inset: 0; z-index: 2000; overflow: hidden; color: var(--pf-ink); font: 500 14px/1.4 var(--font, sans-serif); -webkit-font-smoothing: antialiased;
  background: radial-gradient(120% 90% at 50% 42%, #1a1f1c 0%, #0c0f0d 72%); animation: pfit-in 220ms var(--pf-ease); }
@keyframes pfit-in { from { opacity: 0; } }
@keyframes pfit-spin { to { transform: rotate(360deg); } }
.pfit [hidden] { display: none !important; }
/* resets without weight (:where), so each control's own class wins over them */
:where(.pfit) :where(button, .pfit-file) { font: inherit; color: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
:where(.pfit) button { margin: 0; border: 0; background: none; }
:where(.pfit) label { margin: 0; font: inherit; text-transform: none; letter-spacing: normal; color: inherit; }
.pfit :is(button, .pfit-file, a):focus-visible, .pfit .pfit-file:focus-within { outline: 2px solid var(--pf-acc); outline-offset: 2px; }
.pfit-ico { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.pfit-glass { background: rgba(28, 33, 30, 0.62); -webkit-backdrop-filter: blur(22px) saturate(1.5); backdrop-filter: blur(22px) saturate(1.5); border: 1px solid rgba(255, 255, 255, 0.09); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 10px 34px rgba(0, 0, 0, 0.42); }
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) { .pfit-glass { background: rgba(28, 33, 30, 0.94); } }
.pfit-short { display: none; }

/* the top: the stone, «Другое фото», the close */
.pfit-top { position: absolute; z-index: 3; left: 16px; right: 16px; top: max(14px, env(safe-area-inset-top)); display: flex; align-items: center; gap: 10px; pointer-events: none; }
.pfit-top > * { pointer-events: auto; }
.pfit-chip { display: flex; align-items: center; gap: 11px; min-width: 0; height: 46px; padding: 0 18px 0 7px; border-radius: 23px; }
.pfit-swatch { width: 32px; height: 32px; flex: none; border-radius: 50%; background: #5d625e center / 500% auto no-repeat; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25), 0 1px 3px rgba(0, 0, 0, 0.4); }
.pfit-chip-text { min-width: 0; }
.pfit-title { margin: 0; font: 500 13px/1.15 var(--font-display, sans-serif); letter-spacing: -0.01em; white-space: nowrap; }
.pfit-sub { margin: 3px 0 0; font-size: 11.5px; line-height: 1.2; color: var(--pf-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pfit-sub .pfit-prod::before { content: ' · '; }
.pfit-spacer { flex: 1; }
.pfit-again { position: relative; display: inline-flex; align-items: center; gap: 8px; height: 46px; padding: 0 18px 0 15px; border-radius: 23px; font-size: 13.5px; }
.pfit-x { width: 46px; height: 46px; flex: none; display: grid; place-items: center; border-radius: 50%; color: var(--pf-ink); }
.pfit-x .pfit-ico { width: 20px; height: 20px; }

/* the photo */
.pfit-stage { position: absolute; inset: 0; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; }
.pfit-view { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.pfit-view canvas, .pfit-view svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.pfit-view canvas { box-shadow: 0 24px 70px rgba(0, 0, 0, 0.5); }
.pfit-view svg { overflow: visible; }
.pfit-under { fill: none; stroke: rgba(0, 0, 0, 0.42); stroke-width: 3.4; stroke-linejoin: round; vector-effect: non-scaling-stroke; pointer-events: none; }
.pfit-line { fill: none; stroke: rgba(255, 255, 255, 0.94); stroke-width: 1.4; stroke-linejoin: round; vector-effect: non-scaling-stroke; pointer-events: none; }
.pfit-line.bad { stroke: var(--pf-warm); stroke-width: 1.8; }
.pfit-band { fill: none; stroke: rgba(255, 255, 255, 0.82); stroke-dasharray: 5 4; stroke-width: 1; vector-effect: non-scaling-stroke; pointer-events: none; }
.pfit-seam { fill: none; stroke: rgba(255, 255, 255, 0.75); stroke-dasharray: 0.5 4.5; stroke-linecap: round; stroke-width: 1.6; vector-effect: non-scaling-stroke; pointer-events: none; }
.pfit-ring { fill: none; stroke: rgba(0, 0, 0, 0.45); stroke-width: 4.5; vector-effect: non-scaling-stroke; pointer-events: none; }
.pfit-dot { fill: rgba(16, 20, 18, 0.24); stroke: #fff; stroke-width: 2; vector-effect: non-scaling-stroke; pointer-events: none; }
.pfit-dot.is-on { stroke: var(--pf-acc); }
.pfit-halo { fill: rgba(127, 166, 152, 0.3); stroke: none; pointer-events: none; }
.pfit-pip { fill: #fff; stroke: none; pointer-events: none; }
.pfit-pip.is-on { fill: var(--pf-acc); }
.pfit-tab { fill: #fff; stroke: rgba(0, 0, 0, 0.45); stroke-width: 1; vector-effect: non-scaling-stroke; pointer-events: none; }
.pfit-tab-ico { fill: none; stroke: #1e2320; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; pointer-events: none; }
.pfit-hit { fill: transparent; cursor: grab; }
.pfit.is-dragging, .pfit.is-dragging .pfit-hit { cursor: grabbing; }
.pfit-loupe { position: fixed; width: 112px; height: 112px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, 0.95); box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.6), 0 14px 34px rgba(0, 0, 0, 0.55); pointer-events: none; z-index: 2001; }

/* the hint over the photo */
.pfit-hint { position: absolute; z-index: 2; left: 50%; top: 76px; transform: translateX(-50%); display: flex; align-items: center; gap: 10px; max-width: min(640px, calc(100% - 32px)); width: max-content; box-sizing: border-box; margin: 0; padding: 10px 16px 10px 11px; border-radius: 15px; font-size: 13px; line-height: 1.4; pointer-events: none; transition: opacity 200ms ease; }
.pfit.is-dragging .pfit-hint { opacity: 0.28; }
.pfit-i { flex: none; box-sizing: border-box; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 50%; background: rgba(127, 166, 152, 0.22); color: var(--pf-acc); font: 700 11.5px/1 var(--font, sans-serif); font-style: normal; }
.pfit-hint.bad .pfit-i { background: rgba(240, 167, 127, 0.2); color: var(--pf-warm); }
.pfit-hint.bad { border-color: rgba(240, 167, 127, 0.28); }
.pfit-hint.busy .pfit-i { background: none; color: transparent; border: 2px solid rgba(169, 209, 194, 0.25); border-top-color: var(--pf-acc); animation: pfit-spin 700ms linear infinite; }

/* the dock: the trays over it, the bar */
.pfit-dock { position: absolute; z-index: 3; left: 16px; right: 16px; bottom: max(16px, env(safe-area-inset-bottom)); display: flex; flex-direction: column; align-items: center; gap: 8px; pointer-events: none; }
.pfit-dock > * { pointer-events: auto; }
.pfit-bar { display: flex; align-items: center; gap: 6px; max-width: 100%; box-sizing: border-box; padding: 6px; border-radius: 21px; white-space: nowrap; }
.pfit-tools { display: flex; align-items: center; gap: 2px; }
.pfit-seg { position: relative; display: flex; gap: 2px; margin-right: 12px; padding: 3px; border-radius: 16px; background: rgba(0, 0, 0, 0.24); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.04); }
.pfit-seg::after { content: ''; position: absolute; right: -8px; top: 12px; bottom: 12px; width: 1px; background: rgba(255, 255, 255, 0.1); }
.pfit-tool { display: inline-flex; align-items: center; gap: 8px; height: 42px; padding: 0 14px; border-radius: 13px; color: #c9cbc4; font-size: 13.5px; transition: background-color 150ms ease, color 150ms ease, transform 160ms var(--pf-ease); }
.pfit-tool[aria-pressed="true"], .pfit-tool[aria-expanded="true"] { background: rgba(255, 255, 255, 0.11); color: #fff; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 3px rgba(0, 0, 0, 0.3); }
.pfit-tool[aria-pressed="true"] .pfit-ico, .pfit-tool[aria-expanded="true"] .pfit-ico { color: var(--pf-acc); }
.pfit-badge { min-width: 18px; height: 18px; box-sizing: border-box; padding: 0 5px; border-radius: 9px; background: rgba(127, 166, 152, 0.28); color: #d5ebe2; font: 600 11px/18px var(--font, sans-serif); text-align: center; }
.pfit-acts { display: flex; align-items: center; gap: 6px; margin-left: 4px; padding-left: 10px; border-left: 1px solid rgba(255, 255, 255, 0.1); }
.pfit-ghost { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 48px; padding: 0 16px; border-radius: 15px; font-size: 13.5px; color: var(--pf-ink); transition: background-color 150ms ease, transform 160ms var(--pf-ease); }
.pfit-go { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 10px; height: 48px; padding: 0 20px 0 22px; border-radius: 15px; background: linear-gradient(180deg, #33644f, var(--pf-verde)); color: #fff; font-weight: 600; font-size: 14px; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 6px 18px rgba(20, 48, 38, 0.55); transition: filter 150ms ease, transform 160ms var(--pf-ease); }
.pfit :is(.pfit-tool, .pfit-ghost, .pfit-go, .pfit-x, .pfit-again, .pfit-chipbtn):active:not(:disabled) { transform: scale(0.97); }
.pfit :is(button, .pfit-file):disabled { opacity: 0.45; cursor: default; }
@media (hover: hover) and (pointer: fine) {
  .pfit-tool:hover:not([aria-pressed="true"]):not([aria-expanded="true"]), .pfit-ghost:hover { background: rgba(255, 255, 255, 0.06); color: #fff; }
  .pfit-go:hover { filter: brightness(1.08); }
  .pfit-x:hover, .pfit-again:hover { background: rgba(40, 46, 42, 0.72); }
  .pfit-chipbtn:hover { color: #fff; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22); }
}
.pfit-tray, .pfit-extras { display: flex; align-items: center; flex-wrap: wrap; justify-content: center; gap: 6px; padding: 6px; border-radius: 18px; transition: opacity 180ms var(--pf-ease), transform 220ms var(--pf-ease); transform-origin: 50% 100%; }
.pfit-tray { gap: 4px; padding: 6px 6px 6px 16px; }
.pfit-size { display: flex; align-items: center; gap: 12px; margin-right: 6px; font-size: 13px; color: var(--pf-muted); }
.pfit-size input { width: 140px; accent-color: #7fa698; }
.pfit-chipbtn { display: inline-flex; align-items: center; gap: 7px; height: 38px; padding: 0 14px 0 11px; border-radius: 19px; font-size: 13px; color: #c9cbc4; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12); transition: background-color 150ms ease, box-shadow 150ms ease, transform 160ms var(--pf-ease); }
.pfit-chipbtn .pfit-ico { width: 15px; height: 15px; }
.pfit-chipbtn .pfit-yes { display: none; }
.pfit-chipbtn[aria-pressed="true"] { background: rgba(127, 166, 152, 0.2); color: #fff; box-shadow: inset 0 0 0 1px rgba(127, 166, 152, 0.6); }
.pfit-chipbtn[aria-pressed="true"] .pfit-yes { display: block; color: var(--pf-acc); }
.pfit-chipbtn[aria-pressed="true"] .pfit-no { display: none; }

/* before the photo */
.pfit-pick { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 90px 24px 40px; text-align: center; }
.pfit-pick-ico { width: 76px; height: 76px; display: grid; place-items: center; border-radius: 50%; color: var(--pf-acc); background: radial-gradient(circle at 50% 30%, rgba(127, 166, 152, 0.22), rgba(127, 166, 152, 0.06)); box-shadow: inset 0 0 0 1px rgba(169, 209, 194, 0.18); }
.pfit-pick-ico .pfit-ico { width: 32px; height: 32px; stroke-width: 1.4; }
.pfit-pick-lead { max-width: 440px; text-wrap: pretty; margin: 0; font-size: 16px; line-height: 1.5; }
.pfit-file { position: relative; }
.pfit-file input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.pfit-pick .pfit-go { height: 52px; padding: 0 26px; border-radius: 26px; font-size: 15px; }
.pfit-note { margin: 0; font-size: 12.5px; color: var(--pf-muted); }
.pfit-privacy { display: flex; align-items: flex-start; gap: 8px; max-width: 400px; text-align: left; line-height: 1.5; }
.pfit-privacy .pfit-ico { width: 16px; height: 16px; margin-top: 1px; color: var(--pf-acc); }

/* the request */
.pfit-send { position: absolute; z-index: 4; top: 76px; right: 16px; bottom: 16px; width: min(400px, calc(100% - 32px)); box-sizing: border-box; overflow: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 14px; margin: 0; padding: 22px; border-radius: 22px; background: rgba(30, 35, 32, 0.86); transition: opacity 220ms var(--pf-ease), transform 260ms var(--pf-drawer); }
.pfit-send-title { margin: 0; font: 500 16px/1.25 var(--font-display, sans-serif); letter-spacing: -0.01em; }
.pfit .pfit-field { display: flex; flex-direction: column; align-items: stretch; gap: 6px; font-size: 12.5px; color: var(--pf-muted); }
.pfit .pfit-input { box-sizing: border-box; width: 100%; min-height: 48px; margin: 0; padding: 0 14px; border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 13px; background: rgba(255, 255, 255, 0.05); color: var(--pf-ink); font: 16px/1.2 var(--font, sans-serif); transition: border-color 150ms ease, box-shadow 150ms ease; }
.pfit .pfit-input::placeholder { color: rgba(233, 231, 225, 0.32); }
.pfit .pfit-input:focus { background: rgba(255, 255, 255, 0.07); color: var(--pf-ink); border-color: #7fa698; outline: none; box-shadow: 0 0 0 3px rgba(127, 166, 152, 0.22); }
.pfit .pfit-input[aria-invalid="true"] { border-color: var(--pf-warm); box-shadow: 0 0 0 3px rgba(240, 167, 127, 0.16); }
.pfit .pfit-check { display: flex; align-items: flex-start; gap: 11px; font-size: 13.5px; line-height: 1.45; cursor: pointer; }
.pfit-check input { flex: none; width: 20px; height: 20px; margin: 0; accent-color: #7fa698; }
.pfit-check input[aria-invalid="true"] { outline: 2px solid var(--pf-warm); outline-offset: 1px; }
.pfit-check a { color: var(--pf-acc); text-underline-offset: 2px; }
.pfit-indent { margin-left: 31px; }
.pfit-trap { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }
.pfit-status { min-height: 18px; margin: 0; font-size: 13px; }
.pfit-status.bad { color: var(--pf-warm); }
.pfit-row { display: flex; gap: 8px; margin-top: auto; }
.pfit-row .pfit-go { flex: 1; }
.pfit-row .pfit-ghost { box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12); }
.pfit-done { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 24px; text-align: center; }
/* «Отправлено» (2026-12-09, the owner: like a premium app): a soft glow, the circle springs in,
   two waves run out of it, the tick draws itself, then the words rise one after the other */
.pfit-done::before { content: ''; position: absolute; left: 50%; top: 50%; width: 520px; height: 520px; margin: -300px 0 0 -260px; border-radius: 50%; background: radial-gradient(closest-side, rgba(51, 100, 79, 0.28), rgba(51, 100, 79, 0)); pointer-events: none; animation: pfit-done-glow 900ms ease-out both; }
.pfit-done-ico { position: relative; width: 76px; height: 76px; display: grid; place-items: center; border-radius: 50%; background: linear-gradient(180deg, #3a705a, var(--pf-verde)); color: #fff; box-shadow: 0 14px 36px rgba(20, 48, 38, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.18); animation: pfit-done-pop 640ms linear(0, 0.25 8%, 0.82 22%, 1.08 36%, 1.1 42%, 1.02 58%, 0.99 72%, 1) both; }
.pfit-done-ico::before, .pfit-done-ico::after { content: ''; position: absolute; inset: 0; border-radius: 50%; border: 1.5px solid rgba(169, 209, 194, 0.55); opacity: 0; animation: pfit-done-wave 1100ms cubic-bezier(0.2, 0.7, 0.3, 1) 180ms both; }
.pfit-done-ico::after { animation-delay: 380ms; }
.pfit-done-ico svg { width: 36px; height: 36px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.pfit-done-tick { stroke-dasharray: 1; stroke-dashoffset: 1; animation: pfit-done-draw 420ms cubic-bezier(0.65, 0, 0.35, 1) 260ms both; }
.pfit-done-title { max-width: 440px; text-wrap: balance; margin: 10px 0 0; font: 500 19px/1.35 var(--font-display, sans-serif); letter-spacing: -0.01em; animation: pfit-done-rise 520ms cubic-bezier(0.23, 1, 0.32, 1) 420ms both; }
.pfit-done .pfit-note { max-width: 380px; font-size: 13.5px; line-height: 1.5; animation: pfit-done-rise 520ms cubic-bezier(0.23, 1, 0.32, 1) 520ms both; }
@keyframes pfit-done-glow { from { opacity: 0; transform: scale(0.6); } }
@keyframes pfit-done-pop { from { transform: scale(0.3); opacity: 0; } 12% { opacity: 1; } }
@keyframes pfit-done-wave { 0% { opacity: 0.9; transform: scale(1); } 100% { opacity: 0; transform: scale(1.9); } }
@keyframes pfit-done-draw { to { stroke-dashoffset: 0; } }
@keyframes pfit-done-rise { from { opacity: 0; transform: translateY(10px); filter: blur(3px); } }

/* things that come and go: softly */
@starting-style {
  .pfit-tray, .pfit-extras { opacity: 0; transform: translateY(6px) scale(0.98); }
  .pfit-send { opacity: 0; transform: translateX(18px); }
  .pfit-bar { opacity: 0; transform: translateY(8px); }
}
.pfit-bar { transition: opacity 220ms var(--pf-ease), transform 260ms var(--pf-ease); }

@media (max-width: 1180px) {
  .pfit-tool .pfit-long:not(:only-of-type) { display: none; }
  .pfit-tool .pfit-short { display: inline; }
}
@media (max-width: 900px) {
  .pfit-top { left: 10px; right: 10px; top: max(10px, env(safe-area-inset-top)); gap: 8px; }
  .pfit-chip { height: 44px; padding-right: 16px; }
  .pfit-title { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .pfit-chip-text:not(:has(.pfit-sub)) .pfit-title { position: static; width: auto; height: auto; clip-path: none; }
  .pfit-sub { margin: 0; color: var(--pf-ink); font-size: 12.5px; font-weight: 600; }
  .pfit-sub .pfit-prod { display: block; margin-top: 2px; color: var(--pf-muted); font-size: 11px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
  .pfit-sub .pfit-prod::before { content: none; }
  .pfit-again { width: 44px; height: 44px; padding: 0; justify-content: center; border-radius: 50%; }
  .pfit-again .pfit-long { display: none; }
  .pfit-x { width: 44px; height: 44px; }
  .pfit-hint { top: 64px; width: calc(100% - 24px); font-size: 12.5px; }
  .pfit-dock { left: 8px; right: 8px; bottom: max(8px, env(safe-area-inset-bottom)); align-items: stretch; }
  .pfit-bar { flex-direction: column; align-items: stretch; gap: 8px; padding: 8px; border-radius: 26px; }
  .pfit-tools { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 2px; padding: 3px; border-radius: 19px; background: rgba(0, 0, 0, 0.24); }
  .pfit-seg { display: contents; }
  .pfit-seg::after { content: none; }
  .pfit-tool { flex-direction: column; justify-content: center; gap: 5px; height: auto; padding: 9px 0 8px; border-radius: 16px; font-size: 10.5px; letter-spacing: -0.01em; }
  .pfit-tool .pfit-ico { width: 20px; height: 20px; }
  .pfit-tool .pfit-long:not(:only-of-type) { display: none; }
  .pfit-tool .pfit-short { display: inline; }
  .pfit-tool .pfit-badge { position: absolute; top: 5px; left: calc(50% + 9px); min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; font-size: 10px; line-height: 16px; box-shadow: 0 0 0 2px rgba(28, 33, 30, 0.9); }
  .pfit-tool { position: relative; }
  .pfit-acts { margin: 0; padding: 0; border: 0; gap: 8px; }
  .pfit-acts .pfit-ghost { width: 50px; height: 50px; padding: 0; flex: none; border-radius: 16px; background: rgba(255, 255, 255, 0.06); }
  .pfit-acts .pfit-ghost .pfit-long { display: none; }
  .pfit-acts .pfit-go { flex: 1; height: 50px; border-radius: 16px; }
  .pfit-tray, .pfit-extras { border-radius: 20px; }
  .pfit-tray { justify-content: space-between; }
  .pfit-size { flex: 1; }
  .pfit-size input { flex: 1; width: auto; min-width: 0; }
  .pfit-send { top: auto; left: 0; right: 0; bottom: 0; width: auto; max-height: calc(100% - 64px); padding: 22px 18px calc(18px + env(safe-area-inset-bottom)); border-radius: 24px 24px 0 0; border-width: 1px 0 0; }
  @starting-style { .pfit-send { opacity: 0; transform: translateY(24px); } }
  .pfit-pick-lead { font-size: 15px; }
}
@media (prefers-reduced-motion: reduce) {
  .pfit, .pfit * { animation-duration: 0.01ms !important; }
  .pfit-hint.busy .pfit-i { animation: pfit-spin 1400ms linear infinite !important; }
  .pfit-done::before, .pfit-done-ico::before, .pfit-done-ico::after { animation: none; opacity: 0; }
  .pfit :is(.pfit-tool, .pfit-ghost, .pfit-go, .pfit-x, .pfit-again, .pfit-chipbtn):active:not(:disabled) { transform: none; }
  @starting-style {
    .pfit-tray, .pfit-extras, .pfit-send, .pfit-bar { transform: none; }
  }
}
`;

// Russian type: a one- or two-letter word does not hang at a line's end, a dash does not
// start a line (the strings stay as written; only what is shown is glued)
const glue = t => String(t).replace(/(^|[\s(])([А-Яа-яЁё]{1,2}) /g, '$1$2\u00a0').replace(/ - /g, '\u00a0- ');
function el(tag, props, children) {
  const n = document.createElement(tag);
  Object.entries(props || {}).forEach(([k, v]) => {
    if (k === 'text') n.textContent = glue(v);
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
// the window's line icons (24 x 24, drawn by the stroke of .pfit-ico)
const ICON = {
  corners: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  restore: '<path d="M14.5 4.5l5 5-8.2 8.2a3 3 0 0 1-2.1.9H6.5v-2.7a3 3 0 0 1 .9-2.1z"/><path d="M12 7l5 5"/><path d="M4 21h7"/>',
  erase: '<path d="M8.5 19.5L4 15l9.5-9.5 6 6-8 8z"/><path d="M8 11l6 6"/><path d="M12 20h8"/>',
  compare: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M12 3v18"/><path d="M15 9.5l1.8 2.5-1.8 2.5" opacity=".6"/>',
  parts: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/><path d="M17 4v6M14 7h6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8" opacity=".5"/>',
  photo: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l4.5-4.5 3.5 3.5 2.5-2.5 5.5 5"/>',
  save: '<path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M5 20h14"/>',
  send: '<path d="M5 12h13"/><path d="M13 7l5 5-5 5"/>',
  close: '<path d="M7 7l10 10M17 7L7 17"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
  undo: '<path d="M9 7L5 11l4 4"/><path d="M5 11h9a5 5 0 0 1 0 10h-3"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
};
const icon = (name, cls) => {
  const n = svgEl('svg', { class: 'pfit-ico' + (cls ? ' ' + cls : ''), viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' });
  n.innerHTML = ICON[name];
  return n;
};
// «Отправлено»: the tick that draws itself (pathLength 1: the dash animation is the same at any size)
const doneTick = () => {
  const n = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' });
  n.appendChild(svgEl('path', { class: 'pfit-done-tick', d: 'M6 12.6l4 4L18.2 8', pathLength: '1' }));
  return n;
};
// a control's words: the long ones, and the short ones a narrow screen shows (its name stays the long one)
const words = (long, short) => [el('span', { class: 'pfit-long', text: long })].concat(short ? [el('span', { class: 'pfit-short', text: short })] : []);
const loadImage = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

// opts.input: ThreeScene.photoFitInput() -- { productKey, model, material };
// opts.send: optional, the request from the window (the page's photoFitSend):
//   { ready() -> Promise<{ contactProblem(phone, email), failed }>, submit(request) -> Promise<boolean> }.
// Resolves when the window closes.
export function openPhotoFit(opts) {
  const input = opts.input;
  const fit = PF.inputFrom(input.model, input.productKey);
  // the shape by the configurator's sizes: its points, its parts (photo-fit-math.js)
  const shape = PF.shapeFor(input.productKey, input.model);
  // the diamonds: an arc's middle (a radius bay), a radius wall's top and bottom middles
  // the order's extra parts (an island, a bar counter, a backsplash, a wall panel): a button each
  const extras = PF.extrasFor(input.model);
  const midIds = new Set();
  shape.parts.forEach(p => { if (p.curve) [p.curve.mid, p.curve.top, p.curve.bottom].forEach(id => { if (id) midIds.add(id); }); });
  const material = input.material;
  const opener = document.activeElement;

  const style = el('style');
  style.textContent = STYLE;   // as it is: the glue of the words is for what is read, not for CSS
  const fileInput = el('input', { type: 'file', accept: 'image/*' });
  const pickLabel = el('label', { class: 'pfit-file pfit-go' }, [icon('photo'), el('span', { text: TEXT.pick }), fileInput]);
  const pickError = el('p', { class: 'pfit-note', role: 'status' });
  const pick = el('div', { class: 'pfit-pick' }, [
    el('span', { class: 'pfit-pick-ico', 'aria-hidden': 'true' }, [icon('photo')]),
    el('p', { class: 'pfit-pick-lead', text: TEXT.pickLead }), pickLabel,
    el('p', { class: 'pfit-note pfit-privacy' }, [icon('lock'), el('span', { text: TEXT.privacy })]), pickError,
  ]);
  const canvas = el('canvas');
  const svg = svgEl('svg');
  const view = el('div', { class: 'pfit-view', hidden: true }, [canvas, svg]);
  const stage = el('div', { class: 'pfit-stage' }, [pick, view]);
  // the hint lies on the photo: a round mark («i», «!» or a turning ring) and its words
  const hintMark = el('i', { class: 'pfit-i', 'aria-hidden': 'true', text: 'i' });
  const hintText = el('span');
  const hint = el('p', { class: 'pfit-hint pfit-glass', 'aria-live': 'polite', hidden: true }, [hintMark, hintText]);

  // the top: the stone and the piece (the page names them), «Другое фото», the close
  const label = opts.label || {};
  const swatch = el('i', { class: 'pfit-swatch', 'aria-hidden': 'true' });
  if (material && material.imageUrl) swatch.style.backgroundImage = 'url(' + JSON.stringify(String(material.imageUrl)) + ')';
  else if (material && material.fallbackColor) swatch.style.backgroundColor = material.fallbackColor;
  const subWords = [label.stone && el('span', { class: 'pfit-stone', text: label.stone }), label.product && el('span', { class: 'pfit-prod', text: label.product })].filter(Boolean);
  const chipText = el('div', { class: 'pfit-chip-text' }, [el('h2', { class: 'pfit-title', text: TEXT.title })].concat(subWords.length ? [el('p', { class: 'pfit-sub' }, subWords)] : []));
  const chip = el('div', { class: 'pfit-chip pfit-glass' }, [swatch, chipText]);
  const againInput = el('input', { type: 'file', accept: 'image/*', 'aria-label': TEXT.pickAgain });
  const againLabel = el('label', { class: 'pfit-file pfit-again pfit-glass', hidden: true }, [icon('photo'), el('span', { class: 'pfit-long', text: TEXT.pickAgain }), againInput]);
  const xBtn = el('button', { type: 'button', class: 'pfit-x pfit-glass', 'aria-label': TEXT.close }, [icon('close')]);
  const topBar = el('div', { class: 'pfit-top' }, [chip, el('span', { class: 'pfit-spacer' }), againLabel, xBtn]);

  // the dock: the modes, «До / После», the parts; «Сохранить», «Отправить мастерам»
  const modeBtns = {};
  const tool = (iconName, long, short, attrs) => el('button', Object.assign({ type: 'button', class: 'pfit-tool' }, short ? { 'aria-label': long } : {}, attrs || {}), [icon(iconName)].concat(words(long, short)));
  const modeBtn = (mode, iconName, long, short) => (modeBtns[mode] = tool(iconName, long, short, { 'aria-pressed': 'false' }));
  const sizeInput = el('input', { type: 'range', min: '10', max: '90', value: '30', 'aria-label': TEXT.brush });
  const size = el('label', { class: 'pfit-size' }, [TEXT.brush, sizeInput]);
  const undoBtn = el('button', { type: 'button', class: 'pfit-ghost' }, [icon('undo'), el('span', { text: TEXT.undo })]);
  // the brush's tray over the dock: its size and «Отменить»
  const tray = el('div', { class: 'pfit-tray pfit-glass', hidden: true }, [size, undoBtn]);
  const compareBtn = tool('compare', TEXT.compare, TEXT.compareShort);
  // a part's chip: «+ остров» reads «Остров» with a plus, a check when it is on the photo
  const partWord = t => { const w = t.replace(/^\+\s*/, ''); return w.charAt(0).toUpperCase() + w.slice(1); };
  const extraBtns = extras.map(e => el('button', { type: 'button', class: 'pfit-chipbtn', 'aria-pressed': 'false' }, [icon('plus', 'pfit-no'), icon('check', 'pfit-yes'), el('span', { text: partWord(e.label) })]));
  // the parts' buttons sit in their own tray, opened by one button: on a phone four more
  // buttons in the bar would take the photo's room
  const extrasRow = el('div', { class: 'pfit-extras pfit-glass', hidden: true }, extraBtns);
  const badge = el('span', { class: 'pfit-badge', 'aria-hidden': 'true', hidden: true });
  const extrasBtn = extras.length ? tool('parts', TEXT.extrasToggle, TEXT.extrasShort, { 'aria-expanded': 'false' }) : null;
  if (extrasBtn) {
    extrasBtn.append(badge);
    extrasBtn.addEventListener('click', () => {
      extrasRow.hidden = !extrasRow.hidden;
      extrasBtn.setAttribute('aria-expanded', String(!extrasRow.hidden));
    });
  }
  const saveBtn = el('button', { type: 'button', class: opts.send ? 'pfit-ghost' : 'pfit-go', 'aria-label': TEXT.save }, [icon('save'), el('span', { class: 'pfit-long', text: TEXT.saveShort })]);
  const sendBtn = opts.send ? el('button', { type: 'button', class: 'pfit-go' }, [el('span', { text: TEXT.send }), icon('send')]) : null;
  const seg = el('div', { class: 'pfit-seg', role: 'group', 'aria-label': TEXT.modes }, [
    modeBtn('corners', 'corners', TEXT.modeCorners), modeBtn('restore', 'restore', TEXT.modeRestore, TEXT.restoreShort), modeBtn('erase', 'erase', TEXT.modeErase),
  ]);
  const bar = el('div', { class: 'pfit-bar pfit-glass', hidden: true }, [
    el('div', { class: 'pfit-tools' }, [seg, compareBtn].concat(extrasBtn ? [extrasBtn] : [])),
    el('div', { class: 'pfit-acts' }, [saveBtn].concat(sendBtn ? [sendBtn] : [])),
  ]);
  const dock = el('div', { class: 'pfit-dock' }, [tray, extrasRow, bar]);
  const root = el('div', { class: 'pfit', role: 'dialog', 'aria-modal': 'true', 'aria-label': TEXT.title }, [stage, hint, topBar, dock]);
  // the loupe: sharp on a dense screen
  const LOUPE = 112, dpr = Math.min(3, window.devicePixelRatio || 1);
  const loupe = el('canvas', { class: 'pfit-loupe', width: String(Math.round(LOUPE * dpr)), height: String(Math.round(LOUPE * dpr)), hidden: true });

  document.head.append(style);
  document.body.append(root, loupe);
  const bodyOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  xBtn.focus();

  let renderer = null;
  let bitmap = null;
  let photo = null;           // { w, h } of the working photo
  let stoneImage = null;
  let pts = null;             // the shape's points on the photo: id -> [x, y]
  let bandK = 1;              // the edge's height against its thickness
  let active = {};            // the extra parts on the photo: key -> their points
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
  let pieces = [];
  // the main shape and the extra parts on the photo; tag '' for the main one
  const layers = () => [{ tag: '', shape, pts }].concat(extras.filter(e => active[e.key]).map(e => ({ tag: e.key, shape: e.shape, pts: active[e.key] })));
  function draw() {
    frame = 0;
    if (!renderer || closed || !pts) return;
    pieces = [];
    layers().forEach((l, li) => PF.piecesFor(l.shape, l.pts, { bandK }).forEach(pc => pieces.push(Object.assign(pc, { part: li * 100 + pc.part }))));
    renderer.setPieces(pieces);
    renderer.setShowStone(showStone);
    renderer.render();
    drawHandles();
  }
  const redraw = () => { if (!frame) frame = requestAnimationFrame(draw); };

  // The edge's one handle: under the middle of the longest edge piece on the photo.
  function bandHandle(k) {
    let best = null, len = -1;
    PF.piecesFor(shape, pts, { bandK: k }).forEach(pc => {
      if (!pc.band) return;
      const l = Math.hypot(pc.photo[1][0] - pc.photo[0][0], pc.photo[1][1] - pc.photo[0][1]);
      if (l > len) { len = l; best = pc; }
    });
    if (!best) return null;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return { top: mid(best.photo[0], best.photo[1]), bottom: mid(best.photo[2], best.photo[3]) };
  }
  function cornersText() {
    const many = shape.points.length - midIds.size > 4;
    const sill = input.productKey === 'podokonnik';
    let text = many ? (sill ? TEXT.cornersAllSill : TEXT.cornersAll) : TEXT.corners;
    if (shape.look) text = input.productKey === 'panno' ? TEXT.cornersPanno : TEXT.cornersArea;
    if (midIds.size) text += ' ' + (midIds.size > 1 ? TEXT.arcMids : TEXT.arcMid);
    if (shape.note) text += ' ' + shape.note;
    if (fit.typical) text += ' ' + TEXT.typical;
    return text;
  }

  const scale = () => fitScale * zoom;
  function drawHandles() {
    svg.replaceChildren();
    if (mode !== 'corners' || !showStone || !pts) return;
    const u = 1 / scale(), r = 10 * u, hit = 24 * u;
    const all = layers();
    const each = all.map(l => PF.shapeProblems(l.shape, l.pts));
    const problems = { crossed: [].concat(...each.map(e => e.crossed)), mismatch: each.some(e => e.mismatch) };
    const line = q => q.map(c => c.join(',')).join(' ');
    // every white line lies on a dark underlay: it reads on a white marble and on a dark wall alike
    const outline = (cls, points) => {
      svg.append(svgEl('polygon', { class: 'pfit-under', points }));
      svg.append(svgEl('polygon', { class: cls, points }));
    };
    pieces.forEach(pc => outline(pc.band ? 'pfit-band' : 'pfit-line', line(pc.poly)));
    // a part the points do not make: its four corners, in the warning colour
    all.forEach((l, li) => each[li].crossed.forEach(i => {
      const corners = l.shape.parts[i].corners.map(c => (typeof c === 'string' ? l.pts[c] : null));
      if (corners.every(Boolean)) outline('pfit-line bad', line(corners));
    }));
    pieces.filter(pc => pc.seam && !pc.band).forEach(pc => {
      // the seam is the part's side x = 0: from its corner at the wall to its inner corner
      svg.append(svgEl('line', { class: 'pfit-seam', x1: pc.photo[0][0], y1: pc.photo[0][1], x2: pc.photo[3][0], y2: pc.photo[3][1] }));
    });
    // a point: a white ring on a dark one, a pip in its middle; the one under the finger in green with a halo
    const held = drag && drag.point;
    all.forEach(({ tag, shape: sh, pts: at }) => sh.points.forEach(p => {
      const [x, y] = at[p.id];
      const on = held === (tag ? tag + ':' + p.id : p.id);
      const diamond = !tag && midIds.has(p.id);
      const ring = (cls, k) => {
        if (!diamond) return svgEl('circle', { class: cls, cx: x, cy: y, r: r * k });
        const d = r * k * 1.3;
        return svgEl('polygon', { class: cls, points: `${x},${y - d} ${x + d},${y} ${x},${y + d} ${x - d},${y}` });
      };
      if (on) svg.append(ring('pfit-halo', 1.75));
      svg.append(ring('pfit-ring', 1), ring(on ? 'pfit-dot is-on' : 'pfit-dot', 1));
      svg.append(svgEl('circle', { class: on ? 'pfit-pip is-on' : 'pfit-pip', cx: x, cy: y, r: 2 * u }));
    }));
    all.forEach(({ tag, shape: sh, pts: at }) => sh.points.forEach(p => {
      const [x, y] = at[p.id];
      svg.append(svgEl('circle', { class: 'pfit-hit', cx: x, cy: y, r: hit, 'data-point': tag ? tag + ':' + p.id : p.id }));
    }));
    // the edge's handle: a white tab with arrows up and down
    const band = bandHandle(bandK);
    if (band) {
      const [mx, my] = band.bottom, w = 13 * u, h = 7.5 * u;
      svg.append(svgEl('rect', { class: 'pfit-tab', x: mx - w, y: my - h, width: 2 * w, height: 2 * h, rx: h, ry: h }));
      svg.append(svgEl('path', { class: 'pfit-tab-ico', d: `M${mx - 8.5 * u},${my + 1.8 * u}L${mx - 5 * u},${my - 1.8 * u}L${mx - 1.5 * u},${my + 1.8 * u}M${mx + 1.5 * u},${my - 1.8 * u}L${mx + 5 * u},${my + 1.8 * u}L${mx + 8.5 * u},${my - 1.8 * u}` }));
      svg.append(svgEl('circle', { class: 'pfit-hit', cx: mx, cy: my, r: hit, 'data-band': '1' }));
    }
    if (problems.crossed.length) showHint(TEXT.crossed, true);
    else if (problems.mismatch) showHint(TEXT.mismatch, true);
    else showHint(cornersText(), false);
  }
  // the hint: its words and its mark, «i», «!» on a warning, a turning ring while busy
  function showHint(text, bad, busy) {
    hint.hidden = !text;
    hintText.textContent = glue(text || '');
    hintMark.textContent = bad ? '!' : 'i';
    hint.classList.toggle('bad', !!bad);
    hint.classList.toggle('busy', !!busy);
  }

  // ---- the view: fit, zoom, pan -------------------------------------------------
  // The room the photo has: between the top and the dock, so at first nothing of it lies
  // under the glass; zoomed in, it goes on under the glass and the glass blurs it.
  const GAP = 10;
  function safeBox() {
    const box = stage.getBoundingClientRect();
    const side = box.width <= 900 ? 0 : 24;
    // offsets, not rects: the dock may still be sliding in
    const t = topBar.offsetTop + topBar.offsetHeight + GAP;
    const b = (bar.hidden || !bar.offsetHeight ? box.height : dock.offsetTop + bar.offsetTop) - GAP;
    return { box, left: side, top: t, width: Math.max(1, box.width - 2 * side), height: Math.max(1, b - t) };
  }
  function layout() {
    if (!photo) return;
    const sb = safeBox();
    fitScale = Math.min(sb.width / photo.w, sb.height / photo.h);
    view.style.width = photo.w * fitScale + 'px';
    view.style.height = photo.h * fitScale + 'px';
    hint.style.top = sb.top + 'px';
    clampPan();
    applyView();
  }
  function clampPan() {
    const sb = safeBox();
    const w = photo.w * scale(), h = photo.h * scale();
    const fitIn = (size, room, start, at) => (size <= room ? start + (room - size) / 2 : Math.min(start, Math.max(start + room - size, at)));
    tx = fitIn(w, sb.width, sb.left, tx);
    ty = fitIn(h, sb.height, sb.top, ty);
  }
  function applyView() {
    view.style.transform = `translate(${tx}px, ${ty}px) scale(${zoom})`;
    drawHandles();
  }
  function zoomAt(clientX, clientY, k) {
    const box = stage.getBoundingClientRect();
    // down to 0.6: a field around the photo, for the points of a piece that does not fit in the frame
    const nz = Math.min(6, Math.max(0.6, zoom * k));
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

  // the loupe over the finger: 48 screen px of the photo, as large as the loupe, a fine cross with a gap
  function showLoupe(clientX, clientY, at) {
    const ctx = loupe.getContext('2d');
    const src = 48 / scale();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, LOUPE, LOUPE);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, at[0] - src / 2, at[1] - src / 2, src, src, 0, 0, LOUPE, LOUPE);
    const c = LOUPE / 2;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(c, c - 14); ctx.lineTo(c, c - 4); ctx.moveTo(c, c + 4); ctx.lineTo(c, c + 14);
    ctx.moveTo(c - 14, c); ctx.lineTo(c - 4, c); ctx.moveTo(c + 4, c); ctx.lineTo(c + 14, c); ctx.stroke();
    ctx.strokeStyle = '#a9d1c2';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    loupe.hidden = false;
    loupe.style.left = clientX - c + 'px';
    loupe.style.top = Math.max(4, clientY - LOUPE - 56) + 'px';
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
  let drag = null;            // { point } | { band } | { stroke } | { pan } | { pinch }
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
    if (mode === 'corners' && target.dataset && (target.dataset.point || target.dataset.band)) {
      drag = target.dataset.band ? { band: true } : { point: target.dataset.point };
      root.classList.add('is-dragging');
      redraw();                 // the point under the finger turns green at once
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
    if (drag.point) {
      // past the photo's edge too (a piece that does not fit in the frame), within reason
      const lim = (v, m) => Math.min(3 * m, Math.max(-2 * m, v));
      const [tag, id] = drag.point.includes(':') ? drag.point.split(':') : ['', drag.point];
      (tag ? active[tag] : pts)[id] = [lim(at[0], photo.w), lim(at[1], photo.h)];
      redraw();
      showLoupe(e.clientX, e.clientY, at);
    } else if (drag.band) {
      // the edge's height: how far below the front the finger is, against its 1x height
      const one = bandHandle(1);
      if (one) {
        const d = [one.bottom[0] - one.top[0], one.bottom[1] - one.top[1]];
        const len2 = d[0] * d[0] + d[1] * d[1];
        if (len2 > 1e-6) bandK = Math.min(12, Math.max(0, ((at[0] - one.top[0]) * d[0] + (at[1] - one.top[1]) * d[1]) / len2));
      }
      redraw();
    } else if (drag.stroke) {
      drag.stroke.points.push(at);
      paint(drag.stroke, drag.stroke.points.length - 1);
      renderer.setMask(mask);
      redraw();
    } else if (drag.pan && zoom !== 1) {
      tx += e.clientX - drag.pan[0]; ty += e.clientY - drag.pan[1];
      drag.pan = [e.clientX, e.clientY];
      clampPan(); applyView();
    }
  });
  const up = e => {
    pointers.delete(e.pointerId);
    if (drag && drag.stroke) { delete drag.stroke.live; undoBtn.disabled = false; }
    if (!pointers.size) {
      const held = drag && (drag.point || drag.band);
      drag = null;
      if (held) { root.classList.remove('is-dragging'); redraw(); }
    }
    loupe.hidden = true;
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', e => { if (!photo || view.hidden || onPanel(e)) return; e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

  // ---- controls -----------------------------------------------------------------
  function setMode(m) {
    mode = m;
    Object.entries(modeBtns).forEach(([k, b]) => b.setAttribute('aria-pressed', String(k === m)));
    tray.hidden = m === 'corners';
    undoBtn.disabled = !strokes.length;
    if (m !== 'corners') showHint('', false);
    drawHandles();
  }
  Object.entries(modeBtns).forEach(([m, b]) => b.addEventListener('click', () => setMode(m)));
  undoBtn.addEventListener('click', () => { strokes.pop(); repaintMask(); });
  // «Части» shows how many parts are on the photo (none: no count)
  const countParts = () => { const n = Object.keys(active).length; badge.textContent = String(n); badge.hidden = !n; };
  // an extra part: on with its points beside the main shape, a second tap takes it away
  extras.forEach((e, i) => extraBtns[i].addEventListener('click', () => {
    if (!pts) return;
    if (active[e.key]) delete active[e.key];
    else {
      // a backsplash and a wall panel: the second one stands on top of the first
      const under = Object.assign({}, pts);
      extras.forEach(o => { if (o.shape.view === 'front' && e.shape.view === 'front' && active[o.key]) Object.entries(active[o.key]).forEach(([id, q]) => { under[o.key + ':' + id] = q; }); });
      active[e.key] = PF.extraPoints(e, under, photo.w, photo.h);
    }
    extraBtns[i].setAttribute('aria-pressed', String(!!active[e.key]));
    countParts();
    setMode('corners');
    redraw();
  }));
  const compare = on => { showStone = !on; compareBtn.setAttribute('aria-pressed', String(on)); redraw(); };
  compareBtn.addEventListener('pointerdown', () => compare(true));
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => compareBtn.addEventListener(t, () => compare(false)));
  compareBtn.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') compare(true); });
  compareBtn.addEventListener('keyup', () => compare(false));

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
    const goBtn = el('button', { type: 'submit', class: 'pfit-go', text: TEXT.sendGo });
    const backBtn = el('button', { type: 'button', class: 'pfit-ghost', text: TEXT.back });
    const form = el('form', { class: 'pfit-send pfit-glass', novalidate: '', hidden: true }, [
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
      el('span', { class: 'pfit-done-ico', 'aria-hidden': 'true' }, [doneTick()]),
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
      tray.hidden = true;
      extrasRow.hidden = true;
      if (extrasBtn) extrasBtn.setAttribute('aria-expanded', 'false');
      ready().catch(() => {});
      phoneInput.focus();
    });
    hideSend = () => {
      if (form.hidden) return false;
      form.hidden = true;
      bar.hidden = false;
      tray.hidden = mode === 'corners';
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
            [form, view, pick, bar, hint, tray, extrasRow, againLabel].forEach(n => { n.hidden = true; });
            hideSend = null;
            done.hidden = false;
            // a short tap in the hand where the phone can (Android); nothing elsewhere
            if (navigator.vibrate && !matchMedia('(prefers-reduced-motion: reduce)').matches) navigator.vibrate(18);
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
    showHint(TEXT.loading, false, true);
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
      renderer.setLook(shape.look);
      if (!mask) mask = el('canvas');
      mask.width = photo.w; mask.height = photo.h;
      strokes = [];
      renderer.setMask(null);
      svg.setAttribute('viewBox', `0 0 ${photo.w} ${photo.h}`);
      pts = PF.initialPoints(shape, photo.w, photo.h);
      bandK = 1;
      active = {};
      extraBtns.forEach(b => b.setAttribute('aria-pressed', 'false'));
      countParts();
      zoom = 1; tx = ty = 0;
      pick.hidden = true;
      view.hidden = false;
      bar.hidden = false;
      againLabel.hidden = false;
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
    pts = null;
    active = {};
    pieces = [];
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
  // Escape: the parts' tray first, then the request, then the window
  const closeParts = () => {
    if (extrasRow.hidden) return false;
    extrasRow.hidden = true;
    if (extrasBtn) { extrasBtn.setAttribute('aria-expanded', 'false'); extrasBtn.focus(); }
    return true;
  };
  const onKey = e => { if (e.key === 'Escape' && !closeParts() && !(hideSend && hideSend())) close(false); };
  xBtn.addEventListener('click', () => close(false));
  window.addEventListener('resize', layout);
  document.addEventListener('keydown', onKey);

  return closedPromise;
}
