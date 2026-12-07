// result-model.js
//
// Pure adapter: constructor state (constructor-state.js) + the pricing
// outcome calculate() already computed -> one plain configuration object
// and one pricing summary. The Result screen renders from these, and
// lead-payload.js serialises the very same objects, so what the client sees
// and what a future backend receives can never drift apart. No DOM access,
// no pricing math of its own -- every number here was already produced by
// constructor-state.js or pricing.js.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.ResultModel = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {

  const FacadeModel = (typeof module !== 'undefined' && module.exports)
    ? require('./facade-model.js')
    : (typeof window !== 'undefined' ? window : globalThis).FacadeModel;
  const FireplaceModel = (typeof module !== 'undefined' && module.exports)
    ? require('./fireplace-model.js')
    : (typeof window !== 'undefined' ? window : globalThis).FireplaceModel;
  // Loaded after this file in the page -- looked up when used.
  const Parts = () => ((typeof module !== 'undefined' && module.exports)
    ? require('./product-parts.js')
    : (typeof window !== 'undefined' ? window : globalThis).ProductParts);

  const RESULT_TITLES = {
    lestnitsa: 'Ваша лестница',
    panno: 'Ваше панно',
    podokonnik: 'Ваш подоконник',
    pol: 'Ваш пол',
    stena: 'Ваша стена',
    fasad: 'Ваш фасад',
    stoleshnitsa_vannaya: 'Ваша столешница',
    stoleshnitsa_kuhnya: 'Ваша столешница',
    stupeni: 'Ваши ступени',
    kaminy: 'Ваш камин',
  };

  function resultTitle(productKey) {
    return (productKey && RESULT_TITLES[productKey]) || 'Ваше изделие';
  }

  const SHAPE_LABELS = { straight: 'Прямая', lshape: 'Г-образная', ushape: 'П-образная' };
  const CORNER_LABELS = { left: 'угол слева', right: 'угол справа' };
  const SINK_LABELS = { overlay: 'накладная', undermount: 'снизу', integrated: 'интегрированная' };
  const HOLE_LABELS = { mixer: 'смеситель', socket: 'розетку', dispenser: 'дозатор' };
  // Same wording as the checkboxes on the "Опции" step.
  const OPTION_LABELS = {
    complexEnabled: 'Сложная форма / фигурный рез',
    polishEnabled: 'Дополнительная полировка',
    lightEnabled: 'Подсветка камня',
    installEnabled: 'Монтаж на объекте',
    measureEnabled: 'Замер на объекте',
    deliveryEnabled: 'Доставка',
  };

  function mToMm(m) {
    return Math.round((m || 0) * 1000);
  }

  function hasArea(part) {
    return !!part && part.widthM > 0 && part.lengthM > 0;
  }

  function areaWork(key, label, part) {
    return { key, label, quantity: null, unit: null, lengthMm: mToMm(part.lengthM), widthMm: mToMm(part.widthM) };
  }

  // One entry per real, priced additional work -- iterates the raw counts
  // (not the single derived sink) so the list matches exactly what
  // ConstructorState.buildPricingInputs() charged for.
  function buildAdditionalWorks(state) {
    const caps = (state.product && state.product.capabilities) || {};
    const works = [];
    if (caps.sinkCutout) {
      ['overlay', 'undermount', 'integrated'].forEach(t => {
        const n = state.sinkCounts[t];
        if (n > 0) works.push({ key: 'sink.' + t, label: 'Мойка - ' + SINK_LABELS[t], quantity: n, unit: 'шт.' });
      });
    }
    if (caps.cooktopCutout && state.cooktopCount > 0) {
      works.push({ key: 'cooktop', label: 'Вырез под варочную панель', quantity: state.cooktopCount, unit: 'шт.' });
    }
    if (caps.holes) {
      ['mixer', 'socket', 'dispenser'].forEach(t => {
        const n = state.holeCounts[t];
        if (n > 0) works.push({ key: 'hole.' + t, label: 'Отверстие под ' + HOLE_LABELS[t], quantity: n, unit: 'шт.' });
      });
    }
    // A wing's own element is named by the wing it stands on: «Левое крыло» / «Правое крыло» on a П,
    // plain «крыло» on a Г.
    const wingExtras = state.wingExtras || { backsplash: [], wallPanel: [], curb: [] };
    const wingName = w => (state.shape === 'ushape' ? (w.side === 'right' ? 'правое крыло' : 'левое крыло') : 'крыло');
    if (caps.curb && state.curbLengthM > 0) {
      works.push({ key: 'curb', label: 'Бортик', quantity: null, unit: null, lengthMm: mToMm(state.curbLengthM) });
    }
    if (caps.curb) wingExtras.curb.forEach(w => works.push({ key: 'curb.wing' + w.slot, label: 'Бортик - ' + wingName(w), quantity: null, unit: null, lengthMm: mToMm(w.lengthM) }));
    if (caps.backsplash && hasArea(state.backsplash)) works.push(areaWork('backsplash', 'Фартук', state.backsplash));
    if (caps.backsplash) wingExtras.backsplash.forEach(w => works.push(areaWork('backsplash.wing' + w.slot, 'Фартук - ' + wingName(w), w)));
    if (caps.wallPanel && hasArea(state.wallPanel)) works.push(areaWork('wallPanel', 'Стеновая панель', state.wallPanel));
    if (caps.wallPanel) wingExtras.wallPanel.forEach(w => works.push(areaWork('wallPanel.wing' + w.slot, 'Стеновая панель - ' + wingName(w), w)));
    if (caps.island) {
      if (hasArea(state.island.standard)) works.push(areaWork('island.standard', 'Остров - прямоугольный', state.island.standard));
      if (hasArea(state.island.figured)) works.push(areaWork('island.figured', 'Остров - фигурный', state.island.figured));
    }
    if (caps.barCounter) {
      if (hasArea(state.barCounter.standard)) works.push(areaWork('barCounter.standard', 'Барная стойка - стандартная', state.barCounter.standard));
      if (hasArea(state.barCounter.complex)) works.push(areaWork('barCounter.complex', 'Барная стойка - сложная', state.barCounter.complex));
    }
    return works;
  }

  function buildMaterial(stone) {
    if (!stone) return null;
    const country = stone.countries && stone.countries[0] && stone.countries[0].label_ru;
    return {
      id: stone.id,
      name: stone.name,
      category: stone.category || null,
      categoryLabel: stone.category_label_ru || null,
      country: country || null,
      available: stone.available !== false,
    };
  }

  // 1 марш, 2 марша, 5 маршей.
  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  // The area of the product as it is cut and priced (its main parts).
  function productAreaOf(state) {
    if (!state.product) return state.dimensions.lengthM * state.dimensions.widthM;
    return Parts().buildJob(state).mainAreaM2;
  }

  // Every step; a stair of several marches also as marches x steps and
  // landings (a straight stair is one march -- nothing more to say).
  function stepsOf(state) {
    const stair = state.productConfig && state.productConfig.lestnitsa;
    const steps = { count: state.stepCount };
    if (stair && stair.marches > 1) {
      Object.assign(steps, { marches: stair.marches, perMarch: stair.stepsPerMarch, landings: stair.landings });
    }
    return steps;
  }

  // The chosen type's own shape sizes, each under the client's name for it.
  const SHAPE_SIZES = {
    'WALL-04': [['wallRadius', 'Радиус стены', s => s.productConfig.stena && s.productConfig.stena.radiusM]],
    'SILL-02': [['sillArm', 'Длина второго плеча', s => s.productConfig.podokonnik && s.productConfig.podokonnik.armLengthM]],
    'SILL-03': [
      ['sillBayDepth', 'Глубина эркера', s => s.productConfig.podokonnik && s.productConfig.podokonnik.bayDepthM],
      ['sillBayFront', 'Передняя сторона эркера', s => s.productConfig.podokonnik && s.productConfig.podokonnik.bayFrontM],
    ],
    'SILL-04': [['sillBayDepth', 'Глубина эркера', s => s.productConfig.podokonnik && s.productConfig.podokonnik.bayDepthM]],
  };

  function shapeSizesOf(state) {
    const id = state.subcategory ? state.subcategory.id : null;
    const out = [];
    (SHAPE_SIZES[id] || []).forEach(([key, label, get]) => {
      const m = state.productConfig ? get(state) : 0;
      if (m > 0) out.push({ key, label, valueMm: mToMm(m) });
    });
    const pc = state.productConfig || {};
    const riserM = pc.stupeni && pc.stupeni.riser ? pc.stupeni.riserHeightM
      : (pc.lestnitsa && pc.lestnitsa.risers ? pc.lestnitsa.riserHeightM : 0);
    if (riserM > 0) out.push({ key: 'riserHeight', label: 'Высота подступенка', valueMm: mToMm(riserM) });
    return out;
  }

  // params:
  //   state            -- ConstructorState.readConstructorState() output
  //   productLabel     -- PRODUCTS[key].label
  //   subcategory      -- { id, label, unit } for the selected 'type' row, or null
  //   edgeTitles       -- { straight: 'Прямая', ... } (the edge cards' own titles)
  //   dimensionLabels  -- { length, width } as shown on the dimensions step
  //   edgeLengthM      -- the length of every open edge the edge is priced on
  //                       (EdgeLength.openEdgeLengthM), 0/absent until measured
  function buildConfiguration({ state, productLabel, subcategory, edgeTitles, dimensionLabels, edgeLengthM }) {
    const product = state.product || {};
    const caps = product.capabilities || {};
    const key = product.key || null;

    const lengthMm = mToMm(state.dimensions.lengthM);
    const widthMm = mToMm(state.dimensions.widthM);
    const labels = dimensionLabels || { length: 'Длина', width: 'Ширина' };

    let shape = null;
    if (caps.supportsShapeSelection) {
      const isL = state.shape === 'lshape';
      const hasWings = isL || state.shape === 'ushape';
      shape = {
        type: state.shape,
        label: SHAPE_LABELS[state.shape] || SHAPE_LABELS.straight,
        corner: isL ? state.corner : null,
        cornerLabel: isL ? (CORNER_LABELS[state.corner] || null) : null,
        wing: hasWings && hasArea(state.wing) ? { lengthMm: mToMm(state.wing.lengthM), widthMm: mToMm(state.wing.widthM), count: isL ? 1 : 2 } : null,
      };
    }

    let edge = null;
    if (caps.supportsEdgeWork && state.edge && state.edge.type) {
      edge = {
        type: state.edge.type,
        label: (edgeTitles && edgeTitles[state.edge.type]) || null,
        lengthM: edgeLengthM > 0 ? edgeLengthM : null,
      };
      if (!edge.label) edge = null;
    }

    // «Фасады»: the type, form, every size under its own name, quantity and
    // cladded area (facade-model.js) -- instead of a generic width x length.
    const facadeConfig = key === 'fasad' && state.productConfig ? state.productConfig.fasad : null;
    const facade = facadeConfig ? FacadeModel.describeFacade(facadeConfig) : null;
    // «Камины»: the same -- the type, a portal's form, every size and the
    // stone area (fireplace-model.js).
    const fireplaceConfig = key === 'kaminy' && state.productConfig ? state.productConfig.kaminy : null;
    const fireplace = fireplaceConfig ? FireplaceModel.describeFireplace(fireplaceConfig) : null;

    let typeInfo = null;
    if (subcategory && subcategory.id && subcategory.label) {
      const qty = state.subcategory && state.subcategory.qty;
      typeInfo = {
        id: subcategory.id,
        label: subcategory.label,
        // A facade's quantity is its own (facade.quantity).
        quantity: !facade && subcategory.unit === 'шт.' && qty > 0 ? qty : null,
      };
    }

    const options = Object.keys(OPTION_LABELS)
      .filter(k => state.options && state.options[k])
      .map(k => ({ key: k.replace(/Enabled$/, ''), label: OPTION_LABELS[k] }));

    return {
      product: { key, label: productLabel || product.label || null, title: resultTitle(key) },
      type: typeInfo,
      shape,
      dimensions: facade || fireplace ? null : {
        lengthMm, widthMm,
        // The product's own area as it is priced (product-parts.js): every
        // step, the wings, the landings, a shaped sill -- not just length x
        // width, which it equals for a plain rectangle.
        areaM2: Math.round(productAreaOf(state) * 100) / 100,
        areaLabel: key === 'stupeni' ? 'Площадь всех ступеней' : (labels.area || 'Площадь'),
        sizeAreaM2: Math.round(state.dimensions.lengthM * state.dimensions.widthM * 100) / 100,
        lengthLabel: labels.length, widthLabel: labels.width,
        // "Размер ступени" / "Размер лестницы" -- the client's own name for
        // this pair of sizes (null: the generic "Размер").
        title: labels.title || null,
      },
      facade,
      fireplace,
      material: buildMaterial(state.stone),
      edge,
      riser: key === 'stupeni' ? !!(state.productConfig && state.productConfig.stupeni && state.productConfig.stupeni.riser) : null,
      steps: state.stepCount ? stepsOf(state) : null,
      // The sizes of the shape beyond length x width that the price counts
      // (a radius wall's radius, a sill's arm or bay, the riser height).
      shapeSizes: shapeSizesOf(state),
      additionalWorksAvailable: !!caps.supportsCountertopExtras,
      additionalWorks: caps.supportsCountertopExtras ? buildAdditionalWorks(state) : [],
      options,
    };
  }

  // outcome is what calculate() ended with:
  //   { kind: 'ok', result }                   -- Pricing.calculatePrice() ok:true
  //   { kind: 'manual', reason, message }      -- price needs a manager
  //   { kind: 'incomplete' }                   -- required inputs missing
  // Lines are only the parts of the existing breakdown that actually carry
  // money: a null rate is 0 contribution (pricing.js), and "0 ₽" would read
  // as "free", so zero lines are dropped rather than shown.
  function summarizePricing(outcome, pricesUpdatedAt) {
    const base = { currency: 'RUB', pricesUpdatedAt: pricesUpdatedAt || null };
    if (!outcome || outcome.kind === 'incomplete') {
      return Object.assign({ status: 'incomplete', total: null, lines: [], nSlabs: null, reason: null, message: null }, base);
    }
    if (outcome.kind !== 'ok' || !outcome.result || !outcome.result.ok) {
      return Object.assign({
        status: 'manual', total: null, lines: [], nSlabs: null,
        reason: outcome.reason || (outcome.result && outcome.result.reason) || null,
        message: outcome.message || null,
      }, base);
    }
    const r = outcome.result;
    const totalRub = Math.round(r.total);
    const shown = lineCandidates(r).filter(c => typeof c.amount === 'number' && c.amount > 0);
    const rubles = roundToTotal(shown.map(c => c.amount), totalRub);
    const lines = shown.map((c, i) => ({ key: c.key, label: c.label, amountRub: rubles[i] }));
    return Object.assign({
      status: 'ok', total: totalRub, lines, nSlabs: r.nSlabs || null, reason: null, message: outcome.message || null,
    }, base);
  }

  // The money lines of a calculation, in the order they are shown (the
  // rates table's own): the amount of each is exact, not yet rounded, and 0
  // or absent when the work is not in the price. Nothing is counted twice:
  // the seams are not in the works line, the works line (the catalog's edge,
  // cuts, holes and element works) is not in anything else, and the measure,
  // the delivery and the unloading are each their own.
  function lineCandidates(r) {
    return [
      { key: 'stone', label: 'Камень', amount: r.subtotal },
      { key: 'fabrication', label: 'Изготовление', amount: r.fabrication },
      { key: 'installation', label: 'Монтаж', amount: r.installation },
      { key: 'polish', label: 'Полировка', amount: r.polish },
      { key: 'lighting', label: 'Подсветка', amount: r.lighting },
      { key: 'seams', label: 'Швы (переполировка)', amount: r.seams && r.seams.amount },
      { key: 'works', label: 'Кромка и дополнительные работы', amount: r.catalogExtras },
      // Parts with their own rates (подступенки).
      { key: 'parts', label: 'Подступенки - работы', amount: r.groupWork },
      { key: 'measure', label: 'Замер', amount: r.measure },
      { key: 'delivery', label: 'Доставка', amount: r.delivery },
      { key: 'unloading', label: 'Разгрузка и расходные материалы', amount: r.unloading },
      // What lifts a total below the minimum order (MISC-07) to it.
      { key: 'minOrder', label: 'Доплата до минимального заказа', amount: r.minOrderApplied ? r.minOrderTopUp : 0 },
    ];
  }

  // Rounds every exact amount to whole rubles so that they add up to
  // totalRub - fixedRub exactly (fixedRub: whole-ruble rows kept apart, e.g.
  // the slabs of the passport). Largest remainder: the rubles the rounding
  // lost or gained go, one each, to the amounts whose exact sums were closest
  // to rounding the other way -- never to a whole-ruble amount.
  function roundToTotal(amounts, totalRub, fixedRub) {
    const rounded = amounts.map(a => Math.round(a));
    let left = totalRub - (fixedRub || 0) - rounded.reduce((s, a) => s + a, 0);
    const step = Math.sign(left);
    const order = amounts.map((a, i) => i).filter(i => amounts[i] !== rounded[i])
      .sort((a, b) => step * ((amounts[b] - rounded[b]) - (amounts[a] - rounded[a])));
    for (let i = 0; left !== 0 && order.length; i = (i + 1) % order.length) {
      rounded[order[i]] += step;
      left -= step;
    }
    return rounded;
  }

  function formatRub(n) {
    return Math.round(n).toLocaleString('ru-RU') + ' ₽';
  }

  function formatArea(m2) {
    return m2.toFixed(2).replace('.', ',') + ' м²';
  }

  function formatWorkDetail(work) {
    if (work.quantity) return work.quantity + ' ' + work.unit;
    if (work.widthMm) return work.lengthMm + ' × ' + work.widthMm + ' мм';
    if (work.lengthMm) return work.lengthMm + ' мм';
    return '';
  }

  // A facade's rows: its form, each size, the quantity and the cladded area
  // (for several pieces: one piece's area x the quantity).
  function facadeSpecs(f) {
    const specs = [];
    if (f.formLabel) specs.push({ key: 'facade.form', label: 'Форма', value: f.formLabel, detail: '' });
    f.params.forEach(p => specs.push({ key: 'facade.' + p.key, label: p.label, value: p.valueMm + ' мм', detail: '' }));
    if (f.quantity !== null) specs.push({ key: 'facade.quantity', label: 'Количество', value: f.quantity + ' ' + f.unit, detail: '' });
    specs.push({
      key: 'facade.area', label: 'Площадь облицовки', value: formatArea(f.areaM2),
      detail: f.quantity > 1 ? formatArea(f.pieceAreaM2) + ' × ' + f.quantityText : '',
    });
    return specs;
  }

  // A fireplace's rows: its options (the shelf, the podium), each size and
  // the stone areas -- the podium's apart, at its own rate.
  function fireplaceSpecs(f) {
    const specs = [];
    if (f.optionLabels && f.optionLabels.length) specs.push({ key: 'fireplace.options', label: 'Опции', value: f.optionLabels.join(', '), detail: '' });
    f.params.forEach(p => specs.push({ key: 'fireplace.' + p.key, label: p.label, value: p.valueMm + ' мм', detail: '' }));
    specs.push({ key: 'fireplace.area', label: f.areaTitle, value: formatArea(f.areaM2), detail: '' });
    if (f.podiumAreaM2 > 0) specs.push({ key: 'fireplace.podiumArea', label: 'Площадь камня подиума', value: formatArea(f.podiumAreaM2), detail: '' });
    return specs;
  }

  // What a facade's price covers (and what the 3D shows only as the image),
  // shown with its sizes: «Стоимость указана за облицовку колонн.»
  function facadeNote(f) {
    return [f.priceNote, f.visualNote].filter(Boolean).join(' ');
  }

  // Display rows for the Result screen: only rows that apply to this
  // product and actually carry a value -- no empty/"-"/null lines.
  function buildResultView(configuration) {
    const c = configuration;
    const specs = [];
    if (c.type) {
      // A facade's type IS the product the client orders («Изделие: Колонны»).
      specs.push({ key: 'type', label: c.facade ? 'Изделие' : 'Тип', value: c.type.label, detail: c.type.quantity ? c.type.quantity + ' шт.' : '' });
    }
    if (c.shape) {
      specs.push({ key: 'shape', label: 'Форма', value: c.shape.label, detail: c.shape.cornerLabel || '' });
    }
    const d = c.dimensions;
    let areaSpec = null;
    if (d) {
      // A plain rectangle: its area beside its sizes. Anything more (every
      // step, the wings, the landings, a shaped sill): the product's own
      // area on its own row, under its own name.
      const plain = d.sizeAreaM2 === undefined || Math.abs(d.areaM2 - d.sizeAreaM2) < 0.005;
      const pair = d.lengthLabel.toLowerCase() + ' × ' + d.widthLabel.toLowerCase();
      specs.push({
        key: 'dimensions', label: d.title || 'Размер',
        value: d.lengthMm + ' × ' + d.widthMm + ' мм',
        detail: plain ? pair + ' · ' + formatArea(d.areaM2) : pair,
      });
      // After the steps / wings it includes (pushed below).
      if (!plain) areaSpec = { key: 'area', label: d.areaLabel || 'Площадь', value: formatArea(d.areaM2), detail: '' };
    }
    if (c.facade) facadeSpecs(c.facade).forEach(s => specs.push(s));
    if (c.fireplace) fireplaceSpecs(c.fireplace).forEach(s => specs.push(s));
    if (c.steps) {
      // A stair with marches: every step, as marches x steps in one march.
      const m = c.steps.marches;
      specs.push({
        key: 'steps', label: 'Количество ступеней', value: c.steps.count + ' шт.',
        detail: m > 1 ? m + ' ' + plural(m, 'марш', 'марша', 'маршей') + ' × ' + c.steps.perMarch + ' ступ. · ' +
          c.steps.landings + ' ' + plural(c.steps.landings, 'площадка', 'площадки', 'площадок') : '',
      });
    }
    (c.shapeSizes || []).forEach(s => specs.push({ key: 'shape.' + s.key, label: s.label, value: s.valueMm + ' мм', detail: '' }));
    if (c.shape && c.shape.wing) {
      const two = c.shape.wing.count === 2;
      specs.push({ key: 'wing', label: two ? 'Крылья' : 'Крыло', value: c.shape.wing.lengthMm + ' × ' + c.shape.wing.widthMm + ' мм', detail: two ? 'длина × ширина, каждое из двух' : 'длина × ширина' });
    }
    if (areaSpec) specs.push(areaSpec);
    if (c.material) {
      const meta = [c.material.categoryLabel, c.material.country].filter(Boolean);
      if (!c.material.available) meta.push('нет в наличии');
      specs.push({ key: 'material', label: 'Материал', value: c.material.name, detail: meta.join(' · ') });
    }
    if (c.edge) {
      specs.push({ key: 'edge', label: 'Кромка', value: c.edge.label, detail: c.edge.lengthM ? c.edge.lengthM.toFixed(2).replace('.', ',') + ' м.п.' : '' });
    }
    if (c.riser !== null) {
      specs.push({ key: 'riser', label: 'Подступенки', value: c.riser ? 'С подступенками' : 'Без подступенков', detail: '' });
    }
    if (c.options.length) {
      specs.push({ key: 'options', label: 'Опции', value: c.options.map(o => o.label).join(', '), detail: '' });
    }

    const works = c.additionalWorksAvailable
      ? c.additionalWorks.map(w => ({ key: w.key, label: w.label, detail: formatWorkDetail(w) }))
      : null;

    return { title: c.product.title, specs, works, note: c.facade ? facadeNote(c.facade) : (c.fireplace ? c.fireplace.priceNote : null) };
  }

  // The Result's «Что вы собрали» (variant B, 2026-10-20, the owner): one card
  // per real step of the product, in the steps' order, each holding what was
  // chosen there and its own way back. A choice whose own step this product
  // does not have (a staircase's shape is set with its sizes) goes to
  // «Размеры». A step left as it was says so in words, never an empty card.
  // A countertop's wing is asked with the sizes, a step's risers with the
  // type, as a stair's are (the owner, 2026-11-14).
  const SPEC_STEPS = {
    type: 'type', 'facade.form': 'type', 'fireplace.form': 'type',
    shape: 'shape', wing: 'dimensions',
    material: 'material', riser: 'type', edge: 'edge', options: 'options',
  };
  const EMPTY_CARDS = { edge: 'Не выбрана', additionalWorks: 'Без дополнительных работ', options: 'Без опций' };

  function buildResultCards(view, steps, stepLabels) {
    const cards = (steps || []).filter(id => id !== 'review').map(stepId => ({
      stepId, label: (stepLabels && stepLabels[stepId]) || stepId, items: [], works: null, empty: null, wide: false,
    }));
    const card = id => cards.find(c => c.stepId === id);
    (view.specs || []).forEach(spec => {
      const target = card(SPEC_STEPS[spec.key] || 'dimensions') || card('dimensions') || cards[0];
      if (target) target.items.push(spec);
    });
    const works = card('additionalWorks');
    if (works) works.works = view.works || [];
    cards.forEach(c => {
      const nothing = c.works ? c.works.length === 0 : c.items.length === 0;
      c.empty = nothing ? (EMPTY_CARDS[c.stepId] || '') : null;
      c.wide = c.works !== null || c.stepId === 'options' || c.items.length > 2;
    });
    // Short cards go two to a row; one left alone between long ones spans the row.
    let alone = null;
    cards.forEach(c => {
      if (c.wide) { if (alone) alone.wide = true; alone = null; }
      else alone = alone ? null : c;
    });
    if (alone) alone.wide = true;
    return cards;
  }

  // Edit shortcuts: every real step of this product except the Result
  // itself, in the product's own step order (step-engine.js).
  function buildEditTargets(steps, stepLabels) {
    return (steps || [])
      .filter(id => id !== 'review')
      .map(id => ({ stepId: id, label: (stepLabels && stepLabels[id]) || id }));
  }

  return {
    RESULT_TITLES,
    resultTitle, buildConfiguration, summarizePricing, lineCandidates, roundToTotal, buildResultView, buildResultCards, buildEditTargets,
    formatRub, formatWorkDetail,
  };
});
