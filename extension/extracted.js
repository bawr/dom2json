document.addEventListener('DOMContentLoaded', async () => {
  const tableHead = document.getElementById('tableHead');
  const tableBody = document.getElementById('tableBody');
  const dataTable = document.getElementById('dataTable');
  const emptyState = document.getElementById('emptyState');
  const entryCount = document.getElementById('entryCount');
  const clearAllBtn = document.getElementById('clearAllBtn');
  const urlFilter = document.getElementById('urlFilter');
  const fieldTogglesContainer = document.getElementById('fieldToggles');
  const colPreview = document.getElementById('colPreview');
  const colSource = document.getElementById('colSource');
  const colDate = document.getElementById('colDate');
  const skipDuplicates = document.getElementById('skipDuplicates');
  const stripParams = document.getElementById('stripParams');

  // Meta fields excluded from data columns
  const META_FIELDS = new Set(['id', 'url', 'extractedAt']);

  let settings = await getViewSettings();
  skipDuplicates.checked = settings.skipDuplicates;
  stripParams.checked = settings.stripParams;
  colPreview.checked = settings.previewImages;
  colSource.checked = settings.showSource;
  colDate.checked = settings.showDate;

  // Dynamic field names discovered from data
  let allFieldNames = [];
  // Generated toggle checkboxes
  let fieldCheckboxes = {};

  async function persistSettings() {
    const fieldVisibility = {};
    for (const name of allFieldNames) {
      if (fieldCheckboxes[name]) {
        fieldVisibility[name] = fieldCheckboxes[name].checked;
      }
    }
    const current = {
      skipDuplicates: skipDuplicates.checked,
      stripParams: stripParams.checked,
      fieldVisibility,
      previewImages: colPreview.checked,
      showSource: colSource.checked,
      showDate: colDate.checked
    };
    await saveViewSettings(current);
  }

  function onToggleChange() {
    persistSettings();
    render();
  }

  skipDuplicates.addEventListener('change', onToggleChange);
  stripParams.addEventListener('change', onToggleChange);
  colPreview.addEventListener('change', onToggleChange);
  colSource.addEventListener('change', onToggleChange);
  colDate.addEventListener('change', onToggleChange);
  urlFilter.addEventListener('change', render);

  function stripUrlParams(url) {
    if (!url) return url;
    try {
      const u = new URL(url);
      return u.origin + u.pathname;
    } catch {
      return url;
    }
  }

  function displayUrl(url) {
    return stripParams.checked ? stripUrlParams(url) : url;
  }

  function looksLikeUrl(val) {
    if (typeof val !== 'string') return false;
    return /^https?:\/\//i.test(val);
  }

  function looksLikeImageUrl(val) {
    if (!looksLikeUrl(val)) return false;
    return /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)(\?|$)/i.test(val);
  }

  // Discover all unique field names from data (excluding meta fields)
  function discoverFields(data) {
    const names = new Set();
    for (const item of data) {
      for (const key of Object.keys(item)) {
        if (!META_FIELDS.has(key)) names.add(key);
      }
    }
    return [...names];
  }

  // Build dynamic toggle checkboxes for discovered fields
  function buildFieldToggles(fieldNames) {
    allFieldNames = fieldNames;
    fieldCheckboxes = {};
    fieldTogglesContainer.innerHTML = '';
    const visibility = settings.fieldVisibility || {};

    for (const name of fieldNames) {
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      // Default to visible if not in saved settings
      cb.checked = visibility[name] !== undefined ? visibility[name] : true;
      cb.addEventListener('change', onToggleChange);
      fieldCheckboxes[name] = cb;

      label.appendChild(cb);
      label.appendChild(document.createTextNode(' ' + name));
      fieldTogglesContainer.appendChild(label);
    }
  }

  // Group exact URLs under wildcard patterns from saved selectors
  async function buildUrlGroups(urls) {
    const selectors = await getAllSavedSelectors();
    const patterns = Object.keys(selectors).filter(k => k.includes('*'));
    const groups = new Map(); // pattern/url → Set<exact urls>

    for (const url of urls) {
      let matched = false;
      for (const pat of patterns) {
        if (urlPatternToRegex(pat).test(url)) {
          if (!groups.has(pat)) groups.set(pat, new Set());
          groups.get(pat).add(url);
          matched = true;
          break;
        }
      }
      if (!matched) {
        groups.set(url, new Set([url]));
      }
    }
    return groups;
  }

  async function render() {
    let all = await getAllExtractedData();

    // Re-load settings to stay in sync
    settings = await getViewSettings();

    // Build URL groups (wildcard patterns absorb matching exact URLs)
    const exactUrls = [...new Set(all.map(e => e.url))];
    const urlGroups = await buildUrlGroups(exactUrls);

    // Populate URL filter (preserve selection)
    const currentFilter = urlFilter.value;
    urlFilter.innerHTML = '<option value="">All</option>';
    for (const [key, urls] of urlGroups) {
      const opt = document.createElement('option');
      opt.value = key;
      const label = key.includes('*') ? key + ` (${urls.size} pages)` : key;
      opt.textContent = label;
      opt.title = key;
      if (key === currentFilter) opt.selected = true;
      urlFilter.appendChild(opt);
    }

    // Apply URL filter
    if (urlFilter.value) {
      const matchedUrls = urlGroups.get(urlFilter.value);
      if (matchedUrls) {
        all = all.filter(e => matchedUrls.has(e.url));
      } else {
        all = all.filter(e => e.url === urlFilter.value);
      }
    }

    // Apply dedup: keep most recent per content key
    if (skipDuplicates.checked) {
      const groups = new Map();
      for (const item of all) {
        // Build key from all non-meta fields
        const keyObj = {};
        for (const key of Object.keys(item)) {
          if (!META_FIELDS.has(key)) keyObj[key] = item[key];
        }
        const key = JSON.stringify(keyObj);
        const existing = groups.get(key);
        if (!existing || (item.extractedAt || 0) > (existing.extractedAt || 0)) {
          groups.set(key, item);
        }
      }
      all = [...groups.values()];
    }

    // Discover fields and build toggles
    const fieldNames = discoverFields(all);
    buildFieldToggles(fieldNames);

    tableHead.innerHTML = '';
    tableBody.innerHTML = '';

    if (all.length === 0) {
      dataTable.style.display = 'none';
      emptyState.style.display = 'block';
      entryCount.textContent = '';
      clearAllBtn.style.display = 'none';
      return;
    }

    dataTable.style.display = 'table';
    emptyState.style.display = 'none';
    clearAllBtn.style.display = 'inline-block';
    entryCount.textContent = `${all.length} item(s)`;

    // Determine visible fields
    const visibleFields = fieldNames.filter(name =>
      fieldCheckboxes[name] && fieldCheckboxes[name].checked
    );

    // Build header
    const headTr = document.createElement('tr');
    for (const name of visibleFields) {
      headTr.appendChild(th(name));
    }
    if (colSource.checked) headTr.appendChild(th('Source'));
    if (colDate.checked) headTr.appendChild(th('Date'));
    headTr.appendChild(th(''));
    tableHead.appendChild(headTr);

    // Build rows
    for (const item of all) {
      const tr = document.createElement('tr');

      for (const name of visibleFields) {
        const td = document.createElement('td');
        const val = item[name];

        if (val && looksLikeImageUrl(val) && colPreview.checked) {
          td.className = 'image-cell';
          const img = document.createElement('img');
          img.src = displayUrl(val);
          img.alt = '';
          img.loading = 'lazy';
          td.appendChild(img);
        } else if (val && looksLikeUrl(val)) {
          const a = document.createElement('a');
          const href = displayUrl(val);
          a.href = href;
          a.target = '_blank';
          a.rel = 'noopener';
          a.textContent = href;
          a.title = val;
          td.appendChild(a);
        } else {
          td.className = 'text-cell';
          td.textContent = val || '';
          td.title = val || '';
        }

        tr.appendChild(td);
      }

      if (colSource.checked) {
        const td = document.createElement('td');
        td.className = 'source-cell';
        try {
          td.textContent = new URL(item.url).hostname;
        } catch {
          td.textContent = item.url;
        }
        td.title = item.url;
        tr.appendChild(td);
      }

      if (colDate.checked) {
        const td = document.createElement('td');
        td.className = 'date-cell';
        if (item.extractedAt) {
          td.textContent = new Date(item.extractedAt).toLocaleDateString(undefined, {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
          });
        }
        tr.appendChild(td);
      }

      const actionTd = document.createElement('td');
      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'btn-delete';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', async () => {
        await deleteExtractedItem(item.id);
        render();
      });
      actionTd.appendChild(deleteBtn);
      tr.appendChild(actionTd);

      tableBody.appendChild(tr);
    }
  }

  function th(text) {
    const el = document.createElement('th');
    el.textContent = text;
    return el;
  }

  clearAllBtn.addEventListener('click', async () => {
    if (confirm('Delete all extracted data?')) {
      await clearExtractedData();
      render();
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.extractedData) {
      render();
    }
  });

  render();
});
