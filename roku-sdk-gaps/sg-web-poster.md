# Plan: Web Poster Completion

## Gap

`WebSGPoster` documents several unimplemented fields and behaviors: `audioGuideText`, loading bitmap URI/opacity, failed bitmap URI/opacity, and child rotation/scale behavior. These gaps can make web rendering diverge from Roku when images load slowly, fail, need accessibility text, or are transformed.

## Target Files

- `src/hosanna-bridge-targets/web/sg/WebSGPoster.ts`
- `src/hosanna-bridge-targets/web/sg/WebSGPoster.test.ts`
- `src/hosanna-bridge-targets/web/sg/WebSGGroup.ts` if child transform composition needs shared fixes.
- `src/hosanna-bridge-targets/web/lib/WebFontService.ts` only if audio-guide/alt text needs shared accessibility helpers.
- Image utilities used by Poster: `src/hosanna-ui/lib/image-utils` and related nine-patch/blend helpers.

## Principles

1. Match Roku Poster field semantics for normal image, loading image, failed image, opacity, sizing, translation, rotation, scale, and blend color.
2. Keep DOM/CSS implementation details inside `WebSGPoster`; shared callers should set Poster fields only.
3. Preserve existing image caching, nine-patch, and blend-color behavior.
4. Add tests for loading and failure states rather than relying only on instant-success image mocks.

## Implementation Plan

1. Inventory all Poster fields supported by Roku and compare with `WebSGPoster` fields and tests.
2. Loading state:
   - Implement `loadingBitmapUri` and `loadingBitmapOpacity`.
   - Render the loading bitmap while the primary URI is pending.
   - Ensure opacity and sizing match the main Poster layout rules.
3. Failure state:
   - Implement `failedBitmapUri` and `failedBitmapOpacity`.
   - Render the failed bitmap when primary image loading fails.
   - Preserve load-status fields/events so callers can react.
4. Audio guide/accessibility:
   - Map `audioGuideText` to an appropriate DOM accessibility attribute or Hosanna audio-guide bridge behavior.
   - Ensure empty text does not create noisy labels.
5. Transform parity:
   - Finish child rotation/scale handling noted near `setRotationAndScale`.
   - Verify transform origin, scale composition, and child positioning match Roku expectations for nested groups/posters.
6. Image effects:
   - Re-test nine-patch, blend color, opacity, load width/height, and repeated URI changes with loading/failed images.
7. Tests:
   - Add explicit tests for loading image display, failed image fallback, opacity fields, accessibility text, transformed children, and fast URI changes.
   - Include regression tests for normal successful image rendering.

## Acceptance Checks

- Loading and failed bitmap fields visibly affect web rendering and match documented Roku-style semantics.
- `audioGuideText` is exposed through a web accessibility path or explicitly integrated with the Hosanna audio-guide layer.
- Rotation/scale is correct for Poster children and does not regress existing Poster layout.
- Existing nine-patch, blend-color, and load-status tests still pass.
