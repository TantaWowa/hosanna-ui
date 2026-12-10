# Custom CollectionView header regressions

The 14 tests in `header-registration.test.ts` exercise the production
`HorizontalRow`, `HorizontalRowLayout`/`BaseCollectionViewLayout`, `InstancePool`,
`CollectionViewSupplementaryView`, `ViewFragmentProvider`, data-map binding,
browser SceneGraph nodes and `CollectionViewView` selection path. Pool acquisition,
reflection lookup, fragment acquisition, parenting, binding, detach and release
are not mocked. Font loading and the surrounding focus/DSL services are
environmental test boundaries.

The fixture is hermetic: fixed row data, geometry and header settings; no service
requests, captured snapshots, pixel expectations or approved-baseline changes.
The logo URI checks binding and visibility, not successful bitmap decoding.

| Contract | Observable proof |
| --- | --- |
| Named registration | Prepopulated class, exhausted pool, zero-count registration and `classMap` reflection resolve through the real pool. |
| Missing registration | The initialized browser registry throws for the exact missing name; no fragment or child is allocated. |
| Mount and initial content | Correct controller type, row parent, title/topic/target, hidden initial renderer and measured height. |
| Rendering and retention | Position offsets, visible/hidden/re-entered states, stable fragment identity and one child. |
| Content changes | The same controller receives replacement data; removed optional fields clear; measured height changes and empty content loses focus eligibility. |
| Reassignment and recycling | A second row receives fresh content, focus, presentation target, bounds and visibility. Deferred detach cannot remove the reparented fragment. |
| Row pool lifecycle | Five releases/reacquisitions of the same production row/layout/controller/fragment retain constant pool counts and leave no checked-out fragments. |
| Whole-header interaction | Up/OK/Down and pointer selection route one supplementary callback without an item callback or nested button. Passive pointer headers cannot fall through to a cell. |
| Compatibility | Custom class A → class B → fragment-only → legacy label → disabled → absent settings → custom A. |

Run from the framework root using Node 24.17:

```sh
npm run generate
npx vitest run test/collection-view-headers/header-registration.test.ts
```

The normal root Vitest `**/*.test.ts` discovery includes this directory, so
`npm test` executes it without a package-script or suite-registry addition.
Existing controller and selection tests remain supplementary evidence:

```sh
npx vitest run test/collection-view-headers/header-registration.test.ts \
  src/hosanna-list/CollectionViewSupplementaryView.test.ts \
  src/hosanna-list/BaseCollectionViewLayout.test.ts \
  src/hosanna-list/CollectionView.test.ts \
  src/hosanna-ui/lib/InstancePool.test.ts
```

Checked framework source: `8bba0fabeaa5f8dc76a4b08b529ffbc0d6d89fde`
(current `origin/main` on 6 November 2026), with this test-only working-tree
overlay. Focused result: **14 passed**. No framework API, ownership or lifecycle
changes were needed; architecture maps are unchanged.

Validation on that source and overlay:

- Focused command above: **494 passed, 5 skipped**, across five files.
- `npm test`: **6,905 passed, 76 skipped**; 470 passing and six skipped files.
- `npm run lint`: passed with zero errors and 229 existing source warnings.
  The new test also passed the existing source-test ESLint rules via stdin and
  has zero file-local TypeScript diagnostics under the root compiler options.
- Sensitivity check: temporarily replacing named pool acquisition in
  `BaseCollectionViewLayout.createSupplementaryView` with a plain base
  controller caused **13 of 14 new tests to fail**. The production file was
  restored byte-for-byte, had no diff, and the focused command passed again.

Applications can select a custom controller through `headerSettings.headerClass`.
The fixtures exercise that registration path.

Physical Roku verification uses the existing private rig journey
`test/rigs/integration/collection/supplementary-header-long-press.test.ts`.
Its launch target now uses the public springboard label `Supplementary Views`.
The prior TypeScript factory name did not resolve on the compiled Roku host;
the same label works in both runtimes. Proof capture explicitly requests logs
so an isolated CI run produces the required screenshot, `proof.json` and
`logs.txt` together.

On 6 November 2026, that journey passed once on browser emulation and once on
a physical Roku Streaming Stick 4K / 3820EU running Roku OS
16.0.4 build 853 at 1920 × 1080. The physical journey took 76.9 seconds
(120.9 seconds including setup). It verified header selection, remembered cell
focus, held Up/Down traversal across selectable/passive headers, and boundary
reversal, ending with two header selections and five item selections. The
private rig harness's separate Node suite also passed **48 tests**.

The device run used the existing `runSemanticJourneysInRuntime` export with
`HS_TEST_PLATFORM=roku`, `HS_TEST_TARGET=device`,
`HOSANNA_ROKU_DEVICE_IP=<leased-device-ip>`, and a LAN-reachable
`HS_TEST_DEBUG_HOST`. A retained disposable runtime served its generated
`public/` directory on the LAN via `HS_RIG_ASSET_ORIGIN`. The checked-in
`asset-bundles/roku-glass-rendering` bundle also had to be copied into that
runtime's `public/asset-bundles/`: the first device startup failed on its
required PNG returning HTTP 404. These were temporary host preparations;
neither asset manifests nor product source changed. Direct device use was
explicitly authorized because Device Deck was unavailable on this Mac.

This device journey proves the described focus/selection path, separately
from the broader hermetic registration/recycling matrix. It does not certify
every header-mode transition on hardware.
