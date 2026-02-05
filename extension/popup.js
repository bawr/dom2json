document.addEventListener('DOMContentLoaded', () => {
  const countEl = document.getElementById('count');
  const startBtn = document.getElementById('startBtn');
  const generateBtn = document.getElementById('generateBtn');
  const exposeBtn = document.getElementById('exposeBtn');
  const clearBtn = document.getElementById('clearBtn');
  const selectorSection = document.getElementById('selectorSection');
  const codeSection = document.getElementById('codeSection');
  const selectorOutput = document.getElementById('selectorOutput');
  const codeOutput = document.getElementById('codeOutput');
  const matchCount = document.getElementById('matchCount');
  const extractBtn = document.getElementById('extractBtn');
  const extractStatus = document.getElementById('extractStatus');
  const viewExtractedBtn = document.getElementById('viewExtractedBtn');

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

    selectorSection.classList.add('visible');
    codeSection.classList.add('visible');

    // Show matched count on extension icon badge
    chrome.action.setBadgeText({ text: String(result.matchedCount) });
    chrome.action.setBadgeBackgroundColor({ color: '#ff6600' });

    // Save selector for this URL
    await saveSelector(tab.url, {
      selector: result.selector,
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
    await deleteSelector(tab.url);
    updateCount();
    selectorSection.classList.remove('visible');
    codeSection.classList.remove('visible');

    // Clear the badge
    chrome.action.setBadgeText({ text: '' });
  });

  // Copy buttons
  document.querySelectorAll('.copy-btn').forEach(btn => {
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

    try {
      const result = await chrome.tabs.sendMessage(tab.id, {
        action: 'runExtraction',
        selector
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

    selectorOutput.textContent = saved.selector;
    codeOutput.textContent = saved.extractionCode;
    selectorSection.classList.add('visible');
    codeSection.classList.add('visible');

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
