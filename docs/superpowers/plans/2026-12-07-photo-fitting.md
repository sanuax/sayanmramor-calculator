# «Примерить на фото» Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Клиент кладёт выбранный в калькуляторе камень на фото своей кухни/ванной/подоконника по четырём углам и, по желанию, отправляет это фото мастерам прямо из окна примерки; фото нигде не хранится.

**Architecture:** Чистая математика и правила (гомография, выпуклость, кромка, видимость кнопки, поля заявки) в UMD-файле с тестами node; отрисовка WebGL и окно примерки - ES-модули, загружаемые `import()` только по нажатию (как `ar-view.js`). Отправка - через функции формы сайта (`OfferForm.sendLead`) на `lead.php`, который проверяет и вкладывает фото в письмо, ничего не сохраняя. Тексты: политика, новая страница согласия.

**Tech Stack:** vanilla JS (UMD + ES modules), WebGL1/2 без three.js в окне примерки, node:test, PHP 7+ (`lead.php`, без локального PHP - проверка текстом + тестовая заявка на хостинге).

**Spec:** `docs/superpowers/specs/2026-12-07-photo-fitting-design.md` (калькулятор). Исполнитель читает спек целиком.

## Global Constraints

- Два репозитория: калькулятор `D:\calculator\.worktrees\rate-catalog-subcategories` (ветка `rate-catalog-subcategories`), сайт `D:\sayanmramor-site` (ветка `unified-product`). Коммиты локально; **push и публикация только по слову владельца**.
- Концы строк LF во всех новых и изменённых файлах.
- В текстах для людей только « - », никакого длинного тире.
- Ключи изделий: `stoleshnitsa_kuhnya`, `stoleshnitsa_vannaya`, `podokonnik` (в спеке написаны через дефис - верны эти).
- До нажатия «Примерить на фото» страница калькулятора делает те же запросы, что до изменения, и не работает ничего на кадр.
- Фото не пишется в localStorage, sessionStorage, IndexedDB, адрес, ссылку паспорта, PDF паспорта.
- В письмо - только JPEG, собранные из холста: длинная сторона ≤ 2048 px, качество 0.85; имена `foto-s-kamnem.jpg`, `foto-pomeshcheniya.jpg`.
- `lead.php`: поля `photo`, `room`; ≤ 5 МБ каждое; JPEG по `getimagesize`; стороны ≤ 4096; тип и имя ставит сервер; на диск и в журналы не пишет.
- Срок хранения фото в политике и согласии: «до окончания работ по заказу, но не дольше 1 года с даты заявки».
- После изменения JS/CSS - `node scripts/stamp_assets.js` в соответствующем репозитории (метки `?v=` и import map), тест `asset-stamps` зелёный.
- Тесты: калькулятор `node --test tests/`, сайт `node --test tests/`. Полный прогон в конце каждого этапа, между задачами - только свои файлы тестов.
- Визуальные изменения: кадры до/после; 3D студии без нажатия - 0 пикселей разницы.

## Review Focus

- Фото с телефона, снятое вертикально (Exif Orientation 6/8): после чистки метаданных и в примерке оно не должно лечь боком. Тест в Task 4 и в Task 1 (`fitSize` после `createImageBitmap(..., {imageOrientation:'from-image'})` - проверка вручную на iPhone-фото).
- Точки поставлены «бантиком» (самопересечение) или в одну линию: камень не рисуется, подсказка «Углы перепутаны: передвиньте точки», без падения. Тест в Task 1.
- Повторная отправка (двойное нажатие, медленная сеть): одна заявка, кнопка заблокирована до ответа. Тест в Task 7.
- Отправка не удалась (сеть, 429): фото остаётся в окне, текст `OfferForm.SEND_FAILED`, ничего не сохранено в хранилище. Тест в Task 7.
- Камень без фото (`images/no-photo.webp`) или изделие без размеров: кнопки нет / типичные размеры с подписью. Тест в Task 1.

---

## Этап 1. Примерка (показ владельцу после Task 3)

### Task 1: Математика и правила примерки

**Files:**
- Create: `visualizer/photo-fit-math.js` (UMD, `root.PhotoFitMath`)
- Test: `tests/visualizer-photo-fit-math.test.js`

**Interfaces:**
- Produces:
  - `homography(quad: [[x,y]×4]) -> number[9]` - матрица, переводящая единичный квадрат (0,0)(1,0)(1,1)(0,1) в `quad` (порядок: дальний левый, дальний правый, ближний правый, ближний левый).
  - `invert3(m: number[9]) -> number[9] | null`
  - `apply(m, [u,v]) -> [x,y]`
  - `isConvexQuad(quad) -> boolean` (ложь для самопересечения, коллинеарных точек, площади < 1% кадра)
  - `initialQuad(w, h) -> quad` - трапеция в нижней середине: дальний край на 55% высоты, ближний на 80%, ширины 50% и 70% кадра.
  - `edgeBand(quad, { depthMm, thicknessMm }) -> quad` - полоса под ближним краем; высота в пикселях = длина видимой стороны глубины у ближнего края × `thicknessMm / depthMm`, направление - продолжение боковых сторон.
  - `fitSize(w, h, max = 2048) -> { w, h }`
  - `PRODUCTS = ['stoleshnitsa_kuhnya', 'stoleshnitsa_vannaya', 'podokonnik']`
  - `canFitPhoto(productKey, stone) -> boolean` (изделие в списке, у камня есть `image` и это не `images/no-photo.webp`)
  - `TYPICAL = { stoleshnitsa_kuhnya: { lengthMm: 3000, depthMm: 600, thicknessMm: 20 }, stoleshnitsa_vannaya: { lengthMm: 1200, depthMm: 550, thicknessMm: 20 }, podokonnik: { lengthMm: 1500, depthMm: 300, thicknessMm: 20 } }`
  - `directionFor(productKey) -> 'kuhnya' | 'vannaya' | 'podokonniki'`

- [ ] **Step 1: Тесты**

```js
test('homography maps the unit square onto the quad', () => {
  const q = [[100, 300], [700, 310], [900, 600], [20, 580]];
  const m = M.homography(q);
  [[0,0],[1,0],[1,1],[0,1]].forEach((p, i) => {
    const [x, y] = M.apply(m, p);
    assert.ok(Math.abs(x - q[i][0]) < 1e-6 && Math.abs(y - q[i][1]) < 1e-6);
  });
  const back = M.apply(M.invert3(m), q[2]);
  assert.ok(Math.abs(back[0] - 1) < 1e-9 && Math.abs(back[1] - 1) < 1e-9);
});
test('a crossed, flat or tiny quad is refused', () => {
  assert.equal(M.isConvexQuad([[0,0],[10,0],[0,10],[10,10]]), false);   // бантик
  assert.equal(M.isConvexQuad([[0,0],[5,0],[10,0],[5,0.0001]]), false); // в линию
  assert.equal(M.isConvexQuad(M.initialQuad(1000, 800)), true);
});
test('the edge band hangs under the near side, as thick as the stone in perspective', () => {
  const q = [[0,0],[100,0],[100,60],[0,60]];
  const band = M.edgeBand(q, { depthMm: 600, thicknessMm: 20 });
  assert.deepEqual(band[0], [0, 60]); assert.deepEqual(band[1], [100, 60]);
  assert.ok(Math.abs(band[2][1] - 62) < 1e-9);
});
test('the button only for countertops and sills with a stone photo', () => {
  assert.equal(M.canFitPhoto('stoleshnitsa_kuhnya', { image: 'images/aberdeen.webp' }), true);
  assert.equal(M.canFitPhoto('stoleshnitsa_kuhnya', { image: 'images/no-photo.webp' }), false);
  assert.equal(M.canFitPhoto('lestnitsa', { image: 'images/aberdeen.webp' }), false);
  assert.equal(M.fitSize(4032, 3024).w, 2048);
  assert.equal(M.directionFor('podokonnik'), 'podokonniki');
});
```

- [ ] **Step 2:** `node --test tests/visualizer-photo-fit-math.test.js` → FAIL (модуля нет).
- [ ] **Step 3:** Реализовать `visualizer/photo-fit-math.js` по интерфейсу (гомография - стандартное решение 8×8 по четырём парам точек).
- [ ] **Step 4:** Тот же запуск → PASS.
- [ ] **Step 5:** Commit `photo-fit: perspective math and the rules of the fitting`.

### Task 2: Отрисовка камня на фото

**Files:**
- Create: `visualizer/photo-fit-render.js` (ES module)
- Modify: `visualizer/three-scene.js` (экспорт `photoFitInput()`)
- Test: `tests/visualizer-photo-fit-math.test.js` (добавить тест `photoFitInput`, если он чистый), визуальная проверка - харнесс в scratchpad сессии

**Interfaces:**
- Consumes: `PhotoFitMath.homography/invert3/edgeBand/TYPICAL`; `MaterialAdapter.resolveMaterial(stone, bookmatchMode)` (`imageUrl`, `imageCrop`, `patternSizeM`, `bookmatchMode`, тон/экспозиция).
- Produces:
  - `ThreeScene.photoFitInput() -> { productKey, stone, material, thicknessMm, parts: [{ lengthMm, depthMm }], typical: boolean }` - из текущей раскладки изделия (как `arProduct()`): основная часть и крылья; нет введённых размеров → `TYPICAL`, `typical: true`.
  - `createPhotoFitRenderer(canvas) -> { setPhoto(bitmap), setStone(material, image), setParts([{ quad, band, lengthMm, depthMm }]), setMask(canvas | null), setShowStone(bool), render(), toJpegBlob({ withStone: boolean }) -> Promise<Blob>, dispose() }`

- [ ] **Step 1:** Харнесс (scratchpad, Playwright, GPU): открыть калькулятор с выбранной кухней, вызвать рендерер на 3 фото кухонь из `D:\sayanmramor-site` портфолио и 1 ванной, сохранить кадры. Сейчас → падает (модуля нет).
- [ ] **Step 2:** Реализовать рендерер. Шейдер на каждый пиксель четырёхугольника: обратная гомография → (u,v) детали → метры (`u·lengthMm`, `v·depthMm`) → координаты фото камня по `patternSizeM` с зеркалом (bookmatch) как в 3D. Свет: `shade = blur(lum(photo))` (радиус ≈ 1/12 короткой стороны четырёхугольника) / средняя яркость четырёхугольника; `highlight = smoothstep(0.82, 0.97, lum(photo))`; итог `stone·shade` + `highlight·0.6`. Края четырёхугольника сглажены на 1 px. Кромка - тот же камень, рисунок продолжается с ближнего края (как `projection.fold`), чуть темнее (×0.85). Маска: где маска = 1, показывается исходное фото.
- [ ] **Step 3:** `toJpegBlob` собирает JPEG из холста размером `fitSize` (с камнем или без), `canvas.toBlob(..., 'image/jpeg', 0.85)`.
- [ ] **Step 4:** Харнесс → 4 кадра; сравнить: не «наклейка», жилки уходят в перспективу, блики исходной столешницы видны. Студия 3D без нажатия: 0 пикселей разницы с `e3faabb`.
- [ ] **Step 5:** Commit `photo-fit: the stone drawn on the photo in perspective with its light`.

### Task 3: Окно примерки и кнопка

**Files:**
- Create: `visualizer/photo-fit.js` (ES module, окно)
- Modify: `sayanmramor-calculator.html` (кнопка `#viewerPhoto` рядом с `#viewerAr` у строки ~2258, стили, `initViewerPhoto()`/`updateViewerPhoto()` рядом с `initViewerAr`, вызов обновления там же, где `updateViewerAr`), import map через `scripts/stamp_assets.js`
- Test: `tests/calculator-markup.test.js`, `tests/visualizer-photo-fit-math.test.js`

**Interfaces:**
- Consumes: Task 1, Task 2.
- Produces: `openPhotoFit({ input: photoFitInput(), onSend?: (job) => Promise<boolean> }) -> Promise<void>` (закрытие окна); `job = { withPhoto: boolean, getBlobs: () => Promise<{ photo: Blob, room: Blob }> }` - используется в Task 7.

- [ ] **Step 1: Тесты разметки**

```js
test('«Примерить на фото» sits by the AR button, hidden by default, and its code is not loaded before a tap', () => {
  assert.match(html, /<button[^>]*id="viewerPhoto"[^>]*hidden/);
  assert.doesNotMatch(html, /<script[^>]*photo-fit/);
  assert.doesNotMatch(read('visualizer/three-scene.js'), /^import .*photo-fit/m);
  assert.match(html, /import\(['"]\.\/visualizer\/photo-fit\.js['"]\)/);
});
test('the photo is never put in a store', () => {
  const src = read('visualizer/photo-fit.js') + read('visualizer/photo-fit-render.js');
  assert.doesNotMatch(src, /localStorage|sessionStorage|indexedDB|OfferHandoff\.blobs|history\.(push|replace)State/);
});
```

- [ ] **Step 2:** Запуск этих тестов → FAIL.
- [ ] **Step 3:** Кнопка «Примерить на фото» (видна по `PhotoFitMath.canFitPhoto` и наличию WebGL; на компьютере тоже). Окно на весь экран, по шагам из спека: выбор фото (`<input type="file" accept="image/*">`, текст «Фото обрабатывается на вашем устройстве и никуда не загружается. Лучше снимать без людей в кадре.»), `createImageBitmap(file, { imageOrientation: 'from-image' })` + `fitSize`; четыре точки с лупой (круг 120 px, ×2.5, над пальцем), увеличение двумя пальцами и колесом; неверный четырёхугольник → «Углы перепутаны: передвиньте точки»; «+ ещё часть» до 3; ручка высоты кромки; кисти «Вернуть предметы» / «Стереть», размер, «Отменить»; «До / После» (удержание); «Сохранить картинку» (`navigator.share({ files })` если `canShare`, иначе скачивание `sayanmramor-primerka.jpg`); при `typical` подпись «Рисунок по типичным размерам»; закрытие с вопросом «Закрыть? Фото не сохранится» → `bitmap.close()`, `revokeObjectURL`, холсты 0×0, `dispose()`. Кнопка «Отправить мастерам» в этой задаче только если передан `onSend`. Стиль по токенам сайта (углы кнопок 6 px).
- [ ] **Step 4:** Тесты → PASS; `node scripts/stamp_assets.js`; полный `node --test tests/` → PASS; число запросов страницы без нажатия как у `e3faabb`.
- [ ] **Step 5:** Commit `photo-fit: the fitting window and its button (no sending yet)`.
- [ ] **Step 6: ОСТАНОВКА.** Показать владельцу кадры на 3+ кухнях и 1 ванной, на телефоне (эмуляция iPhone) и компьютере. Дальше - только по его слову.

## Этап 2. Отправка и тексты (показ владельцу после Task 7)

### Task 4: Чистка метаданных JPEG и уборка после отправки на сайте

**Files:**
- Create: `D:\sayanmramor-site\js\jpeg-clean.js` (UMD, `root.JpegClean`)
- Modify: `D:\sayanmramor-site\js\offer-form.js` (`sendLead`: чистка JPEG-вложения; после `ok` - `Handoff.blobs.remove('attachment' | 'passport' | 'passport-preview')`), страницы, где подключается `offer-form.js` (+ `jpeg-clean.js` перед ним)
- Test: `D:\sayanmramor-site\tests\jpeg-clean.test.js`, `tests/site.test.js`

**Interfaces:**
- Produces: `JpegClean.strip(buffer: ArrayBuffer) -> ArrayBuffer` - для не-JPEG возвращает тот же буфер; для JPEG удаляет APP1 (Exif, XMP), APP13, COM; оставляет APP0, APP2 (ICC), APP14 и всё со SOS побайтно; если в Exif был Orientation ≠ 1 - вставляет новый минимальный APP1 только с тегом 0x0112.

- [ ] **Step 1: Тесты** (фикстура собирается в тесте: SOI + APP1 Exif с GPS IFD и Orientation 6 + APP0 + DQT + SOS…EOI)

```js
test('GPS and other Exif go, the orientation stays, the picture bytes are the same', () => {
  const out = new Uint8Array(JpegClean.strip(fixture({ gps: true, orientation: 6 })));
  assert.equal(indexOfAscii(out, 'GPS'), -1);
  assert.equal(orientationOf(out), 6);
  assert.deepEqual(tailFromSOS(out), tailFromSOS(fixtureBytes));
});
test('not a JPEG is sent as it is', () => { const pdf = bytes('%PDF-1.7'); assert.equal(JpegClean.strip(pdf), pdf); });
test('after a sent request the attached file and the passport are gone from the browser', async () => { /* fake IndexedDB of offer-handoff tests; ok:true → три remove */ });
test('a failed request keeps the attached file', async () => { /* ok:false → remove не вызван */ });
```

- [ ] **Step 2:** → FAIL. **Step 3:** реализовать. **Step 4:** → PASS, `node scripts/stamp_assets.js`, `node --test tests/` → PASS.
- [ ] **Step 5:** Commit (сайт) `request: the client's JPEG goes without its location; files leave the browser after sending`.

### Task 5: `lead.php` принимает фото

**Files:**
- Modify: `D:\sayanmramor-site\server\lead.php`, `server/README.md`
- Test: `tests/site.test.js` (текстовые проверки исходника: PHP локально нет)

- [ ] **Step 1: Тесты**

```js
test('lead.php takes the room photos only as checked JPEGs and never keeps them', () => {
  const php = read('server/lead.php');
  assert.match(php, /'photo'\s*=>\s*'Фото с камнем'/); assert.match(php, /'room'\s*=>\s*'Фото помещения'/);
  assert.match(php, /MAX_PHOTO\s*=\s*5 \* 1024 \* 1024/);
  assert.match(php, /getimagesize\(/); assert.match(php, /IMAGETYPE_JPEG/); assert.match(php, /4096/);
  assert.match(php, /'foto-s-kamnem\.jpg'/); assert.match(php, /'foto-pomeshcheniya\.jpg'/);
  assert.doesNotMatch(php, /move_uploaded_file|file_put_contents\([^)]*tmp_name|error_log\(/);
  assert.match(php, /клиент сам приложил к заявке/);
});
```

- [ ] **Step 2:** → FAIL. **Step 3:** Добавить в цикл файлов `photo`/`room`: проверка размера, `getimagesize` (тип JPEG, стороны ≤ 4096), иначе строка `«<подпись>: не приложено (не прошло проверку)»`; тип `image/jpeg` и имя - серверные; строка в письме `Фото помещения: во вложении (клиент сам приложил к заявке)`. Обновить шапку-комментарий и README (что приходит, что не хранится). **Step 4:** → PASS.
- [ ] **Step 5:** Commit (сайт) `lead.php: the room photos, checked, only into the letter`.

### Task 6: Политика и отдельное согласие

**Files:**
- Create: `D:\sayanmramor-site\soglasie.html` (по образцу `privacy.html`: шапка, подвал, стили)
- Modify: `privacy.html` (раздел 3, новый пункт 8 «Фото помещения», 6.4, дата редакции), `js/offer-form.js` (обе галочки: «Даю согласие на обработку персональных данных» → ссылка `soglasie.html`; рядом ссылка «Политика конфиденциальности»), `scripts/build_domain.js` (`PAGES`), везде, где перечислена `privacy.html` (тесты страниц, sitemap - по образцу privacy)
- Test: `tests/site.test.js`

- [ ] **Step 1: Тесты**

```js
test('the consent is a page of its own, and every consent box links it', () => {
  const s = read('soglasie.html');
  ['ООО «Саянмрамор»', '9715349460', '1197746382569', 'фотография помещения', 'не дольше 1 года', 'sayan-mramor@yandex.ru', 'privacy.html']
    .forEach(w => assert.ok(s.includes(w), w));
  assert.equal((read('js/offer-form.js').match(/soglasie\.html/g) || []).length, 2);
});
test('the policy tells about the room photo', () => {
  const p = read('privacy.html');
  ['фотография помещения', 'без геоданных', 'только сотрудники', 'отдельного письменного разрешения', 'не дольше 1 года с даты заявки']
    .forEach(w => assert.ok(p.includes(w), w));
  assert.match(p, /Редакция от \d\d\.\d\d\.2026/);
  assert.doesNotMatch(read('soglasie.html'), /—/);   // старые пункты политики не трогаем
});
```

- [ ] **Step 2:** → FAIL. **Step 3:** Тексты по спеку (раздел «Тексты»). **Step 4:** → PASS, полный `node --test tests/` сайта.
- [ ] **Step 5:** Commit (сайт) `privacy: the room photo; the consent as a page of its own`.

### Task 7: «Отправить мастерам» в окне примерки

**Files:**
- Modify: `visualizer/photo-fit.js` (блок отправки), `sayanmramor-calculator.html` (`onSend` в `initViewerPhoto`: ленивая подгрузка `/sayanmramor-site/js/phone-field.js`, `jpeg-clean.js`, `offer-form.js` через `<script>` при первом открытии блока; изделие как в `sendToRequest`; паспорт через `buildPassportFile()` с ожиданием ≤ 10 000 мс)
- Test: `tests/result-lead.test.js` (или новый `tests/photo-fit-send.test.js`)

**Interfaces:**
- Consumes: `openPhotoFit({ onSend })` из Task 3; `OfferForm.leadFields(state, extra)`, `OfferForm.sendLead(win, fields, files)`, `OfferForm.pieceText`, `OfferForm.SEND_FAILED`, `OfferForm.contactProblem(phone, email)`; `PhoneField`; `PhotoFitMath.directionFor`.
- Produces: `PhotoFitMath.sendFiles({ withPhoto, photo, room, passport }) -> [{ key, blob, name }]` (без фото при `withPhoto: false`).

- [ ] **Step 1: Тесты**

```js
test('the request from the fitting: direction by the product, the piece with its link, files only when the box is ticked', () => {
  assert.deepEqual(M.sendFiles({ withPhoto: false, photo: P, room: R, passport: D }).map(f => f.key), ['passport']);
  assert.deepEqual(M.sendFiles({ withPhoto: true, photo: P, room: R, passport: D }).map(f => [f.key, f.name]),
    [['photo', 'foto-s-kamnem.jpg'], ['room', 'foto-pomeshcheniya.jpg'], ['passport', 'passport.pdf']]);
});
test('one tap sends one request; a failure keeps the photo and says so', async () => { /* двойной клик → fetch 1 раз; ok:false → SEND_FAILED, окно открыто */ });
test('the send block: the box «Приложить фото к заявке» on, the consent off and required, the texts as agreed', () => {
  assert.match(src, /Приложить фото к заявке/);
  assert.match(src, /Его увидят только наши мастера, чтобы точнее посчитать изделие\. Фото не публикуется и не передаётся третьим лицам\./);
  assert.match(src, /soglasie\.html/);
  assert.match(src, /Заявка отправлена\. Фото удалено с этой страницы\./);
});
```

- [ ] **Step 2:** → FAIL. **Step 3:** Блок: телефон (`PhoneField`), почта, имя по желанию, галочка «Приложить фото к заявке» (вкл.), согласие (выкл., обязательно), ловушка `website`; кнопка блокируется до ответа; успех → текст «Заявка отправлена. Фото удалено с этой страницы.» и очистка как при закрытии. Убедиться, что `OfferForm.mountAll` в калькуляторе ничего не монтирует. **Step 4:** → PASS; `stamp_assets` в калькуляторе; полный прогон обоих репозиториев.
- [ ] **Step 5:** Commit `photo-fit: «Отправить мастерам» straight from the window`.
- [ ] **Step 6: ОСТАНОВКА.** Показать владельцу отправку (без реального письма) и тексты. Тестовая заявка с фото на его почту - только с его согласия, после выкладки `lead.php`.

## Этап 3. Публикация - только по слову владельца

- [ ] Сайт: push `unified-product` → `master`, сборка домена (`scripts/build_domain.js --calc D:/calculator/.worktrees/rate-catalog-subcategories`, затем `deploy_regru.sh` в фоне, > 10 мин). Калькулятор: push `rate-catalog-subcategories`.
- [ ] Проверка на живом: `lead.php` отвечает `{"ok":false,"error":"method"}` на GET; кнопка на кухне; тестовая заявка с фото (с согласия владельца); `soglasie.html` 200.
- [ ] Владелец: двухфакторный вход на почте; тексты юристу; удаление писем с фото раз в месяц.
