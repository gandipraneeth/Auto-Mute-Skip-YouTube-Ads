/*
 * Auto-Mute & Skip YouTube Ads — content script.
 *
 * What it does, and only this:
 *   1. While YouTube shows an ad, mute the video element (remembering
 *      your prior mute/volume state) and restore it when the ad ends.
 *   2. When YouTube's own standard Skip button is visible and enabled,
 *      click it (with a ~1s cooldown between clicks).
 *
 * No network calls. No request blocking. No hiding of page elements.
 * Settings and counters live in chrome.storage.local on this device.
 */
(function () {
  'use strict';

  var AdDetect = (typeof window !== 'undefined' && window.AdDetect) || null;
  if (!AdDetect) return; // lib/ad-detect.js must load first (see manifest).

  var SKIP_SELECTORS = [
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    'button.ytp-skip-ad-button',
    '[class*="skip-ad-button"]'
  ];

  var settings = AdDetect.normalizeSettings(null);
  var stats = AdDetect.normalizeStats(null);

  var currentVideo = null;
  var wasAdShowing = false;
  var mutedByUs = false;
  var priorMuted = false;
  var priorVolume = 1;
  var adMutedAt = 0; // timestamp when we muted for the current ad
  var lastSkipAt = 0;
  var observer = null;
  var observedRoot = null;

  function now() {
    return Date.now();
  }

  /* ---------------- storage ---------------- */

  function loadState(done) {
    try {
      chrome.storage.local.get(
        ['enabled', 'muteAds', 'autoSkip', 'stats'],
        function (items) {
          if (chrome.runtime && chrome.runtime.lastError) {
            if (done) done();
            return;
          }
          settings = AdDetect.normalizeSettings(items || {});
          stats = AdDetect.normalizeStats(items && items.stats);
          if (done) done();
        }
      );
    } catch (e) {
      if (done) done();
    }
  }

  function saveStats() {
    try {
      chrome.storage.local.set({ stats: stats });
    } catch (e) {
      /* storage unavailable (e.g. extension reloaded) — stay quiet */
    }
  }

  function recordEvent(event) {
    stats = AdDetect.nextStats(stats, event);
    saveStats();
  }

  /* ---------------- DOM helpers ---------------- */

  function findPlayer() {
    return (
      document.querySelector('#movie_player') ||
      document.querySelector('.html5-video-player')
    );
  }

  function findVideo(player) {
    if (player) {
      var inPlayer = player.querySelector('video');
      if (inPlayer) return inPlayer;
    }
    return document.querySelector('video');
  }

  function findSkipButton() {
    for (var i = 0; i < SKIP_SELECTORS.length; i++) {
      var el = document.querySelector(SKIP_SELECTORS[i]);
      if (el) return el;
    }
    return null;
  }

  function isVisible(el) {
    if (!el) return false;
    var style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (style.opacity === '0') return false;
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function gatherSignals(player, skipButton) {
    return {
      hasAdShowingClass: !!(
        player && player.classList && player.classList.contains('ad-showing')
      ),
      hasAdOverlay: !!document.querySelector('.ytp-ad-player-overlay'),
      hasSkipButton: !!skipButton
    };
  }

  /* ---------------- mute / restore ---------------- */

  function muteForAd(video) {
    priorMuted = video.muted;
    priorVolume = typeof video.volume === 'number' ? video.volume : 1;
    video.muted = true;
    mutedByUs = true;
    adMutedAt = now();
    recordEvent('muted');
  }

  function restoreAfterAd(video) {
    if (mutedByUs && adMutedAt > 0) {
      var seconds = (now() - adMutedAt) / 1000;
      if (seconds > 0) recordEvent({ type: 'muted-duration', seconds: seconds });
    }
    if (mutedByUs && video) {
      video.muted = priorMuted;
      if (typeof priorVolume === 'number' && priorVolume >= 0 && priorVolume <= 1) {
        try {
          video.volume = priorVolume;
        } catch (e) {
          /* ignore — muted state is the important part */
        }
      }
    }
    mutedByUs = false;
    adMutedAt = 0;
  }

  /* ---------------- core tick ---------------- */

  function tick() {
    var player = findPlayer();
    var video = findVideo(player);

    // SPA navigation can swap the <video> element; always re-find it.
    if (video !== currentVideo) {
      currentVideo = video;
      wasAdShowing = false;
      mutedByUs = false;
      adMutedAt = 0;
    }
    ensureObserver(player);

    if (!settings.enabled) {
      if (mutedByUs) restoreAfterAd(video);
      wasAdShowing = false;
      return;
    }
    if (!video) return;

    var skipButton = findSkipButton();
    var adShowing = AdDetect.isAdShowing(gatherSignals(player, skipButton));

    if (adShowing && !wasAdShowing) {
      // Ad just started.
      if (AdDetect.shouldMute({ adShowing: true }, settings)) {
        muteForAd(video);
      }
    }

    if (adShowing) {
      // Keep muted even if something un-mutes mid-ad.
      if (AdDetect.shouldMute({ adShowing: true }, settings) && !video.muted) {
        if (!mutedByUs) {
          muteForAd(video);
        } else {
          video.muted = true;
        }
      }

      // Click YouTube's standard Skip button when it is ready.
      var skipState = {
        adShowing: true,
        skipVisible: isVisible(skipButton),
        skipEnabled: skipButton ? !skipButton.disabled : false
      };
      if (AdDetect.shouldSkip(skipState, settings, now(), lastSkipAt)) {
        skipButton.click();
        lastSkipAt = now();
        recordEvent('skipped');
      }
    } else if (wasAdShowing) {
      // Ad just ended — give the user their sound back.
      restoreAfterAd(video);
    }

    wasAdShowing = adShowing;
  }

  /* ---------------- observation ---------------- */

  function ensureObserver(player) {
    var root = player || document.body;
    if (!root || root === observedRoot) return;
    if (observer) observer.disconnect();
    observer = new MutationObserver(function () {
      tick();
    });
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['class'],
      childList: true,
      subtree: true
    });
    observedRoot = root;
  }

  function onSettingsChanged(changes, areaName) {
    if (areaName !== 'local') return;
    var relevant = false;
    ['enabled', 'muteAds', 'autoSkip'].forEach(function (key) {
      if (changes[key]) relevant = true;
    });
    if (relevant) {
      loadState(function () {
        if (!settings.enabled && mutedByUs) {
          restoreAfterAd(currentVideo);
          wasAdShowing = false;
        }
        tick();
      });
    }
  }

  /* ---------------- boot ---------------- */

  loadState(function () {
    tick();
    // Poll as a fallback: YouTube's player DOM changes in ways a
    // MutationObserver on one subtree can miss (e.g. node replacement).
    window.setInterval(tick, 500);
    // YouTube is a single-page app; re-check promptly after navigation.
    document.addEventListener('yt-navigate-finish', function () {
      currentVideo = null;
      wasAdShowing = false;
      tick();
    });
    window.addEventListener('popstate', function () {
      currentVideo = null;
      wasAdShowing = false;
      tick();
    });
    // chrome.storage.onChanged exists in Chromium and Firefox MV3;
    // feature-detect anyway so a missing API can never break boot.
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(onSettingsChanged);
    }
  });
})();
