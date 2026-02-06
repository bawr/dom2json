async function getAllSavedSelectors() {
  const data = await chrome.storage.local.get('savedSelectors');
  return data.savedSelectors || {};
}

// Convert a URL pattern with * wildcards to a RegExp
function urlPatternToRegex(pattern) {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  const withWildcards = escaped.replace(/\*/g, '.*');
  return new RegExp('^' + withWildcards + '$');
}

// Find the stored key that matches a URL (exact first, then wildcards)
function findMatchingUrlKey(all, url) {
  if (all[url]) return url;
  for (const key of Object.keys(all)) {
    if (key.includes('*') && urlPatternToRegex(key).test(url)) {
      return key;
    }
  }
  return null;
}

async function getSavedSelector(url) {
  const all = await getAllSavedSelectors();
  const key = findMatchingUrlKey(all, url);
  if (!key) return null;
  return { ...all[key], _urlKey: key };
}

async function saveSelector(url, selectorData) {
  const all = await getAllSavedSelectors();
  all[url] = { ...selectorData, savedAt: Date.now() };
  await chrome.storage.local.set({ savedSelectors: all });
}

async function renameSelectorUrl(oldUrl, newUrl) {
  const all = await getAllSavedSelectors();
  if (!all[oldUrl]) return;
  all[newUrl] = all[oldUrl];
  if (oldUrl !== newUrl) delete all[oldUrl];
  await chrome.storage.local.set({ savedSelectors: all });
}

async function deleteSelector(url) {
  const all = await getAllSavedSelectors();
  delete all[url];
  await chrome.storage.local.set({ savedSelectors: all });
}

async function clearAllSelectors() {
  await chrome.storage.local.remove('savedSelectors');
}

// --- Extracted data helpers ---

async function getAllExtractedData() {
  const data = await chrome.storage.local.get('extractedData');
  return data.extractedData || [];
}

function extractFieldsForDedup(item) {
  const { id, url, extractedAt, ...fields } = item;
  return JSON.stringify(fields);
}

async function addExtractedData(url, items) {
  const all = await getAllExtractedData();
  const existing = new Set(
    all.filter(e => e.url === url).map(e => extractFieldsForDedup(e))
  );

  const now = Date.now();
  let added = 0;
  for (let i = 0; i < items.length; i++) {
    const key = extractFieldsForDedup({ ...items[i] });
    if (!existing.has(key)) {
      existing.add(key);
      all.push({ id: now + '-' + i, url, extractedAt: now, ...items[i] });
      added++;
    }
  }

  await chrome.storage.local.set({ extractedData: all });
  return { total: items.length, added };
}

async function deleteExtractedItem(id) {
  const all = await getAllExtractedData();
  await chrome.storage.local.set({ extractedData: all.filter(e => e.id !== id) });
}

async function clearExtractedData() {
  await chrome.storage.local.remove('extractedData');
}

// --- View settings helpers ---

const DEFAULT_VIEW_SETTINGS = {
  fieldVisibility: {},  // {fieldName: bool} — new fields default to visible
  previewImages: false,
  showSource: true,
  showDate: true,
  skipDuplicates: false,
  stripParams: false
};

async function getViewSettings() {
  const data = await chrome.storage.local.get('extractedViewSettings');
  return { ...DEFAULT_VIEW_SETTINGS, ...data.extractedViewSettings };
}

async function saveViewSettings(settings) {
  await chrome.storage.local.set({ extractedViewSettings: settings });
}
