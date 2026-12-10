# QuantZing Asset Licensing & Provenance Guide

The [MIT License](./LICENSE) in this repository covers the **QuantZing** (`quantzing.com` · `quantzing.in`) source code (`Copyright (c) 2026 QuantZing / Quantrinity Lab / QuantOS`, with upstream attribution `Portions Copyright (c) 2023-2026 Bluesky Social PBC`). It does not cover every static media file in the repository tree.

This document records the licensing status of first-party QuantZing brand assets, permissively redistributable fonts/icons, and legacy upstream asset directories inherited from the upstream ATProto repository so downstream builders and release engineers have an unambiguous compliance reference.

---

## Summary Matrix

| Directory / Path | Rights Holder | Covered by Source MIT License? | QuantZing Status / Downstream Rule |
| :--- | :--- | :--- | :--- |
| **QuantZing Brand Marks** (`src/view/icons/Logo.tsx`, `src/view/icons/Logotype.tsx`, `public/index.html`) | QuantZing (Quantrinity Lab / QuantOS) | Brand mark (Trademarks reserved) | First-party QuantZing Q-Bolt emblem and wordmark |
| [`assets/fonts/inter/`](#1-permissively-licensed-assets-safe-to-redistribute), Inter files in `bskyogcard/src/assets/fonts/` | The Inter Project Authors | Separate — SIL OFL 1.1 | **Keep, with the OFL notice in `NOTICE.md`** |
| [Noto fonts downloaded by `bskyogcard/scripts/install-fonts.ts`](#1-permissively-licensed-assets-safe-to-redistribute) | Adobe, Google LLC, and The Noto Project Authors | Separate — SIL OFL 1.1 | **Keep, with the OFL notice in `NOTICE.md`** |
| [`assets/icons/flags/`](#1-permissively-licensed-assets-safe-to-redistribute) | @catamphetamine | Separate — MIT | **Keep, with the license in `assets/icons/flags/LICENSE`** |
| [`bskyweb/static/media/MaterialIcons.*.ttf`](#1-permissively-licensed-assets-safe-to-redistribute) | Google, Inc. | Separate — Apache 2.0 | **Keep, with the Apache 2.0 notice in `NOTICE.md`** |
| [`assets/icons/brands/AppleLogo.svg`, `AndroidLogo.svg`, `assets/icons/community/`](#3-third-party-nominative-trademarks) | Apple Inc., Google LLC, and respective platform owners | No | Nominative identification of external platforms |
| ~~assets/illustrations/~~ (purged) | Owen D. Pomery, via Brilliant Artists Ltd (upstream license) | No | **Purged from repository**; replaced by QuantZing monochrome welcome screens (`src/view/com/auth/NativeSplashScreen.tsx`, `src/view/com/auth/SplashScreen.web.tsx`) |
| [`assets/icons/ui/`](#1-permissively-licensed-assets-safe-to-redistribute) and the fonts/glyph maps generated from it in `assets/nano-icons/nanoicons/icons-ui.*` | Phosphor Icons (MIT) and Lucide Icons and Contributors (ISC; Feather-derived icons MIT, Cole Bemis) | Separate — MIT / ISC | **Keep, with the notices in `NOTICE.md`**. The Iconists (Central) glyphs were replaced in commit `0ba9a95`. See section 4 for the native symbols |
| [`assets/nano-icons/symbols/icons-ui.*`](#4-legacy-upstream-carved-out-directories) (iOS `.symbolset`, Android vector drawables) | Phosphor Icons (MIT) and Lucide Icons and Contributors (ISC), generated from `assets/icons/ui/` | Separate — MIT / ISC | **Keep, with the notices in `NOTICE.md`**. Regenerated from the current sources in `30eaedf`; not consumed by any build yet. See section 4 |
| [`assets/test-fixtures/quant-sky.svg`, `assets/test-fixtures/quant-sky.jpg`](#2-quantzing-first-party-brand-assets--trademarks) | QuantZing (Quantrinity Lab / QuantOS) | Yes — MIT | **Keep.** Original first-party QA fixture (SVG source and its 1432x1025 JPEG export) used by the Android E2E picker mock and the development Gallery Storybook |
| [`assets/images/`](#4-legacy-upstream-carved-out-directories) (binary media purged) | Mixed upstream provenance (historical) | No | **All 34 upstream media files purged**; only `assets/images/README.md` (QuantZing purge note) remains. CI rejects any `src/` reference to `assets/images/` |

---

## 1. Permissively Licensed Assets Safe to Redistribute

These assets are licensed on open terms that permit redistribution in QuantZing and derivative builds, provided their license texts and notices in [`NOTICE.md`](./NOTICE.md) remain intact:

| Asset | Path | Rights Holder | License | Notice Location |
| :--- | :--- | :--- | :--- | :--- |
| **Inter Typeface** | `assets/fonts/inter/`, `bskyogcard/src/assets/fonts/Inter-*.ttf` | The Inter Project Authors | SIL Open Font License 1.1 | [`OFL.txt`](./assets/fonts/inter/OFL.txt) |
| **Noto Sans Families** | `bskyogcard/scripts/install-fonts.ts` | Adobe, Google LLC, The Noto Project Authors | SIL Open Font License 1.1 | [`OFL-NOTO.txt`](./bskyogcard/src/assets/fonts/OFL-NOTO.txt) |
| **country-flag-icons** | `assets/icons/flags/` | @catamphetamine | MIT | [`LICENSE`](./assets/icons/flags/LICENSE) |
| **Material Icons** | `bskyweb/static/media/MaterialIcons.*.ttf` | Google, Inc. | Apache License 2.0 | [`NOTICE.md`](./NOTICE.md) |
| **Phosphor Icons** (`@phosphor-icons/core@2.1.1`, `regular` and `fill` weights) | `assets/icons/ui/` (most glyphs), `assets/nano-icons/nanoicons/icons-ui.*` | Phosphor Icons | MIT | [`licenses/PHOSPHOR-MIT.txt`](./licenses/PHOSPHOR-MIT.txt) |
| **Lucide** (`lucide-static@1.79.0`) | `assets/icons/ui/` (remaining glyphs), `assets/nano-icons/nanoicons/icons-ui.*` | Lucide Icons and Contributors; Feather-derived icons Cole Bemis | ISC; Feather-derived icons MIT | [`licenses/LUCIDE-ISC.txt`](./licenses/LUCIDE-ISC.txt) |

The per-glyph source mapping lives in `SEMANTIC_MAP` in [`scripts/icons/migrate-to-mit.mjs`](./scripts/icons/migrate-to-mit.mjs) and is listed in [`assets/icons/ui-sources.md`](./assets/icons/ui-sources.md). Each upstream SVG is flattened to a single path and rescaled. That is a modification, which both licenses permit as long as the notice is kept.

---

## 2. QuantZing First-Party Brand Assets & Trademarks

**Rights Holder: QuantZing (Quantrinity Lab / QuantOS).** The **QuantZing** name, **Zing**, **Rezing**, **ZingSpaces**, **Quanty**, and the QuantZing Q-Bolt vector emblem in `src/view/icons/Logo.tsx` and `src/view/icons/Logotype.tsx` identify the QuantZing platform (`quantzing.com` · `quantzing.in`). If you fork `quantrinitylab/quant-zing` to launch a separate product, replace the QuantZing brand marks and domain identifiers with your own.

**QA fixtures (MIT).** `assets/test-fixtures/quant-sky.svg` is original QuantZing artwork (a dark-sky gradient with three translucent ellipses), and `assets/test-fixtures/quant-sky.jpg` is its 1432x1025 JPEG export. Both are covered by the repository's MIT license. They replace the upstream `welcome-modal-bg.jpg` photograph and are consumed only by `src/lib/media/picker.e2e.tsx` (Android E2E image-picker mock) and `src/components/Gallery/Storybook.tsx` (development Storybook). They are not brand marks.

---

## 3. Third-Party Nominative Trademarks

Logos in `assets/icons/brands/` (`AppleLogo.svg`, `AndroidLogo.svg`), `assets/icons/community/`, and share-sheet icons in `src/components/ShareDialog/icons.tsx` belong to their respective owners (Apple Inc., Google LLC, Discord, Meta Platforms, Reddit, Signal, Snap Inc., Telegram, X Corp., etc.) and are used strictly for nominative identification of external sign-in providers and share targets.

---

## 4. Legacy Upstream Carved-Out Directories

Per upstream repository disclosures:
- **~~assets/illustrations/~~ (purged)**: Commissioned illustration files originally licensed exclusively to Bluesky Social PBC by Owen D. Pomery have been removed from the QuantZing repository. QuantZing's web and native onboarding flows use QuantZing's monochrome first-party brand components (`src/view/icons/Logo.tsx`, `src/view/com/auth/NativeSplashScreen.tsx`, and `src/view/com/auth/SplashScreen.web.tsx`).
- **`assets/icons/ui/`**: No longer carved out. The upstream Central icon system glyphs (Iconists / David & Storm GbR) were replaced with Phosphor (MIT) and Lucide (ISC) artwork in commit `0ba9a95`; see section 1. The native symbol assets in `assets/nano-icons/symbols/` (`assets/nano-icons/symbols/icons-ui.symbols/*.symbolset` and `assets/nano-icons/symbols/icons-ui.drawables/*.xml`) were regenerated from the current `assets/icons/` sources in `30eaedf`. No build consumes them yet (`app.config.js` configures only `iconSets`). **Known gap:** `assets/nano-icons/symbols/.nanoicons-catalog.json` was intentionally left untouched and is stale (it still lists `Check_Stroke3_Corner0_Rounded` and lacks `ArrowPathUp_Stroke2_Corner1_Rounded` and `Pencil_Stroke2_Corner2_Rounded`). Nothing reads it today; it is regenerated in the symbol-config follow-up.
- **~~assets/kawaii.png~~ and ~~assets/kawaii_smol.png~~ (purged)**: Legacy upstream mascot graphics (`kawaii.png` / `kawaii_smol.png`) have been purged.
- **`assets/images/` (binary media purged)**: All 34 legacy upstream product graphics (onboarding value-prop art, chat backgrounds, announcement/NUX graphics, and `welcome-modal-bg.jpg`) have been removed, including the former onboarding subdirectory. 33 had no references; `welcome-modal-bg.jpg` was replaced by the MIT fixture `assets/test-fixtures/quant-sky.jpg` (see section 2). Only `assets/images/README.md` remains, as a purge and provenance note. The files still exist in Git history before this purge and remain outside the MIT license there. The `QuantZing CI` workflow fails if any file under `src/` references `assets/images/`.

---

## Questions & Legal Contact

For questions regarding QuantZing licensing, attribution, or asset provenance in `quantrinitylab/quant-zing`, contact [`legal@quantzing.com`](mailto:legal@quantzing.com).
