document.addEventListener('DOMContentLoaded', async () => {
  const tableHead = document.getElementById('tableHead');
  const tableBody = document.getElementById('tableBody');
  const dataTable = document.getElementById('dataTable');
  const emptyState = document.getElementById('emptyState');
  const entryCount = document.getElementById('entryCount');
  const clearAllBtn = document.getElementById('clearAllBtn');
  const urlFilter = document.getElementById('urlFilter');

  // Toggle elements
  const toggles = {
    skipDuplicates: document.getElementById('skipDuplicates'),
    stripParams: document.getElementById('stripParams'),
    showText: document.getElementById('colText'),
    showTitle: document.getElementById('colTitle'),
    showLink: document.getElementById('colLink'),
    showImage: document.getElementById('colImage'),
    previewImages: document.getElementById('colPreview'),
    showSource: document.getElementById('colSource'),
    showDate: document.getElementById('colDate')
  };

  // Load persisted settings
  const settings = await getViewSettings();
  toggles.skipDuplicates.checked = settings.skipDuplicates;
  toggles.stripParams.checked = settings.stripParams;
  toggles.showText.checked = settings.showText;
  toggles.showTitle.checked = settings.showTitle;
  toggles.showLink.checked = settings.showLink;
  toggles.showImage.checked = settings.showImage;
  toggles.previewImages.checked = settings.previewImages;
  toggles.showSource.checked = settings.showSource;
  toggles.showDate.checked = settings.showDate;

  // Save settings and re-render on any toggle change
  async function onToggleChange() {
    const current = {
      skipDuplicates: toggles.skipDuplicates.checked,
      stripParams: toggles.stripParams.checked,
      showText: toggles.showText.checked,
      showTitle: toggles.showTitle.checked,
      showLink: toggles.showLink.checked,
      showImage: toggles.showImage.checked,
      previewImages: toggles.previewImages.checked,
      showSource: toggles.showSource.checked,
      showDate: toggles.showDate.checked
    };
    await saveViewSettings(current);
    render();
  }

  for (const el of Object.values(toggles)) {
    el.addEventListener('change', onToggleChange);
  }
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
    return toggles.stripParams.checked ? stripUrlParams(url) : url;
  }

  async function render() {
    let all = await getAllExtractedData();

    // Populate URL filter (preserve selection)
    const currentFilter = urlFilter.value;
    const urls = [...new Set(all.map(e => e.url))];
    urlFilter.innerHTML = '<option value="">All</option>';
    for (const url of urls) {
      const opt = document.createElement('option');
      opt.value = url;
      opt.textContent = url;
      opt.title = url;
      if (url === currentFilter) opt.selected = true;
      urlFilter.appendChild(opt);
    }

    // Apply URL filter
    if (urlFilter.value) {
      all = all.filter(e => e.url === urlFilter.value);
    }

    // Apply dedup: keep most recent per text key, show latest date
    if (toggles.skipDuplicates.checked) {
      const groups = new Map();
      for (const item of all) {
        const key = item.text || '';
        const existing = groups.get(key);
        if (!existing || (item.extractedAt || 0) > (existing.extractedAt || 0)) {
          groups.set(key, item);
        }
      }
      all = [...groups.values()];
    }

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

    // Build header
    const headTr = document.createElement('tr');
    if (toggles.showText.checked) headTr.appendChild(th('Text'));
    if (toggles.showTitle.checked) headTr.appendChild(th('Title'));
    if (toggles.showLink.checked) headTr.appendChild(th('Link'));
    if (toggles.showImage.checked) headTr.appendChild(th('Image'));
    if (toggles.showSource.checked) headTr.appendChild(th('Source'));
    if (toggles.showDate.checked) headTr.appendChild(th('Date'));
    headTr.appendChild(th(''));
    tableHead.appendChild(headTr);

    // Build rows
    for (const item of all) {
      const tr = document.createElement('tr');

      if (toggles.showText.checked) {
        const td = document.createElement('td');
        td.className = 'text-cell';
        td.textContent = item.text || '';
        td.title = item.text || '';
        tr.appendChild(td);
      }

      if (toggles.showTitle.checked) {
        const td = document.createElement('td');
        td.className = 'text-cell';
        td.textContent = item.title || '';
        td.title = item.title || '';
        tr.appendChild(td);
      }

      if (toggles.showLink.checked) {
        const td = document.createElement('td');
        if (item.link) {
          const a = document.createElement('a');
          const href = displayUrl(item.link);
          a.href = href;
          a.target = '_blank';
          a.rel = 'noopener';
          a.textContent = href;
          a.title = item.link;
          td.appendChild(a);
        }
        tr.appendChild(td);
      }

      if (toggles.showImage.checked) {
        const td = document.createElement('td');
        td.className = 'image-cell';
        if (item.image) {
          const src = displayUrl(item.image);
          if (toggles.previewImages.checked) {
            const img = document.createElement('img');
            img.src = src;
            img.alt = item.alt || '';
            img.loading = 'lazy';
            td.appendChild(img);
          } else {
            const a = document.createElement('a');
            a.href = src;
            a.target = '_blank';
            a.rel = 'noopener';
            a.textContent = src;
            a.title = item.image;
            td.appendChild(a);
          }
        }
        tr.appendChild(td);
      }

      if (toggles.showSource.checked) {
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

      if (toggles.showDate.checked) {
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
