'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const AdDetect = require('../lib/ad-detect.js');

const ON = { enabled: true, muteAds: true, autoSkip: true };

describe('isAdShowing', () => {
  it('is true when the player has the ad-showing class', () => {
    assert.equal(AdDetect.isAdShowing({ hasAdShowingClass: true }), true);
  });

  it('is true when the ad overlay is present', () => {
    assert.equal(AdDetect.isAdShowing({ hasAdOverlay: true }), true);
  });

  it('is false with no signals', () => {
    assert.equal(AdDetect.isAdShowing({}), false);
    assert.equal(AdDetect.isAdShowing(null), false);
    assert.equal(AdDetect.isAdShowing(undefined), false);
  });

  it('does not treat a lone skip button as proof of an ad', () => {
    assert.equal(AdDetect.isAdShowing({ hasSkipButton: true }), false);
  });

  it('is false when signals are explicitly off', () => {
    assert.equal(
      AdDetect.isAdShowing({
        hasAdShowingClass: false,
        hasAdOverlay: false,
        hasSkipButton: false
      }),
      false
    );
  });
});

describe('normalizeSettings', () => {
  it('defaults everything on', () => {
    assert.deepEqual(AdDetect.normalizeSettings(null), ON);
    assert.deepEqual(AdDetect.normalizeSettings(undefined), ON);
    assert.deepEqual(AdDetect.normalizeSettings({}), ON);
  });

  it('keeps explicit booleans', () => {
    assert.deepEqual(
      AdDetect.normalizeSettings({ enabled: false, muteAds: false }),
      { enabled: false, muteAds: false, autoSkip: true }
    );
  });

  it('ignores wrong-typed values', () => {
    assert.deepEqual(
      AdDetect.normalizeSettings({ enabled: 'yes', muteAds: 0, autoSkip: null }),
      ON
    );
  });
});

describe('shouldMute', () => {
  it('mutes during an ad when enabled', () => {
    assert.equal(AdDetect.shouldMute({ adShowing: true }, ON), true);
  });

  it('does not mute when no ad is showing', () => {
    assert.equal(AdDetect.shouldMute({ adShowing: false }, ON), false);
    assert.equal(AdDetect.shouldMute({}, ON), false);
    assert.equal(AdDetect.shouldMute(null, ON), false);
  });

  it('does not mute when the extension is disabled', () => {
    assert.equal(
      AdDetect.shouldMute({ adShowing: true }, { ...ON, enabled: false }),
      false
    );
  });

  it('does not mute when muteAds is off', () => {
    assert.equal(
      AdDetect.shouldMute({ adShowing: true }, { ...ON, muteAds: false }),
      false
    );
  });

  it('falls back to defaults when settings are missing', () => {
    assert.equal(AdDetect.shouldMute({ adShowing: true }, undefined), true);
  });
});

describe('shouldSkip', () => {
  const ready = { adShowing: true, skipVisible: true, skipEnabled: true };

  it('skips when the button is visible and enabled during an ad', () => {
    assert.equal(AdDetect.shouldSkip(ready, ON, 10_000, 0), true);
  });

  it('skips when skipEnabled is unspecified (not explicitly disabled)', () => {
    assert.equal(
      AdDetect.shouldSkip({ adShowing: true, skipVisible: true }, ON, 10_000, 0),
      true
    );
  });

  it('does not skip without an ad', () => {
    assert.equal(
      AdDetect.shouldSkip({ ...ready, adShowing: false }, ON, 10_000, 0),
      false
    );
  });

  it('does not skip when the button is hidden', () => {
    assert.equal(
      AdDetect.shouldSkip({ ...ready, skipVisible: false }, ON, 10_000, 0),
      false
    );
  });

  it('does not skip when the button is disabled', () => {
    assert.equal(
      AdDetect.shouldSkip({ ...ready, skipEnabled: false }, ON, 10_000, 0),
      false
    );
  });

  it('does not skip when disabled or autoSkip is off', () => {
    assert.equal(AdDetect.shouldSkip(ready, { ...ON, enabled: false }, 10_000, 0), false);
    assert.equal(AdDetect.shouldSkip(ready, { ...ON, autoSkip: false }, 10_000, 0), false);
  });

  it('enforces the ~1s cooldown', () => {
    assert.equal(AdDetect.SKIP_COOLDOWN_MS, 1000);
    assert.equal(AdDetect.shouldSkip(ready, ON, 10_500, 10_000), false);
    assert.equal(AdDetect.shouldSkip(ready, ON, 10_999, 10_000), false);
    assert.equal(AdDetect.shouldSkip(ready, ON, 11_000, 10_000), true);
    assert.equal(AdDetect.shouldSkip(ready, ON, 12_000, 10_000), true);
  });

  it('allows the first skip when there is no previous skip', () => {
    assert.equal(AdDetect.shouldSkip(ready, ON, 500, 0), true);
    assert.equal(AdDetect.shouldSkip(ready, ON, 500, undefined), true);
    assert.equal(AdDetect.shouldSkip(ready, ON, 500, null), true);
  });
});

describe('nextStats', () => {
  it('starts from zeros for missing stats', () => {
    assert.deepEqual(AdDetect.nextStats(null, 'muted'), {
      adsMuted: 1,
      skipClicks: 0,
      secondsMuted: 0
    });
  });

  it('counts muted ads and skip clicks', () => {
    let s = AdDetect.nextStats(null, { type: 'muted' });
    s = AdDetect.nextStats(s, { type: 'skip-click' });
    s = AdDetect.nextStats(s, 'muted');
    assert.deepEqual(s, { adsMuted: 2, skipClicks: 1, secondsMuted: 0 });
  });

  it('accepts the legacy skipped event alias', () => {
    assert.deepEqual(AdDetect.nextStats(null, 'skipped'), {
      adsMuted: 0,
      skipClicks: 1,
      secondsMuted: 0
    });
  });

  it('accumulates muted duration and clamps negatives', () => {
    let s = AdDetect.nextStats(null, { type: 'muted-duration', seconds: 12.5 });
    s = AdDetect.nextStats(s, { type: 'muted-duration', seconds: -3 });
    assert.equal(s.secondsMuted, 12.5);
  });

  it('does not mutate the input stats', () => {
    const before = { adsMuted: 1, skipClicks: 2, secondsMuted: 3 };
    const after = AdDetect.nextStats(before, 'skip-click');
    assert.deepEqual(before, { adsMuted: 1, skipClicks: 2, secondsMuted: 3 });
    assert.deepEqual(after, { adsMuted: 1, skipClicks: 3, secondsMuted: 3 });
  });

  it('ignores unknown events but normalizes stats', () => {
    assert.deepEqual(AdDetect.nextStats({ adsMuted: 4 }, { type: 'nope' }), {
      adsMuted: 4,
      skipClicks: 0,
      secondsMuted: 0
    });
    assert.deepEqual(AdDetect.nextStats({ adsMuted: -2 }, null), {
      adsMuted: 0,
      skipClicks: 0,
      secondsMuted: 0
    });
  });

  it('migrates the legacy adsSkipped key to skipClicks', () => {
    assert.deepEqual(AdDetect.normalizeStats({ adsSkipped: 7 }), {
      adsMuted: 0,
      skipClicks: 7,
      secondsMuted: 0
    });
    // The new key wins when both are present.
    assert.equal(
      AdDetect.normalizeStats({ adsSkipped: 7, skipClicks: 2 }).skipClicks,
      2
    );
  });
});

describe('stats deltas', () => {
  it('builds additive deltas per event', () => {
    assert.deepEqual(AdDetect.statsDeltaForEvent('muted'), {
      adsMuted: 1, skipClicks: 0, secondsMuted: 0
    });
    assert.deepEqual(AdDetect.statsDeltaForEvent({ type: 'skip-click' }), {
      adsMuted: 0, skipClicks: 1, secondsMuted: 0
    });
    assert.deepEqual(
      AdDetect.statsDeltaForEvent({ type: 'muted-duration', seconds: 4.5 }),
      { adsMuted: 0, skipClicks: 0, secondsMuted: 4.5 }
    );
    assert.deepEqual(AdDetect.statsDeltaForEvent({ type: 'nope' }), {
      adsMuted: 0, skipClicks: 0, secondsMuted: 0
    });
    assert.equal(AdDetect.isZeroDelta(AdDetect.statsDeltaForEvent(null)), true);
    assert.equal(AdDetect.isZeroDelta(AdDetect.statsDeltaForEvent('muted')), false);
  });

  it('applies deltas onto stored stats without overwriting other fields', () => {
    const stored = { adsMuted: 10, skipClicks: 3, secondsMuted: 90 };
    const after = AdDetect.applyStatsDelta(stored, AdDetect.statsDeltaForEvent('muted'));
    assert.deepEqual(after, { adsMuted: 11, skipClicks: 3, secondsMuted: 90 });
    assert.deepEqual(stored, { adsMuted: 10, skipClicks: 3, secondsMuted: 90 });
  });

  it('two tabs applying deltas in sequence accumulate instead of clobbering', () => {
    let stored = { adsMuted: 0, skipClicks: 0, secondsMuted: 0 };
    stored = AdDetect.applyStatsDelta(stored, AdDetect.statsDeltaForEvent('muted'));
    stored = AdDetect.applyStatsDelta(stored, AdDetect.statsDeltaForEvent('muted'));
    stored = AdDetect.applyStatsDelta(stored, AdDetect.statsDeltaForEvent('skip-click'));
    assert.deepEqual(stored, { adsMuted: 2, skipClicks: 1, secondsMuted: 0 });
  });

  it('drops deltas stamped before a reset (reset survives open tabs)', () => {
    const zeroed = { adsMuted: 0, skipClicks: 0, secondsMuted: 0 };
    const stale = AdDetect.applyDeltaIfCurrent(
      zeroed, AdDetect.statsDeltaForEvent('muted'), 1_000, 2_000
    );
    assert.equal(stale.applied, false);
    assert.deepEqual(stale.stats, zeroed);
  });

  it('applies deltas stamped at or after a reset', () => {
    const zeroed = { adsMuted: 0, skipClicks: 0, secondsMuted: 0 };
    const at = AdDetect.applyDeltaIfCurrent(
      zeroed, AdDetect.statsDeltaForEvent('muted'), 2_000, 2_000
    );
    assert.equal(at.applied, true);
    assert.equal(at.stats.adsMuted, 1);
    const after = AdDetect.applyDeltaIfCurrent(
      at.stats, AdDetect.statsDeltaForEvent('skip-click'), 3_000, 2_000
    );
    assert.deepEqual(after.stats, { adsMuted: 1, skipClicks: 1, secondsMuted: 0 });
  });

  it('treats a missing/invalid reset timestamp as never reset', () => {
    assert.equal(AdDetect.normalizeResetAt(undefined), 0);
    assert.equal(AdDetect.normalizeResetAt(-5), 0);
    assert.equal(AdDetect.normalizeResetAt('soon'), 0);
    assert.equal(AdDetect.normalizeResetAt(1234), 1234);
    const r = AdDetect.applyDeltaIfCurrent(
      null, AdDetect.statsDeltaForEvent('muted'), 500, undefined
    );
    assert.equal(r.applied, true);
    assert.equal(r.stats.adsMuted, 1);
  });
});

describe('visibility snapshots', () => {
  const visible = {
    display: 'block', visibility: 'visible', opacity: '1',
    width: 120, height: 40, position: 'absolute', offsetParentPresent: true
  };

  it('accepts a rendered, sized element', () => {
    assert.equal(AdDetect.isVisibleSnapshot(visible), true);
  });

  it('rejects display:none and visibility:hidden', () => {
    assert.equal(AdDetect.isVisibleSnapshot({ ...visible, display: 'none' }), false);
    assert.equal(AdDetect.isVisibleSnapshot({ ...visible, visibility: 'hidden' }), false);
    assert.equal(AdDetect.isVisibleSnapshot({ ...visible, visibility: 'collapse' }), false);
  });

  it('rejects zero opacity and zero size', () => {
    assert.equal(AdDetect.isVisibleSnapshot({ ...visible, opacity: '0' }), false);
    assert.equal(AdDetect.isVisibleSnapshot({ ...visible, opacity: 0 }), false);
    assert.equal(AdDetect.isVisibleSnapshot({ ...visible, width: 0 }), false);
    assert.equal(AdDetect.isVisibleSnapshot({ ...visible, height: 0 }), false);
  });

  it('rejects elements without layout unless fixed/sticky', () => {
    assert.equal(
      AdDetect.isVisibleSnapshot({ ...visible, offsetParentPresent: false }),
      false
    );
    assert.equal(
      AdDetect.isVisibleSnapshot({ ...visible, offsetParentPresent: false, position: 'fixed' }),
      true
    );
    assert.equal(
      AdDetect.isVisibleSnapshot({ ...visible, offsetParentPresent: false, position: 'sticky' }),
      true
    );
  });

  it('rejects null and non-objects', () => {
    assert.equal(AdDetect.isVisibleSnapshot(null), false);
    assert.equal(AdDetect.isVisibleSnapshot(undefined), false);
    assert.equal(AdDetect.isVisibleSnapshot('nope'), false);
  });
});

describe('skip candidate selection', () => {
  const visible = {
    display: 'block', visibility: 'visible', opacity: '1',
    width: 120, height: 40, position: 'absolute', offsetParentPresent: true,
    disabled: false, ariaDisabled: null
  };

  it('requires visible AND enabled', () => {
    assert.equal(AdDetect.isSkipCandidate(visible), true);
    assert.equal(AdDetect.isSkipCandidate({ ...visible, disabled: true }), false);
    assert.equal(AdDetect.isSkipCandidate({ ...visible, ariaDisabled: 'true' }), false);
    assert.equal(AdDetect.isSkipCandidate({ ...visible, display: 'none' }), false);
    assert.equal(AdDetect.isEnabledSnapshot({ disabled: false }), true);
    assert.equal(AdDetect.isEnabledSnapshot(null), false);
  });

  it('picks the first visible+enabled candidate', () => {
    const candidates = [
      { ...visible, display: 'none' },   // hidden leftover
      { ...visible, disabled: true },    // visible but disabled
      visible,                            // the real button
      visible                             // later duplicate
    ];
    assert.equal(AdDetect.pickSkipCandidateIndex(candidates), 2);
  });

  it('returns -1 when nothing qualifies', () => {
    assert.equal(AdDetect.pickSkipCandidateIndex([]), -1);
    assert.equal(AdDetect.pickSkipCandidateIndex(null), -1);
    assert.equal(
      AdDetect.pickSkipCandidateIndex([{ ...visible, width: 0 }]),
      -1
    );
  });

  it('matches skip aria-labels case-insensitively', () => {
    assert.equal(AdDetect.matchesSkipLabel('Skip ad'), true);
    assert.equal(AdDetect.matchesSkipLabel('SKIP'), true);
    assert.equal(AdDetect.matchesSkipLabel('Skip Ads'), true);
    assert.equal(AdDetect.matchesSkipLabel('Play'), false);
    assert.equal(AdDetect.matchesSkipLabel(''), false);
    assert.equal(AdDetect.matchesSkipLabel(null), false);
    assert.equal(AdDetect.matchesSkipLabel(undefined), false);
  });
});

describe('formatCount', () => {
  it('formats counts with grouping', () => {
    assert.equal(AdDetect.formatCount(0), '0');
    assert.equal(AdDetect.formatCount(7), '7');
    assert.equal(AdDetect.formatCount(1234), '1,234');
    assert.equal(AdDetect.formatCount(1000000), '1,000,000');
  });

  it('floors fractions and guards bad input', () => {
    assert.equal(AdDetect.formatCount(12.9), '12');
    assert.equal(AdDetect.formatCount(-5), '0');
    assert.equal(AdDetect.formatCount(NaN), '0');
    assert.equal(AdDetect.formatCount(undefined), '0');
  });
});

describe('formatDuration', () => {
  it('formats seconds, minutes, and hours', () => {
    assert.equal(AdDetect.formatDuration(0), '0s');
    assert.equal(AdDetect.formatDuration(45), '45s');
    assert.equal(AdDetect.formatDuration(60), '1m 0s');
    assert.equal(AdDetect.formatDuration(90), '1m 30s');
    assert.equal(AdDetect.formatDuration(3661), '1h 1m 1s');
    assert.equal(AdDetect.formatDuration(7200), '2h 0m 0s');
  });

  it('guards bad input', () => {
    assert.equal(AdDetect.formatDuration(-10), '0s');
    assert.equal(AdDetect.formatDuration(NaN), '0s');
    assert.equal(AdDetect.formatDuration(undefined), '0s');
  });
});
