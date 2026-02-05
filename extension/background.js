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
