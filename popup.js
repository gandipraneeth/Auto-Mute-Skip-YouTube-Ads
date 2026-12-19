/*
 * Auto-Mute & Skip YouTube Ads — popup logic.
 * Reads/writes settings + stats in chrome.storage.local.
 *
 * Cross-browser note: the callback form of chrome.storage is used
 * deliberately — it works in Chromium MV3 and in Firefox MV3
 * (Firefox exposes the chrome.* namespace with callbacks alongside
 * the promise-based browser.* namespace). All extension-API access
 * is feature-detected so the popup still renders with defaults if
 * storage is unavailable.
 */
(function () {
  'use strict';

  var AdDetect = window.AdDetect;
  var els = {
    enabled: document.getElementById('enabled'),
    muteAds: document.getElementById('muteAds'),
    autoSkip: document.getElementById('autoSkip'),
    pill: document.getElementById('status-pill'),
    muted: document.getElementById('stat-muted'),
    skipped: document.getElementById('stat-skipped'),
    time: document.getElementById('stat-time'),
    reset: document.getElementById('reset')
  };

  function storageArea() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return chrome.storage.local;
    }
    return null;
  }

  function hasError() {
    return typeof chrome !== 'undefined' &&
      chrome.runtime && !!chrome.runtime.lastError;
  }

  function render(settings, stats) {
    var s = AdDetect.normalizeSettings(settings);
    var st = AdDetect.normalizeStats(stats);

    els.enabled.checked = s.enabled;
    els.muteAds.checked = s.muteAds;
    els.autoSkip.checked = s.autoSkip;

    // Sub-toggles only matter when the master switch is on.
    els.muteAds.disabled = !s.enabled;
    els.autoSkip.disabled = !s.enabled;
    els.muteAds.closest('.row').classList.toggle('row-disabled', !s.enabled);
    els.autoSkip.closest('.row').classList.toggle('row-disabled', !s.enabled);

    els.pill.textContent = s.enabled ? 'On' : 'Off';
    els.pill.classList.toggle('pill-on', s.enabled);

    els.muted.textContent = AdDetect.formatCount(st.adsMuted);
    els.skipped.textContent = AdDetect.formatCount(st.skipClicks);
    els.time.textContent = AdDetect.formatDuration(st.secondsMuted);
  }

  function load() {
    var area = storageArea();
    if (!area) {
      render({}, null);
      return;
    }
    area.get(
      ['enabled', 'muteAds', 'autoSkip', 'stats'],
      function (items) {
        if (hasError()) return;
        render(items || {}, items && items.stats);
      }
    );
  }

  function saveSetting(key, value) {
    var area = storageArea();
    if (!area) return;
    var update = {};
    update[key] = value;
    area.set(update, function () {
      if (hasError()) return;
      load();
    });
  }

  els.enabled.addEventListener('change', function () {
    saveSetting('enabled', els.enabled.checked);
  });
  els.muteAds.addEventListener('change', function () {
    saveSetting('muteAds', els.muteAds.checked);
  });
  els.autoSkip.addEventListener('change', function () {
    saveSetting('autoSkip', els.autoSkip.checked);
  });

  els.reset.addEventListener('click', function () {
    var area = storageArea();
    if (!area) return;
    // statsResetAt stamps the reset: content scripts drop any stats
    // delta stamped before it, so an open tab cannot resurrect
    // pre-reset counts after a reset.
    area.set(
      {
        stats: { adsMuted: 0, skipClicks: 0, secondsMuted: 0 },
        statsResetAt: Date.now()
      },
      function () {
        if (hasError()) return;
        load();
      }
    );
  });

  // Keep the popup live if stats change while it is open.
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function (changes, areaName) {
      if (areaName === 'local' && (changes.stats || changes.statsResetAt || changes.enabled)) load();
    });
  }

  load();
})();
