# Chrome Web Store Listing — Auto-Mute & Skip YouTube Ads

Prepared 2026-12-18 for version 1.0.0; updated 2026-12-19 for version 1.0.1. All fields below are paste-ready
for the Chrome Web Store Developer Dashboard unless marked as a note.

---

## Store title (28 / 45 characters)

Auto-Mute & Skip YouTube Ads

## Summary (120 / 132 characters)

Mutes YouTube ads and clicks YouTube's standard Skip button when it appears. Local only — no network calls, no tracking.

## Detailed description (plain text)

Auto-Mute & Skip YouTube Ads does two things for you while you watch YouTube: it mutes the sound while an ad is playing, and it presses YouTube's standard Skip button for you when YouTube makes that button available.

Ads still load and play normally — just silently. When an ad ends, your original mute setting is restored automatically (your volume level is never changed). If an ad cannot be skipped, it plays in full, muted. This extension is not an ad blocker: it does not block, remove, or hide ads, and it does not change what YouTube serves. It simply mutes the sound during ads and presses Skip at the moment YouTube offers it.

HOW IT WORKS

- When YouTube's player shows an ad, the extension mutes the video and remembers your previous mute state. Switching "Mute ads" off during an ad restores sound immediately.
- When YouTube's standard Skip button becomes visible and enabled, the extension clicks it, with a short cooldown so it never double-clicks.
- When the ad ends, your sound comes back exactly as it was.
- The toolbar popup gives you a master on/off switch, separate toggles for muting and auto-skip, and simple local counters: ads muted, Skip-button clicks, and total time muted. You can reset the counters at any time.

PRIVACY

Everything stays on your device. Your three toggles and three counters are stored in Chrome's local extension storage. The extension makes no network calls, has no accounts, no analytics, and collects no information about what you watch. It runs only on youtube.com pages.

Good for anyone who keeps YouTube playing while working, studying, or relaxing and would rather not hear ads or reach for the mouse every time the Skip button appears.

This extension is not affiliated with, endorsed by, or sponsored by YouTube or Google. YouTube is a trademark of Google LLC.

## Category

Productivity

(Note: if the dashboard's category list differs, "Tools" is the closest
fallback. Productivity is preferred because the extension automates two
small, repetitive viewing actions.)

## Single-purpose statement (paste-ready)

This extension has a single purpose: to mute YouTube ads while they play and to click YouTube's standard Skip button when YouTube presents it, restoring the user's prior mute state afterward. All features — the popup toggles and the local mute/skip counters — directly support that purpose.

## Permission justifications (paste-ready)

### `storage`

The storage permission is used only to save the user's three settings (extension on/off, mute ads on/off, auto-skip on/off) and three local counters (ads muted, Skip-button clicks, seconds muted) in chrome.storage.local on the user's device. No data is transmitted anywhere. Without storage, the extension could not remember the user's toggles between sessions or show the counters in the popup.

### Host access: `https://*.youtube.com/*` (content script)

The content script runs only on youtube.com pages. It needs to observe the YouTube video player on those pages to detect when an ad is showing, mute the video element during the ad, detect when YouTube's standard Skip button is visible and enabled, and restore the user's mute state when the ad ends. The extension requests no other host access and does not run on any other site.

## Data-use disclosures (dashboard answers)

- **Does this extension collect or handle user data?** No user data is
  collected, transmitted, or shared. The extension stores only the
  user's own settings toggles and three aggregate counters locally in
  `chrome.storage.local`; this data never leaves the device.
- **Data types collected:** None. No personally identifiable information,
  no health, financial, authentication, personal-communications,
  location, web-history, user-activity, or website-content data is
  collected or transmitted.
- **Limited Use certification (paste-ready):** "The developer certifies
  that this extension's use of any data complies with the Chrome Web
  Store User Data Policy, including the Limited Use requirements. The
  extension collects no user data; the settings and counters it stores
  remain solely in chrome.storage.local on the user's device and are
  used only to provide the extension's single-purpose functionality."
- **Data sold to third parties:** No.
- **Data used for purposes unrelated to the extension's core
  functionality:** No.
- **Data used for creditworthiness / lending:** No.

## Privacy policy URL

PLACEHOLDER — host `privacy.html` publicly before submitting:

https://gandipraneeth.github.io/Auto-Mute-Skip-YouTube-Ads/privacy.html

Hosting note: enable GitHub Pages for the
`gandipraneeth/Auto-Mute-Skip-YouTube-Ads` repository (serve from the
branch/folder that contains `privacy.html` at the site root, e.g. a
`gh-pages` branch or a `docs/` folder — if using `docs/`, copy
`privacy.html` there), then open the URL above in a private/incognito
window and confirm the policy loads without sign-in. Paste the verified
live URL into the dashboard; the placeholder is only correct if Pages
serves the file at exactly that path.

## Support URL

https://github.com/gandipraneeth/Auto-Mute-Skip-YouTube-Ads/issues

## Homepage URL

https://github.com/gandipraneeth/Auto-Mute-Skip-YouTube-Ads

## Tester instructions for review (paste-ready)

Install the extension, then open any youtube.com video that serves ads. With the default settings (Enabled, Mute ads, and Auto-skip all on), the video's sound mutes while an ad plays and the extension clicks YouTube's standard Skip button once YouTube displays it; your mute state is restored when the ad ends. Click the toolbar icon to see the toggles and the local counters (ads muted / Skip clicks / time muted), and use "Reset stats" to zero them. Note: whether an ad is served, and whether it is skippable, depends on the video, region, and account, so an ad may not appear on every video. Unskippable ads play in full but muted, which also demonstrates the mute behavior. No test account or credentials are needed; the extension has no sign-in and makes no network calls.

## Review risk notes (internal — do not paste)

- **Ad-related scrutiny is the main risk.** Chrome Web Store reviewers
  examine extensions that interact with ads. This extension's behavior
  is deliberately narrow: ads load and play in full; the extension only
  mutes the local video element and clicks the same standard Skip
  button YouTube itself offers the user, only when it is visible and
  enabled. It does not block requests, hide elements, remove ads, spoof
  ad completion, or bypass any paywall. The listing copy above says
  this explicitly and never promises ad blocking or ad removal — keep
  it that way in every field, screenshot caption, and promo asset.
- **Words to avoid in all store copy:** "ad blocker", "block ads",
  "remove ads", "ad-free", "bypass", "skip all ads". Approved phrasing:
  "mutes ads", "presses/clicks Skip for you", "when YouTube makes Skip
  available", "ads still play — just silently".
- **Trademark:** the name uses "YouTube" nominatively to describe where
  the extension works. The detailed description and privacy policy
  carry a non-affiliation disclaimer. The icon is an original mark (a
  play triangle with a slash on dark red), not YouTube artwork; promo
  assets use plain text references only, no YouTube logo.
- **Automation framing:** the auto-click is user-enabled, visible in
  the popup, and limited to YouTube's own standard button with a
  cooldown. Tester instructions explain this so a reviewer does not
  have to infer it.
- **Permissions are minimal:** `storage` only, plus a content script
  scoped to `*.youtube.com`. No host permissions beyond that, no
  background network activity, no remote code. This should keep the
  permission review short.
- **Residual risk:** even with honest copy, a reviewer could treat any
  automated Skip click as interfering with ads. If rejected on that
  ground, the fallback is to appeal with the "ads play in full; we only
  mute locally and press the button YouTube offers" explanation, or to
  resubmit a mute-only variant. Do not respond by making the copy
  stronger — stronger claims increase, not decrease, rejection risk.

## Assets in this folder

- `promo-tile-440x280.png` — 440×280 small promo tile.
- `marquee-1400x560.png` — 1400×560 marquee promo tile.
- `screenshot-1.png` — 1280×800, popup with settings and statistics.
- `screenshot-2.png` — 1280×800, muted-ad illustration with popup inset.
- `auto-mute-skip-youtube-ads-1.0.1.zip` — upload package (built by
  `node scripts/package.mjs` from an allowlist; manifest.json at zip
  root; SHA-256 8103af71bef9d3879e93aa305ed7cd49b282491df6c3e94385940ed847708068).

Screenshots are faithful product illustrations rendered from the real
popup layout, colors, and labels (no headless browser is available in
the build environment); replace them with live captures if desired
before submitting, keeping the same honest captions.
