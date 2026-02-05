document.addEventListener('DOMContentLoaded', async () => {
  const tableBody = document.getElementById('tableBody');
  const dataTable = document.getElementById('dataTable');
  const emptyState = document.getElementById('emptyState');
  const entryCount = document.getElementById('entryCount');
  const clearAllBtn = document.getElementById('clearAllBtn');
  const urlFilter = document.getElementById('urlFilter');
  const skipDuplicates = document.getElementById('skipDuplicates');
  const showImages = document.getElementById('showImages');

  // Toggle image column visibility
  showImages.addEventListener('change', () => {
    dataTable.classList.toggle('show-images', showImages.checked);
  });

  skipDuplicates.addEventListener('change', render);
  urlFilter.addEventListener('change', render);

  async function render() {
    let all = await getAllExtractedData();

    // Populate URL filter options (preserve current selection)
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

    // Apply dedup
    if (skipDuplicates.checked) {
      const seen = new Set();
      all = all.filter(e => {
        const key = e.text || '';
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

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

    for (const item of all) {
      const tr = document.createElement('tr');

      // Text
      const textTd = document.createElement('td');
      textTd.className = 'text-cell';
      textTd.textContent = item.text || '';
      textTd.title = item.text || '';

      // Link
      const linkTd = document.createElement('td');
      if (item.link) {
        const a = document.createElement('a');
        a.href = item.link;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = item.link;
        a.title = item.link;
        linkTd.appendChild(a);
      }

      // Image
      const imageTd = document.createElement('td');
      imageTd.className = 'col-image image-cell';
      if (item.image) {
        const a = document.createElement('a');
        a.href = item.image;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = item.image;
        a.title = item.image;
        imageTd.appendChild(a);
      }

      // Source URL
      const sourceTd = document.createElement('td');
      sourceTd.className = 'source-cell';
      try {
        sourceTd.textContent = new URL(item.url).hostname;
      } catch {
        sourceTd.textContent = item.url;
      }
      sourceTd.title = item.url;

      // Delete
      const actionTd = document.createElement('td');
      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'btn-delete';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', async () => {
        await deleteExtractedItem(item.id);
        render();
      });
      actionTd.appendChild(deleteBtn);

      tr.appendChild(textTd);
      tr.appendChild(linkTd);
      tr.appendChild(imageTd);
      tr.appendChild(sourceTd);
      tr.appendChild(actionTd);
      tableBody.appendChild(tr);
    }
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
