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
