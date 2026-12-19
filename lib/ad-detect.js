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
 *
 * Stats semantics: `skipClicks` counts clicks on YouTube's Skip button,
 * not confirmed ad endings — a click is recorded when it happens, even
 * if YouTube then shows another ad. Older stored stats used the key
 * `adsSkipped` for the same counter; normalizeStats migrates it.
 * `adsMuted` counts ad episodes (one per continuous stretch of ad
 * signals), not mute segments: toggling muting off and back on, or a
 * mid-ad video-element swap, does not recount the same ad. Muted time
 * is credited per mute segment, clamped to the portion after the last
 * stats reset, so a reset mid-ad cannot resurrect pre-reset seconds.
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
    skipClicks: 0,
    secondsMuted: 0
  };

  function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  /**
   * Decide whether an ad is showing from plain DOM-derived signals.
   * signals: {
   *   hasAdShowingClass?: boolean,  // .ad-showing on the player
   *   hasAdOverlay?: boolean,       // a VISIBLE .ytp-ad-player-overlay
   *   hasSkipButton?: boolean       // a skip button exists (not sufficient alone)
   * }
   * The player's own ad-showing class is authoritative; a visible ad
   * overlay is a reliable secondary signal. A skip button alone is NOT
   * treated as proof of an ad, since buttons can linger during
   * transitions. Callers must only pass hasAdOverlay=true for overlays
   * that pass isVisibleSnapshot, so hidden leftovers cannot mute.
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

  /**
   * Merge stored stats over defaults, clamping to non-negative numbers.
   * Migrates the legacy `adsSkipped` key to `skipClicks` (same counter:
   * clicks on YouTube's Skip button).
   */
  function normalizeStats(stats) {
    var out = {
      adsMuted: DEFAULT_STATS.adsMuted,
      skipClicks: DEFAULT_STATS.skipClicks,
      secondsMuted: DEFAULT_STATS.secondsMuted
    };
    if (stats && typeof stats === 'object') {
      if (isFiniteNumber(stats.adsMuted)) out.adsMuted = Math.max(0, Math.floor(stats.adsMuted));
      if (isFiniteNumber(stats.skipClicks)) {
        out.skipClicks = Math.max(0, Math.floor(stats.skipClicks));
      } else if (isFiniteNumber(stats.adsSkipped)) {
        out.skipClicks = Math.max(0, Math.floor(stats.adsSkipped));
      }
      if (isFiniteNumber(stats.secondsMuted)) out.secondsMuted = Math.max(0, stats.secondsMuted);
    }
    return out;
  }

  /** Normalize a stats-reset timestamp (ms); invalid -> 0 (never reset). */
  function normalizeResetAt(value) {
    return isFiniteNumber(value) && value > 0 ? value : 0;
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

  /* ---------------- visibility / skip-button selection ---------------- */

  /**
   * Pure visibility predicate over a plain snapshot of an element:
   * { display, visibility, opacity, width, height, position,
   *   offsetParentPresent }.
   * Visible means: rendered (display not none), not visibility-hidden,
   * opacity above zero, non-zero size, and laid out (has an
   * offsetParent, or is fixed/sticky positioned, which legitimately
   * have a null offsetParent). Missing fields are treated leniently so
   * partial snapshots from tests still work; the content script always
   * supplies every field.
   */
  function isVisibleSnapshot(snap) {
    if (!snap || typeof snap !== 'object') return false;
    if (snap.display === 'none') return false;
    if (snap.visibility === 'hidden' || snap.visibility === 'collapse') return false;
    if (snap.opacity !== undefined && snap.opacity !== null && snap.opacity !== '') {
      var opacity = typeof snap.opacity === 'number' ? snap.opacity : parseFloat(snap.opacity);
      if (Number.isFinite(opacity) && opacity <= 0) return false;
    }
    var width = isFiniteNumber(snap.width) ? snap.width : 0;
    var height = isFiniteNumber(snap.height) ? snap.height : 0;
    if (width <= 0 || height <= 0) return false;
    if (snap.offsetParentPresent === false) {
      if (snap.position !== 'fixed' && snap.position !== 'sticky') return false;
    }
    return true;
  }

  /** Pure enabled predicate: not disabled and not aria-disabled. */
  function isEnabledSnapshot(snap) {
    if (!snap || typeof snap !== 'object') return false;
    if (snap.disabled === true) return false;
    if (snap.ariaDisabled === true || snap.ariaDisabled === 'true') return false;
    return true;
  }

  /** A skip-button candidate is clickable only when visible AND enabled. */
  function isSkipCandidate(snap) {
    return isVisibleSnapshot(snap) && isEnabledSnapshot(snap);
  }

  /** Does this label look like a Skip control? (aria-label fallback) */
  function matchesSkipLabel(label) {
    return typeof label === 'string' && /skip/i.test(label);
  }

  /**
   * Pick the first candidate (in caller-supplied priority order) that
   * is visible and enabled. Candidates are plain snapshots; the caller
   * maps the returned index back to its element list. Returns -1 when
   * no candidate qualifies.
   */
  function pickSkipCandidateIndex(candidates) {
    if (!Array.isArray(candidates)) return -1;
    for (var i = 0; i < candidates.length; i++) {
      if (isSkipCandidate(candidates[i])) return i;
    }
    return -1;
  }

  /* ---------------- ad episodes (adsMuted counting) ---------------- */

  /**
   * An ad episode is one continuous stretch where ad signals are
   * present. `adsMuted` counts episodes, not mute segments: muting
   * toggled off and back on mid-ad, a mid-ad video-element swap, and
   * a manual mid-ad unmute all stay inside the same episode and must
   * not recount. The episode ends only when the ad signals go away.
   * Episode state: { active: boolean, counted: boolean }.
   */
  function initialAdEpisodeState() {
    return { active: false, counted: false };
  }

  function normalizeAdEpisodeState(state) {
    if (!state || typeof state !== 'object') return initialAdEpisodeState();
    return {
      active: state.active === true,
      counted: state.counted === true
    };
  }

  /**
   * Advance the episode state by one observation.
   *   adShowing: ad signals present on this tick
   *   mutingNow: the caller is about to mute the video for this ad on
   *              this tick (a fresh mute, not holding an existing one)
   * Returns { state, countMuted } where countMuted is true exactly
   * once per episode — on the first fresh mute. When adShowing is
   * false the episode ends and the next ad counts again.
   */
  function stepAdEpisode(state, adShowing, mutingNow) {
    var s = normalizeAdEpisodeState(state);
    if (adShowing !== true) {
      return { state: initialAdEpisodeState(), countMuted: false };
    }
    if (mutingNow === true && !s.counted) {
      return { state: { active: true, counted: true }, countMuted: true };
    }
    return { state: { active: true, counted: s.counted }, countMuted: false };
  }

  /* ---------------- stats deltas ---------------- */

  /**
   * Build the stats event for one finished mute segment. The segment
   * bounds travel with the event so the credited seconds can be
   * clamped to the portion after a stats reset (see
   * clampMutedSeconds). Invalid bounds yield a zero-second event.
   */
  function mutedDurationEvent(segmentStartAt, segmentEndAt) {
    if (
      !isFiniteNumber(segmentStartAt) || !isFiniteNumber(segmentEndAt) ||
      segmentEndAt <= segmentStartAt
    ) {
      return {
        type: 'muted-duration',
        seconds: 0,
        segmentStartAt: 0,
        segmentEndAt: 0
      };
    }
    return {
      type: 'muted-duration',
      seconds: (segmentEndAt - segmentStartAt) / 1000,
      segmentStartAt: segmentStartAt,
      segmentEndAt: segmentEndAt
    };
  }

  /**
   * Seconds of a mute segment that may be credited after a reset:
   * only the portion of [segmentStartAt, segmentEndAt] at or after
   * resetAt. A segment entirely before the reset credits 0; a
   * segment straddling it credits just the post-reset tail; with no
   * reset (resetAt 0/invalid) the whole segment credits.
   */
  function clampMutedSeconds(segmentStartAt, segmentEndAt, resetAt) {
    if (!isFiniteNumber(segmentStartAt) || !isFiniteNumber(segmentEndAt)) return 0;
    if (segmentEndAt <= segmentStartAt) return 0;
    var effectiveStart = Math.max(segmentStartAt, normalizeResetAt(resetAt));
    if (segmentEndAt <= effectiveStart) return 0;
    return (segmentEndAt - effectiveStart) / 1000;
  }

  /**
   * Turn one stats event into an additive delta. Deltas — never whole
   * stats objects — are what tabs apply to storage, so two open tabs
   * cannot overwrite each other's counts.
   * event: { type: 'muted' | 'skip-click' | 'muted-duration', seconds?,
   *          segmentStartAt?, segmentEndAt? }
   *        or the type as a plain string. 'skipped' is accepted as a
   *        legacy alias of 'skip-click'. Muted-duration deltas carry
   *        their segment bounds so applyDeltaIfCurrent can clamp the
   *        credited seconds to the post-reset portion.
   */
  function statsDeltaForEvent(event) {
    var delta = { adsMuted: 0, skipClicks: 0, secondsMuted: 0 };
    var type = null;
    var seconds = 0;
    if (typeof event === 'string') {
      type = event;
    } else if (event && typeof event === 'object') {
      type = event.type;
      if (isFiniteNumber(event.seconds)) seconds = event.seconds;
    }
    if (type === 'muted') {
      delta.adsMuted = 1;
    } else if (type === 'skip-click' || type === 'skipped') {
      delta.skipClicks = 1;
    } else if (type === 'muted-duration') {
      delta.secondsMuted = Math.max(0, seconds);
      if (
        event && typeof event === 'object' &&
        isFiniteNumber(event.segmentStartAt) && isFiniteNumber(event.segmentEndAt)
      ) {
        delta.segmentStartAt = event.segmentStartAt;
        delta.segmentEndAt = event.segmentEndAt;
      }
    }
    return delta;
  }

  function isZeroDelta(delta) {
    return (
      !delta ||
      (delta.adsMuted === 0 && delta.skipClicks === 0 && delta.secondsMuted === 0)
    );
  }

  /** Add a delta onto stored stats, returning a NEW normalized object. */
  function applyStatsDelta(stats, delta) {
    var out = normalizeStats(stats);
    if (delta && typeof delta === 'object') {
      if (isFiniteNumber(delta.adsMuted)) out.adsMuted += Math.max(0, Math.floor(delta.adsMuted));
      if (isFiniteNumber(delta.skipClicks)) out.skipClicks += Math.max(0, Math.floor(delta.skipClicks));
      if (isFiniteNumber(delta.secondsMuted)) out.secondsMuted += Math.max(0, delta.secondsMuted);
    }
    return out;
  }

  /**
   * Apply a delta only if it is not older than the last stats reset.
   * Reset writes statsResetAt=now alongside zeroed stats; a tab holding
   * a delta stamped before that moment must drop it instead of
   * resurrecting pre-reset counts. Deltas stamped at/after the reset
   * apply on top of the zeroed stats.
   *
   * Muted-duration deltas are stamped with their segment start (when
   * the mute began), not the flush time, and carry their segment
   * bounds: a segment that straddles the reset credits only its
   * post-reset portion instead of resurrecting the whole in-flight
   * segment, and a segment entirely before the reset credits nothing.
   * Returns { applied: boolean, stats: <new stats object> }.
   */
  function applyDeltaIfCurrent(stats, delta, eventAt, resetAt) {
    var reset = normalizeResetAt(resetAt);
    if (
      delta && typeof delta === 'object' &&
      isFiniteNumber(delta.segmentStartAt) && isFiniteNumber(delta.segmentEndAt)
    ) {
      var credited = clampMutedSeconds(delta.segmentStartAt, delta.segmentEndAt, reset);
      // Never credit more than the delta claims (clock-skew guard).
      credited = Math.min(credited, Math.max(0, isFiniteNumber(delta.secondsMuted) ? delta.secondsMuted : 0));
      if (credited <= 0) {
        return { applied: false, stats: normalizeStats(stats) };
      }
      var clamped = {
        adsMuted: delta.adsMuted,
        skipClicks: delta.skipClicks,
        secondsMuted: credited
      };
      return { applied: true, stats: applyStatsDelta(stats, clamped) };
    }
    var at = isFiniteNumber(eventAt) ? eventAt : 0;
    if (reset > 0 && at < reset) {
      return { applied: false, stats: normalizeStats(stats) };
    }
    return { applied: true, stats: applyStatsDelta(stats, delta) };
  }

  /**
   * Apply one stats event, returning a NEW stats object (input untouched).
   * Kept for single-writer contexts (popup rendering, tests); the
   * content script uses deltas against freshly read storage instead.
   */
  function nextStats(stats, event) {
    return applyStatsDelta(stats, statsDeltaForEvent(event));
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
    normalizeResetAt: normalizeResetAt,
    shouldMute: shouldMute,
    shouldSkip: shouldSkip,
    isVisibleSnapshot: isVisibleSnapshot,
    isEnabledSnapshot: isEnabledSnapshot,
    isSkipCandidate: isSkipCandidate,
    matchesSkipLabel: matchesSkipLabel,
    pickSkipCandidateIndex: pickSkipCandidateIndex,
    initialAdEpisodeState: initialAdEpisodeState,
    stepAdEpisode: stepAdEpisode,
    mutedDurationEvent: mutedDurationEvent,
    clampMutedSeconds: clampMutedSeconds,
    statsDeltaForEvent: statsDeltaForEvent,
    isZeroDelta: isZeroDelta,
    applyStatsDelta: applyStatsDelta,
    applyDeltaIfCurrent: applyDeltaIfCurrent,
    nextStats: nextStats,
    formatCount: formatCount,
    formatDuration: formatDuration
  };
});
