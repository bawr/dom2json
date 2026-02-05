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
    const result = await sendMessage('generateSelector');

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
  });

  // Expose to console
  exposeBtn.addEventListener('click', async () => {
    await sendMessage('exposeToConsole');
    alert('Exposed to console!\n\nOpen DevTools (F12) and access:\n- window.__dom2json_selected\n- window.__dom2json_selector');
  });

  // Clear selection
  clearBtn.addEventListener('click', async () => {
    await sendMessage('clearSelection');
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

  // Show pre-generated result if available
  async function loadLastResult() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    try {
      const { result } = await chrome.tabs.sendMessage(tab.id, { action: 'getLastResult' });
      if (result && !result.error) {
        selectorOutput.textContent = result.selector;
        matchCount.textContent = result.matchedCount;
        codeOutput.textContent = result.extractionCode;
        selectorSection.classList.add('visible');
        codeSection.classList.add('visible');
      }
    } catch (e) { /* no result yet */ }
  }

  // Update count on load and periodically
  updateCount();
  loadLastResult();
  setInterval(updateCount, 1000);
});
