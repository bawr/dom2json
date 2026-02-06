function formatExtractType(extract) {
  switch (extract) {
    case 'href': return '→ href';
    case 'src': return '→ src';
    case 'value': return '→ value';
    case 'querySelector_a_href': return '→ child a.href';
    case 'alt': return '→ alt';
    case 'querySelector_a_text': return '→ child a.text';
    case 'querySelector_img_src': return '→ child img.src';
    case 'querySelector_img_alt': return '→ child img.alt';
    default: return '→ text';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const countEl = document.getElementById('count');
  const matchInfo = document.getElementById('matchInfo');
  const matchCount = document.getElementById('matchCount');
  const startBtn = document.getElementById('startBtn');
  const generateBtn = document.getElementById('generateBtn');
  const exposeBtn = document.getElementById('exposeBtn');
  const clearBtn = document.getElementById('clearBtn');
  const extractBtn = document.getElementById('extractBtn');
  const extractStatus = document.getElementById('extractStatus');
  const viewExtractedBtn = document.getElementById('viewExtractedBtn');
  const selectorSection = document.getElementById('selectorSection');
  const codeSection = document.getElementById('codeSection');
  const selectorOutput = document.getElementById('selectorOutput');
  const codeOutput = document.getElementById('codeOutput');
  const detailToggles = document.getElementById('detailToggles');
  const toggleSelectorBtn = document.getElementById('toggleSelectorBtn');
  const toggleCodeBtn = document.getElementById('toggleCodeBtn');
  const fieldsSection = document.getElementById('fieldsSection');
  const fieldsList = document.getElementById('fieldsList');
  const urlSection = document.getElementById('urlSection');
  const urlPatternInput = document.getElementById('urlPatternInput');

  // Track whether a selector is loaded (generated or from storage)
  let hasSelector = false;
  let currentFields = [];  // [{name, relativeSelector, extract}]
  let savedUrlKey = null;  // The storage key this selector is saved under

  function showSelectorReady() {
    hasSelector = true;
    extractBtn.style.display = 'block';
    detailToggles.style.display = 'block';
    matchInfo.classList.add('visible');
    urlSection.style.display = 'block';
  }

  function hideSelectorReady() {
    hasSelector = false;
    extractBtn.style.display = 'none';
    detailToggles.style.display = 'none';
    matchInfo.classList.remove('visible');
    selectorSection.classList.remove('visible');
    codeSection.classList.remove('visible');
    toggleSelectorBtn.textContent = 'Show Selector';
    toggleCodeBtn.textContent = 'Show Code';
    hideFieldsSection();
    urlSection.style.display = 'none';
    savedUrlKey = null;
  }

  function showFieldsSection(fields) {
    currentFields = fields || [];
    if (currentFields.length === 0) {
      fieldsSection.style.display = 'none';
      return;
    }

    fieldsSection.style.display = 'block';
    fieldsList.innerHTML = '';
    for (let i = 0; i < currentFields.length; i++) {
      const f = currentFields[i];
      const row = document.createElement('div');
      row.className = 'field-row';

      const input = document.createElement('input');
      input.type = 'text';
      input.value = f.name;
      input.dataset.index = i;
      input.addEventListener('input', (e) => {
        currentFields[e.target.dataset.index].name = e.target.value;
        saveCurrentFields();
      });
      input.addEventListener('focus', () => {
        highlightFieldInPage(f.relativeSelector);
      });
      input.addEventListener('blur', () => {
        clearFieldHighlight();
      });

      const info = document.createElement('span');
      info.className = 'field-info';
      info.textContent = formatExtractType(f.extract);
      info.title = f.relativeSelector || '(root)';

      row.appendChild(input);
      row.appendChild(info);
      fieldsList.appendChild(row);
    }
  }

  function hideFieldsSection() {
    fieldsSection.style.display = 'none';
    fieldsList.innerHTML = '';
    currentFields = [];
  }

  // Persist current field names back to saved selector
  async function saveCurrentFields() {
    if (!currentFields.length || !savedUrlKey) return;
    const selector = selectorOutput.textContent;
    if (!selector) return;
    const saved = await getSavedSelector(savedUrlKey);
    if (!saved) return;
    saved.fields = currentFields.map(f => ({
      name: f.name,
      relativeSelector: f.relativeSelector,
      extract: f.extract
    }));
    await saveSelector(savedUrlKey, saved);
  }

  // Ask content script to highlight elements matching a field's relative selector
  async function highlightFieldInPage(relativeSelector) {
    const selector = selectorOutput.textContent;
    if (!selector) return;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    chrome.tabs.sendMessage(tab.id, {
      action: 'highlightField',
      selector,
      relativeSelector: relativeSelector || null
    });
  }

  async function clearFieldHighlight() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    chrome.tabs.sendMessage(tab.id, { action: 'clearHighlightField' });
  }

  // URL pattern editing — rename the storage key on change
  let urlDebounce = null;
  urlPatternInput.addEventListener('input', () => {
    clearTimeout(urlDebounce);
    urlDebounce = setTimeout(async () => {
      const newKey = urlPatternInput.value.trim();
      if (!newKey || !savedUrlKey || newKey === savedUrlKey) return;
      await renameSelectorUrl(savedUrlKey, newKey);
      savedUrlKey = newKey;
    }, 500);
  });

  // Get current tab and update count
  async function updateCount() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: 'getSelected' });
      countEl.textContent = response.elements || 0;
    } catch (e) {
      countEl.textContent = '0';
    }
  }

  // Send message to content script
  async function sendMessage(action) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return chrome.tabs.sendMessage(tab.id, { action });
  }

  // Start selection mode
  startBtn.addEventListener('click', async () => {
    await sendMessage('startSelection');
    window.close();
  });

  // Generate selector
  generateBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const result = await chrome.tabs.sendMessage(tab.id, { action: 'generateSelector' });

    if (result.error) {
      alert(result.error);
      return;
    }

    selectorOutput.textContent = result.selector;
    matchCount.textContent = result.matchedCount;
    codeOutput.textContent = result.extractionCode;
    showSelectorReady();
    showFieldsSection(result.fields);

    chrome.action.setBadgeText({ text: String(result.matchedCount) });
    chrome.action.setBadgeBackgroundColor({ color: '#ff6600' });

    savedUrlKey = tab.url;
    urlPatternInput.value = savedUrlKey;
    await saveSelector(savedUrlKey, {
      selector: result.selector,
      fields: result.fields || [],
      extractionCode: result.extractionCode
    });
  });

  // Expose to console
  exposeBtn.addEventListener('click', async () => {
    await sendMessage('exposeToConsole');
    alert('Exposed to console!\n\nOpen DevTools (F12) and access:\n- window.__dom2json_selected\n- window.__dom2json_selector');
  });

  // Clear selection
  clearBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.tabs.sendMessage(tab.id, { action: 'clearSelection' });
    await deleteSelector(savedUrlKey || tab.url);
    updateCount();
    hideSelectorReady();
    extractStatus.style.display = 'none';
    chrome.action.setBadgeText({ text: '' });
  });

  // Toggle detail sections
  toggleSelectorBtn.addEventListener('click', () => {
    const showing = selectorSection.classList.toggle('visible');
    toggleSelectorBtn.textContent = showing ? 'Hide Selector' : 'Show Selector';
  });

  toggleCodeBtn.addEventListener('click', () => {
    const showing = codeSection.classList.toggle('visible');
    toggleCodeBtn.textContent = showing ? 'Hide Code' : 'Show Code';
  });

  // Copy buttons
  document.querySelectorAll('.copy-btn[data-target]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.target;
      const text = document.getElementById(targetId).textContent;
      navigator.clipboard.writeText(text);
      btn.textContent = 'Copied!';
      setTimeout(() => btn.textContent = 'Copy', 1500);
    });
  });

  // Extract data using current selector
  extractBtn.addEventListener('click', async () => {
    const selector = selectorOutput.textContent;
    if (!selector) return;

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    extractBtn.disabled = true;
    extractBtn.textContent = 'Extracting...';

    // Read current field names from editor inputs; skip empty names
    const fields = currentFields
      .filter(f => f.name.trim() !== '')
      .map(f => ({
        name: f.name.trim(),
        relativeSelector: f.relativeSelector,
        extract: f.extract
      }));

    try {
      const result = await chrome.tabs.sendMessage(tab.id, {
        action: 'runExtraction',
        selector,
        fields
      });
      const { total, added } = await addExtractedData(tab.url, result.data);
      extractStatus.textContent = `Extracted ${total} items (${added} new)`;
      extractStatus.style.display = 'block';
    } catch (e) {
      extractStatus.textContent = 'Extraction failed';
      extractStatus.style.display = 'block';
    }

    extractBtn.disabled = false;
    extractBtn.textContent = 'Extract Data';
  });

  // Open extracted data viewer
  viewExtractedBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('extracted.html') });
    window.close();
  });

  // Load saved selector for current URL (if any) and get live match count
  async function loadSavedSelector() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const saved = await getSavedSelector(tab.url);
    if (!saved) return;

    savedUrlKey = saved._urlKey || tab.url;
    urlPatternInput.value = savedUrlKey;

    selectorOutput.textContent = saved.selector;
    codeOutput.textContent = saved.extractionCode;
    showSelectorReady();
    showFieldsSection(saved.fields || []);

    try {
      const live = await chrome.tabs.sendMessage(tab.id, {
        action: 'runSavedSelector',
        selector: saved.selector
      });
      matchCount.textContent = live.matchedCount;
      chrome.action.setBadgeText({ text: String(live.matchedCount) });
      chrome.action.setBadgeBackgroundColor({ color: '#ff6600' });
    } catch (e) {
      matchCount.textContent = '?';
    }
  }

  // Update count on load and periodically
  updateCount();
  loadSavedSelector();
  setInterval(updateCount, 1000);
});
