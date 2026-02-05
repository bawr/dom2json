document.addEventListener('DOMContentLoaded', async () => {
  const tableBody = document.getElementById('tableBody');
  const selectorTable = document.getElementById('selectorTable');
  const emptyState = document.getElementById('emptyState');
  const entryCount = document.getElementById('entryCount');
  const clearAllBtn = document.getElementById('clearAllBtn');

  async function render() {
    const all = await getAllSavedSelectors();
    const entries = Object.entries(all);

    entries.sort((a, b) => (b[1].savedAt || 0) - (a[1].savedAt || 0));

    tableBody.innerHTML = '';

    if (entries.length === 0) {
      selectorTable.style.display = 'none';
      emptyState.style.display = 'block';
      entryCount.textContent = '';
      clearAllBtn.style.display = 'none';
      return;
    }

    selectorTable.style.display = 'table';
    emptyState.style.display = 'none';
    clearAllBtn.style.display = 'inline-block';
    entryCount.textContent = `${entries.length} saved selector(s)`;

    for (const [url, data] of entries) {
      const tr = document.createElement('tr');

      const urlTd = document.createElement('td');
      urlTd.className = 'url-cell';
      urlTd.textContent = url;
      urlTd.title = url;

      const selectorTd = document.createElement('td');
      selectorTd.className = 'selector-cell';
      selectorTd.textContent = data.selector;
      selectorTd.title = data.selector;

      const dateTd = document.createElement('td');
      dateTd.className = 'date-cell';
      dateTd.textContent = data.savedAt
        ? new Date(data.savedAt).toLocaleDateString(undefined, {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
          })
        : 'Unknown';

      const actionTd = document.createElement('td');
      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'btn-delete';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', async () => {
        await deleteSelector(url);
        render();
      });
      actionTd.appendChild(deleteBtn);

      tr.appendChild(urlTd);
      tr.appendChild(selectorTd);
      tr.appendChild(dateTd);
      tr.appendChild(actionTd);
      tableBody.appendChild(tr);
    }
  }

  clearAllBtn.addEventListener('click', async () => {
    if (confirm('Delete all saved selectors?')) {
      await clearAllSelectors();
      render();
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.savedSelectors) {
      render();
    }
  });

  render();
});
