# Hosanna project starters

These are the source templates bundled with `@tantawowa/hosanna-tools`.
TantaWowa's starter code is available under the [MIT License](LICENSE).
The tools build puts a copy in each starter as `LICENSE-HOSANNA-STARTER.txt`.
Keep that notice when distributing copies or substantial portions of the starter.
Choose your own terms for your additions. The SDK and tools retain Apache-2.0.
Bundled media and artwork retain the terms in each app's `THIRD_PARTY_NOTICES.md`.

Hosanna targets Roku only; its browser runtime emulates Roku for development
and testing.

| Template | Starting point |
| --- | --- |
| `app` | Complete Roku app with browser emulation, menu, browse rails, details and local video playback |
| `app-mvvm` | The same app with observable view models bound to its views |
| `game` | Small number game using the shared Hosanna Game runtime |
| `library` | Reusable npm TypeScript library with a source entry for Hosanna apps |
| `component-library` | Standalone Roku component library and consumer checks |

Create a project with `npx --yes --package @tantawowa/hosanna-tools@5.4.0 hst template:create my-project --template app`. The
default is `app`. Creation installs npm dependencies and runs the selected
starter's `setup` script. Use `--no-install` to inspect the files first and
`--no-git` to omit Git initialization. Existing directories are never overwritten.
Read the generated README for browser, device, library and IDE commands. Tools
5.4.0 pins UI 2.6.5, the ESLint plugin 2.1.1 and HSC 1.61.0 in the app.
For a hosted TSX screen, follow the [SolidJS setup](../website/docs/solid-install.md). See the
[app setup guide](../website/docs/environment-setup-getting-started.md) for
installation instructions.

Choose `app-mvvm` to keep screen state and commands in `HsViewModel` subclasses. Views read model fields and forward user intent; Hosanna binds observable changes and forwards the view lifecycle. Both app starters use the same catalogue, media, presentation, controls and browser journey. The default remains `app`.

```sh
npx --yes --package @tantawowa/hosanna-tools@5.4.0 hst template:create my-mvvm-app --template app-mvvm
```

Edit these sources, then build Hosanna Tools. Its build stages the five starters
into the ignored `packages/tools/templates/` npm payload. Never edit that generated
copy. Placeholder names and versions are replaced by the creator. `_gitignore`
becomes `.gitignore`; npm otherwise rewrites the file name when packing.

Keep starters small and free of credentials, generated files, dependencies and
compiled output. Each app starter includes about 4.9 MB of selected LUMEN images and one credited Sintel trailer. Preserve its `THIRD_PARTY_NOTICES.md`, and keep catalogue labels clear that every item opens the same demo preview. Each created project is standalone and needs no samples checkout, asset server or credentials to browse and play.

They install the public SDK and tools through npm. The `app`, `app-mvvm`,
`game` and `component-library` starters also declare `@tantawowa/hsc`.
`package.json` and `package-lock.json` own their versions; `npm ci` restores the
compiler binary for the current platform without a license key. The `library`
starter uses an app's installed compiler for its optional Roku check.

Check the license bundled with the installed `@tantawowa/hsc` version.
Earlier binaries retain the terms under which they were released.

The `app`, `app-mvvm`, `component-library` and `library` starters need no `hosanna.json`.
The `game` starter keeps that file for its `symlink-extra-folders` override,
which links `hosanna-game` into the app source. It contains no compiler pin.
Runtime and build configuration remain in their own files. These starters are
excluded from the framework SDK package.

Validate the published layout using fresh projects and candidate archives:

```sh
node scripts/monorepo.mjs check tools
node scripts/monorepo.mjs pack tools
node scripts/package-source.mjs --out-dir artifacts/template-sdk
node packages/tools/scripts/check-templates.mjs \
  --tools artifacts/monorepo-packages/tools/tantawowa-hosanna-tools-<version>.tgz \
  --framework artifacts/template-sdk/tantawowa-hosanna-ui-<version>.tgz
```

The package check covers all five starters. To compare only the two apps, pass `--template app --template app-mvvm` to `check-templates.mjs`. Also run the same optional browser journey from each instantiated app:

```sh
npm exec -- playwright install chromium
npm run test:ui
```

The journey starts and stops its own HST server and browser. It is separate from `npm test` and from the package smoke check above. Use `HS_TEST_HEADED=1` to see the browser. Validate on a reserved physical Roku as well before changing the native playback contract.

Pass `--compiler /absolute/path/to/hsc` to include native Roku compilation and
component-library packaging with an already installed compiler, such as an app's
`node_modules/.bin/hsc`. This check does not deploy to devices or start shared
servers. CI runs these checks without native compilation from the tools package
job. Template-only changes select those checks and
skip framework regression and performance suites.
