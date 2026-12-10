---
sidebar_position: 6
id: testing-regression-images
title: Images and Visual Regression
description: Capture image evidence and maintain target-specific screenshot baselines safely.
---

# Images and Visual Regression

Use structural assertions first, then add a visual baseline for appearance that cannot be expressed reliably as state. The framework distinguishes three image concepts: application image readiness, proof screenshots for reports, and pixel-comparison baselines.

## Assert application images

An image can have a URI without being rendered successfully. The image API can require load status, rendered dimensions, load dimensions, decoded bitmap dimensions, and a URI pattern.

```typescript
const poster = hs.image.inCollectionCell({
  collectionId: 'collectionView',
  rowId: 'featured',
  cellIndex: 0,
  imageId: 'poster',
});

await expect(poster).toBeLoadedImage({
  uri: /^https:\/\//,
  minWidth: 1,
  minHeight: 1,
});
```

Decoded bitmap dimensions are required by default. Set `requireBitmapSize: false` only for a runtime that cannot expose them, and explain why in the test.

## Capture a report image

`hs.screenshot.capture(name)` writes a PNG under the current run and target. `hs.proof.capture(name, options)` adds a screenshot plus selected control/image state to the HTML and JSON report.

Before normal screenshots, the client waits for the screen, focus, and hierarchy to remain unchanged and then allows a short render-settle interval. Configure these timings globally in `config.screenshot` or per capture. Use `waitForStable: false` only when intentionally capturing a transitional frame.

## Compare a baseline

![Separate visual-testing lanes for pixel comparison against an approved baseline and named proof capture for report evidence](/img/diagrams/visual-regression-lifecycle.svg "diagram:visual-regression-lifecycle")

```typescript
const result = await hs.screenshot.match('springboard-focused', {
  threshold: 0.01,
  masks: [hs.control.byTestId('dynamic-clock')],
});

expect(result.pass).toBe(true);
```

The framework stores approved baselines here:

```text
integration/__screenshots__/<platform>-<target>/<name>.png
```

Actual images go to the run's `actual/` directory. A failed comparison also writes `<name>.diff.png`. The match threshold is the maximum changed-pixel fraction; it defaults to `0.01`. Pixelmatch's per-pixel color threshold remains `0.1` internally.

Masks use the serialized bounds of semantic control locators and black out the same rectangles in actual and baseline images. Prefer making content deterministic; mask only a bounded region whose dynamic value is outside the test contract.

## Create or update a baseline

Without an existing baseline, comparison fails and explains how to opt in. To create or intentionally replace one:

```bash
HS_UPDATE_SCREENSHOTS=1 npx vitest run --config vitest.integration.config.ts integration/visual/navigation.test.ts
```

Use the config and test file that own your screenshot. Update mode writes the captured image as the new target-specific baseline. Inspect the changed PNG before committing it.

Review this sequence:

1. Confirm all structural assertions pass.
2. Inspect the current actual image and proof state.
3. Explain the UI change in the review.
4. Run only the affected visual test with update enabled.
5. Inspect the new PNG at its actual size.
6. Commit the target-specific baseline with the test change.

Never regenerate every baseline to hide an unexplained environment difference.

## Keep images stable

- Pin Node, Hosanna Tools, browser, fonts, and CI image where practical.
- Wait for remote images to report `ready` and positive decoded dimensions.
- Disable or settle animation before capture through application-supported state.
- Use controlled data for pixel assertions; use structural proofs for changing editorial or time-based content.
- Keep browser and device baselines separate.
- Use clear names that describe the asserted state, not an ordinal such as `screenshot-2`.
- Compare in the same rendering environment that produced the approved baseline.

Browser emulation does not make a browser baseline equivalent to a physical Roku device. See [Devices, Browsers, and Input Methods](./devices-and-input.md).

## Screenshot support

Keep a separate baseline for every `<platform>-<target>` directory. A browser simulator baseline is not interchangeable with a physical Roku baseline.

Next: [Video Recording](./video.md).
