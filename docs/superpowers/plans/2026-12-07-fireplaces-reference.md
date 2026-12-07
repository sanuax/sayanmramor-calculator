# Камины как эталон: план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** камины в калькуляторе по реальному замеру: два вида с одним набором размеров, полка и подиум как опции, схема размеров, реалистичное 3D, подиум по своей ставке.

**Architecture:** `fireplace-model.js` остаётся единственным источником размеров, опций, правил и площади. `GeometryModel.fireplacePlan` строит из них плиты (камень = цена = 3D). Страница только показывает поля и схему, которые даёт модель.

**Tech Stack:** vanilla JS (UMD-модули), three.js, node:test, fake DOM (`tests/helpers/fake-dom.js`).

**Spec:** `docs/superpowers/specs/2026-12-07-fireplaces-reference-design.md`

## Global Constraints
- Плита `PLATE_THICKNESS_M = 0.03`. Все размеры на странице в мм, в модели в метрах. Пустое поле = `null`, ноль только у `openingBottom`.
- Ключи размеров: `width, height, depth, openingWidth, openingHeight, openingBottom, shelfProjection, podiumWidth, podiumProjection, podiumHeight`. id полей: `fireplace-` + kebab-case ключа.
- Флажки опций: `fireplace-shelf`, `fireplace-podium` (checkbox). Если элемента нет, берётся значение вида по умолчанию: портал `shelf: true`, короб `shelf: false`, `podium: false`.
- Виды: `FIREPLACE-01` портал, `FIREPLACE-02` короб. `FIREPLACE-03` — только ставка подиума и старый id (= портал + подиум).
- Тексты интерфейса по-русски, коротко, без формул на странице.
- Исходники хранятся с CRLF: писать с сохранением концов строк; после правок `node scripts/stamp_assets.js`.

## Review Focus
1. Переключение вида туда-обратно: введённые размеры и флажки вида не теряются, размеры другого вида не протекают. Тест в Task 4.
2. Выключенная опция не участвует ни в площади, ни в плитах, ни в цене, даже если её поля заполнены. Тесты в Tasks 1 и 3.
3. `openingBottom = 0`: нет цокольной плиты нулевой высоты. Тест в Task 2.
4. Старый паспорт с `FIREPLACE-03` открывает портал с подиумом, а не пустой шаг. Тест в Task 4.
5. Подиум включён, а его ставки нет: камень посчитан, работа «уточнит менеджер», не 0 ₽. Тест в Task 3.

---

### Task 1: Модель каминов

**Files:** Modify `fireplace-model.js`; rewrite `tests/fireplace-model.test.js`.

**Interfaces — Produces:**
- `FIREPLACE_TYPES` (2 вида), у каждого `forms: [{ id: <key>, title: null, params: BASE }]`, `defaults: { shelf, podium }`, `placeholders` по ключам.
- `PARAM_FIELDS`, `OPTION_FIELDS = { shelf: 'fireplace-shelf', podium: 'fireplace-podium' }`, `OPTIONS = [{ key, label, params }]`, `FORM_FIELD` (как было).
- `getType(id)` (`'FIREPLACE-03'` → портал), `legacyOptions(id) -> { podium: true } | null`, `getTypeByKey`, `getForm(type)`.
- `activeParams(type, options) -> param[]`, `checkConstraints(type, form, params, options)`, `computeArea(type, form, params, options) -> { complete, areaM2, podiumAreaM2, check }`.
- `readFireplaceConfig(doc, typeId) -> { typeId, type, form, options, params, complete, areaM2, podiumAreaM2, missing, violations }`, `describeFireplace(config)` (добавляет `options` и `podiumAreaM2`), `priceNote`.

- [ ] Тесты: площадь портала по умолчанию (1500/1200/450/700/550/150, полка 60): `A·B − W·H + 2·B·C + (A+2o)(C+o)`; без полки `+ A·C`; подиум 1900/400/100: `Pw·(C+Pd) + Pw·Ph + 2·(C+Pd)·Ph` в `podiumAreaM2`, не в `areaM2`. Правила: проём шире камня, стойка < 60 мм, над проёмом < 60 мм, глубина < 300 мм, подиум уже камина, высота подиума ≤ плиты. Выключенная опция: её поля не читаются. `getType('FIREPLACE-03') === портал`.
- [ ] Реализация, прогон `node --test tests/fireplace-model.test.js`.

### Task 2: Геометрия и 3D

**Files:** Modify `visualizer/geometry-model.js` (portal/cladding/podium plates → одна `fireplacePlates`), `visualizer/scene-layout.js`, `visualizer/three-scene.js` (материалы `insert-frame`, `insert-glass`), `visualizer/dimensions-3d.js`; rewrite `tests/fireplace-geometry.test.js`, update `tests/visualizer-dimensions-3d.test.js`.

**Interfaces — Consumes:** Task 1. **Produces:** `fireplacePlan(type, form, params, options) -> { ok, plates[{key,label,group,ownRate,...}], visual[], wallOpening: null, extent, areaM2, podiumAreaM2 }`; плиты подиума `ownRate: 'FIREPLACE-03'`.

- [ ] Тесты: сумма лиц плит = `areaM2 + podiumAreaM2` модели; без цоколя при `openingBottom = 0`; камин стоит на подиуме (низ стоек = `podiumHeight`); `wallOpening === null`; топка внутри глубины камина; рамка и стекло топки в `visual`.
- [ ] Реализация, прогон тестов геометрии и 3D-размеров.

### Task 3: Детали и цена

**Files:** Modify `product-parts.js` (fireplaceJob передаёт `ownRate`), `constructor-state.js` (ставка частей по `ownRate`, вместо жёсткого `'landing'`), `pricing.js` (часть со своей ставкой — по флагу `ownRate`), `product-parts.js` площадки лестниц → `ownRate: 'STAIR-11'`, `rate-catalog.js` (FIREPLACE-03 «Подиум камина»); rewrite `tests/fireplace-parts.test.js`.

- [ ] Тесты: подиум по ставке FIREPLACE-03, остальное по ставке вида; площадки лестниц считаются как раньше; без ставки подиума — «уточнит менеджер».
- [ ] Реализация, прогон тестов деталей, цены, лестниц.

### Task 4: Страница, схема, итог

**Files:** Modify `sayanmramor-calculator.html` (поля, флажки, карточки видов, `drawFireplaceDiagram`, восстановление паспорта), `result-model.js` (строки опций); update `tests/fireplace-product.test.js`, `tests/calculator-markup.test.js`, `tests/result-lead.test.js`.

- [ ] Тесты: поля по модели и в её порядке; флажки показывают и прячут свои поля; схема рисуется для камина; паспорт с FIREPLACE-03 ставит портал и подиум; итог показывает «Полка», «Подиум».
- [ ] Реализация, `node scripts/stamp_assets.js`, полный прогон `node --test tests/*.test.js` и `pytest`.

### Task 5: Проверка в браузере
- [ ] Сборка домена, скриншоты 3D обоих видов с полкой и подиумом и без, схема размеров, ошибки консоли.
