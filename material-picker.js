(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./price-filter.js'));
  } else {
    root.MaterialPicker = factory(root.PriceFilter);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (PriceFilter) {

  function minPricePerM2(stone) {
    const prices = (stone.slabs || [])
      .map(s => s.price_per_m2_rub)
      .filter(p => p !== null && p !== undefined);
    if (prices.length === 0) return null;
    return Math.min(...prices);
  }

  function matchesSearch(stone, query) {
    if (!query) return true;
    return stone.name.toLowerCase().includes(query.toLowerCase());
  }

  function matchesCountryFilter(stone, selected) {
    if (!selected || selected.length === 0) return true;
    return (stone.countries || []).some(c => selected.includes(c.segment));
  }

  function matchesCategoryFilter(stone, selected) {
    if (!selected || selected.length === 0) return true;
    return selected.includes(stone.category);
  }

  // The price a stone's card shows as «от … ₽/м²»: its lowest price per m2 -- none for a
  // stone out of stock (its card shows no price).
  function shownPrice(stone) {
    return stone.available !== false ? minPricePerM2(stone) : null;
  }

  // The price filter ({ from, to }, either end open) by that shown price; a stone
  // without one only while the filter is unset.
  function matchesPriceFilter(stone, range) {
    return PriceFilter.inRange(shownPrice(stone), range);
  }

  function matchesColorFilter(stone, selected) {
    if (!selected || selected.length === 0) return true;
    return (stone.colors || []).some(c => selected.includes(c.segment));
  }

  function sortStones(stones, sortKey) {
    const copy = stones.slice();
    const [field, direction] = (sortKey || 'name-asc').split('-');
    const mult = direction === 'desc' ? -1 : 1;
    if (field === 'tone') {
      // The colour gradient (data/stone-index.json, built from the photos): a
      // stone without a place goes last whichever way it runs.
      const place = s => (typeof s.tone === 'number' ? s.tone : null);
      copy.sort((a, b) => {
        const pa = place(a);
        const pb = place(b);
        if (pa === null && pb === null) return a.name.localeCompare(b.name, 'ru');
        if (pa === null) return 1;
        if (pb === null) return -1;
        return (pa - pb) * mult;
      });
    } else if (field === 'price') {
      copy.sort((a, b) => {
        const pa = minPricePerM2(a);
        const pb = minPricePerM2(b);
        // Null prices always sort last, regardless of direction -- "no
        // price data" isn't a value that should jump to the front just
        // because the sort reversed.
        if (pa === null && pb === null) return a.name.localeCompare(b.name, 'ru');
        if (pa === null) return 1;
        if (pb === null) return -1;
        if (pa !== pb) return (pa - pb) * mult;
        return a.name.localeCompare(b.name, 'ru');
      });
    } else {
      copy.sort((a, b) => a.name.localeCompare(b.name, 'ru') * mult);
    }
    return copy;
  }

  // data/stone-index.json carries each stone's place in the gradient; slabs.json,
  // the parser's own file, does not. Without the index every stone is simply placeless.
  function applyTones(stones, index) {
    const places = new Map(((index && index.stones) || []).map(s => [s.id, s.tone]));
    stones.forEach(stone => { stone.tone = places.has(stone.id) ? places.get(stone.id) : null; });
  }

  function filterAndSort(stones, { query, countries, categories, colors, price, sortKey, only }) {
    const filtered = stones.filter(s =>
      (!only || only.includes(s.id))
      && matchesSearch(s, query)
      && matchesCountryFilter(s, countries)
      && matchesCategoryFilter(s, categories)
      && matchesColorFilter(s, colors)
      && matchesPriceFilter(s, price)
    );
    return sortStones(filtered, sortKey);
  }

  // Whether the "Сбросить" affordance (filter-row button and empty-state
  // action) should be shown/enabled -- true the moment any search text or
  // any filter selection exists, regardless of whether it actually excludes
  // anything yet.
  function hasActiveFilters({ query, countries, categories, colors, price, onlyPicks }) {
    return !!onlyPicks
      || !!query
      || (countries && countries.length > 0)
      || (categories && categories.length > 0)
      || (colors && colors.length > 0)
      || PriceFilter.isActive(price);
  }

  const BATCH_SIZE = 40;

  // One reusable "dropdown with checkboxes inside" component backs all
  // three filters (country/type/color) -- each gets its own instance, but
  // the open/close/label-count behavior is shared instead of duplicated
  // per filter.
  function createFilterDropdown({ dropdownEl, label, options, onChange, registerCloser }) {
    const btn = dropdownEl.querySelector('.filter-dropdown-btn');
    const panel = dropdownEl.querySelector('.filter-dropdown-panel');

    const labelSpan = document.createElement('span');
    labelSpan.className = 'filter-dropdown-label';
    const caret = document.createElement('span');
    caret.className = 'caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '▾';
    btn.appendChild(labelSpan);
    btn.appendChild(caret);

    options.forEach(opt => {
      const optionEl = document.createElement('label');
      optionEl.className = 'filter-option';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = opt.value;
      checkbox.addEventListener('change', () => {
        updateLabel();
        onChange(getSelected());
      });
      const text = document.createElement('span');
      text.textContent = opt.text;
      optionEl.appendChild(checkbox);
      optionEl.appendChild(text);
      panel.appendChild(optionEl);
    });

    function getSelected() {
      return Array.from(panel.querySelectorAll('input:checked')).map(i => i.value);
    }

    function updateLabel() {
      const count = getSelected().length;
      labelSpan.textContent = count > 0 ? label + ' (' + count + ')' : label;
      btn.classList.toggle('active', count > 0);
    }
    updateLabel();

    function closePanel() {
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
    function openPanel() {
      panel.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
    }
    registerCloser(closePanel);

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = !panel.hidden;
      registerCloser.closeAll();
      if (!wasOpen) openPanel();
    });
    panel.addEventListener('click', (e) => e.stopPropagation());

    function reset() {
      panel.querySelectorAll('input').forEach(i => { i.checked = false; });
      updateLabel();
      closePanel();
    }

    return { getSelected, reset, closePanel };
  }

  // "1 материал" / "2 материала" / "5 материалов" -- same irregular-plural
  // shape as the existing pluralizeSlabs() in sayanmramor-calculator.html,
  // kept local here since this module has no shared string-utils import.
  function pluralizeMaterials(n) {
    const mod10 = n % 10, mod100 = n % 100;
    let word;
    if (mod10 === 1 && mod100 !== 11) word = 'материал';
    else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) word = 'материала';
    else word = 'материалов';
    return n + ' ' + word;
  }

  function finePointer() {
    return typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  }

  function init({ stones, onSelect }) {
    const overlay = document.getElementById('pickerOverlay');
    const searchInput = document.getElementById('pickerSearch');
    const closeBtn = document.getElementById('pickerClose');
    const sortButtons = Array.from(document.querySelectorAll('#pickerSort .sort-btn'));
    const results = document.getElementById('pickerResults');
    const grid = document.getElementById('pickerGrid');
    const sentinel = document.getElementById('pickerSentinel');
    const emptyMessage = document.getElementById('pickerEmpty');
    const metaEl = document.getElementById('pickerMeta');
    // «Моя подборка»: in the glass over the stones, at the end of the filter row, in view however
    // far the list is scrolled. It shows the marked stones right here and never leaves the page:
    // the piece and the sizes already entered live only in this page.
    const Picks = typeof window !== 'undefined' ? window.Picks : null;
    const picksButton = Picks ? Picks.link(document, { button: true, kind: Picks.STONES }) : null;
    let onlyPicks = false;
    function setOnlyPicks(on) {
      onlyPicks = on;
      if (picksButton) picksButton.setAttribute('aria-pressed', String(on));
    }
    if (picksButton) {
      setOnlyPicks(false);
      document.querySelector('.picker-filters').appendChild(picksButton);
      picksButton.addEventListener('click', () => {
        setOnlyPicks(!onlyPicks);
        resetAndRender();
      });
    }
    const resetFiltersBtn = document.getElementById('pickerResetFilters');
    const emptyResetBtn = document.getElementById('pickerEmptyReset');
    const lightboxOverlay = document.getElementById('lightboxOverlay');
    const lightboxClose = document.getElementById('lightboxClose');
    const lightboxImg = document.getElementById('lightboxImg');
    // The glass chrome (search, filters, count, sort) lies over the stones; its
    // height -- more rows on a phone, one more when «Сбросить» shows -- is where
    // the first row of stones starts (--picker-chrome-h in the page's CSS).
    const chrome = document.getElementById('pickerChrome');
    function measureChrome() {
      if (chrome && chrome.offsetHeight) overlay.style.setProperty('--picker-chrome-h', chrome.offsetHeight + 'px');
    }
    if (chrome && typeof ResizeObserver !== 'undefined') new ResizeObserver(measureChrome).observe(chrome);

    const SORT_LABELS = {
      'tone-asc': 'Цвет', 'tone-desc': 'Цвет ↓',
      'name-asc': 'A-Z', 'name-desc': 'Z-A',
      'price-asc': 'Цена ↑', 'price-desc': 'Цена ↓',
    };

    let currentQuery = '';
    let currentCountries = [];
    let currentCategories = [];
    let currentColors = [];
    let currentPrice = null;
    let currentSortKey = 'tone-asc';
    let filteredList = [];
    let renderedCount = 0;
    let isLoadingBatch = false;

    const dropdownClosers = [];
    function registerCloser(closer) {
      dropdownClosers.push(closer);
    }
    registerCloser.closeAll = () => dropdownClosers.forEach(c => c());
    document.addEventListener('click', () => registerCloser.closeAll());

    function uniqueOptionsFrom(items, getValue, getText) {
      const byValue = new Map();
      items.forEach(item => {
        const value = getValue(item);
        const text = getText(item);
        if (value && text && !byValue.has(value)) byValue.set(value, text);
      });
      return Array.from(byValue, ([value, text]) => ({ value, text }))
        .sort((a, b) => a.text.localeCompare(b.text, 'ru'));
    }

    const countryDropdown = createFilterDropdown({
      dropdownEl: document.querySelector('[data-filter="country"]'),
      label: 'Страна',
      options: uniqueOptionsFrom(
        stones.flatMap(s => s.countries || []), c => c.segment, c => c.label_ru
      ),
      onChange: (values) => { currentCountries = values; resetAndRender(); },
      registerCloser,
    });
    const categoryDropdown = createFilterDropdown({
      dropdownEl: document.querySelector('[data-filter="category"]'),
      label: 'Тип',
      options: uniqueOptionsFrom(stones, s => s.category, s => s.category_label_ru),
      onChange: (values) => { currentCategories = values; resetAndRender(); },
      registerCloser,
    });
    const colorDropdown = createFilterDropdown({
      dropdownEl: document.querySelector('[data-filter="color"]'),
      label: 'Цвет',
      options: uniqueOptionsFrom(
        stones.flatMap(s => s.colors || []), c => c.segment, c => c.label_ru
      ),
      onChange: (values) => { currentColors = values; resetAndRender(); },
      registerCloser,
    });

    // «Цена»: the same pill as the three above, its panel holding the «от» / «до»
    // fields and the slider instead of checkboxes; the pill names the chosen range.
    const priceDropdown = (function () {
      const dropdownEl = document.querySelector('[data-filter="price"]');
      const ends = PriceFilter.bounds(stones.map(shownPrice));
      if (!dropdownEl || !ends) { if (dropdownEl) dropdownEl.hidden = true; return { reset() {} }; }
      const btn = dropdownEl.querySelector('.filter-dropdown-btn');
      const panel = dropdownEl.querySelector('.filter-dropdown-panel');
      const labelSpan = document.createElement('span');
      labelSpan.className = 'filter-dropdown-label';
      const caret = document.createElement('span');
      caret.className = 'caret';
      caret.setAttribute('aria-hidden', 'true');
      caret.textContent = '▾';
      btn.append(labelSpan, caret);
      function updateLabel() {
        const text = PriceFilter.summary(currentPrice);
        labelSpan.textContent = text ? 'Цена: ' + text : 'Цена';
        btn.classList.toggle('active', !!text);
      }
      const control = PriceFilter.mount(panel, {
        min: ends.min, max: ends.max, label: 'Цена камня, ₽/м²', prices: stones.map(shownPrice),
        onChange: (value) => { currentPrice = value; updateLabel(); resetAndRender(); },
      });
      updateLabel();
      function closePanel() { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
      registerCloser(closePanel);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasOpen = !panel.hidden;
        registerCloser.closeAll();
        if (!wasOpen) { panel.hidden = false; btn.setAttribute('aria-expanded', 'true'); }
      });
      panel.addEventListener('click', (e) => e.stopPropagation());
      return {
        reset() { control.reset(); currentPrice = null; updateLabel(); closePanel(); },
      };
    })();

    // The stone, large: the site's window (js/stone-view.js + css/stone-view.css, loaded from the site
    // by the page), the same as in its stone galleries. Its arrows turn through the stones as this
    // picker shows them (filtered and sorted); its button chooses the stone, as a press on the card does.
    const StoneView = typeof window !== 'undefined' ? window.StoneView : null;
    let stoneView = null;
    const viewed = new Map();   // one view-shaped stone per stone, so turning finds the same object
    let viewList = null;        // the stones the window turns through: the grid's («Сцена») or this picker's
    function forView(stone) {
      if (!viewed.has(stone.id)) {
        const price = shownPrice(stone);
        viewed.set(stone.id, {
          id: stone.id,
          name: stone.name,
          type: stone.category_label_ru || '',
          image: stone.image ? 'data/' + stone.image : null,
          price: price === null ? null : Math.round(price),
          countries: (stone.countries || []).map(c => c && c.label_ru).filter(Boolean),
          available: stone.available !== false,
        });
      }
      return viewed.get(stone.id);
    }
    function openStone(stone, viaKeys, list) {
      if (!StoneView || !StoneView.canView()) return false;
      viewList = list || null;
      if (!stoneView) {
        stoneView = StoneView.create({
          list: () => (viewList ? viewList() : filteredList).map(forView),
          action: { label: 'Выбрать этот камень', choose: s => { stoneView.close(); onSelect(s.id); close(); } },
          offer: false,
        });
      }
      stoneView.open(forView(stone), viaKeys);
      return true;
    }

    function buildCard(stone) {
      const card = document.createElement('div');
      card.className = 'stone-card';
      card.dataset.id = stone.id;

      const imageWrap = document.createElement('div');
      imageWrap.className = 'stone-card-image';

      const img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = '';
      img.src = stone.image ? 'data/' + stone.image : '';
      img.addEventListener('error', () => {
        imageWrap.classList.add('image-broken');
        img.remove();
      });
      imageWrap.appendChild(img);

      // A tap on the photo chooses the stone (the card's own click). The stone opens large only by
      // this button, top left (the heart is top right), as in the site's stone catalogue (the owner,
      // 2026-11-13: people tapped the photo to choose and got it enlarged instead). Since 2026-11-15
      // it opens the site's own stone window (js/stone-view.js), as the gallery does; the bare
      // photo (the lightbox) only if that script did not load.
      if (stone.image) {
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'stone-card-open';
        open.setAttribute('aria-haspopup', 'dialog');
        open.setAttribute('aria-label', 'Открыть крупно: ' + stone.name);
        open.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5"/></svg>';
        open.addEventListener('click', (e) => {
          e.stopPropagation();
          if (openStone(stone, e.detail === 0)) return;
          lightboxImg.src = img.src;
          lightboxOverlay.hidden = false;
        });
        imageWrap.appendChild(open);
        img.addEventListener('error', () => open.remove());
      }

      if (stone.available === false) {
        const badge = document.createElement('span');
        badge.className = 'badge-oos';
        badge.textContent = 'Нет в наличии';
        imageWrap.appendChild(badge);
      }

      // «Моя подборка» (js/picks.js of the site): not for a stone that cannot be ordered.
      const picks = typeof window !== 'undefined' && window.Picks;
      if (picks && stone.available !== false) imageWrap.appendChild(picks.heart(document, picks.STONES, stone.id, stone.name));

      const name = document.createElement('div');
      name.className = 'stone-card-name';
      name.textContent = stone.name;

      card.appendChild(imageWrap);
      card.appendChild(name);

      if (stone.category_label_ru) {
        const type = document.createElement('div');
        type.className = 'stone-card-type';
        type.textContent = stone.category_label_ru;
        card.appendChild(type);
      }

      const price = shownPrice(stone);
      if (price !== null) {
        const priceEl = document.createElement('div');
        priceEl.className = 'stone-card-price';
        priceEl.textContent = 'от ' + Math.round(price).toLocaleString('ru-RU') + ' ₽/м²';
        card.appendChild(priceEl);
      }

      card.addEventListener('click', () => {
        onSelect(stone.id);
        close();
      });
      return card;
    }

    function renderNextBatch() {
      if (isLoadingBatch) return;
      isLoadingBatch = true;
      const nextSlice = filteredList.slice(renderedCount, renderedCount + BATCH_SIZE);
      nextSlice.forEach(stone => grid.appendChild(buildCard(stone)));
      renderedCount += nextSlice.length;
      sentinel.hidden = renderedCount >= filteredList.length;
      isLoadingBatch = false;
    }

    function resetAllFilters() {
      setOnlyPicks(false);
      currentQuery = '';
      searchInput.value = '';
      currentCountries = []; countryDropdown.reset();
      currentCategories = []; categoryDropdown.reset();
      currentColors = []; colorDropdown.reset();
      priceDropdown.reset();
      resetAndRender();
    }

    function resetAndRender() {
      filteredList = filterAndSort(stones, {
        query: currentQuery, countries: currentCountries,
        categories: currentCategories, colors: currentColors,
        price: currentPrice, sortKey: currentSortKey,
        only: onlyPicks ? Picks.read(Picks.storage(window))[Picks.STONES] : null,
      });
      grid.innerHTML = '';
      renderedCount = 0;
      emptyMessage.hidden = filteredList.length > 0;
      const noPicksYet = onlyPicks && Picks.read(Picks.storage(window))[Picks.STONES].length === 0;
      emptyMessage.querySelector('p').textContent = noPicksYet ? 'В подборке пока нет камней. Отмечайте понравившиеся сердечком.' : 'Материалы не найдены';
      emptyResetBtn.textContent = noPicksYet ? 'Показать все камни' : 'Сбросить фильтры';
      sentinel.hidden = filteredList.length === 0;
      // A real, computed count -- not shown at all while a search/filter
      // combination has wiped out every result (the empty state already
      // explains that; a "0 материалов" line next to it would be noise).
      metaEl.textContent = filteredList.length > 0 ? pluralizeMaterials(filteredList.length) : '';
      resetFiltersBtn.hidden = !hasActiveFilters({
        query: currentQuery, countries: currentCountries, categories: currentCategories, colors: currentColors,
        price: currentPrice, onlyPicks,
      });
      results.scrollTop = 0;
      renderNextBatch();
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) renderNextBatch();
    });
    observer.observe(sentinel);

    searchInput.addEventListener('input', () => {
      currentQuery = searchInput.value.trim();
      resetAndRender();
    });

    resetFiltersBtn.addEventListener('click', resetAllFilters);
    emptyResetBtn.addEventListener('click', resetAllFilters);

    function applySortButtonLabels() {
      sortButtons.forEach(btn => {
        btn.textContent = SORT_LABELS[btn.dataset.sortField + '-' + btn.dataset.sortDir];
      });
    }
    applySortButtonLabels();

    sortButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const wasActive = btn.classList.contains('active');
        if (wasActive) {
          // Same button clicked again -- flip its direction.
          btn.dataset.sortDir = btn.dataset.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          // Switching to the other field always starts at its default
          // (ascending) direction rather than remembering the last one.
          sortButtons.forEach(b => { if (b !== btn) b.dataset.sortDir = 'asc'; });
          sortButtons.forEach(b => b.classList.toggle('active', b === btn));
        }
        applySortButtonLabels();
        currentSortKey = btn.dataset.sortField + '-' + btn.dataset.sortDir;
        resetAndRender();
      });
    });

    function closeLightbox() {
      lightboxOverlay.hidden = true;
      lightboxImg.src = '';
    }
    lightboxClose.addEventListener('click', closeLightbox);
    lightboxOverlay.addEventListener('click', (e) => {
      if (e.target === lightboxOverlay) closeLightbox();
    });

    function close() {
      if (stoneView) stoneView.close();
      overlay.hidden = true;
    }
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
    const filterPanels = Array.from(document.querySelectorAll('.filter-dropdown-panel'));
    function anyDropdownOpen() {
      return filterPanels.some(p => !p.hidden);
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (stoneView && stoneView.isOpen()) return;   // the stone window closes itself; the picker stays
        if (!lightboxOverlay.hidden) { closeLightbox(); return; }
        if (anyDropdownOpen()) { registerCloser.closeAll(); return; }
        if (!overlay.hidden) close();
      }
    });

    function open() {
      currentQuery = '';
      currentCountries = [];
      currentCategories = [];
      currentColors = [];
      currentSortKey = 'tone-asc';
      setOnlyPicks(false);
      searchInput.value = '';
      countryDropdown.reset();
      categoryDropdown.reset();
      colorDropdown.reset();
      priceDropdown.reset();
      sortButtons.forEach(b => {
        b.dataset.sortDir = 'asc';
        b.classList.toggle('active', b.dataset.sortField === 'tone');
      });
      applySortButtonLabels();
      resetAndRender();
      overlay.hidden = false;
      measureChrome();
      // Straight into the search with a mouse; on a touch screen the dialog
      // itself, so the keyboard does not cover the stones until search is tapped.
      if (finePointer()) searchInput.focus();
      else overlay.focus({ preventScroll: true });
    }

    // The stone, large, from outside the picker (the «Сцена» grid): list() gives the stones to turn through.
    return { open, close, openStone };
  }

  return {
    minPricePerM2, matchesSearch, matchesCountryFilter, matchesCategoryFilter, matchesColorFilter, matchesPriceFilter,
    sortStones, applyTones, filterAndSort, hasActiveFilters, pluralizeMaterials, init,
  };
});
