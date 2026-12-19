# Auto-Mute & Skip YouTube Ads

A small Manifest V3 Chrome extension that **mutes YouTube ads** and **clicks
YouTube's own standard "Skip" button** when it appears. Nothing more, nothing
less — and it is honest about that.

## Features

- **Auto-mute ads** — while an ad is playing, the video is muted. Your prior
  mute/volume state is remembered and restored the moment the ad ends.
- **Auto-skip** — when YouTube shows its standard Skip button (visible and
  enabled), the extension clicks it, with a ~1 second cooldown between clicks.
- **Simple popup controls** — master on/off switch, separate toggles for
  muting and auto-skip.
- **Local stats** — ads muted, ads skipped, and an estimate of time spent
  muted, with a one-click reset.
- **SPA-aware** — YouTube swaps the video element during in-page navigation;
  the extension re-finds it instead of holding a stale reference.

## How it works (honestly)

The content script watches the YouTube player:

1. It checks for the player's `ad-showing` class (`#movie_player` /
   `.html5-video-player`) and the ad overlay (`.ytp-ad-player-overlay`).
2. When an ad starts, it saves your current `muted`/`volume`, sets
   `video.muted = true`, and counts one muted ad.
3. While the ad plays, it looks for the standard skip button
   (`.ytp-skip-ad-button`, `.ytp-ad-skip-button`, and close fallbacks). If
   the button is visible and enabled, it clicks it.
4. When the ad ends, it restores your saved mute/volume state and adds the
   muted duration to the stats estimate.

Detection runs on a `MutationObserver` plus a 500 ms interval fallback.

**What it does not do:** it does not block network requests, hide or remove
ad elements, remove ads from the page, or bypass YouTube Premium / paywalls.
Unskippable ads still play — just silently. If YouTube changes its player
markup, detection may need a selector update.

## Install (load unpacked)

1. Clone or download this repository.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select this repository's root folder
   (the folder containing `manifest.json`).
5. Open any YouTube video. The extension icon's popup controls muting,
   auto-skip, and stats.

## Browser support

One package, no per-browser build. The extension uses only
`chrome.storage` plus a standard content script — APIs that behave
the same in every MV3 browser below. There is no background worker,
so there is no service-worker/event-page split to worry about.

| Browser | Status |
|---|---|
| Chrome, Edge, Brave, Opera (Chromium family) | Supported — load unpacked or install from the store build. |
| Firefox 109+ (MV3) | Supported — the manifest carries `browser_specific_settings.gecko` (id `auto-mute-skip-youtube-ads@gandipraneeth.github.io`, `strict_min_version` 109.0). For a temporary install, open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** and pick `manifest.json`. |
| Safari | Not directly supported. Safari web extensions must be converted and wrapped with Apple's Xcode tooling (`safari-web-extension-converter`) and shipped as a Mac/iOS app; this repository does not include that Xcode project. |

The popup is responsive: it fits narrow popup widths, stays usable at
100–150% browser zoom, wraps long stat values instead of clipping
them, and every toggle/button/link has a touch target at least 40px
tall. Compatibility screenshots live in `compat/` (development
artifacts — exclude that folder from store upload zips).

## Permissions

- `storage` — the only permission. Used to save your toggles and stats in
  `chrome.storage.local` on your device.
- Content script matches `*://*.youtube.com/*` — it runs only on YouTube.

No other permissions, no host access beyond YouTube pages, no background
service worker doing network work.

## Privacy

Everything is local. Settings and counters live in `chrome.storage.local`.
The extension makes **no network calls**, sends no analytics, and collects
no data about what you watch.

Full policy: [PRIVACY.md](PRIVACY.md) — also shipped in the extension
package as `privacy.html` (linked from the popup footer) and hosted at
https://gandipraneeth.github.io/Auto-Mute-Skip-YouTube-Ads/privacy.html
for the Chrome Web Store listing. To delete your data, click **Reset
stats** in the popup, or remove the extension from `chrome://extensions`.

*This extension is not affiliated with, endorsed by, or sponsored by
YouTube or Google. YouTube is a trademark of Google LLC.*

## Development

The decision logic (ad detection, mute/skip decisions, cooldown, stats,
formatting) lives in `lib/ad-detect.js` as pure functions shared by the
content script, the popup, and the tests.

```bash
# Run the unit tests (Node's built-in test runner, no dependencies)
node --test

# Syntax-check the JavaScript
node --check lib/ad-detect.js
node --check content.js
node --check popup.js

# Validate the manifest
python3 -m json.tool manifest.json
```

After changing files, reload the extension on `chrome://extensions` and
refresh your YouTube tab.

## Project structure

```
.
├── manifest.json        # Manifest V3: storage-only, youtube.com content script
├── content.js           # Watches the player, mutes ads, clicks Skip
├── lib/
│   └── ad-detect.js     # Pure, testable detection/decision logic (UMD)
├── popup.html           # Toolbar popup markup
├── popup.css            # Popup styles (dark, ~320px)
├── popup.js             # Popup logic: toggles + stats via chrome.storage.local
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   ├── icon128.png
│   └── icon.svg         # Icon source
├── test/
│   └── ad-detect.test.js
├── PRIVACY.md           # Privacy policy (also privacy.html in the package)
├── privacy.html         # Self-contained privacy page shipped in the zip
├── store/               # Chrome Web Store listing, promo assets, upload zip
├── LICENSE
└── README.md
```

## License

[MIT](LICENSE) © 2026 Praneeth Gandi

Built by [Praneeth Gandi](https://github.com/gandipraneeth).
