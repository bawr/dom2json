importScripts('storage.js');

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.action === 'updateBadge') {
    const tabId = sender.tab?.id;
    const opts = tabId != null ? { tabId } : {};
    if (msg.text) {
      chrome.action.setBadgeText({ ...opts, text: msg.text });
      chrome.action.setBadgeBackgroundColor({ ...opts, color: '#ff6600' });
    } else {
      chrome.action.setBadgeText({ ...opts, text: '' });
    }
  }
});

// Update badge when switching tabs
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const tab = await chrome.tabs.get(activeInfo.tabId);
  await updateBadgeForTab(tab);
});

// Update badge when a tab finishes navigating
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete') {
    await updateBadgeForTab(tab);
  }
});

async function updateBadgeForTab(tab) {
  if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
    chrome.action.setBadgeText({ tabId: tab.id, text: '' });
    return;
  }

  const saved = await getSavedSelector(tab.url);
  if (!saved) {
    chrome.action.setBadgeText({ tabId: tab.id, text: '' });
    return;
  }

  try {
    const response = await chrome.tabs.sendMessage(tab.id, {
      action: 'runSavedSelector',
      selector: saved.selector
    });
    chrome.action.setBadgeText({ tabId: tab.id, text: String(response.matchedCount) });
    chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#ff6600' });
  } catch (e) {
    // Content script not ready — show a dot to indicate a saved selector exists
    chrome.action.setBadgeText({ tabId: tab.id, text: '...' });
    chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#888888' });
  }
}
