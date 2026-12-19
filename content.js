/*
 * Auto-Mute & Skip YouTube Ads — content script.
 *
 * What it does, and only this:
 *   1. While YouTube shows an ad, mute the video element (remembering
 *      your prior mute state) and restore it when the ad ends — or
 *      immediately if muting is switched off mid-ad.
 *   2. When YouTube's own standard Skip button is visible and enabled,
 *      click it (with a ~1s cooldown between clicks).
 *
 * Observation is a 500 ms interval poll plus SPA-navigation listeners
 * (yt-navigate-finish, popstate) that rebind to the new video element.
 * Stats are applied as deltas against freshly read storage, serialized
 * per tab, so multiple open tabs and popup resets cannot clobber each
 * other. The skip counter counts Skip-button clicks, not confirmed ad
 * endings.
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
    '.ytp-ad-skip-button-slot button',
    'button.ytp-skip-ad-button',
    '[class*="skip-ad-button"]'
  ];

  var settings = AdDetect.normalizeSettings(null);

  var currentVideo = null;
  var wasAdShowing = false;
  var mutedByUs = false;
  var priorMuted = false;
  var adMutedAt = 0; // timestamp when we muted for the current ad
  var lastSkipAt = 0;

  // Serializes this tab's stats read-modify-write cycles so overlapping
  // events in the same tab apply in order.
  var statsChain = Promise.resolve();

  function now() {
    return Date.now();
  }

  /* ---------------- storage ---------------- */

  function storageGet(keys) {
    return new Promise(function (resolve) {
      try {
        chrome.storage.local.get(keys, function (items) {
          if (chrome.runtime && chrome.runtime.lastError) {
            resolve(null);
            return;
          }
          resolve(items || {});
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  function storageSet(update) {
    return new Promise(function (resolve) {
      try {
        chrome.storage.local.set(update, function () {
          resolve(!(chrome.runtime && chrome.runtime.lastError));
        });
      } catch (e) {
        resolve(false);
      }
    });
  }

  function loadSettings(done) {
    storageGet(['enabled', 'muteAds', 'autoSkip']).then(function (items) {
      if (items) settings = AdDetect.normalizeSettings(items);
      if (done) done();
    });
  }

  /**
   * Record one stats event as a delta: re-read current storage, apply
   * the delta (unless a popup Reset happened after the event), write
   * back. Never writes a whole stats object from per-tab memory.
   */
  function recordEvent(event) {
    var delta = AdDetect.statsDeltaForEvent(event);
    if (AdDetect.isZeroDelta(delta)) return;
    var eventAt = now();
    statsChain = statsChain.then(function () {
      return storageGet(['stats', 'statsResetAt']).then(function (items) {
        if (!items) return; // storage unavailable — stay quiet
        var result = AdDetect.applyDeltaIfCurrent(
          items.stats,
          delta,
          eventAt,
          items.statsResetAt
        );
        if (!result.applied) return;
        return storageSet({ stats: result.stats });
      });
    }).catch(function () {
      /* storage unavailable (e.g. extension reloaded) — stay quiet */
    });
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

  /** Plain snapshot of an element for the pure visibility predicates. */
  function snapshotOf(el) {
    if (!el) return null;
    var style = window.getComputedStyle(el);
    var rect = el.getBoundingClientRect();
    return {
      display: style.display,
      visibility: style.visibility,
      opacity: style.opacity,
      position: style.position,
      width: rect.width,
      height: rect.height,
      offsetParentPresent: el.offsetParent !== null,
      disabled: el.disabled === true,
      ariaDisabled: el.getAttribute ? el.getAttribute('aria-disabled') : null
    };
  }

  /**
   * Find the first VISIBLE + ENABLED skip button: known selectors in
   * priority order, then an aria-label fallback (any player button
   * whose aria-label mentions skipping).
   */
  function findSkipButton(player) {
    var elements = [];
    var seen = new Set();
    function consider(el) {
      if (el && !seen.has(el)) {
        seen.add(el);
        elements.push(el);
      }
    }
    SKIP_SELECTORS.forEach(function (selector) {
      document.querySelectorAll(selector).forEach(consider);
    });
    var root = player || document;
    root.querySelectorAll('button[aria-label]').forEach(function (el) {
      if (AdDetect.matchesSkipLabel(el.getAttribute('aria-label'))) consider(el);
    });
    var snapshots = elements.map(snapshotOf);
    var index = AdDetect.pickSkipCandidateIndex(snapshots);
    return index >= 0 ? elements[index] : null;
  }

  /** The ad overlay only counts when it is actually visible. */
  function hasVisibleAdOverlay() {
    var overlays = document.querySelectorAll('.ytp-ad-player-overlay');
    for (var i = 0; i < overlays.length; i++) {
      if (AdDetect.isVisibleSnapshot(snapshotOf(overlays[i]))) return true;
    }
    return false;
  }

  function gatherSignals(player, skipButton) {
    return {
      hasAdShowingClass: !!(
        player && player.classList && player.classList.contains('ad-showing')
      ),
      hasAdOverlay: hasVisibleAdOverlay(),
      hasSkipButton: !!skipButton
    };
  }

  /* ---------------- mute / restore ---------------- */

  function muteForAd(video) {
    priorMuted = video.muted;
    video.muted = true;
    mutedByUs = true;
    adMutedAt = now();
    recordEvent('muted');
  }

  /** Flush the current ad's muted-duration segment, then unmute. */
  function restoreAfterAd(video) {
    if (mutedByUs && adMutedAt > 0) {
      var seconds = (now() - adMutedAt) / 1000;
      if (seconds > 0) recordEvent({ type: 'muted-duration', seconds: seconds });
    }
    if (mutedByUs && video) {
      video.muted = priorMuted;
    }
    mutedByUs = false;
    adMutedAt = 0;
  }

  /* ---------------- core tick ---------------- */

  function tick() {
    var player = findPlayer();
    var video = findVideo(player);

    // SPA navigation can swap the <video> element. Flush the current
    // ad segment (duration + mute state) on the OLD element before
    // rebinding, so muted time is never lost or double-counted.
    if (video !== currentVideo) {
      if (mutedByUs) restoreAfterAd(currentVideo);
      currentVideo = video;
      wasAdShowing = false;
    }

    if (!video) return;

    var skipButton = findSkipButton(player);
    var adShowing = AdDetect.isAdShowing(gatherSignals(player, skipButton));
    var wantMute = AdDetect.shouldMute({ adShowing: adShowing }, settings);

    if (adShowing && !wasAdShowing && wantMute) {
      // Ad just started.
      muteForAd(video);
    }

    if (adShowing) {
      if (wantMute && !video.muted) {
        // Keep muted even if something un-mutes mid-ad.
        if (!mutedByUs) {
          muteForAd(video);
        } else {
          video.muted = true;
        }
      } else if (!wantMute && mutedByUs) {
        // Muting was switched off (or the extension disabled) mid-ad:
        // give the sound back right now, not at ad end.
        restoreAfterAd(video);
      }

      // Click YouTube's standard Skip button when it is ready.
      var skipState = {
        adShowing: true,
        skipVisible: !!skipButton,
        skipEnabled: skipButton ? AdDetect.isEnabledSnapshot(snapshotOf(skipButton)) : false
      };
      if (AdDetect.shouldSkip(skipState, settings, now(), lastSkipAt)) {
        skipButton.click();
        lastSkipAt = now();
        recordEvent('skip-click');
      }
    } else if (wasAdShowing) {
      // Ad just ended — give the user their sound back.
      restoreAfterAd(video);
    }

    wasAdShowing = adShowing;
  }

  /* ---------------- settings changes ---------------- */

  function onSettingsChanged(changes, areaName) {
    if (areaName !== 'local') return;
    var relevant = ['enabled', 'muteAds', 'autoSkip'].some(function (key) {
      return !!changes[key];
    });
    if (!relevant) return;
    loadSettings(function () {
      // If muting just turned off while we hold an ad mute, restore
      // immediately; tick() also covers this, but do it now so the
      // sound returns without waiting for the next poll.
      if (mutedByUs && !AdDetect.shouldMute({ adShowing: wasAdShowing }, settings)) {
        restoreAfterAd(currentVideo);
      }
      tick();
    });
  }

  /* ---------------- boot ---------------- */

  loadSettings(function () {
    tick();
    // Interval poll: simple and robust against YouTube replacing
    // player nodes wholesale.
    window.setInterval(tick, 500);
    // YouTube is a single-page app; rebind promptly after navigation.
    // tick() flushes the old video's ad segment before rebinding.
    document.addEventListener('yt-navigate-finish', tick);
    window.addEventListener('popstate', tick);
    // chrome.storage.onChanged exists in Chromium and Firefox MV3;
    // feature-detect anyway so a missing API can never break boot.
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(onSettingsChanged);
    }
  });
})();
