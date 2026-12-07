# «Примерить на фото»: все формы, стены, полы, панно - план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** камень ложится на фото клиента ровно той формой, что заказана в калькуляторе: Г/П по 6/8 точкам, пять форм подоконника, стены/полы/панно с раскладкой, остров/стойка/фартук/панель.

**Architecture:** `photo-fit-math.js` описывает форму изделия как точки клиента и куски (`piece`): у каждого куска 4 точки на фото и те же 4 точки в плане (мм), отсюда своя перспектива «фото → план», и многоугольник на фото, который он закрашивает (кривые - многоугольником). Рендер рисует каждый кусок своими треугольниками и своей матрицей, текстура камня и швы раскладки считаются в миллиметрах плана. Окно берёт точки и подсказки из формы.

**Tech Stack:** как в `2026-12-07-photo-fitting`: WebGL1, ES-модули по `import()`, UMD `PhotoFitMath`, node:test, Playwright-кадры.

**Spec:** `docs/superpowers/specs/2026-12-08-photo-fit-shapes-design.md` (утверждён 2026-12-08). Решения про фото и отправку - `2026-12-07-photo-fitting-design.md`, в силе.

## Global Constraints

- Ветка `photo-fit` (калькулятор `D:\calculator\.worktrees\rate-catalog-subcategories`, сайт `D:\sayanmramor-site`). Ничего не пушить и не выкладывать без слова владельца.
- Фото не попадает ни в какое хранилище, адрес, паспорт (тест «the photo is never put in a store» остаётся зелёным).
- До нажатия кнопки - ноль новых запросов (64 = 64 против базы), 3D калькулятора без изменений (кадры iso/top/front 0 px).
- Тексты без «—», только «-»; LF; после правок `node scripts/stamp_assets.js`; тесты `node --test tests/*.test.js`.
- Точек клиента: прямая 4, Г 6, П 8, угловой 6, эркер 6, радиусный эркер 4+1, фигурный 4, стена/пол/панно 4, радиусная стена 4+2.
- Частей на изделие не больше 8 (без кусков кромки и полос радиусной стены).
- Типичные размеры: стена 3000 x 2700, пол 4000 x 3000, панно 1200 x 800 мм.
- Тексты: «Форма по типичным размерам: размеры формы ещё не введены», «Размеры не сходятся с фото: проверьте длину крыла».
- Остановки для владельца после этапов 1, 2, 3 (кадры); публикация - только по его слову.

## Review Focus

- Точка уведена за край фото (до зума 0.6): камень обрезан краем фото, не растянут; сохранённая картинка того же размера, что фото.
- Г с крылом слева и справа, П: крыло лежит со своей стороны, шов совпадает у обеих частей (общие точки равны).
- Клиент перепутал точки Г так, что пересечение линий уходит в бесконечность (параллельные линии): нет NaN, часть не рисуется, подсказка «Углы перепутаны».
- Эркер с глубиной больше половины проёма или угловой с плечом меньше глубины: `sillPlan` даёт null → прямой с надписью, без падения.
- Сохранение и «Отправить мастерам» после смены формы/частей отдают ту же картинку, что на экране (`toJpegBlob`).

---

## Этап 1. Г/П и все подоконники

### Task 1: геометрия кусков

**Files:** Modify `visualizer/photo-fit-math.js`; Test `tests/visualizer-photo-fit-math.test.js`

**Interfaces:**
- Produces: `quadToQuad(from: [[x,y]x4], to: [[x,y]x4]) -> number[9]` (матрица, `apply(H, from[i]) ≈ to[i]`); `lineCross(a, b, c, d) -> [x,y] | null` (прямые ab и cd; null, если почти параллельны: |det| < 1e-9 * длины); `triangulate(poly: [[x,y]]) -> number[]` (индексы треугольников, ушная обрезка, обе ориентации; простой многоугольник).

- [ ] Тесты: `quadToQuad` переводит 4 точки трапеции в 4 точки другой с точностью 1e-6; `lineCross` для пересекающихся/параллельных; `triangulate` квадрата → 2 треугольника, «волны» из 18 точек → 16 треугольников, суммарная площадь = площади многоугольника (1e-6).
- [ ] FAIL → реализация → PASS → commit `photo-fit math: quad to quad, line cross, triangulate`.

### Task 2: формы столешниц и подоконников

**Files:** Modify `visualizer/photo-fit-math.js`; Test `tests/visualizer-photo-fit-math.test.js`

**Interfaces:**
- Consumes: модель из `ThreeScene.photoFitInput()` (`model.widthM`, `lengthM`, `wings[{widthM,lengthM,corner:'left'|'right'}]`, `shape`, `visualThicknessM`, `sill{variant,params,plan}`), `GeometryModel.sillPlan` (план уже лежит в `model.sill.plan`); Task 1.
- Produces:
  - `shapeFor(productKey, model) -> Shape`: `{ kind, typical: bool, note: string, thicknessMm, points: [{ id, plan: [xMm, yMm], role: 'corner'|'mid' }], parts: [Part] }`. `Part = { corners: [Ref x4], plan: [[xMm,yMm] x4], front: [edgeIndex...], seam: edgeIndex|null, curve: null | {type:'arc', depthMm, mid: id} | {type:'wave', ampMm} }`, `Ref = id | { cross: [id, id, id, id] }`. Kind: `straight`, `lshape`, `ushape`, `sill-corner`, `sill-bay`, `sill-bay-radius`, `sill-figured`. План: ось X - от стены в комнату, Y - вдоль стены, мм; часть крыла - в своих осях (X вдоль крыла), чтобы рисунок камня шёл вдоль крыла.
  - `initialPoints(shape, w, h) -> { [id]: [x, y] }`: план → типичный ракурс (`quadToQuad` из рамки плана в трапецию `[0.25,0.55],[0.75,0.55],[0.85,0.8],[0.15,0.8]` фото).
  - `piecesFor(shape, pts) -> [Piece]`: `Piece = { photo: [[x,y] x4], plan: [[x,y] x4], poly: [[x,y]], band: bool, seam: [a,b,c] | null, part: index }`; для кривых `poly` - контур кривой на фото (24 точки дуги, 16 - волны); кромка - куски `band: true` вдоль `front` (у кривых - по отрезку), высота `thicknessMm * bandK`.
  - `shapeProblems(shape, pts) -> { crossed: [partIndex], mismatch: bool }`: `crossed` - выпуклость `photo` каждой части или `lineCross` = null; `mismatch` - точка пересечения вне отрезка стены крыла (параметр вне [-0.1, 1.1]).
  - `arcDepthFromHandle(shape, pts, at) -> depthMm` (клиент двигает середину дуги: глубина на фото, k в [0.2, 3]).
- [ ] Тесты (значения из модели):
  - прямая: 4 точки, 1 часть, `front` = [край в комнату];
  - Г с крылом `left` и `right`: 6 точек, 2 части, общие углы шва у обеих частей равны (по ссылке `cross`), крыло со своей стороны (знак Y);
  - П: 8 точек, 3 части, оба шва;
  - угловой подоконник (`armLengthM` 1.2, W 0.3, L 1.5): 6 точек, 2 части;
  - эркер (D 0.4, F 0.8): 6 точек, части прямоугольник + трапеция без шва (`seam` null), `plan` трапеции = точки `sillPlan`;
  - радиусный (D 0.3): 4 угла + `mid`, `poly` дуги 24 точки, площадь куска ≈ площади `sillPlan` (1%);
  - фигурный: 4 точки, `poly` волны, кромка из 16 кусков;
  - `sillPlan` null (эркер без глубины) → `kind: 'straight'`, `note` = «Форма по типичным размерам: размеры формы ещё не введены»;
  - перепутанные точки Г (параллельные линии) → `crossed` содержит крыло, нет NaN в `piecesFor`;
  - крыло на фото вдвое длиннее, чем позволяет шов → `mismatch: true`.
- [ ] FAIL → реализация → PASS → commit `photo-fit math: the shapes of countertops and sills`.

### Task 3: рендер по кускам

**Files:** Modify `visualizer/photo-fit-render.js`; Test `tests/calculator-markup.test.js` (исходник), кадры scratchpad `pfit/shots.py`

**Interfaces:**
- Consumes: `Piece` (Task 2), `PF.quadToQuad`, `PF.triangulate`.
- Produces: `renderer.setPieces(pieces)` вместо `setParts`; остальное API прежнее (`setPhoto, setStone, setMask, setShowStone, render, toJpegBlob, dispose`). Шейдер: одна программа, на кусок - uniform `uInv` (фото px → план мм), `uBand`, `uSeam`; треугольники из `triangulate(poly)`; фото рисуется полным кадром первым проходом. Свет (тень, блик, ×0.85 у кромки) - как сейчас; шов - темнее на 1.5 мм у линии `seam`.
- [ ] Тест исходника: нет `MAX_QUADS`, есть `setPieces`; `uInv` - один `mat3`.
- [ ] Кадры: прямая кухня в 3 случаях из `cases.json` до/после - средняя разница < 2/255 (та же картинка другим способом); новые кадры Г лево/право, П, 5 подоконников.
- [ ] Commit `photo-fit render: piece by piece, stone in plan millimetres`.

### Task 4: окно по форме

**Files:** Modify `visualizer/photo-fit.js`; Test `tests/calculator-markup.test.js`; UI-прогон `pfit/ui.py`, `send.py` (компьютер и телефон)

**Interfaces:**
- Consumes: `shapeFor`, `initialPoints`, `piecesFor`, `shapeProblems`, `arcDepthFromHandle`; `renderer.setPieces`.
- Produces: окно: ручки по `shape.points` (`data-point="<id>"`, у `mid` - ромб), одна ручка кромки; контуры частей в SVG; зум 0.6..6 и точки за краем фото (не обрезаются до `[0, w]`); подсказки `crossed` → «Углы перепутаны: передвиньте точки», `mismatch` → «Размеры не сходятся с фото: проверьте длину крыла», `note`; «+ ещё часть» убрана; подсказка точек по форме: прямая - «две у стены, две у края», Г/П - «Поставьте точки на все углы столешницы, которые видно».
- [ ] Тесты исходника: тексты выше, нет `addPart`/«+ ещё часть», нет `Math.min(photo.w` у точек.
- [ ] UI-прогон: Г, эркер, радиусный на компьютере и телефоне; отправка как прежде (1 запрос, фото удалено), хранилища пусты.
- [ ] Commit `photo-fit window: points by the shape`; запросы до нажатия 64 = 64; полный прогон.
- [ ] **ОСТАНОВКА 1:** кадры Г/П и пяти подоконников владельцу.

## Этап 2. Стены, полы, панно

### Task 5: формы поверхностей

**Files:** `visualizer/photo-fit-math.js`, `sayanmramor-calculator.html` (`PHOTO_FIT_PRODUCTS`), тесты

**Interfaces:**
- Consumes: `model.surface { pattern: 'grid'|'diagonal'|'panels', moduleM, motif: 'border'|'medallion'|undefined, form: 'radius'|undefined, light, arc }`, `model.panel { variant: 'plain'|'framed'|'inlay'|'backlit' }`.
- Produces: `PRODUCTS` + `stena`, `pol`, `panno`; `TYPICAL` их размеры (Global Constraints); `directionFor`: `stena → steny`, `pol → poly`, `panno → panno`; `shapeFor` kinds `surface` (4 точки, план = длина x ширина/высота), `surface-radius` (4 + `mid-top`, `mid-bottom`; куски - 16 полос по дугам, квадратичная кривая через середину); у `Shape` поле `look: { pattern, moduleMm, motif, light, panel }`; кромки у поверхностей нет.
- [ ] Тесты: три новых изделия в `PRODUCTS` = в странице; 16 полос радиусной стены, соседние делят углы; типичные размеры с надписью; `look` для каждого `FLOOR-0x`/`WALL-0x`/`PANEL-0x`.
- [ ] Commit `photo-fit math: walls, floors, panno`.

### Task 6: раскладка в рендере

**Files:** `visualizer/photo-fit-render.js`

- [ ] `renderer.setLook(look)`: швы сетки/диагонали/панелей по `moduleMm` в мм плана (толщина шва 2 мм, `OES_standard_derivatives` если есть), бордюр - полоса 150 мм по краю другим рисунком (поворот 90°), медальон - круг в центре радиусом 0.2 меньшей стороны с кольцом, подсветка - светлее у краёв; панно: рамка 60 мм, инкрустация как медальон, подсветка - свечение снаружи края.
- [ ] Кадры: каждый вариант стены, пола, панно и радиусная стена; 3D без изменений.
- [ ] Commit `photo-fit render: the layouts of walls, floors and panno`. **ОСТАНОВКА 2:** кадры владельцу.

## Этап 3. Остров, стойка, фартук, панель

### Task 7: дополнительные части кухни

**Files:** `visualizer/photo-fit-math.js`, `visualizer/photo-fit.js`, тесты

**Interfaces:**
- Consumes: `model.island { widthM, lengthM, variant }`, `model.barCounter { widthM, lengthM }`, `model.backsplash { heightM, lengthM }`, `model.wallPanel { heightM, lengthM }`.
- Produces: `extrasFor(model) -> [{ key: 'island'|'barCounter'|'backsplash'|'wallPanel', label, shape: Shape }]` (только заказанное); кнопки «+ остров», «+ барная стойка», «+ фартук», «+ стеновая панель»; каждая добавляет 4 точки рядом с основной формой; повторное нажатие убирает часть.
- [ ] Тесты: без острова в заказе нет кнопки; размеры части = модели; фигурный остров - прямоугольник с отметкой в ledger, если модель не даёт контура.
- [ ] Commit `photo-fit: island, bar counter, backsplash, wall panel`. **ОСТАНОВКА 3.** Итоговая проверка всей ветки; публикация - только по слову владельца.
