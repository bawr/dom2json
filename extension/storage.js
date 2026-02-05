async function getAllSavedSelectors() {
  const data = await chrome.storage.local.get('savedSelectors');
  return data.savedSelectors || {};
}

async function getSavedSelector(url) {
  const all = await getAllSavedSelectors();
  return all[url] || null;
}

async function saveSelector(url, selectorData) {
  const all = await getAllSavedSelectors();
  all[url] = { ...selectorData, savedAt: Date.now() };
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

async function addExtractedData(url, items) {
  const all = await getAllExtractedData();
  const existing = new Set(
    all.filter(e => e.url === url).map(e => JSON.stringify({
      text: e.text, link: e.link, image: e.image, title: e.title, alt: e.alt
    }))
  );

  const now = Date.now();
  let added = 0;
  for (let i = 0; i < items.length; i++) {
    const key = JSON.stringify({
      text: items[i].text, link: items[i].link, image: items[i].image,
      title: items[i].title, alt: items[i].alt
    });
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
  showText: true,
  showTitle: false,
  showLink: true,
  showImage: false,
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
