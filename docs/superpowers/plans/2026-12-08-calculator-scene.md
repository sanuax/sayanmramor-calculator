# Калькулятор «Сцена»: план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** весь калькулятор в виде «Студии»: 3D на весь экран, шаги, цена и виды в стеклянных панелях, на компьютере и телефоне.

**Architecture:** новая оболочка вокруг тех же узлов: холст 3D в фиксированном слое, существующие секции шагов, блок цены, итог и кнопки 3D переезжают в стеклянные панели с новым CSS; скрипт страницы и модули работают с теми же id. Новое поведение - только в маленьких чистых функциях (кадрирование со вставками, предел точек холста, снап листа, порции сетки камней), они покрыты тестами.

**Tech Stack:** статический HTML/CSS/JS, three.js r160, node:test, python playwright для снимков.

**Spec:** `docs/superpowers/specs/2026-12-08-calculator-scene-design.md` (концепт в `docs/superpowers/specs/2026-12-08-calculator-scene/`).

## Global Constraints

- Цена, итог, состав шагов, геометрия и материалы 3D, паспорт, заявка не меняются: при тех же вводах те же числа.
- Все существующие id остаются (скрипт страницы, модули, тесты на них опираются).
- Без вставок и при том же размере холста кадр 3D совпадает с сегодняшним: 0 px разницы.
- Новых сетевых запросов до первого действия клиента нет (сверка числа запросов до/после).
- В новом тексте нет « — », только « - ». Переводы строк LF.
- После правки скриптов `node scripts/stamp_assets.js`; тесты `node --test tests/*.test.js` зелёные (сейчас 933/933).
- Стекло: rgba(28,33,30,.62), blur(22px) saturate(1.5), граница 1px rgba(255,255,255,.09), верхний блик inset 0 1px 0 rgba(255,255,255,.07), тень 0 10px 34px; глубокие панели rgba(24,28,26,.78). Акцент #a9d1c2, зелёная кнопка #33644f → #2a5446, тёплое предупреждение #f0a77f. Заголовки Unbounded (var(--font-display)), текст Montserrat.
- Кривые: появление cubic-bezier(0.23,1,0.32,1), лист cubic-bezier(0.32,0.72,0,1), нажатие scale(0.97) 160 мс; reduced-motion и reduced-transparency уважаются.
- Граница телефона: ≤ 900 px.
- Ничего не пушится и не публикуется без слова владельца. Остановки после этапов 1, 2, 3: показать владельцу и ждать.

## Review Focus

1. Длинные названия (изделие «Столешницы в ванную», камень «Dark Emperador Tureckii», «Подгиб камнем») в плашках и карточках: обрезаются многоточием, не ломают ряд и не наезжают на кнопки.
2. Светлый свет «Студия»/«День» за стеклом: текст плашек и дока читается (затемнения сверху и снизу экрана есть при любом свете).
3. Телефон 320-360 px и поле размера в фокусе с открытой клавиатурой: поле не уходит под клавиатуру и под нижнюю строку цены.
4. Переход компьютер ↔ телефон (поворот планшета, ширина окна) посреди шага: шаг, выбор и вводы сохраняются, 3D перекадрируется по новым вставкам.
5. Нет WebGL: вместо 3D спокойный фон со снимком камня и строкой «3D недоступно на этом устройстве», панели, цена и итог работают.

---

## Этап 1. Сцена и панели

### Task 1: кадрирование со вставками и предел точек холста

**Files:**
- Modify: `visualizer/camera-framing.js` (новые чистые функции)
- Modify: `visualizer/three-scene.js` (`resize()`, новый `setFocusInsets`, экспорт)
- Test: `tests/visualizer-camera-preset-tracker.test.js` не трогать; новые тесты в `tests/visualizer-scene.test.js`

**Interfaces:**
- Produces: `CameraFraming.focusFrame({ width, height, insets: { top, right, bottom, left } }) -> { aspect, offsetX, offsetY }`: соотношение сторон свободного прямоугольника и сдвиг центра в css-пикселях (offsetX = центр всего холста по x минус центр свободного по x, со знаком для `camera.setViewOffset(width, height, offsetX, offsetY, width, height)`).
- Produces: `CameraFraming.canvasPixelRatio({ dpr, width, height }) -> number` = `min(dpr, 2, sqrt(3.2e6 / (width*height)))`, не меньше 1.
- Produces: `ThreeScene.setFocusInsets(insets)`: запоминает вставки, вызывает `resize()`; `resize()` ставит pixelRatio через `canvasPixelRatio`, при ненулевых вставках `fitCamera` получает `aspect` свободной части и камера получает `setViewOffset`, при нулевых - `clearViewOffset()` и прежний путь.

- [ ] **Step 1: тесты**
  - `focusFrame` без вставок на 1440×900 → `{ aspect: 1.6, offsetX: 0, offsetY: 0 }`.
  - `focusFrame` 1440×900, `right: 440, bottom: 96` → `aspect` = 1000/804, `offsetX` = 220, `offsetY` = 48.
  - `focusFrame` телефон 390×844, `top: 64, bottom: 514` → `aspect` = 390/266, `offsetX` = 0, `offsetY` = 225.
  - `canvasPixelRatio({ dpr: 2, width: 1440, height: 900 })` ≈ 1.571 (±0.001); `({ dpr: 3, width: 390, height: 844 })` = 2; `({ dpr: 1, width: 3840, height: 2160 })` = 1.
  - Разметка: в `three-scene.js` есть `setFocusInsets` в экспорте и `setViewOffset`/`clearViewOffset`.
- [ ] **Step 2:** запустить `node --test tests/visualizer-scene.test.js`, ожидать падение «focusFrame is not a function».
- [ ] **Step 3:** реализовать функции и `setFocusInsets`.
- [ ] **Step 4:** тесты зелёные; весь набор зелёный; `node scripts/stamp_assets.js`.
- [ ] **Step 5:** проверка кадра: скрипт `scripts/ui-check/scene_frames.py` (новый, python playwright, как прежние сверки 3D) снимает iso/top/front при прежнем размере холста без вставок на ветке и на `origin/rate-catalog-subcategories` (через `git archive` во временную папку): разница 0 px.
- [ ] **Step 6:** commit «scene: 3D framing into the free part of the screen».

### Task 2: оболочка компьютера

**Files:**
- Modify: `sayanmramor-calculator.html` (разметка вокруг `.configurator`, CSS, скрипт вставок)
- Test: `tests/calculator-markup.test.js`

**Interfaces:**
- Consumes: `ThreeScene.setFocusInsets` (Task 1).
- Produces: контейнеры `.scene-stage` (внутри `#viewerPanel` и `.viewer-canvas-wrap`), `.scene-top` (плашки), `.scene-panel` (внутри `#stepProgress`, `#stepViewport`, `#stepNav`), `.scene-cost` (внутри `#priceOut`, `#warningOut`, `#breakdown`, `#remainderOut`, `#infoBlock`, `#priceRegionNote`, `#updatedAtOut`, `#ctaBtn`), `.scene-dock` (кнопки `[data-view]`, `#viewerEdge`, `#viewerDims`, `#viewerReset`, `[data-room]`, `#viewerFacades`); класс `.scene-glass`; функция страницы `updateSceneInsets()`.

- [ ] **Step 1: тесты** (по образцу «the fitting window in the «Студия» look» в том же файле: вытащить правило по селектору и проверить свойства)
  - каждый перечисленный id стоит внутри своего контейнера (порядок тегов в разметке);
  - есть запасной вид `.scene-nogl` и строка «3D недоступно на этом устройстве»;
  - `.scene-stage` `position: fixed` и `inset: 0`; `.scene-glass` с `backdrop-filter` из Global Constraints;
  - `.scene-panel` ширина 404px; `@media (max-width: 900px)` есть;
  - `updateSceneInsets` вызывает `setFocusInsets`, и есть `ResizeObserver` на `.scene-panel`;
  - нет « — » в новом тексте (сравнение с текстом на `origin` не нужно: проверить, что строк с « — » не прибавилось, по списку новых классов `scene-`).
- [ ] **Step 2:** тесты падают.
- [ ] **Step 3:** перестроить разметку и CSS:
  - шапка сайта заменяется плашками (`.scene-top`): «САЯНМРАМОР Калькулятор» (ссылка на сайт), плашка изделия, плашка камня, справа `#viewerPhoto` и `#viewerAr` (их вид - стеклянные пилюли), круглая «≡» открывает меню с ссылками сегодняшнего `#siteNav`;
  - `h1`/подзаголовок страницы остаются для поисковиков и чтения с экрана (visually-hidden);
  - панель шага, карточка цены («Из чего цена» раскрывает `#breakdown`, `#remainderOut`, `#infoBlock`, сноску, дату), док видов и света - по спецификации;
  - подсказка «Крутите изделие…» один раз, уходит после первого `pointerdown` на холсте;
  - нет WebGL (`webgl-support.js` говорит «нет»): в `.scene-stage` фото выбранного камня под тёмной вуалью и строка «3D недоступно на этом устройстве», панели работают;
  - затемнения сверху и снизу экрана в `.scene-stage::after`.
- [ ] **Step 4:** тесты и набор зелёные, stamps.
- [ ] **Step 5:** снимки 1440×900 и 1280×800 на шагах «Размеры» и «Итог» для Г-образной столешницы (скрипт `scripts/ui-check/scene_shots.py`, параметры: ширина, высота, изделие, шаг, свет); сверить с концептом `concept-a.html?d=d&s=sizes`.
- [ ] **Step 6:** commit «scene: desktop shell: full-screen 3D, glass top bar, step panel, price card, dock».

### Task 3: телефон: лист и нижняя строка

**Files:**
- Create: `scene-sheet.js` (чистая логика снапа, UMD как другие модули)
- Modify: `sayanmramor-calculator.html`
- Test: `tests/scene-sheet.test.js` (новый), `tests/calculator-markup.test.js`

**Interfaces:**
- Produces: `SceneSheet.snap({ y, velocity, low, high }) -> 'low' | 'high'`: флик быстрее 0.5 px/мс решает по направлению, иначе ближайшая высота.
- Produces: `SceneSheet.stepHeight(stepId) -> 'low' | 'high'`: `material` и `additionalWorks` → `'high'`, остальные → `'low'`.

- [ ] **Step 1: тесты**: `snap` с `velocity: -0.8` (вверх) у низкой точки → `'high'`; `velocity: 0.1`, `y` ближе к `low` → `'low'`; `stepHeight('material')` → `'high'`, `stepHeight('dimensions')` → `'low'`; разметка: есть `.scene-sheet-grab`; `#priceOut` в странице один (на телефоне сама `.scene-cost` встаёт нижней строкой листа, копии нет); в правиле нижней строки есть `env(safe-area-inset-bottom)`.
- [ ] **Step 2:** падают.
- [ ] **Step 3:** на ≤ 900 px: `.scene-panel` становится листом (две высоты: низкая - верх листа на 52% высоты экрана, высокая - 72 px от верха), ручка тянется (pointer capture, один палец, сопротивление за краями), док видов и свет над листом (в доке ещё круглая «У себя в комнате», если AR есть), плашка «камень + изделие» и круглые «фото», «≡» сверху; нижняя строка: цена + площадь и «Далее →»; нажатие на цену открывает «Из чего цена» листом. При фокусе поля размера лист поднимается в высокую точку и поле прокручивается в видимую часть над нижней строкой (`visualViewport`).
- [ ] **Step 4:** зелёные, stamps.
- [ ] **Step 5:** снимки 390×844 и 320×640 (шаги «Размеры», «Камень», «Итог»); проверка Review Focus 3: на 320×640 фокус в «Ширина крыла» - поле видно целиком над нижней строкой.
- [ ] **Step 6:** commit «scene: phone sheet with two heights, sticky price and Next».

### Остановка 1
- [ ] Набор зелёный; сверка кадра 0 px (Task 1 Step 5); запросы до первого действия = как на `origin`; все изменённые файлы LF.
- [ ] Собрать лист снимков «было / стало» (компьютер и телефон), показать владельцу, ждать его слова.

## Этап 2. Шаги

### Task 4: полоска шагов, подписи, форма и тип

**Files:** Modify `sayanmramor-calculator.html`; Test `tests/calculator-markup.test.js`, `tests/step-engine.test.js` (не менять ожидания `STEP_LABELS`)

**Interfaces:**
- Consumes: `renderStepProgress(progress)` (сегодняшняя функция) - переписывается вид, не правила.
- Produces: полоска `.scene-rail` из M кнопок (`aria-label` = подпись шага, `aria-current="step"` у текущей, `disabled` у закрытых); счётчик «ШАГ N ИЗ M» и «Далее: <подпись>»; подпись шага `material` в новом виде «Камень» (через объект подписей вида, `STEP_LABELS` в `step-engine.js` не трогать).

- [ ] **Step 1: тесты**: счётчик и число сегментов строятся из длины списка шагов `progress` (в коде `renderStepProgress` нет числа 7), подоконник даёт 6 сегментов, столешница 7 (проверка на модели `StepEngine`); строка «Далее: » строится из подписей вида; карточки формы - строки `.scene-row` с иконкой вида сверху, кружком выбора и тем же `data-shape-value`.
- [ ] **Step 2-4:** падение, реализация (строки формы и типа по спецификации; второй вопрос ступеней под строками), зелёные, stamps.
- [ ] **Step 5:** снимки шагов «Форма» (столешница) и «Тип» (лестница, ступени с подступенками).
- [ ] **Step 6:** commit «scene: step rail, Форма and Тип as rows».

### Task 5: камень в панели

**Files:** Create `stone-grid.js`; Modify `sayanmramor-calculator.html`, `material-picker.js` (только экспорт, если `filterAndSort` ещё не наружу); Test `tests/stone-grid.test.js`, `tests/material-picker.test.js`

**Interfaces:**
- Consumes: `MaterialPicker.filterAndSort(stones, opts)`.
- Produces: `StoneGrid.page({ stones, query, category, shown }) -> { items, more }`: фильтр по поиску и виду камня, первые `shown` штук (порция 24), `more` - есть ли ещё. Выбранный камень всегда первым, если подходит под фильтр.
- Produces: на странице сетка `.scene-stones` в шаге «Камень»: поиск, кнопки видов (из категорий каталога, «Все» первой), фото 3 в ряд (на телефоне тоже 3), догрузка по прокрутке (IntersectionObserver), «Все фильтры» открывает `#pickerOverlay`; нажатие на фото выбирает через тот же `handleMaterialSelected`, кнопка в углу открывает «Шторку».

- [ ] **Step 1: тесты**: `page` с `shown: 24` на 100 камнях → 24 и `more: true`; поиск «calacatta» находит только Calacatta; выбранный камень первым; `category: 'Мрамор'` оставляет только мрамор.
- [ ] **Step 2-4:** падение, реализация, окно `#pickerOverlay` в тёмном виде (стекло, те же фильтры), зелёные, stamps.
- [ ] **Step 5:** снимки; проверка Review Focus 1 на «Dark Emperador Tureckii».
- [ ] **Step 6:** commit «scene: stones as a grid in the panel, dark picker window».

### Task 6: размеры и кромка

**Files:** Modify `sayanmramor-calculator.html`, `dimension-diagram.js` (заливка детали фото камня: необязательный параметр `fillImage`); Test `tests/dimension-diagram.test.js`, `tests/calculator-markup.test.js`

**Interfaces:**
- Produces: `DimensionDiagram` принимает `fillImage` (url): деталь залита узором с этим фото и бликом сверху, без него - как сейчас.
- Produces: поля размеров `.scene-field` (крупные цифры, «мм», кнопки +/- с шагом как у сегодняшних полей), подписи групп («Основная часть», «Крыло», …) из сегодняшних подписей.

- [ ] **Step 1: тесты**: без `fillImage` вывод схемы совпадает с сегодняшним (тот же снимок строки SVG); с `fillImage` есть `<pattern` и `<image href="<url>"`; кромка - карточки `.scene-edge` 2 в ряд с теми же `EDGE_TYPES` и рисунком профиля.
- [ ] **Step 2-4:** падение, реализация, зелёные, stamps.
- [ ] **Step 5:** снимки «Размеры» для прямой, Г, П, подоконника, камина; «Кромка».
- [ ] **Step 6:** commit «scene: sizes with the stone in the diagram, edge cards».

### Task 7: доп. работы и опции

**Files:** Modify `sayanmramor-calculator.html`; Test `tests/calculator-markup.test.js`, `tests/additional-works-integration.test.js` (ожидания не меняются)

- [ ] **Step 1: тесты**: у каждого `.work-item` есть знак «добавлено» `.scene-added`, видимый по тому же условию, что сегодняшний выбор; опции - `input type="checkbox"` с классом `.scene-switch`, ids те же.
- [ ] **Step 2-4:** падение, реализация (вид по спецификации), зелёные, stamps.
- [ ] **Step 5:** снимки с раскрытой раковиной и с отверстиями.
- [ ] **Step 6:** commit «scene: extras as an accordion, options as switches».

### Task 8: итог и цена

**Files:** Modify `sayanmramor-calculator.html`; Test `tests/result-lead.test.js` (ожидания не меняются), `tests/calculator-markup.test.js`

- [ ] **Step 1: тесты**: `#resultHero` в панели шага с фото камня; на шаге `review` у корня класс, скрывающий `.scene-cost`; `#warningOut` внутри `.scene-cost` и стиль предупреждения #f0a77f; на телефоне нижняя строка скрыта на итоге.
- [ ] **Step 2-4:** падение, реализация, зелёные, stamps.
- [ ] **Step 5:** снимки итога (компьютер и телефон); предупреждение о слишком большом размере видно в карточке цены.
- [ ] **Step 6:** commit «scene: result in the panel, price card with warnings».

### Остановка 2
- [ ] Набор, кадр 0 px, запросы, LF. Лист снимков всех шагов, показать владельцу, ждать.

## Этап 3. Изделия и проверка всего

### Task 9: сетка изделий и первый заход

**Files:** Modify `sayanmramor-calculator.html`; Test `tests/calculator-markup.test.js`, `tests/url-bootstrap.test.js` (ожидания не меняются)

- [ ] **Step 1: тесты**: `#productGrid` внутри окна `.scene-products` (стекло, 5 в ряд на компьютере, 2 на телефоне); без выбранного изделия окно открыто, заголовок «Что будем считать?»; плашка изделия открывает и закрывает окно (Escape закрывает).
- [ ] **Step 2-4:** падение, реализация, зелёные, stamps.
- [ ] **Step 5:** снимки: первый заход, смена изделия посреди расчёта.
- [ ] **Step 6:** commit «scene: product grid from the top chip, first visit».

### Task 10: все изделия и края

**Files:** `scripts/ui-check/scene_all.py` (новый), правки по находкам в `sayanmramor-calculator.html`

- [ ] **Step 1:** скрипт проходит все 10 изделий по всем шагам до итога на 1440×900 и 390×844 при свете «Студия» и «Вечер», снимает каждый шаг, собирает листы; ошибок в консоли 0.
- [ ] **Step 2:** проверить Review Focus 2, 4, 5: читаемость над «Студией»; смена ширины окна 1440 → 800 → 1440 посреди шага «Размеры» сохраняет шаг и вводы; запуск с выключенным WebGL (`--disable-webgl`) показывает запасной фон и рабочую цену.
- [ ] **Step 3:** ссылка паспорта (`url-bootstrap`) восстанавливает изделие и открывает итог в новом виде; AR-подсказки, «Примерить на фото», цвет фасадов на своих местах.
- [ ] **Step 4:** свет по умолчанию - по ответу владельца (вопрос в спецификации); если ответа нет, остаётся «Студия».
- [ ] **Step 5:** каждая находка: тест, который её ловит, затем правка; набор зелёный.
- [ ] **Step 6:** commit «scene: every product through every step».

### Task 11: финальная проверка

- [ ] Набор зелёный; сверка кадра 0 px; запросы до первого действия как на `origin`; LF во всех изменённых файлах; stamps свежие.
- [ ] Цены: для 10 изделий с одинаковыми вводами цена и строки итога совпадают с `origin` (скрипт снимает текст `#priceOut` и `#resultLines` в обеих версиях).
- [ ] Общий обзор ветки (review-package), находки по правилам executing-plans.
- [ ] Память и handoff обновлены.

### Остановка 3
- [ ] Лист снимков, показать владельцу. Публикация только по его слову.
