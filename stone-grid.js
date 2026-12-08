// stone-grid.js -- the stones of the «Сцена» calculator as a grid in the step panel
// (2026-12-08, the owner's pick «А «Сцена»»): a search, the kinds of stone, photos three
// in a row, shown in batches as the panel scrolls (not all 1 021 at once). The filter and
// the order are the picker window's own (material-picker.js filterAndSort, sort by colour),
// so the grid and «Все фильтры» show the stones the same way.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./material-picker.js'));
  else root.StoneGrid = factory(root.MaterialPicker);
})(typeof self !== 'undefined' ? self : this, function (MaterialPicker) {
  'use strict';
  const BATCH = 24;

  // stones: the catalogue; query: the search text; category: a kind's key ('marble'),
  // '' for all; shown: how many to show; selectedId: the chosen stone, first if it fits.
  function page({ stones, query, category, shown, selectedId, sortKey }) {
    const list = MaterialPicker.filterAndSort(stones || [], {
      query: (query || '').trim(),
      categories: category ? [category] : [],
      sortKey: sortKey || 'tone-asc',
    });
    const at = selectedId ? list.findIndex(s => s.id === selectedId) : -1;
    if (at > 0) list.unshift(list.splice(at, 1)[0]);
    const count = Math.max(0, shown | 0);
    return { items: list.slice(0, count), more: list.length > count, total: list.length };
  }

  // The kinds of stone for the buttons over the grid: «Все» first, then by how many
  // stones each has, with the catalogue's own labels.
  function kinds(stones) {
    const byKey = new Map();
    (stones || []).forEach(s => {
      if (!s.category) return;
      const kind = byKey.get(s.category) || { key: s.category, label: s.category_label_ru || s.category, count: 0 };
      kind.count += 1;
      byKey.set(s.category, kind);
    });
    const sorted = Array.from(byKey.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ru'));
    return [{ key: '', label: 'Все' }].concat(sorted.map(k => ({ key: k.key, label: k.label })));
  }

  return { page, kinds, BATCH };
});
