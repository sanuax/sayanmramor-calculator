// One-off edit script (2026-11-14): wing sizes into the sizes step; «Ступени» risers into the type step.
// Exact-string replacements on sayanmramor-calculator.html (CRLF file: worked on as LF, written back as CRLF).
const fs = require('fs');
const file = 'D:/calculator/.worktrees/rate-catalog-subcategories/sayanmramor-calculator.html';
let s = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
function swap(from, to) {
  if (s.split(from).length !== 2) throw new Error('need exactly one match (' + (s.split(from).length - 1) + '): ' + from.slice(0, 90));
  s = s.replace(from, () => to);
}

// 1. the wing fields leave the «Форма» step ...
swap(`        <div class="field-row" id="wingField" style="margin-top:14px;display:none">
          <div class="field-unit">
            <span class="unit-label" id="wingWidthLabel">Крыло, ширина</span>
            <input type="number" inputmode="numeric" id="wing-width" min="0" step="1" placeholder="600">
            <span class="unit">мм</span>
          </div>
          <div class="field-unit">
            <span class="unit-label" id="wingLengthLabel">Крыло, длина</span>
            <input type="number" inputmode="numeric" id="wing-length" min="0" step="1" placeholder="1000">
            <span class="unit">мм</span>
          </div>
        </div>
        <select id="shape-corner" style="margin-top:8px;display:none">
          <option value="left">Угол слева</option>
          <option value="right">Угол справа</option>
        </select>
`, '');
// ... and come to the sizes, under the length and the width.
swap(`          <!-- «Фасады»: the chosen form's own sizes, each under its own name
               (facade-model.js) -- only that form's fields are shown. -->`, `          <!-- A countertop's wing (the second segment of an L or U form) and the corner of the L: asked with the
               other sizes (the owner, 2026-11-14), only for «Г-образная» / «П-образная» (updateWingVisibility). -->
          <div class="dim-fields" id="wingField" style="margin-top:12px;display:none">
            <div class="field-unit"><span class="unit-label" id="wingWidthLabel">Крыло, ширина</span><input type="number" inputmode="numeric" id="wing-width" min="0" step="1" placeholder="600"><span class="unit">мм</span></div>
            <div class="field-unit"><span class="unit-label" id="wingLengthLabel">Крыло, длина</span><input type="number" inputmode="numeric" id="wing-length" min="0" step="1" placeholder="1000"><span class="unit">мм</span></div>
            <select id="shape-corner" style="display:none;grid-column:1 / -1">
              <option value="left">Угол слева</option>
              <option value="right">Угол справа</option>
            </select>
          </div>
          <!-- «Фасады»: the chosen form's own sizes, each under its own name
               (facade-model.js) -- only that form's fields are shown. -->`);

// 2. the «Подступенок» step is gone: its section ...
{
  const from = s.indexOf(`    <!-- 'riser' -- stupeni-only. A real checkbox writing to`);
  const to = s.indexOf(`    <section class="step" id="edgeWork" data-step-id="edge"`);
  if (from < 0 || to < from) throw new Error('riser section');
  s = s.slice(0, from) + s.slice(to);
}
// ... its checkbox lives with the stair's, under the type cards.
swap(`          <!-- Real field constructor-state.js reads (productConfig.lestnitsa.risers); the cards above drive it. -->
          <input type="checkbox" id="stair-risers" hidden>`, `          <!-- Real fields constructor-state.js reads (productConfig.lestnitsa.risers; productConfig.stupeni.riser for
               «Ступени»); the cards above drive them. -->
          <input type="checkbox" id="stair-risers" hidden>
          <input type="checkbox" id="stupeni-riser" hidden>`);
swap(`          <!-- «Высота подступенка»: the riser's own size -- in this step for a
               «+ подступенки» stair, moved to the «Подступенок» step for
               «Ступени» (placeRiserHeightField). Required once risers are on. -->`, `          <!-- «Высота подступенка»: the riser's own size, with the sizes -- for a «+ подступенки» stair and for
               «Ступени» with risers (placeRiserHeightField). Required once risers are on. -->`);

// 3. script
swap(`  const riserDimsHost = riserHeightField.parentNode;
  const riserStepHost = document.getElementById('riserStepHost');
`, '');
swap(`    wingField.style.display = isLshape || isUshape ? '' : 'none';
    shapeCornerSelect.style.display = isLshape ? '' : 'none';
`, '');
swap(`    const hasShape = !!(product && product.supportsShapeSelection);
`, `    const hasShape = !!(product && product.supportsShapeSelection);
    // The wing fields are in the sizes step now, which every product shares: only a product with a shape shows them.
    wingField.style.display = hasShape && (isLshape || isUshape) ? '' : 'none';
    shapeCornerSelect.style.display = hasShape && isLshape ? '' : 'none';
`);
swap(`  // On the document: «Высота подступенка» moves to the «Подступенок» step for «Ступени».
`, '');
swap(`      // This step's own shape sizes; «Ступени» ask the riser height on the
      // «Подступенок» step.
      return currentMissingSizes().filter(k => k !== 'riserHeight' || selectedProductKey !== 'stupeni').length === 0;
    }
    if (stepId === 'riser') {
      return !stupeniRiserBox.checked || (parseFloat(riserHeightInput.value) || 0) > 0;
    }`, `      // This step's own shape sizes, and the riser height once risers are chosen (a stair's or a step's).
      return currentMissingSizes().length === 0;
    }`);
swap(`    // (the riser, RISER-00, has its own question, see the 'riser' step).`, `    // (the riser, RISER-00, has its own question under the cards).`);
swap(`    if (productKey === 'lestnitsa') {
      stairRiserField.hidden = false;
      stairRiserGrid.innerHTML = '';
      RISER_CARDS.forEach(r => stairRiserGrid.appendChild(choiceCard(r, () => { stairRisersInput.checked = r.value; applyTypeSelection(true); })));
    }
    typeCardIndex = 0;
    stairRisersInput.checked = false;`, `    // «Лестницы» and «Ступени» ask the risers right under the type (the owner, 2026-11-14): a stair's own
    // checkbox, a step's own (#stupeni-riser, which the price reads).
    if (productKey === 'lestnitsa' || productKey === 'stupeni') {
      stairRiserField.hidden = false;
      stairRiserGrid.innerHTML = '';
      RISER_CARDS.forEach(r => stairRiserGrid.appendChild(choiceCard(r, () => {
        if (productKey === 'stupeni') {
          stupeniRiserBox.checked = r.value;
          stupeniRiserBox.dispatchEvent(new Event('change', { bubbles: true }));
          markSelected(stairRiserGrid, r.value ? 1 : 0);
        } else {
          stairRisersInput.checked = r.value;
          applyTypeSelection(true);
        }
      })));
    }
    typeCardIndex = 0;
    stairRisersInput.checked = false;
    stupeniRiserBox.checked = false;`);
swap(`    if (!stairRiserField.hidden) markSelected(stairRiserGrid, stairRisersInput.checked ? 1 : 0);`, `    if (!stairRiserField.hidden) markSelected(stairRiserGrid, (selectedProductKey === 'stupeni' ? stupeniRiserBox : stairRisersInput).checked ? 1 : 0);`);
swap(`  // Ступени: «Подступенки» -- те же две карточки, что у лестницы; данные --
  // прежний чекбокс #stupeni-riser (constructor-state.js).
  (function initStupeniRiserCards() {
    const grid = document.getElementById('stupeniRiserGrid');
    const box = document.getElementById('stupeni-riser');
    RISER_CARDS.forEach(r => grid.appendChild(choiceCard(r, () => {
      box.checked = r.value;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      markSelected(grid, r.value ? 1 : 0);
    })));
    markSelected(grid, box.checked ? 1 : 0);
  })();

`, '');
swap(`  // «Высота подступенка»: on the «Подступенок» step for «Ступени» (shown
  // once risers are chosen), on the sizes step for a «+ подступенки» stair.
  function placeRiserHeightField() {
    const stairRisers = selectedProductKey === 'lestnitsa' && stairRisersInput.checked;
    const stepRisers = selectedProductKey === 'stupeni' && stupeniRiserBox.checked;
    const host = selectedProductKey === 'stupeni' ? riserStepHost : riserDimsHost;
    if (riserHeightField.parentNode !== host) host.appendChild(riserHeightField);
    riserHeightField.hidden = !(stairRisers || stepRisers);
  }`, `  // «Высота подступенка»: on the sizes step, shown once risers are chosen (a stair's «+ подступенки»,
  // a step's «С подступенками»).
  function placeRiserHeightField() {
    const stairRisers = selectedProductKey === 'lestnitsa' && stairRisersInput.checked;
    const stepRisers = selectedProductKey === 'stupeni' && stupeniRiserBox.checked;
    riserHeightField.hidden = !(stairRisers || stepRisers);
  }`);
swap(`      if (id === 'stupeni-riser') {
        document.getElementById('stupeniRiserGrid').children[value === '1' ? 1 : 0].click();
        return;
      }`, `      if (id === 'stupeni-riser') {
        if (selectedProductKey === 'stupeni') stairRiserGrid.children[value === '1' ? 1 : 0].click();
        return;
      }`);

fs.writeFileSync(file, s.replace(/\n/g, '\r\n'));
console.log('ok');
