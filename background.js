'use strict';

function t(key, fallback) {
  try {
    const msg = chrome.i18n && chrome.i18n.getMessage ? chrome.i18n.getMessage(key) : '';
    return msg || fallback;
  } catch (_) {
    return fallback;
  }
}

function registerContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'open-redactor',
      title: t('menuRedact', 'RedactScrub: Open Offline PDF Redactor'),
      contexts: ['page', 'link'],
    });
    chrome.contextMenus.create({
      id: 'open-metadata',
      title: t('menuMetadata', 'RedactScrub: Open Metadata Scrubber'),
      contexts: ['page', 'link'],
    });
  });
}

chrome.runtime.onInstalled.addListener(registerContextMenus);
chrome.runtime.onStartup.addListener(registerContextMenus);

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === 'open-redactor') {
    chrome.tabs.create({ url: 'https://redactscrub.com/' });
  } else if (info.menuItemId === 'open-metadata') {
    chrome.tabs.create({ url: 'https://redactscrub.com/remove-pdf-metadata/' });
  }
});
