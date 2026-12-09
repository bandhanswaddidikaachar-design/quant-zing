**Sources: Phosphor Icons (MIT) and Lucide (ISC).**

The user-interface glyphs in [`ui/`](./ui/) are adapted from [Phosphor Icons](https://phosphoricons.com) (`@phosphor-icons/core@2.1.1`, MIT, `Copyright (c) 2023 Phosphor Icons`) and [Lucide](https://lucide.dev) (`lucide-static@1.79.0`, ISC, `Copyright (c) 2026 Lucide Icons and Contributors`; icons Lucide derived from Feather are MIT, `Copyright (c) 2013-present Cole Bemis`). They replaced the upstream Iconists (Central) glyphs in commit `0ba9a95`. [`scripts/icons/migrate-to-mit.mjs`](../../scripts/icons/migrate-to-mit.mjs) converts each source SVG to a single path. [`ui-sources.md`](./ui-sources.md) lists the source icon for every file.

License texts: [`licenses/PHOSPHOR-MIT.txt`](../../licenses/PHOSPHOR-MIT.txt) and [`licenses/LUCIDE-ISC.txt`](../../licenses/LUCIDE-ISC.txt). Keep these notices when you redistribute the icons. See also [`NOTICE.md`](../../NOTICE.md).

The native symbol assets in [`../nano-icons/symbols/`](../nano-icons/symbols/) (`icons-ui.symbols/` and `icons-ui.drawables/`) were regenerated from the current sources in `30eaedf`; no build consumes them yet. **Known gap:** `../nano-icons/symbols/.nanoicons-catalog.json` is stale and intentionally untouched until the symbol-config follow-up. See [`ASSETS.md`](../../ASSETS.md#4-legacy-upstream-carved-out-directories).

This notice covers the SVG files in `ui/`. It does not cover:

| Not covered here | Rights holder | See |
|---|---|---|
| `flags/` | @catamphetamine, MIT licensed | [`flags/README.md`](./flags/README.md) |
| `community/` | Third-party services | [`community/README.md`](./community/README.md) |
| `brands/` | Bluesky Social PBC, Apple Inc., and Google LLC | [`ASSETS.md`](../../ASSETS.md#3-bluesky-trademarks-and-brand-assets) and [`ASSETS.md`](../../ASSETS.md#5-third-party-trademarks) |
| Artwork in `custom/` | Its respective rights holder | [`ASSETS.md`](../../ASSETS.md) |

Adding an icon? Give the SVG its exact TypeScript export name, place it in the policy directory
that describes it, and run `pnpm icons:generate`. Names in `ui/` must include their style tokens,
for example `ArrowTop_Stroke2_Corner0_Rounded.svg`; codegen rejects bare or incomplete names. If
it comes from Phosphor or Lucide, add it to `SEMANTIC_MAP` in `scripts/icons/migrate-to-mit.mjs`
and regenerate `ui-sources.md`. If it comes from anywhere else, add it to
[`ASSETS.md`](../../ASSETS.md) so the notice does not go stale. Do not add Central / Iconists glyphs.
