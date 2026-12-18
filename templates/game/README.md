# __APP_DISPLAY_NAME__

A small Hosanna Game for Roku, with browser emulation for development and tests. Guess the hidden number with Left / Right and submit with OK or Enter. The game gives higher/lower hints and starts another round after a correct answer.

## Roku browser-emulator development

The creation command installs dependencies and prepares the SDK. In a newly created project:

```sh
npm run dev
```

Open the URL printed by HST. The first guess is 5. Press Right twice to choose 7, then Enter. The score becomes 1 and a new round begins.

After cloning this project elsewhere:

```sh
nvm use
npm ci
npm run setup
npm run dev
```

`src/app/NumberGame.ts` owns the rules. `GuessingScene.ts` renders cached text through `Hs2dLevelScene` and `Hs2dWorld`. `StarterGame.ts` owns the scene stack. `createRuntime.ts` wires the public game runtime and services. The browser-emulator and native Roku entry points are `src/index.ts` and `src/app/roku/main.ts`.

The starter uses system fonts and needs no image or audio downloads. Add sprites and levels through Hosanna Game's asset and world APIs as your game grows.

```sh
npm run lint
npm test
npm run build:browser
```

## VS Code

```sh
code app.code-workspace
```

Alternatively use **File > Open Workspace from File**. Accept the recommended Hosanna and BrightScript extensions. **Terminal > Run Task** exposes browser development, browser/Roku builds, Roku launch and tests. Use the workspace TypeScript version when prompted.

## Roku device

`npm ci` installs the `@tantawowa/hsc` compiler and its platform binary from the versions in `package.json` and `package-lock.json`. No compiler license key is required. Run `npx hst doctor` to check the toolchain, or `npx hst doctor --fix` to repair the installed compiler to the project's declared and locked version.

Enable developer mode on the Roku and set its developer password as `ROKU_DEVPASSWORD`. Keep this password in your secret manager or ignored `.secrets` file. For shared lab or pool hardware, reserve the device in Device Deck before deploying and release it afterwards.

```sh
npx hsc --version
npx hst secrets:init
# Edit .secrets locally, then load it for commands:
npx hst secrets:exec -- npm run build:roku
npx hst target:list --platform roku
npx hst secrets:exec -- npm run run:roku -- --device "<Roku name or IP>"
```

The native game uses `roScreen` and returns to the Roku home screen when Back is pressed.

See the [Hosanna Game documentation](https://tantawowa.github.io/hosanna-ui/docs/hosanna-game-hs2d) for scenes, assets, sprites and worlds.

## Dependency updates

Commit `package.json` and `package-lock.json`. Use npm to select SDK, tools and compiler versions, then run `npm run setup`.

Keep `hosanna.json` for this starter's `symlink-extra-folders: ["hosanna-game"]` override. It connects the game runtime source and contains no compiler version. Application and build settings stay in their own configuration files. SDK source links and generated files are ignored. Keep game code in this project and framework changes in the SDK.

## Licenses

TantaWowa's starter code uses the MIT License. Keep `LICENSE-HOSANNA-STARTER.txt` with copies or substantial portions of the starter. You can choose your own terms for your additions. The Roku build copies the starter notice to `assets/licenses/hosanna-starter/`.

Hosanna UI and Hosanna Tools use Apache-2.0. Check the license bundled with the installed version of `@tantawowa/hsc` for the compiler terms.
