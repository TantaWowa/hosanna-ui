# Regression strategy

## Choose the right data boundary

Use three complementary kinds of tests:

| Kind | Use for | Data and setup |
|---|---|---|
| Live-service integration | Home, categories, search, Bible, programme metadata, artwork, deep links, playback discovery | Real non-production APIs; fuzzy semantic assertions |
| Controlled-state regression | Purchase outcomes, incompatible versions, privacy migrations, backend error handling | Small build-config overlay, registry precondition, or documented mock at the external boundary |
| External-platform integration | Roku Pay, device input, OS sheets, real device screenshots and logs | Opt-in leased test account/device; serial execution |

Do not make the whole application deterministic merely because one external
outcome must be controlled. For example, mock the browser Channel Store result
while retaining the real catalogue, UI, navigation, and entitlement handling.

## Make live-data tests deterministic in logic

The data may change while the acceptance contract remains stable. Assert:

- the required semantic row or screen type exists;
- a minimum useful number of rows or items is present;
- content rows expose non-empty runtime content IDs;
- visible artwork reaches a successful load state;
- remote or touch navigation reaches the expected semantic destination;
- dynamically discovered content can open, deep-link, or play;
- required data survives serialization without framework errors.

Avoid:

- exact home-row order;
- current programme titles;
- a permanently pinned editorial content ID;
- exact catalogue counts unless the count is itself contractual;
- screenshots of placeholder or fixture artwork presented as integration proof.

Build application-owned helpers for repeated fuzzy contracts, for example:

```ts
await waitForRealHomeCollection(hs);
const row = await focusHomeRow(
  hs,
  candidate => candidate.dataSourceRowType === 'continue-watching',
  'guest Continue Watching CTA',
);
await waitForRenderedRowImages(hs, row, { minimum: 1 });
```

Helpers must throw with observed row IDs, types, settings keys, and item counts
when no unique match exists.

## Prove image success

For content artwork, require:

- an HTTP(S) URI for remote integration coverage;
- `loadStatus: "ready"`;
- positive rendered width and height;
- positive decoded bitmap width and height when supported.

Wait before proof capture. The default proof/screenshot preparation waits for a
stable hierarchy and focus frame, then applies a render-settle delay. A blocking
modal may be a valid stable state even when the normal application lifecycle
remains `booting` or `root-mounted`; wait for and assert the modal itself.

## Separate platform behavior

Run shared semantic tests wherever capabilities agree. Add target-specific
tests only for actual differences:

- browser: owned CDP screenshots/pointer input and browser Channel Store mocks;
- Roku device: ECP input, Roku launch parameters, registry, telnet logs,
  developer screenshots, and Roku Pay test users;
- mobile/native: touch, text entry, platform deep links, and OS-level sheets.

Use target selectors rather than branching repeatedly inside one test. Shared
tests should not contain Playwright selectors, Roku ECP calls, or native
automation APIs.

## Verify correctness

State assertions determine pass/fail. Proof screenshots make the result
reviewable. A good test normally combines:

1. semantic discovery or a named precondition;
2. observable waits;
3. structural, focus, image, registry, data, or log assertions;
4. one or two named proofs at important acceptance moments;
5. a clean rerun from the precondition.

Live-service unavailability, missing required content, failed images, and
incompatible response data are ordinary failures. Vitest remains the only
result taxonomy.
