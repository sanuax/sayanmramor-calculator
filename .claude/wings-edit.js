// One-off edit script (2026-11-14): the countertop diagram draws its wings. Exact-string replacements on the page
// (CRLF file: worked on as LF, written back as CRLF).
const fs = require('fs');
const file = 'D:/calculator/.worktrees/rate-catalog-subcategories/sayanmramor-calculator.html';
let s = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
function swap(from, to) {
  if (s.split(from).length !== 2) throw new Error('need exactly one match (' + (s.split(from).length - 1) + '): ' + from.slice(0, 90));
  s = s.replace(from, () => to);
}

// 1. the note «Схема без крыла» is gone: CSS, markup, const, logic
swap(`  /* «Схема без крыла» explains the diagram: right under it, the fields below. */
  #dimShapeNote { margin: -8px auto 16px; text-align: center; }
`, '');
swap(`          <!-- Показывается только для lshape -- диаграмма не рисует крыло
               (не придумываем новую геометрию), только явно оговаривает,
               что это схема главного сегмента. Сразу под схемой, которую
               поясняет (the owner, 2026-10-20). -->
          <div class="dim-note" id="dimShapeNote" hidden>Схема без крыла</div>
`, '');
swap(`  const dimShapeNote = document.getElementById('dimShapeNote');
`, '');
swap(`    // Диаграмма размеров сама не рисует крылья (см. #dimShapeNote в разметке)
    // -- только явно оговаривает, что показан главный сегмент. Только у
    // изделий с шагом «Форма» (столешницы): форма, выбранная у столешницы,
    // остаётся в #productShape и после перехода, например, к ступеням
    // (владелец, 2026-10-20); цена её там уже не учитывает (constructor-state.js).`, `    // Только у изделий с шагом «Форма» (столешницы): форма, выбранная у столешницы,
    // остаётся в #productShape и после перехода, например, к ступеням
    // (владелец, 2026-10-20); цена её там уже не учитывает (constructor-state.js).`);
swap(`    dimShapeNote.hidden = !(hasShape && (isLshape || isUshape));
    dimShapeNote.textContent = isUshape ? 'Схема без крыльев' : 'Схема без крыла';
  }`, `  }`);

// 2. the diagram: a wing branch in updateDimDiagram
swap(`    const plan = !stairs && currentDimLabels.shape ? drawPlanDiagram(l, w) : false;
    dimRectG.style.display = stairs || plan ? 'none' : '';
    dimStairG.style.display = stairs || plan ? '' : 'none';`, `    const plan = !stairs && currentDimLabels.shape ? drawPlanDiagram(l, w) : false;
    // A countertop that is Г- or П-shaped: its plan with the wings (the owner, 2026-11-14).
    const wingShape = !stairs && !plan ? currentWingShape() : null;
    dimRectG.style.display = stairs || plan || wingShape ? 'none' : '';
    dimStairG.style.display = stairs || plan || wingShape ? '' : 'none';`);
swap(`    dimHintEl.hidden = true;
    if (plan) return;
    // Без реальных значений`, `    dimHintEl.hidden = true;
    if (plan) return;
    if (wingShape) {
      drawWingDiagram(l, w, wingShape);
      return;
    }
    document.getElementById('dimSvg').setAttribute('aria-label', 'Схема изделия с размерами длины и ширины');
    // Без реальных значений`);

// 3. the drawing itself
swap(`  // ---- Схема размеров: ступень / лестница --------------------------------`, `  // ---- Схема размеров: столешница с крыльями -----------------------------
  // 'lshape' / 'ushape' for a product that has a shape (the countertops), else null: the shape picked at a
  // countertop stays in #productShape after the client moves to another product (the owner, 2026-10-20).
  function currentWingShape() {
    const product = selectedProductKey ? PRODUCTS[selectedProductKey] : null;
    const shape = productShapeSelect.value;
    return product && product.supportsShapeSelection && (shape === 'lshape' || shape === 'ushape') ? shape : null;
  }
  // The plan from above with the wall on top: the run, the wing (Г) or the two wings (П), every size on
  // the drawing. What is not entered yet shows the field's name (DimensionDiagram.wingLayout).
  function drawWingDiagram(lMm, wMm, shape) {
    const two = shape === 'ushape';
    const wingWidthMm = parseFloat(document.getElementById('wing-width').value) || 0;
    const wingLengthMm = parseFloat(document.getElementById('wing-length').value) || 0;
    const mm = (valueMm, name) => valueMm > 0 ? Math.round(valueMm) + ' мм' : name;
    const layout = DimensionDiagram.wingLayout({
      shape, corner: shapeCornerSelect.value, lengthMm: lMm, widthMm: wMm, wingWidthMm, wingLengthMm,
      texts: {
        length: mm(lMm, currentDimLabels.length), width: mm(wMm, currentDimLabels.width),
        wingWidth: mm(wingWidthMm, two ? 'ширина крыльев' : 'ширина крыла'),
        wingLength: mm(wingLengthMm, two ? 'длина крыльев' : 'длина крыла'),
      },
    });
    let svg = '<polygon points="' + layout.outline.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '" ' + DIAGRAM_STONE + '/>';
    Object.keys(layout.dims).forEach(k => { svg += dimSvg(layout.dims[k]); });
    dimStairG.innerHTML = svg;
    document.getElementById('dimSvg').setAttribute('aria-label', 'Схема: столешница ' + (two ? 'с двумя крыльями' : 'с крылом') + ', вид сверху');
  }

  // ---- Схема размеров: ступень / лестница --------------------------------`);

// 4. every field that changes the drawing redraws it
swap(`  productShapeSelect.addEventListener('change', () => { updateWingVisibility(); calculate(); });
  ['wing-width', 'wing-length'].forEach(id => document.getElementById(id).addEventListener('input', calculate));
  shapeCornerSelect.addEventListener('change', calculate);`, `  productShapeSelect.addEventListener('change', () => { updateWingVisibility(); updateDimDiagram(); calculate(); });
  ['wing-width', 'wing-length'].forEach(id => document.getElementById(id).addEventListener('input', () => { updateDimDiagram(); calculate(); }));
  shapeCornerSelect.addEventListener('change', () => { updateDimDiagram(); calculate(); });`);

fs.writeFileSync(file, s.replace(/\n/g, '\r\n'));
console.log('ok');
