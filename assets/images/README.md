**Status: purged. This directory no longer contains any image files.**

This directory used to hold product imagery inherited from the upstream Bluesky repository: onboarding art, chat backgrounds, feature announcement graphics, and similar. Some of it was Bluesky's own work and some was commissioned from outside illustrators on terms that do not let us pass rights on. Its provenance was never resolved, so it was always treated as outside the [MIT license](../../LICENSE).

All 34 of those files have been removed from QuantZing. 33 were unreferenced. The last one, a cloud photograph used only by the Android E2E picker mock and the development Gallery Storybook, was replaced by the original QuantZing MIT fixture in [`assets/test-fixtures/`](../test-fixtures/). Older revisions in Git history still contain the upstream files and remain outside the MIT license.

Do not add files here. If you need imagery that forks may reuse, put original first-party artwork in a different directory and record it in `ASSETS.md`. CI fails if anything under `src/` references `assets/images/`.

See [`ASSETS.md`](../../ASSETS.md#4-legacy-upstream-carved-out-directories) for the full asset licensing picture.
