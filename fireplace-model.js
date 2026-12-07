// fireplace-model.js
//
// The domain model of «Камины» -- the one place that says what a client
// picks (the kind of fireplace, the shelf and the podium), the sizes a
// master measures (in the order he measures them), the rules they must keep,
// and the stone area. Pure data and functions only: no DOM beyond
// doc.getElementById(id).value / .checked, no geometry objects, no rates.
//
// How a stone fireplace is really made (2026-12-07, the owner: «камины не
// реалистичные, подиум -- не тип, а опция, глубина портала не та, меряют по
// другому»): a factory firebox (cast iron, a glass door) stands in front of
// the wall, and the stone is a casing around it. The master starts from the
// firebox's door -- the opening -- and the casing's overall width, height and
// depth from the wall. The opening's reveals are the firebox's frame, not
// stone. A shelf on top and a podium under the fireplace are options of any
// fireplace. See docs/superpowers/specs/2026-12-07-fireplaces-reference-design.md.
//
// Every stone part is a flat rectangular plate; the area below is the sum of
// the plates' faces, and the geometry (GeometryModel.fireplacePlan) lays out
// exactly these plates, so the area, the cut pieces and the 3D are one number.
// Missing sizes are `null`, not 0: «От низа до проёма» may truly be 0.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.FireplaceModel = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {

  const LENGTH_UNIT = 'мм';
  const AREA_UNIT = 'м²';

  // The size fields, by parameter key -> the page's input id. One input per
  // physical quantity, shared by both kinds of fireplace (the page keeps each
  // kind's own values apart).
  const PARAM_FIELDS = {
    width: 'fireplace-width',
    height: 'fireplace-height',
    depth: 'fireplace-depth',
    openingWidth: 'fireplace-opening-width',
    openingHeight: 'fireplace-opening-height',
    openingBottom: 'fireplace-opening-bottom',
    shelfProjection: 'fireplace-shelf-projection',
    podiumWidth: 'fireplace-podium-width',
    podiumProjection: 'fireplace-podium-projection',
    podiumHeight: 'fireplace-podium-height',
  };
  // The options: checkboxes on the size step.
  const OPTION_FIELDS = { shelf: 'fireplace-shelf', podium: 'fireplace-podium' };

  // Every stone part is a plate this thick.
  const PLATE_THICKNESS_M = 0.03;
  const PLATE_TOLERANCE_M = 1e-9;   // compares sizes entered in whole mm
  // A firebox needs at least this much room from the wall to the stone face.
  const MIN_DEPTH_M = 0.3;
  // Beside and above the opening the stone is at least two plates wide (a
  // narrower strip breaks when it is cut).
  const MIN_STRIP_M = 2 * PLATE_THICKNESS_M;

  // `symbol`: the letter of the size on the diagram; `allowZero`: 0 is a real size.
  function param(key, label, symbol, allowZero) {
    return { key, label, symbol, unit: LENGTH_UNIT, allowZero: !!allowZero };
  }

  // The sizes of every fireplace, in the order the master measures them.
  const BASE_PARAMS = [
    param('width', 'Ширина', 'A'),
    param('height', 'Высота', 'B'),
    param('depth', 'Глубина', 'C'),
    param('openingWidth', 'Ширина проёма', 'W'),
    param('openingHeight', 'Высота проёма', 'H'),
    param('openingBottom', 'От низа до проёма', 'e', true),
  ];

  const OPTIONS = [
    { key: 'shelf', label: 'Каминная полка', params: [param('shelfProjection', 'Вылет полки', 'o')] },
    {
      key: 'podium', label: 'Подиум',
      params: [
        param('podiumWidth', 'Ширина подиума', 'Pw'),
        param('podiumProjection', 'Вылет подиума', 'Pd'),
        param('podiumHeight', 'Высота подиума', 'Ph'),
      ],
    },
  ];

  const FIREPLACE_TYPES = [
    {
      id: 'FIREPLACE-01', key: 'portal', title: 'Каминный портал', desc: 'Классика у стены, топка внутри',
      cameraPreset: 'front',
      areaTitle: 'Площадь камня портала', priceScope: 'каменный портал',
      defaults: { shelf: true, podium: false },
      placeholders: {
        width: 1500, height: 1200, depth: 450, openingWidth: 700, openingHeight: 550, openingBottom: 150,
        shelfProjection: 60, podiumWidth: 1900, podiumProjection: 400, podiumHeight: 100,
      },
    },
    {
      id: 'FIREPLACE-02', key: 'cladding', title: 'Облицовка каминного короба', desc: 'Короб с топкой, часто до потолка',
      cameraPreset: 'front',
      areaTitle: 'Площадь облицовки короба', priceScope: 'облицовку каминного короба',
      defaults: { shelf: false, podium: false },
      placeholders: {
        width: 1600, height: 2600, depth: 500, openingWidth: 700, openingHeight: 550, openingBottom: 500,
        shelfProjection: 60, podiumWidth: 2000, podiumProjection: 400, podiumHeight: 100,
      },
    },
  ];
  // Each kind has one form (the shelf is an option now, not a form): the
  // state and the geometry still ask for a form, as for a facade.
  FIREPLACE_TYPES.forEach(type => {
    type.forms = [{ id: type.key, title: null, params: BASE_PARAMS }];
  });

  // The type ids the configurator used to have: «Подиум камина» was its own
  // type until 2026-12-07 -- an old link or passport opens a portal with the
  // podium on. FIREPLACE-03 stays in the rate catalog as the podium's rate.
  const PODIUM_RATE_ID = 'FIREPLACE-03';
  const LEGACY = { 'FIREPLACE-03': { typeId: 'FIREPLACE-01', options: { podium: true } } };

  const TYPES_BY_ID = {};
  const TYPES_BY_KEY = {};
  FIREPLACE_TYPES.forEach(t => { TYPES_BY_ID[t.id] = t; TYPES_BY_KEY[t.key] = t; });

  function getType(typeId) {
    if (TYPES_BY_ID[typeId]) return TYPES_BY_ID[typeId];
    return LEGACY[typeId] ? TYPES_BY_ID[LEGACY[typeId].typeId] : null;
  }

  // The options an old type id stands for (null for a current one).
  function legacyOptions(typeId) {
    return LEGACY[typeId] ? Object.assign({}, LEGACY[typeId].options) : null;
  }

  function getTypeByKey(key) {
    return TYPES_BY_KEY[key] || null;
  }

  function getForm(type) {
    return type ? type.forms[0] : null;
  }

  function normOptions(options) {
    const o = options || {};
    return { shelf: !!o.shelf, podium: !!o.podium };
  }

  // The sizes asked for: the fireplace's own, then each chosen option's.
  function activeParams(type, options) {
    if (!type) return [];
    const o = normOptions(options);
    return getForm(type).params.concat(...OPTIONS.filter(opt => o[opt.key]).map(opt => opt.params));
  }

  function byId(doc, id) {
    return doc && typeof doc.getElementById === 'function' ? doc.getElementById(id) : null;
  }

  // A size from the page in millimetres -> metres, or null when the field is
  // absent, empty or not a number. A negative number is kept so the check can reject it.
  function readSizeM(doc, fieldId) {
    const el = byId(doc, fieldId);
    const raw = el && el.value !== undefined && el.value !== null ? String(el.value).trim() : '';
    if (raw === '') return null;
    const mm = Number(raw);
    return Number.isFinite(mm) ? mm / 1000 : null;
  }

  // The options ticked on the page (the page sets each kind's defaults when
  // the kind is picked).
  function readOptions(doc) {
    const o = { shelf: false, podium: false };
    Object.entries(OPTION_FIELDS).forEach(([key, id]) => {
      const el = byId(doc, id);
      o[key] = !!(el && el.checked);
    });
    return o;
  }

  // The rules beyond «entered and positive»: `rules` judged once their sizes
  // are entered, `plates` -- whether the stone plates fit -- once all else holds.
  function rulesFor(options) {
    const T = PLATE_THICKNESS_M, eps = PLATE_TOLERANCE_M;
    const rules = [
      {
        key: 'openingWidth', params: ['openingWidth', 'width'],
        message: 'Проём должен быть уже камина.',
        holds: p => p.openingWidth < p.width,
      },
      {
        key: 'openingHeight', params: ['openingBottom', 'openingHeight', 'height'],
        message: 'Проём вместе с высотой от низа должен быть ниже камина.',
        holds: p => p.openingBottom + p.openingHeight < p.height,
      },
      {
        key: 'depth', params: ['depth'],
        message: 'Глубина меньше 300 мм: в камин не поместится топка.',
        holds: p => p.depth >= MIN_DEPTH_M - eps,
      },
    ];
    if (options.podium) {
      rules.push({
        key: 'podiumWidth', params: ['podiumWidth', 'width'],
        message: 'Подиум не может быть уже камина.',
        holds: p => p.podiumWidth >= p.width - eps,
      });
    }
    const plates = [
      {
        key: 'pierWidth', params: ['openingWidth', 'width'],
        message: 'По бокам проёма должно оставаться не меньше 60 мм камня.',
        holds: p => (p.width - p.openingWidth) / 2 >= MIN_STRIP_M - eps,
      },
      {
        key: 'lintelHeight', params: ['openingBottom', 'openingHeight', 'height'],
        message: 'Над проёмом должно оставаться не меньше 60 мм камня.',
        holds: p => p.height - p.openingBottom - p.openingHeight >= MIN_STRIP_M - eps,
      },
    ];
    if (options.podium) {
      plates.push({
        key: 'podiumHeight', params: ['podiumHeight'],
        message: 'Высота подиума не оставляет места для каменных плит толщиной 30 мм.',
        holds: p => p.podiumHeight > T + eps,
      });
      plates.push({
        key: 'podiumProjection', params: ['podiumProjection'],
        message: 'Вылет подиума не оставляет места для каменных плит толщиной 30 мм.',
        holds: p => p.podiumProjection > T + eps,
      });
    }
    return { rules, plates };
  }

  // The sizes must be entered and positive (a zero only where allowed), and
  // keep the rules. Returns what is wrong, never throws: `missing` -- sizes not
  // entered; `violations` -- each { rule, params, message }.
  function checkConstraints(type, form, params, options) {
    if (!type || !form) {
      return { ok: false, missing: [], violations: [{ rule: 'unknownType', params: [], message: 'Не выбран вид камина.' }] };
    }
    const o = normOptions(options);
    const p = params || {};
    const missing = [];
    const violations = [];
    activeParams(type, o).forEach(spec => {
      const v = p[spec.key];
      if (v === null || v === undefined || !Number.isFinite(v)) { missing.push(spec.key); return; }
      if (spec.allowZero ? v < 0 : !(v > 0)) {
        violations.push({
          rule: spec.allowZero ? 'nonNegative' : 'positive', params: [spec.key],
          message: 'Размер «' + spec.label + '» ' + (spec.allowZero ? 'не может быть отрицательным.' : 'должен быть больше нуля.'),
        });
      }
    });
    const { rules, plates } = rulesFor(o);
    const bad = new Set(missing.concat(...violations.map(v => v.params)));
    rules.forEach(r => {
      if (r.params.some(k => bad.has(k))) return;
      if (!r.holds(p)) violations.push({ rule: r.key, params: r.params.slice(), message: r.message });
    });
    if (missing.length === 0 && violations.length === 0) {
      plates.forEach(r => {
        if (!r.holds(p)) violations.push({ rule: r.key, params: r.params.slice(), message: r.message });
      });
    }
    return { ok: missing.length === 0 && violations.length === 0, missing, violations };
  }

  // The stone of the fireplace itself: the face around the opening, two sides
  // as deep as the fireplace, and on top the shelf -- or a top plate.
  function fireplaceArea(p, o) {
    const A = p.width, B = p.height, C = p.depth;
    const top = o.shelf ? (A + 2 * p.shelfProjection) * (C + p.shelfProjection) : A * C;
    return A * B - p.openingWidth * p.openingHeight + 2 * B * C + top;
  }

  // The podium: its top (under the fireplace and in front of it), its front and two sides.
  function podiumArea(p) {
    const D = p.depth + p.podiumProjection;
    return p.podiumWidth * D + p.podiumWidth * p.podiumHeight + 2 * D * p.podiumHeight;
  }

  // The stone areas in m² from sizes in metres: `areaM2` the fireplace (the
  // kind's rate), `podiumAreaM2` the podium (its own rate). Incomplete or
  // invalid sizes -> zeros, never NaN.
  function computeArea(type, form, params, options) {
    const o = normOptions(options);
    const check = checkConstraints(type, form, params, o);
    if (!check.ok) return { complete: false, areaM2: 0, podiumAreaM2: 0, check };
    const fin = a => (Number.isFinite(a) && a > 0 ? a : 0);
    const areaM2 = fin(fireplaceArea(params, o));
    const podiumAreaM2 = o.podium ? fin(podiumArea(params)) : 0;
    return { complete: areaM2 > 0, areaM2, podiumAreaM2, check };
  }

  // The client's fireplace from the page: the kind, its options, and only
  // the sizes the kind and its chosen options ask for. An unknown type -> null.
  function readFireplaceConfig(doc, typeId) {
    const type = getType(typeId);
    if (!type) return null;
    const form = getForm(type);
    const options = Object.assign(readOptions(doc), legacyOptions(typeId) || {});
    const params = {};
    activeParams(type, options).forEach(spec => { params[spec.key] = readSizeM(doc, PARAM_FIELDS[spec.key]); });
    const result = computeArea(type, form, params, options);
    return {
      typeId: type.id, type: type.key, form: form.id, options, params,
      complete: result.complete, areaM2: result.areaM2, podiumAreaM2: result.podiumAreaM2,
      missing: result.check.missing, violations: result.check.violations,
    };
  }

  // What the price covers, as the client reads it.
  function priceNote(type, options) {
    return 'Стоимость указана за ' + type.priceScope + (options && options.podium ? ' с подиумом' : '') + '.';
  }

  // The same configuration as plain data for the Result and the lead: every
  // size under its own name, in millimetres (null where not entered).
  function describeFireplace(config) {
    if (!config) return null;
    const type = getType(config.typeId);
    if (!type) return null;
    const options = normOptions(config.options);
    const round2 = x => Math.round(x * 100) / 100;
    const params = config.params || {};
    return {
      typeId: type.id,
      type: type.key,
      typeLabel: type.title,
      form: getForm(type).id,
      formLabel: null,
      options,
      optionLabels: OPTIONS.filter(opt => options[opt.key]).map(opt => opt.label),
      params: activeParams(type, options).map(spec => {
        const v = params[spec.key];
        return {
          key: spec.key, label: spec.label, symbol: spec.symbol, unit: spec.unit,
          valueMm: v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 1000),
        };
      }),
      complete: !!config.complete,
      areaM2: round2(config.areaM2 || 0),
      podiumAreaM2: round2(config.podiumAreaM2 || 0),
      areaUnit: AREA_UNIT,
      areaTitle: type.areaTitle,
      priceNote: priceNote(type, options),
    };
  }

  // What each size is, behind its «?» on the size step. Lower-case: the line
  // follows the size's name («Глубина: от стены ...»).
  const SIZE_TIPS = {
    width: 'по лицевой стороне, от края до края камня.',
    height: 'от пола (или от верха подиума) до верха камина, без полки.',
    depth: 'от стены до лицевой стороны камня. Топке нужно не меньше 300 мм.',
    openingWidth: 'просвет под дверцу топки по горизонтали, по паспорту топки.',
    openingHeight: 'просвет под дверцу топки по вертикали, по паспорту топки.',
    openingBottom: 'от низа камина до нижнего края проёма; 0 - проём от самого низа.',
    shelfProjection: 'насколько полка выступает за камень вперёд и в стороны.',
    podiumWidth: 'вдоль стены; не меньше ширины камина.',
    podiumProjection: 'насколько подиум выступает вперёд за лицевую сторону камина.',
    podiumHeight: 'от пола до верха подиума.',
  };
  const ALL_PARAMS = BASE_PARAMS.concat(...OPTIONS.map(o => o.params));
  ALL_PARAMS.forEach(p => { p.tip = SIZE_TIPS[p.key] || null; });

  return {
    LENGTH_UNIT, AREA_UNIT, PLATE_THICKNESS_M, MIN_DEPTH_M, MIN_STRIP_M,
    PARAM_FIELDS, OPTION_FIELDS, OPTIONS, BASE_PARAMS, ALL_PARAMS, FIREPLACE_TYPES, PODIUM_RATE_ID,
    getType, getTypeByKey, getForm, legacyOptions, activeParams, readOptions,
    checkConstraints, computeArea, readFireplaceConfig, describeFireplace, priceNote,
  };
});
