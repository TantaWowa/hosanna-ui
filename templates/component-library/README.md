# __APP_DISPLAY_NAME__

Author a standalone Roku SceneGraph component library in TypeScript. `StarterCounter` exposes a numeric `value` field, `increment()` and `reset()`. A plain Roku channel can load the compiled ZIP without installing Hosanna.

## Develop and test the Roku browser-emulator contract

The creator installs dependencies, integrates the npm SDK, and generates browser wrappers. Open `app.code-workspace` in VS Code, then run:

```bash
npm run lint
npm run typecheck
npm test
```

Edit `src/library/StarterCounter.ts`. Its interface defines the public SceneGraph fields and methods. Read and write public state through `this.top`. `npm test` generates the browser wrappers and checks `callFunc`, field observation and independent node instances. The browser runs generated TypeScript wrappers, not the compiled BrightScript ZIP.

To restore an existing checkout, run `nvm use`, `npm ci`, and `npm run setup`. Commit `package.json` and `package-lock.json`; these files own the SDK, tools and compiler versions. No `hosanna.json` is required.

## Build the Roku artifact

`npm ci` installs `@tantawowa/hsc` and the matching platform binary. No compiler license key is required. Check the installed compiler and package the library:

```bash
npx hsc --version
npm run package:roku
```

Run `npx hst doctor` to check the toolchain, or `npx hst doctor --fix` to repair the installed compiler to the project's declared and locked version. See the [Hosanna compiler setup guide](https://tantawowa.github.io/hosanna-ui/docs/environment-setup-transpiler-license-and-tool-setup) for installation and supported host platforms.

The compiler project is `platforms/hsconfig-roku.json`. It uses `libraryMode: standalone` and `includeHosannaCore: false` for this node, which needs no additional core classes beyond the emitted bridge runtime. If you add runtime classes such as `HsDate` or `HsPromise`, include their required sources and repeat the device check. It produces a self-contained library under `platforms/roku-complib/pkg/`. Packaging writes `dist/starter-components.zip`.

## Test from a plain Roku channel

Enable developer mode on your Roku and keep the device and computer on the same LAN. Reserve shared physical hardware through your team's Device Deck before using it. Supply the device's developer password locally as `ROKU_DEVPASSWORD`; keep credentials in the ignored `.secrets` file or your shell, and never in source control.

Start the library server:

```bash
npm run serve
```

In another terminal, replace the example address with this computer's LAN IP, reachable from the Roku:

```bash
npm run package:consumer -- http://192.0.2.100:8061/starter-components.zip
```

Open `http://<Roku-IP>` in your browser, sign in as `rokudev` with the developer password, and upload `dist/consumer.zip` through the Roku Development Application Installer. This replaces the currently sideloaded development channel. The consumer loads the hosted library, creates two namespaced nodes, exercises the public API, and displays `PASS` or `FAIL`. It also prints `STARTER_COMPONENT_LIBRARY PASS` or `FAIL` to the Roku debug console. Keep the library server running during the check.

The plain consumer lives under `consumer/` and contains no Hosanna application code. Re-run this device check after changes to the component contract or compiler version.

## Release

Choose the library name and version in the compiler project, and update the namespace in the consumer if you rename `StarterComponents`. Rebuild and publish the resulting ZIP to an appropriate HTTPS endpoint for your consumers. Choose your distribution license before shipping. The npm `library` starter is available for reusable TypeScript services consumed at app build time.

## Licenses

TantaWowa's starter code uses the MIT License. Keep `LICENSE-HOSANNA-STARTER.txt` with copies or substantial portions of the starter. You can choose your own terms for your additions. The Roku library and consumer ZIPs carry the starter notice under `assets/licenses/hosanna-starter/`.

Hosanna UI and Hosanna Tools use Apache-2.0. Check the license bundled with the installed version of `@tantawowa/hsc` for the compiler terms.
