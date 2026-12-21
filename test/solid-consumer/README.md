# Installed Solid screen journey

This opt-in integration test adds Movies to a fresh app starter. It checks the SDK and Tools
as installed, including a separate typed [Meter package](../../packages/tools/__tests__/solid-extension).
The starter provides the host, test harness and artwork. Run this manually when checking
a matched set of packages. The shared rig CI does not run this external install.

Use Node 24.17 or later in the 24.x line, npm 11, Git and Bash. Start in the
repository root. Choose one install path and keep the same shell open.

## Install published packages

The only extra archive is this test's private third-party extension.

```bash
set -euo pipefail
fixture="$PWD/test/solid-consumer"
proof=$(mktemp -d)
npm pack ./packages/tools/__tests__/solid-extension --pack-destination "$proof"
cd "$proof"
npx --yes --package @tantawowa/hosanna-tools@5.4.0 hst template:create "$proof/consumer" --template app --no-install --no-git
cd "$proof/consumer"
npm install --save-dev --save-exact @tantawowa/hosanna-solid@0.1.0 ../example-meter-1.0.0.tgz
```

Continue with [Connect the fixture](#connect-the-fixture).

## Test local packages before publication

Use a separate disposable app. The local SDK archive uses the peer-compatible
version for this test. Its source commit distinguishes it from the public SDK.

```bash
set -euo pipefail
fixture="$PWD/test/solid-consumer"
proof=$(mktemp -d)
mkdir "$proof"/{packs,custom,scaffold}
npm ci
GITHUB_SHA="$(git rev-parse HEAD)" npm run monorepo:bootstrap
node scripts/monorepo.mjs pack tools
node scripts/monorepo.mjs pack eslint-plugin
node scripts/monorepo.mjs pack solid
cp artifacts/monorepo-packages/{tools,eslint-plugin,solid}/*.tgz "$proof/packs/"
npm run package:source -- --version 2.6.5 --out-dir "$proof/packs"
npm pack ./packages/tools/__tests__/solid-extension --pack-destination "$proof/custom"
cd "$proof/scaffold"
npm install ../packs/tantawowa-hosanna-tools-*.tgz
./node_modules/.bin/hst template:create "$proof/consumer" --template app --no-install --no-git
cd "$proof/consumer"
npm install --save-dev --save-exact ../packs/*.tgz ../custom/*.tgz
```

## Connect the fixture

```bash
git apply "$fixture/starter.patch"
mkdir solid
cp "$fixture/hosanna.json" .
cp "$fixture/Movies.tsx" solid/
cp "$fixture/MovieCommands.ts" "$fixture/Movie.d.ts" src/app/
cp "$fixture/journey.ts" test/ui/movies.test.ts
cp "$fixture/preview.mjs" test/ui/
npm ci
npm run setup
npm run typecheck
npm run lint
npm test
./node_modules/.bin/tsc -p test/ui/tsconfig.json
./node_modules/.bin/playwright install chromium --only-shell
npm run test:ui -- movies.test.ts
```

The patch widens the starter menu, presents the hosted screen, registers the
`movieHistory` service and adds a single worker to the `cinema` pool. Setup discovers
the decorated handler and generates `Catalog.LoadMovies`. Both the handler and the TSX
import the shared app type from `src/app/Movie.d.ts`. The test uses the starter's
Playwright installation for SceneGraph text and pixel positions alongside public
Hosanna controls, logs and remote keys. On a shared machine, choose free ports using
the `HS_TEST_*` variables in `test/ui/hosanna-test.config.ts`.

## Build the same screen for Roku

```bash
npm run build:browser
node --test test/ui/preview.mjs
npm run build:roku
./node_modules/.bin/hst roku:hermes --input platforms/roku/src --output "$proof/renderer" \
  --entry 'src/app/StarterApp.ts#StarterApp' --diagnostics
```

The preview regression serves the minified build on an ephemeral local port and
checks that the dialog title, message and action are all on screen.

Use Device Deck to reserve a compatible developer device. Set `LEASE_TARGET` from
that lease. Verify active ownership and target before **each** operation. Run one command
at a time and finish the journey before changing runtimes. Release the lease on success
or failure. The experimental Hermes build should log `HS_JS_READY`. Both builds run
`MovieCommands` in a BrightScript Task.

```bash
./node_modules/.bin/hst roku:run --ip "${LEASE_TARGET:?}" --source-root platforms/roku/src --deploy-timeout-ms 60000
./node_modules/.bin/hst roku:run --ip "${LEASE_TARGET:?}" --source-root "$proof/renderer" --deploy-timeout-ms 60000
```

1. From a fresh launch, move up to Home, then right twice to Movies. Press OK.
   Wait for Coast from `cinema-0`. Move right seven times, down into Grid, hold Down
   to Grid 45, release and move right twice. Record the position of Low tide 47.
2. Press OK for Details, then OK to refresh. Press and release Back during the
   2.4-second refresh. Details stays open and changes to High tide 47.
3. Press Play to visit Activity. Press OK twice and watch Meter show two presses
   and elapsed seconds. Play returns to Details. Back restores focus and selection
   on High tide 47, one column to the right at the same vertical position.
4. Press OK. Leave the dialog up for the next refresh, then press Back. Film 47
   remains on the shelf. Grid 47 now focuses Night train 48 and selection clears.
5. Press Play twice in quick succession. The second request cancels Storm and
   Premieres fails once. Press Play to retry. After the cancelled Storm finishes
   (5.6 seconds from its start), Premieres must still be visible.
6. Press Play for an empty Archive, then Play for Coast. Press Play and Back
   before Storm finishes. Reopen Movies. Wait for the late result. Expect Coast,
   Shelf 1, no selection and one closed visit. Return to Grid 47 as in step 1.
   Open Details, refresh and check that the title, body and OK button stay visible
   until the request finishes. Dismiss the dialog and visit Activity again.
   Check Meter starts at zero presses. Return to Details and press Back to check
   that High tide 47 still has focus in Grid 48.

The delays are intentional fixtures. The Task logs start, cancellation and completion
with the request ID. Storm deliberately finishes after cancellation to test stale results.

## Remove the overlay

In this disposable consumer, reverse the patch and remove the test's source files
and extension dependencies. Running setup again regenerates the original app.

```bash
cd "$proof/consumer"
git apply --reverse "$fixture/starter.patch"
rm solid/Movies.tsx src/app/Movie.d.ts src/app/MovieCommands.ts hosanna.json test/ui/movies.test.ts
rm test/ui/preview.mjs
rmdir solid
npm uninstall @example/meter @tantawowa/hosanna-solid
npm run setup
test ! -e src-generated/runtime/solid/Movies.ts
test ! -e src-generated/runtime/solid/extensions/@example/meter/index.ts
npm run typecheck
npm run build:roku
```
