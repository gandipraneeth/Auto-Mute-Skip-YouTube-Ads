# Privacy Policy — Auto-Mute & Skip YouTube Ads

**Version:** 1.0.0
**Effective date:** December 18, 2026
**Contact:** https://github.com/gandipraneeth/Auto-Mute-Skip-YouTube-Ads/issues

Auto-Mute & Skip YouTube Ads is a Chrome extension that mutes the video
while YouTube shows an ad and clicks YouTube's standard Skip button when
YouTube presents it. This policy describes exactly what the extension
stores and what it does not do.

## What is stored, and where

The extension stores the following items in `chrome.storage.local`, which
is storage on your own device managed by Chrome:

| Stored item | What it contains | Why |
|---|---|---|
| `enabled` | On/off for the extension as a whole | Remember your master switch |
| `muteAds` | On/off for muting during ads | Remember your preference |
| `autoSkip` | On/off for clicking the Skip button | Remember your preference |
| `stats.adsMuted` | A count of ads that were muted | Show your local statistics |
| `stats.skipClicks` | A count of Skip-button clicks | Show your local statistics |
| `statsResetAt` | When you last reset the statistics | Make a reset stick across open tabs |
| `stats.secondsMuted` | Total seconds spent muted during ads | Show your local statistics |

That is all. The extension does not store video titles, video IDs, URLs,
watch history, search terms, account information, or any identifier for
you or your device.

## What the extension does not do

- **No network calls.** The extension makes no requests to any server.
  There is no backend.
- **No data leaves your device.** Nothing stored by the extension is
  transmitted anywhere.
- **No analytics or tracking.** No analytics services, no advertising
  SDKs, no fingerprinting, no cookies set by the extension.
- **No accounts.** The extension has no sign-in and collects no personal
  information.
- **No sale or sharing of data.** Because no data is collected, there is
  nothing to sell or share.

The extension's only Chrome permission is `storage`, used solely for the
items above. Its content script runs only on `youtube.com` pages, where
it checks whether the player is showing an ad and whether YouTube's
standard Skip button is available. It does not read or record what you
watch.

## How long data is kept, and how to delete it

Settings and statistics stay in `chrome.storage.local` until you delete
them:

- **Reset statistics:** open the extension popup and click
  **Reset stats**. This zeroes the three counters immediately.
- **Delete everything:** remove the extension from
  `chrome://extensions`. Chrome deletes the extension's local storage
  when the extension is removed.

## Changes to this policy

If a future version changes what is stored, this policy will be updated
and the effective date above will change. The current policy is always
available in the extension package (`privacy.html`) and in the project
repository.

## Contact

Questions or concerns:
https://github.com/gandipraneeth/Auto-Mute-Skip-YouTube-Ads/issues

---

*This extension is not affiliated with, endorsed by, or sponsored by
YouTube or Google. YouTube is a trademark of Google LLC.*
