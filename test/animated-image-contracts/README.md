# AnimatedImage regression contracts

## Contract definition

- **Component:** `AnimatedImageView` together with the real
  `WebSGAnimatedImage`, `NodePool`, `InstancePool`, and SceneGraph field
  observer implementations.
- **Automation confidence:** High. The input documents are deterministic,
  every contractual result is a synchronous field transition or an explicitly
  released loader callback, and the production classes run hermetically in
  Vitest/JSDOM.
- **Fixture:** Two minimal inline Lottie documents with fixed natural sizes.
  `fetch` and the Lottie player are the only mocked environmental boundaries;
  the view, renderer, state decorators, observers, and pools are production
  implementations.
- **Strategy:** Web/JSDOM contract coverage. Device rendering is verified on Roku.
- **Baselines:** None. This suite uses direct behavioral assertions and does
  not own screenshots, snapshots, recordings, or captured candidate data.

## Journeys and checkpoints

1. Apply Lottie MIME, playback control, and URI through `AnimatedImageView`.
   Check that MIME is staged before URI, exactly one correctly typed request is
   made, and observers receive `downloading` with cleared outputs before
   `ready` with the matching natural dimensions.
2. Replace a ready source. Check that prior dimensions are cleared, stale
   completion cannot settle the replacement, prior playback is destroyed, and
   only the current source can publish `ready`.
3. Release both the renderer and view, then reacquire them from the real pools.
   Check object reuse, source/control teardown, readback reset, observer-owner
   isolation, and successful loading for the new owner.

The retained observables are public state, error text, natural dimensions,
request count/URI, playback destruction, and pooled object identity. Exact DOM
markup, pixels, frame interpolation/timing, generated IDs, AbortController
identity, and decoder internals are intentionally excluded because they are
not stable user-facing lifecycle outcomes.

Existing focused unit tests validate each production class separately. This
suite adds the previously unconsolidated primitive-to-renderer contract: the
primitive's multi-update MIME/URI staging and both pooling layers must work as
one lifecycle.

## Approval boundary

There is no candidate baseline to promote. Review approval of these explicit
journeys and assertions is the human acceptance boundary; changing an asserted
behavior requires an ordinary reviewed test change.

## Running

```bash
npm run test:animated-image-contracts
```

The normal `npm test` command discovers the same contract files through the
repository Vitest configuration.
