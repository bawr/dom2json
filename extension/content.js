(function() {
  'use strict';

  // State
  let selectionMode = false;
  let currentElement = null;
  let selectedElements = [];          // D-selected data items
  let childSelections = new Map();    // Map<D-element, [{element, name}]>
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
        const fieldCount = Array.from(childSelections.values())
          .reduce((sum, arr) => sum + arr.length, 0);
        sendResponse({ elements: selectedElements.length, fields: fieldCount });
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
          const fields = msg.fields;
          let data;
          if (fields && fields.length > 0) {
            data = Array.from(els).map(el => {
              const item = {};
              for (const field of fields) {
                item[field.name] = extractFieldValue(el, field);
              }
              return item;
            });
          } else {
            // Fallback: no fields defined, extract textContent
            data = Array.from(els).map(el => ({
              text: el.textContent?.trim() || null
            }));
          }
          sendResponse({ data });
        } catch (e) {
          sendResponse({ data: [] });
        }
      } else if (msg.action === 'highlightField') {
        clearFieldHighlights();
        try {
          const parents = document.querySelectorAll(msg.selector);
          parents.forEach(parent => {
            if (msg.relativeSelector) {
              let sel = msg.relativeSelector;
              if (sel.startsWith('> ')) sel = ':scope ' + sel;
              const child = parent.querySelector(sel);
              if (child) child.classList.add('dom2json-field-highlight');
            } else {
              parent.classList.add('dom2json-field-highlight');
            }
          });
        } catch (e) { /* ignore */ }
        sendResponse({ success: true });
      } else if (msg.action === 'clearHighlightField') {
        clearFieldHighlights();
        sendResponse({ success: true });
      } else if (msg.action === 'clearSelection') {
        clearSelection();
        sendResponse({ success: true });
      }
      return true;
    });
  }

  // Extract a field value from a parent element using field definition
  function extractFieldValue(parentEl, field) {
    let target = parentEl;
    if (field.relativeSelector) {
      // Handle selectors that start with "> " (direct child)
      let sel = field.relativeSelector;
      if (sel.startsWith('> ')) {
        sel = ':scope ' + sel;
      }
      try {
        target = parentEl.querySelector(sel) || parentEl;
      } catch (e) {
        target = parentEl;
      }
    }
    return applyExtract(target, field.extract);
  }

  // Apply an extraction type to an element
  function applyExtract(el, extract) {
    switch (extract) {
      case 'href':
        return el.href || el.querySelector('a')?.href || null;
      case 'src':
        return el.src || el.querySelector('img')?.src || null;
      case 'value':
        return el.value || null;
      case 'querySelector_a_href':
        return el.querySelector('a')?.href || null;
      case 'alt':
        return el.alt || null;
      case 'querySelector_a_text':
        return el.querySelector('a')?.textContent?.trim() || null;
      case 'querySelector_img_src':
        return el.querySelector('img')?.src || null;
      case 'querySelector_img_alt':
        return el.querySelector('img')?.alt || null;
      default:
        return el.textContent?.trim() || null;
    }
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
        // Reuse an existing wildcard key if one matches this URL
        const url = window.location.href;
        let key = url;
        for (const k of Object.keys(all)) {
          if (k === url) { key = k; break; }
          if (k.includes('*')) {
            const re = new RegExp('^' + k.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
            if (re.test(url)) { key = k; break; }
          }
        }
        all[key] = {
          selector: lastResult.selector,
          fields: lastResult.fields || [],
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
    } else if (key === 'd') {
      // Select current element as a data item
      e.preventDefault();
      if (currentElement && !selectedElements.includes(currentElement)) {
        selectedElements.push(currentElement);
        currentElement.classList.add('dom2json-selected');
        if (!childSelections.has(currentElement)) {
          childSelections.set(currentElement, []);
        }
        updateStatus();
      }
    } else if (key === 'e') {
      // Select current element as a field of its nearest D-ancestor
      e.preventDefault();
      if (!currentElement) return;

      // Don't allow selecting a D-element as its own field
      if (selectedElements.includes(currentElement)) return;

      const parentDataItem = findParentDataItem(currentElement);
      if (!parentDataItem) return;

      // Check if already selected as a child
      const children = childSelections.get(parentDataItem) || [];
      if (children.some(c => c.element === currentElement)) return;

      const tag = currentElement.tagName.toLowerCase();
      const isLink = isLinkElement(currentElement);
      const isImage = isImageElement(currentElement);

      if (isLink) {
        // Links produce two fields: URL and text
        const isDirectA = tag === 'a';
        const urlName = autoNameField(currentElement, children, 'link_url');
        children.push({
          element: currentElement,
          name: urlName,
          extract: isDirectA ? 'href' : 'querySelector_a_href'
        });
        const textName = autoNameField(currentElement, children, 'link_text');
        children.push({
          element: currentElement,
          name: textName,
          extract: isDirectA ? 'textContent' : 'querySelector_a_text'
        });
      } else if (isImage) {
        // Images produce two fields: src and alt
        const isDirectImg = tag === 'img';
        const srcName = autoNameField(currentElement, children, 'image_url');
        children.push({
          element: currentElement,
          name: srcName,
          extract: isDirectImg ? 'src' : 'querySelector_img_src'
        });
        const altName = autoNameField(currentElement, children, 'image_alt');
        children.push({
          element: currentElement,
          name: altName,
          extract: isDirectImg ? 'alt' : 'querySelector_img_alt'
        });
      } else {
        const name = autoNameField(currentElement, children);
        children.push({ element: currentElement, name });
      }
      childSelections.set(parentDataItem, children);
      currentElement.classList.add('dom2json-child-selected');
      updateStatus();
    } else if (key === 'g') {
      // Find nearest <img> and add it as a field
      e.preventDefault();
      if (!currentElement) return;

      const parentDataItem = findParentDataItem(currentElement) ||
        (selectedElements.includes(currentElement) ? currentElement : null);
      if (!parentDataItem) return;

      const img = findNearestImg(currentElement, parentDataItem);
      if (!img) return;

      const children = childSelections.get(parentDataItem) || [];
      if (children.some(c => c.element === img)) return;

      const isDirectChild = img.parentElement === parentDataItem;
      const srcName = autoNameField(img, children, 'image_url');
      children.push({ element: img, name: srcName, extract: 'src' });
      const altName = autoNameField(img, children, 'image_alt');
      children.push({ element: img, name: altName, extract: 'alt' });

      childSelections.set(parentDataItem, children);
      img.classList.add('dom2json-child-selected');
      updateStatus();
    } else if (key === 'q') {
      // Exit selection mode
      e.preventDefault();
      stopSelectionMode();
    }
  }

  // Find nearest <img> relative to el, staying within the boundary of a D-parent
  function findNearestImg(el, boundary) {
    // 1. Check self
    if (el.tagName.toLowerCase() === 'img') return el;
    // 2. Check descendants
    const descendant = el.querySelector('img');
    if (descendant) return descendant;
    // 3. Walk up toward boundary, checking siblings at each level
    let current = el;
    while (current && current !== boundary) {
      // Check previous siblings
      let sib = current.previousElementSibling;
      while (sib) {
        if (sib.tagName.toLowerCase() === 'img') return sib;
        const inner = sib.querySelector('img');
        if (inner) return inner;
        sib = sib.previousElementSibling;
      }
      // Check next siblings
      sib = current.nextElementSibling;
      while (sib) {
        if (sib.tagName.toLowerCase() === 'img') return sib;
        const inner = sib.querySelector('img');
        if (inner) return inner;
        sib = sib.nextElementSibling;
      }
      current = current.parentElement;
    }
    // 4. Last resort: anywhere inside the boundary
    return boundary.querySelector('img');
  }

  // Find nearest D-selected ancestor of an element
  function findParentDataItem(el) {
    let current = el.parentElement;
    while (current) {
      if (selectedElements.includes(current)) return current;
      current = current.parentElement;
    }
    return null;
  }

  // Auto-name a field based on its element type and content
  function autoNameField(el, existingChildren, suggestedName) {
    let name = suggestedName;

    if (!name) {
      const tag = el.tagName.toLowerCase();

      if (tag === 'a' || el.querySelector('a')) {
        name = 'link';
      } else if (tag === 'img' || el.querySelector('img')) {
        name = 'image';
      } else if (/^h[1-6]$/.test(tag)) {
        name = 'heading';
      } else if (tag === 'time') {
        name = 'date';
      } else {
        // Try to use a meaningful class name
        const classes = Array.from(el.classList).filter(c => !c.startsWith('dom2json-'));
        if (classes.length > 0) {
          name = classes[0];
        } else {
          name = 'field_' + (existingChildren.length + 1);
        }
      }
    }

    // Deduplicate within same parent
    const existingNames = existingChildren.map(c => c.name);
    if (existingNames.includes(name)) {
      let suffix = 2;
      while (existingNames.includes(name + '_' + suffix)) suffix++;
      name = name + '_' + suffix;
    }

    return name;
  }

  // Check if an element is or contains a link
  function isLinkElement(el) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'a') return true;
    return el.querySelectorAll('a').length === 1;
  }

  // Check if an element is or contains an image
  function isImageElement(el) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'img') return true;
    return el.querySelectorAll('img').length >= 1;
  }

  // Get extraction type for an element
  function getExtractType(el) {
    const tag = el.tagName.toLowerCase();

    if (tag === 'a') return 'href';
    if (tag === 'img') return 'src';
    if (tag === 'input') return 'value';

    // Check if the element contains an <a> as primary content
    const anchors = el.querySelectorAll('a');
    if (anchors.length === 1) return 'querySelector_a_href';

    // Check if contains an <img>
    const imgs = el.querySelectorAll('img');
    if (imgs.length > 0) return 'querySelector_img_src';

    return 'textContent';
  }

  // Generate a relative CSS selector from parent to child
  function generateRelativeSelector(parent, child) {
    const tag = child.tagName.toLowerCase();
    const classes = Array.from(child.classList)
      .filter(c => !c.startsWith('dom2json-'))
      .map(c => '.' + CSS.escape(c))
      .join('');

    let selector = tag + classes;

    // Check uniqueness within parent
    try {
      const matches = parent.querySelectorAll(':scope ' + selector);
      if (matches.length === 1 && matches[0] === child) return selector;
    } catch (e) {
      // Fall through to more specific selector
    }

    // Try adding common attributes
    for (const attr of ['role', 'type', 'name', 'data-testid']) {
      if (child.hasAttribute(attr)) {
        selector += `[${attr}="${CSS.escape(child.getAttribute(attr))}"]`;
        try {
          const matches = parent.querySelectorAll(':scope ' + selector);
          if (matches.length === 1 && matches[0] === child) return selector;
        } catch (e) { /* continue */ }
      }
    }

    // Use nth-of-type as last resort
    const siblings = parent.querySelectorAll(':scope > ' + tag + classes);
    if (siblings.length > 1) {
      // Find position among same-type siblings
      let index = 1;
      let current = child;
      while (current.previousElementSibling) {
        if (current.previousElementSibling.matches(tag + classes)) index++;
        current = current.previousElementSibling;
      }
      // Try direct child with nth-of-type
      const directSelector = tag + (classes || '') + ':nth-of-type(' + index + ')';
      try {
        const matches = parent.querySelectorAll(':scope > ' + directSelector);
        if (matches.length === 1 && matches[0] === child) return '> ' + directSelector;
      } catch (e) { /* continue */ }
    }

    // Build path from parent to child
    const path = [];
    let node = child;
    while (node && node !== parent) {
      const nodeTag = node.tagName.toLowerCase();
      const nodeClasses = Array.from(node.classList)
        .filter(c => !c.startsWith('dom2json-'))
        .map(c => '.' + CSS.escape(c))
        .join('');
      path.unshift(nodeTag + nodeClasses);
      node = node.parentElement;
    }

    return path.join(' > ');
  }

  // Find common relative selectors across multiple D-elements for their E-children
  function buildFieldDefinitions() {
    const fields = [];

    // Get the first D-element that has children as the reference
    let referenceParent = null;
    let referenceChildren = [];
    for (const [parent, children] of childSelections) {
      if (children.length > 0) {
        referenceParent = parent;
        referenceChildren = children;
        break;
      }
    }

    if (!referenceParent || referenceChildren.length === 0) return fields;

    for (let i = 0; i < referenceChildren.length; i++) {
      const child = referenceChildren[i];
      const relSel = generateRelativeSelector(referenceParent, child.element);
      const extract = child.extract || getExtractType(child.element);

      // Verify selector works across other D-elements too
      let commonSelector = relSel;
      for (const [parent, children] of childSelections) {
        if (parent === referenceParent) continue;
        if (children.length === 0) continue;
        // Check if the relative selector finds something in this parent
        try {
          const match = parent.querySelector(commonSelector.replace(/^> /, ':scope > '));
          if (!match) {
            // Selector doesn't work for this parent; keep the reference selector anyway
            break;
          }
        } catch (e) { /* ignore */ }
      }

      fields.push({
        name: child.name,
        relativeSelector: commonSelector,
        extract: extract
      });
    }

    return fields;
  }

  // Describe what an element contains for the status display
  function describeElement(el) {
    const tag = el.tagName.toLowerCase();
    const parts = [];

    // Direct tag type hints
    if (tag === 'a') parts.push('link');
    else if (tag === 'img') parts.push('image');
    else if (tag === 'input' || tag === 'textarea' || tag === 'select') parts.push('input');
    else if (/^h[1-6]$/.test(tag)) parts.push('heading');
    else if (tag === 'time') parts.push('date');

    // Notable children (only if element isn't that type itself)
    if (tag !== 'a' && el.querySelector('a')) parts.push('has &lt;a&gt;');
    if (tag !== 'img' && el.querySelector('img')) parts.push('has &lt;img&gt;');
    if (tag !== 'time' && el.querySelector('time')) parts.push('has &lt;time&gt;');

    // What extraction would produce
    const extract = getExtractType(el);
    const extractLabel = formatExtractType(extract);

    return { parts, extractLabel };
  }

  // Human-readable extract type
  function formatExtractType(extract) {
    switch (extract) {
      case 'href': return 'href';
      case 'src': return 'src';
      case 'value': return 'value';
      case 'querySelector_a_href': return 'child a.href';
      case 'alt': return 'alt';
      case 'querySelector_a_text': return 'child a.text';
      case 'querySelector_img_src': return 'child img.src';
      case 'querySelector_img_alt': return 'child img.alt';
      default: return 'text';
    }
  }

  function updateStatus() {
    if (!statusBox) return;

    let tagInfo = '';
    let contentHint = '';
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

      const desc = describeElement(currentElement);
      const hints = [];
      if (desc.parts.length > 0) hints.push(desc.parts.join(', '));
      hints.push('→ ' + desc.extractLabel);
      contentHint = `<div style="color:#aaa;font-size:11px">${hints.join(' · ')}</div>`;
    }

    const fieldCount = Array.from(childSelections.values())
      .reduce((sum, arr) => sum + arr.length, 0);

    statusBox.innerHTML = `
      <div><strong>Selection Mode</strong></div>
      <div>Current: ${tagInfo || 'none'}</div>
      ${contentHint}
      <div>Data items: ${selectedElements.length} | Fields: ${fieldCount}</div>
      <hr style="border-color:#555;margin:5px 0">
      <div><kbd>D</kbd> select item <kbd>E</kbd> select field</div>
      <div><kbd>G</kbd> grab nearest image</div>
      <div><kbd>W</kbd> broader <kbd>S</kbd> narrower</div>
      <div><kbd>Q</kbd> exit</div>
    `;
  }

  function clearFieldHighlights() {
    document.querySelectorAll('.dom2json-field-highlight').forEach(el => {
      el.classList.remove('dom2json-field-highlight');
    });
  }

  function clearSelection() {
    selectedElements.forEach(el => {
      el.classList.remove('dom2json-selected');
    });
    // Clear child selection highlights
    for (const [, children] of childSelections) {
      for (const child of children) {
        child.element.classList.remove('dom2json-child-selected');
      }
    }
    selectedElements = [];
    childSelections = new Map();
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

    // Build field definitions from E-children
    const fields = buildFieldDefinitions();

    // Generate extraction code
    const extractionCode = generateExtractionCode(commonSelector, selectedElements, fields);

    return {
      selector: commonSelector,
      fields: fields,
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

  function generateExtractionCode(selector, elements, fields) {
    const escapedSelector = selector.replace(/'/g, "\\'");

    if (fields && fields.length > 0) {
      const fieldExtractors = fields.map(f => {
        const selPart = f.relativeSelector
          ? `el.querySelector('${f.relativeSelector.replace(/'/g, "\\'")}')`
          : 'el';
        switch (f.extract) {
          case 'href':
            return `  ${f.name}: ${selPart}?.href || null`;
          case 'src':
            return `  ${f.name}: ${selPart}?.src || null`;
          case 'value':
            return `  ${f.name}: ${selPart}?.value || null`;
          case 'alt':
            return `  ${f.name}: ${selPart}?.alt || null`;
          case 'querySelector_a_href':
            return `  ${f.name}: ${selPart}?.querySelector('a')?.href || null`;
          case 'querySelector_a_text':
            return `  ${f.name}: ${selPart}?.querySelector('a')?.textContent?.trim() || null`;
          case 'querySelector_img_src':
            return `  ${f.name}: ${selPart}?.querySelector('img')?.src || null`;
          case 'querySelector_img_alt':
            return `  ${f.name}: ${selPart}?.querySelector('img')?.alt || null`;
          default:
            return `  ${f.name}: ${selPart}?.textContent?.trim() || null`;
        }
      });

      return `const elements = document.querySelectorAll('${escapedSelector}');
const data = Array.from(elements).map(el => ({
${fieldExtractors.join(',\n')}
}));

console.table(data);
data; // Returns the array`;
    }

    // Fallback: analyze elements like before
    const attrAnalysis = {};
    elements.forEach(el => {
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

    const extractors = [];
    if (attrAnalysis['text'] === elements.length) {
      extractors.push(`  text: el.textContent?.trim()`);
    }
    if (attrAnalysis['href'] === elements.length) {
      extractors.push(`  link: el.querySelector('a')?.href || el.closest('a')?.href`);
    }
    if (attrAnalysis['src'] === elements.length) {
      extractors.push(`  image: el.querySelector('img')?.src`);
    }
    if (attrAnalysis['title'] === elements.length) {
      extractors.push(`  title: el.querySelector('[title]')?.title || el.title`);
    }
    if (attrAnalysis['alt'] === elements.length) {
      extractors.push(`  alt: el.querySelector('img')?.alt`);
    }
    if (!extractors.some(e => e.includes('text'))) {
      extractors.push(`  text: el.textContent?.trim()`);
    }

    return `const elements = document.querySelectorAll('${escapedSelector}');
const data = Array.from(elements).map(el => ({
${extractors.join(',\n')}
}));

console.table(data);
data; // Returns the array`;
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
