# Roku and browser regression rigs

This private package owns automation and semantic journeys against the standalone
application in `rigs/`. Hosanna supports native Roku and Roku emulated in a
browser. The application and this harness are excluded from the npm framework
source SDK.

The canonical rig catalog is
`rigs/src/hosanna-ui-examples/rigs/ExampleSpringboard.ts`. The semantic suite has
44 journey files, 100 static declarations and 66 registered launch aliases. It
covers controls, layouts, focus, collections, images, input, navigation,
SceneGraph contracts, view-model binding and component-library assets. Conditional browser tests
retain their existing target selection; platform-specific Apple and Android
journeys have been removed.

## Verification

Run the harness and boundary tests:

```bash
npm --prefix test/rigs test
```

Materialize a disposable runtime, generate its sources, build the browser and
Roku packages without deployment, typecheck the semantic suite, and run its
browser journeys:

```bash
npm --prefix test/rigs run verify
```

The build-only commands are `verify:web` and `verify:roku`. Run only the browser
journeys with `test:journeys:web`; an individual journey can be selected:

```bash
npm --prefix test/rigs run test:journeys:web -- navigation/history.test.ts
```

These commands use Hosanna Tools' shared-source installation against the current
framework checkout. Disposable runtime sources, dependencies and output are
cleaned up when the command finishes.

For an interactive browser Roku emulator:

```bash
npm --prefix test/rigs run test:web
```

Select a rig with the `defaultSpringboardRig` launch argument. Browser previews
use the Roku SD, HD or FHD logical resolution. Turning the preview frame off
hides development chrome; it does not change the app into a separate desktop or
mobile platform. The Browser History rig exercises the browser history service
with the same Roku layout.

Pull-request CI selects affected regressions. Scheduled full verification also
runs CollectionView runtime contracts and performance checks. Physical Roku
sessions require Device Deck reservations; no Apple or Android device is
launched by this harness.

Approved browser artifacts are not owned here and are never promoted by these
commands. Browser certification and candidate review remain under
`test/collection-view-contracts`.
