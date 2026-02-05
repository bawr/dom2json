(function() {
  'use strict';

  // State
  let selectionMode = false;
  let currentElement = null;
  let selectedElements = [];
  let overlay = null;
  let statusBox = null;
  let lastResult = null;

  // Initialize
  function init() {
    // Listen for messages from popup
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (msg.action === 'startSelection') {
        startSelectionMode();
        sendResponse({ success: true });
      } else if (msg.action === 'getSelected') {
        sendResponse({ elements: selectedElements.length });
      } else if (msg.action === 'generateSelector') {
        const result = generateCommonSelector();
        sendResponse(result);
      } else if (msg.action === 'exposeToConsole') {
        exposeToConsole();
        sendResponse({ success: true });
      } else if (msg.action === 'getLastResult') {
        sendResponse({ result: lastResult });
      } else if (msg.action === 'runSavedSelector') {
        try {
          const matched = document.querySelectorAll(msg.selector);
          sendResponse({ matchedCount: matched.length });
        } catch (e) {
          sendResponse({ matchedCount: 0 });
        }
      } else if (msg.action === 'runExtraction') {
        try {
          const els = document.querySelectorAll(msg.selector);
          const data = Array.from(els).map(el => ({
            text: el.textContent?.trim() || null,
            link: el.querySelector('a')?.href || el.closest('a')?.href || null,
            image: el.querySelector('img')?.src || null,
            title: el.querySelector('[title]')?.title || el.title || null,
            alt: el.querySelector('img')?.alt || null
          }));
          sendResponse({ data });
        } catch (e) {
          sendResponse({ data: [] });
        }
      } else if (msg.action === 'clearSelection') {
        clearSelection();
        sendResponse({ success: true });
      }
      return true;
    });
  }

  // Start selection mode
  function startSelectionMode() {
    if (selectionMode) return;
    selectionMode = true;

    // Create overlay
    overlay = document.createElement('div');
    overlay.className = 'dom2json-overlay';
    document.body.appendChild(overlay);

    // Create status box
    statusBox = document.createElement('div');
    statusBox.className = 'dom2json-status';
    updateStatus();
    document.body.appendChild(statusBox);

    // Add event listeners
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('keydown', onKeyDown, true);

    // Prevent clicks from triggering page actions
    document.addEventListener('click', preventClick, true);
  }

  // Stop selection mode
  function stopSelectionMode() {
    if (!selectionMode) return;
    selectionMode = false;

    // Remove overlay
    if (overlay) {
      overlay.remove();
      overlay = null;
    }

    // Remove status box
    if (statusBox) {
      statusBox.remove();
      statusBox = null;
    }

    // Remove current highlight
    if (currentElement) {
      currentElement.classList.remove('dom2json-highlight');
      currentElement = null;
    }

    // Remove event listeners
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('click', preventClick, true);

    // Auto-generate selector, save to storage, and update badge
    if (selectedElements.length > 0) {
      lastResult = generateCommonSelector();
      chrome.runtime.sendMessage({
        action: 'updateBadge',
        text: String(lastResult.matchedCount)
      });
      chrome.storage.local.get('savedSelectors', (data) => {
        const all = data.savedSelectors || {};
        all[window.location.href] = {
          selector: lastResult.selector,
          extractionCode: lastResult.extractionCode,
          savedAt: Date.now()
        };
        chrome.storage.local.set({ savedSelectors: all });
      });
    }
  }

  function preventClick(e) {
    if (selectionMode) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function onMouseMove(e) {
    if (!selectionMode) return;

    const target = document.elementFromPoint(e.clientX, e.clientY);
    if (target && target !== currentElement &&
        !target.classList.contains('dom2json-overlay') &&
        !target.classList.contains('dom2json-status')) {

      // Remove highlight from previous element
      if (currentElement) {
        currentElement.classList.remove('dom2json-highlight');
      }

      currentElement = target;
      currentElement.classList.add('dom2json-highlight');
      updateStatus();
    }
  }

  function onKeyDown(e) {
    if (!selectionMode) return;

    const key = e.key.toLowerCase();

    if (key === 'w') {
      // Broader selection - go to parent
      e.preventDefault();
      if (currentElement && currentElement.parentElement &&
          currentElement.parentElement !== document.body &&
          currentElement.parentElement !== document.documentElement) {
        currentElement.classList.remove('dom2json-highlight');
        currentElement = currentElement.parentElement;
        currentElement.classList.add('dom2json-highlight');
        updateStatus();
      }
    } else if (key === 's') {
      // Narrower selection - go to first child
      e.preventDefault();
      if (currentElement && currentElement.children.length > 0) {
        currentElement.classList.remove('dom2json-highlight');
        currentElement = currentElement.children[0];
        currentElement.classList.add('dom2json-highlight');
        updateStatus();
      }
    } else if (key === 'e') {
      // Accept selection
      e.preventDefault();
      if (currentElement && !selectedElements.includes(currentElement)) {
        selectedElements.push(currentElement);
        currentElement.classList.add('dom2json-selected');
        updateStatus();
      }
    } else if (key === 'q') {
      // Exit selection mode
      e.preventDefault();
      stopSelectionMode();
    }
  }

  function updateStatus() {
    if (!statusBox) return;

    let tagInfo = '';
    if (currentElement) {
      const tag = currentElement.tagName.toLowerCase();
      const id = currentElement.id ? `#${currentElement.id}` : '';
      const classes = currentElement.className
        .split(' ')
        .filter(c => !c.startsWith('dom2json-'))
        .slice(0, 3)
        .map(c => `.${c}`)
        .join('');
      tagInfo = `<${tag}${id}${classes}>`;
    }

    statusBox.innerHTML = `
      <div><strong>Selection Mode</strong></div>
      <div>Current: ${tagInfo || 'none'}</div>
      <div>Selected: ${selectedElements.length} element(s)</div>
      <hr style="border-color:#555;margin:5px 0">
      <div><kbd>W</kbd> broader <kbd>S</kbd> narrower</div>
      <div><kbd>E</kbd> select <kbd>Q</kbd> exit</div>
    `;
  }

  function clearSelection() {
    selectedElements.forEach(el => {
      el.classList.remove('dom2json-selected');
    });
    selectedElements = [];
    lastResult = null;
    chrome.runtime.sendMessage({ action: 'updateBadge', text: '' });
  }

  // Generate a common CSS selector for all selected elements
  function generateCommonSelector() {
    if (selectedElements.length === 0) {
      return { error: 'No elements selected' };
    }

    // Find common ancestor
    const commonAncestor = findCommonAncestor(selectedElements);

    // Get paths from common ancestor to each selected element
    const features = selectedElements.map(el => extractFeatures(el));

    // Find common features
    const commonSelector = findCommonSelector(features, commonAncestor);

    // Test the selector
    const matched = document.querySelectorAll(commonSelector);

    // Generate extraction code
    const extractionCode = generateExtractionCode(commonSelector, selectedElements);

    return {
      selector: commonSelector,
      matchedCount: matched.length,
      selectedCount: selectedElements.length,
      extractionCode: extractionCode
    };
  }

  function findCommonAncestor(elements) {
    if (elements.length === 1) return elements[0].parentElement;

    // Get all ancestors of first element
    let ancestors = [];
    let el = elements[0];
    while (el) {
      ancestors.push(el);
      el = el.parentElement;
    }

    // Find first common ancestor
    for (let i = 1; i < elements.length; i++) {
      let current = elements[i];
      while (current) {
        if (ancestors.includes(current)) {
          ancestors = ancestors.slice(ancestors.indexOf(current));
          break;
        }
        current = current.parentElement;
      }
    }

    return ancestors[0] || document.body;
  }

  function extractFeatures(el) {
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id,
      classes: Array.from(el.classList).filter(c => !c.startsWith('dom2json-')),
      attributes: Array.from(el.attributes)
        .filter(a => !['class', 'id', 'style'].includes(a.name))
        .map(a => ({ name: a.name, value: a.value })),
      parent: el.parentElement ? {
        tag: el.parentElement.tagName.toLowerCase(),
        classes: Array.from(el.parentElement.classList).filter(c => !c.startsWith('dom2json-'))
      } : null
    };
  }

  function findCommonSelector(features, ancestor) {
    // Start with tag name if all same
    const tags = [...new Set(features.map(f => f.tag))];
    let selector = tags.length === 1 ? tags[0] : '*';

    // Find common classes
    if (features.length > 0) {
      let commonClasses = features[0].classes;
      for (let i = 1; i < features.length; i++) {
        commonClasses = commonClasses.filter(c => features[i].classes.includes(c));
      }

      if (commonClasses.length > 0) {
        // Pick the most specific common class
        const classSelector = commonClasses.map(c => `.${CSS.escape(c)}`).join('');
        selector = (selector === '*' ? '' : selector) + classSelector;
      }
    }

    // Find common attributes
    const commonAttrs = findCommonAttributes(features);
    for (const attr of commonAttrs) {
      selector += `[${attr.name}]`;
    }

    // If selector is still too generic, try to use parent context
    if (selector === '*' || selector === tags[0]) {
      const parentFeatures = features
        .filter(f => f.parent)
        .map(f => f.parent);

      if (parentFeatures.length > 0) {
        let parentClasses = parentFeatures[0].classes;
        for (let i = 1; i < parentFeatures.length; i++) {
          parentClasses = parentClasses.filter(c => parentFeatures[i].classes.includes(c));
        }

        if (parentClasses.length > 0) {
          const parentSelector = parentClasses.map(c => `.${CSS.escape(c)}`).join('');
          selector = `${parentSelector} > ${selector}`;
        }
      }
    }

    // Try data attributes
    if (features.every(f => f.attributes.some(a => a.name.startsWith('data-')))) {
      const dataAttrs = features[0].attributes.filter(a => a.name.startsWith('data-'));
      for (const attr of dataAttrs) {
        if (features.every(f => f.attributes.some(a => a.name === attr.name))) {
          selector = (selector === '*' ? '' : selector) + `[${attr.name}]`;
          break;
        }
      }
    }

    return selector || '*';
  }

  function findCommonAttributes(features) {
    if (features.length === 0) return [];

    let common = features[0].attributes.map(a => a.name);
    for (let i = 1; i < features.length; i++) {
      const attrNames = features[i].attributes.map(a => a.name);
      common = common.filter(name => attrNames.includes(name));
    }

    return common.map(name => ({ name }));
  }

  function generateExtractionCode(selector, elements) {
    // Analyze what attributes are present in selected elements
    const attrAnalysis = {};

    elements.forEach(el => {
      // Check for common data sources
      const checks = {
        'text': el.textContent?.trim().slice(0, 50),
        'href': el.querySelector('a')?.href || el.closest('a')?.href,
        'src': el.querySelector('img')?.src,
        'title': el.querySelector('[title]')?.title || el.title,
        'alt': el.querySelector('img')?.alt,
        'data-*': Array.from(el.attributes).filter(a => a.name.startsWith('data-')).map(a => a.name)
      };

      for (const [key, value] of Object.entries(checks)) {
        if (value && (Array.isArray(value) ? value.length > 0 : true)) {
          attrAnalysis[key] = (attrAnalysis[key] || 0) + 1;
        }
      }
    });

    // Build extraction based on what's commonly available
    const extractors = [];

    if (attrAnalysis['text'] === elements.length) {
      extractors.push(`text: el.textContent?.trim()`);
    }
    if (attrAnalysis['href'] === elements.length) {
      extractors.push(`link: el.querySelector('a')?.href || el.closest('a')?.href`);
    }
    if (attrAnalysis['src'] === elements.length) {
      extractors.push(`image: el.querySelector('img')?.src`);
    }
    if (attrAnalysis['title'] === elements.length) {
      extractors.push(`title: el.querySelector('[title]')?.title || el.title`);
    }
    if (attrAnalysis['alt'] === elements.length) {
      extractors.push(`alt: el.querySelector('img')?.alt`);
    }

    // Add fallback for text extraction from common nested elements
    if (!extractors.some(e => e.includes('text'))) {
      extractors.push(`text: el.textContent?.trim()`);
    }

    const code = `// CSS Selector: ${selector}
// Matched ${document.querySelectorAll(selector).length} elements

const elements = document.querySelectorAll('${selector.replace(/'/g, "\\'")}');
const data = Array.from(elements).map(el => ({
  ${extractors.join(',\n  ')}
}));

console.table(data);
data; // Returns the array`;

    return code;
  }

  function exposeToConsole() {
    // Expose selected elements to console
    window.__dom2json_selected = selectedElements;
    window.__dom2json_selector = generateCommonSelector();

    console.log('%c[DOM2JSON] Exposed to console:', 'color: #00ff00; font-weight: bold');
    console.log('  window.__dom2json_selected - Array of selected elements');
    console.log('  window.__dom2json_selector - Generated selector info');
  }

  // Initialize on load
  init();
})();
