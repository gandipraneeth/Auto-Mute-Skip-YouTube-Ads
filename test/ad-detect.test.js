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
      adsSkipped: 0,
      secondsMuted: 0
    });
  });

  it('counts muted and skipped ads', () => {
    let s = AdDetect.nextStats(null, { type: 'muted' });
    s = AdDetect.nextStats(s, { type: 'skipped' });
    s = AdDetect.nextStats(s, 'muted');
    assert.deepEqual(s, { adsMuted: 2, adsSkipped: 1, secondsMuted: 0 });
  });

  it('accumulates muted duration and clamps negatives', () => {
    let s = AdDetect.nextStats(null, { type: 'muted-duration', seconds: 12.5 });
    s = AdDetect.nextStats(s, { type: 'muted-duration', seconds: -3 });
    assert.equal(s.secondsMuted, 12.5);
  });

  it('does not mutate the input stats', () => {
    const before = { adsMuted: 1, adsSkipped: 2, secondsMuted: 3 };
    const after = AdDetect.nextStats(before, 'skipped');
    assert.deepEqual(before, { adsMuted: 1, adsSkipped: 2, secondsMuted: 3 });
    assert.deepEqual(after, { adsMuted: 1, adsSkipped: 3, secondsMuted: 3 });
  });

  it('ignores unknown events but normalizes stats', () => {
    assert.deepEqual(AdDetect.nextStats({ adsMuted: 4 }, { type: 'nope' }), {
      adsMuted: 4,
      adsSkipped: 0,
      secondsMuted: 0
    });
    assert.deepEqual(AdDetect.nextStats({ adsMuted: -2 }, null), {
      adsMuted: 0,
      adsSkipped: 0,
      secondsMuted: 0
    });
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
