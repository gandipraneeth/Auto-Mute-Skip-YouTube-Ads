/*
 * Auto-Mute & Skip YouTube Ads — ad detection / decision logic.
 *
 * Pure, testable helpers shared by the content script, the popup, and
 * Node tests (UMD: works as a browser global `AdDetect` and as a
 * CommonJS module).
 *
 * Honest scope: this extension only (1) mutes the video element while
 * YouTube is showing an ad and (2) clicks YouTube's own standard
 * "Skip" button when YouTube presents it. It does not block network
 * requests, hide ad elements, or bypass any paywall.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AdDetect = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SKIP_COOLDOWN_MS = 1000;

  var DEFAULT_SETTINGS = {
    enabled: true,
    muteAds: true,
    autoSkip: true
  };

  var DEFAULT_STATS = {
    adsMuted: 0,
    adsSkipped: 0,
    secondsMuted: 0
  };

  function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  /**
   * Decide whether an ad is showing from plain DOM-derived signals.
   * signals: {
   *   hasAdShowingClass?: boolean,  // .ad-showing on the player
   *   hasAdOverlay?: boolean,       // .ytp-ad-player-overlay present
   *   hasSkipButton?: boolean       // a skip button exists (not sufficient alone)
   * }
   * The player's own ad-showing class is authoritative; the ad overlay
   * is a reliable secondary signal. A skip button alone is NOT treated
   * as proof of an ad, since buttons can linger during transitions.
   */
  function isAdShowing(signals) {
    if (!signals || typeof signals !== 'object') return false;
    if (signals.hasAdShowingClass === true) return true;
    if (signals.hasAdOverlay === true) return true;
    return false;
  }

  /** Merge user settings over defaults, ignoring wrong-typed values. */
  function normalizeSettings(settings) {
    var out = {
      enabled: DEFAULT_SETTINGS.enabled,
      muteAds: DEFAULT_SETTINGS.muteAds,
      autoSkip: DEFAULT_SETTINGS.autoSkip
    };
    if (settings && typeof settings === 'object') {
      if (typeof settings.enabled === 'boolean') out.enabled = settings.enabled;
      if (typeof settings.muteAds === 'boolean') out.muteAds = settings.muteAds;
      if (typeof settings.autoSkip === 'boolean') out.autoSkip = settings.autoSkip;
    }
    return out;
  }

  /** Merge stored stats over defaults, clamping to non-negative numbers. */
  function normalizeStats(stats) {
    var out = {
      adsMuted: DEFAULT_STATS.adsMuted,
      adsSkipped: DEFAULT_STATS.adsSkipped,
      secondsMuted: DEFAULT_STATS.secondsMuted
    };
    if (stats && typeof stats === 'object') {
      if (isFiniteNumber(stats.adsMuted)) out.adsMuted = Math.max(0, Math.floor(stats.adsMuted));
      if (isFiniteNumber(stats.adsSkipped)) out.adsSkipped = Math.max(0, Math.floor(stats.adsSkipped));
      if (isFiniteNumber(stats.secondsMuted)) out.secondsMuted = Math.max(0, stats.secondsMuted);
    }
    return out;
  }

  /**
   * Should the video be muted right now?
   * state: { adShowing?: boolean }
   */
  function shouldMute(state, settings) {
    var s = normalizeSettings(settings);
    if (!s.enabled || !s.muteAds) return false;
    return !!(state && state.adShowing === true);
  }

  /**
   * Should we click the skip button right now?
   * state: { adShowing?: boolean, skipVisible?: boolean, skipEnabled?: boolean }
   * now / lastSkipAt: millisecond timestamps. A ~1s cooldown prevents
   * double-clicks while YouTube transitions between ads.
   */
  function shouldSkip(state, settings, now, lastSkipAt) {
    var s = normalizeSettings(settings);
    if (!s.enabled || !s.autoSkip) return false;
    if (!state || state.adShowing !== true) return false;
    if (state.skipVisible !== true) return false;
    if (state.skipEnabled === false) return false;

    var nowMs = isFiniteNumber(now) ? now : Date.now();
    if (isFiniteNumber(lastSkipAt) && lastSkipAt > 0) {
      if (nowMs - lastSkipAt < SKIP_COOLDOWN_MS) return false;
    }
    return true;
  }

  /**
   * Apply one stats event, returning a NEW stats object (input untouched).
   * event: { type: 'muted' | 'skipped' | 'muted-duration', seconds?: number }
   *        or the type as a plain string.
   */
  function nextStats(stats, event) {
    var out = normalizeStats(stats);
    var type = null;
    var seconds = 0;
    if (typeof event === 'string') {
      type = event;
    } else if (event && typeof event === 'object') {
      type = event.type;
      if (isFiniteNumber(event.seconds)) seconds = event.seconds;
    }

    if (type === 'muted') {
      out.adsMuted += 1;
    } else if (type === 'skipped') {
      out.adsSkipped += 1;
    } else if (type === 'muted-duration') {
      out.secondsMuted += Math.max(0, seconds);
    }
    // Unknown events return an unchanged (normalized) copy.
    return out;
  }

  /** 1234 -> "1,234"; invalid/negative -> "0". */
  function formatCount(value) {
    if (!isFiniteNumber(value) || value < 0) return '0';
    return Math.floor(value).toLocaleString('en-US');
  }

  /** 0 -> "0s", 45 -> "45s", 90 -> "1m 30s", 3661 -> "1h 1m 1s". */
  function formatDuration(totalSeconds) {
    if (!isFiniteNumber(totalSeconds) || totalSeconds <= 0) return '0s';
    var secs = Math.floor(totalSeconds);
    var hours = Math.floor(secs / 3600);
    var minutes = Math.floor((secs % 3600) / 60);
    var seconds = secs % 60;
    if (hours > 0) return hours + 'h ' + minutes + 'm ' + seconds + 's';
    if (minutes > 0) return minutes + 'm ' + seconds + 's';
    return seconds + 's';
  }

  return {
    SKIP_COOLDOWN_MS: SKIP_COOLDOWN_MS,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    DEFAULT_STATS: DEFAULT_STATS,
    isAdShowing: isAdShowing,
    normalizeSettings: normalizeSettings,
    normalizeStats: normalizeStats,
    shouldMute: shouldMute,
    shouldSkip: shouldSkip,
    nextStats: nextStats,
    formatCount: formatCount,
    formatDuration: formatDuration
  };
});
