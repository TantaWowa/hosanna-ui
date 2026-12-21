# __APP_DISPLAY_NAME__

A Hosanna UI app for native Roku and its browser emulator, written with model-view-viewmodel binding. It has the same menu, content rails, details, player, artwork and controls as the default `app` starter. Screen state and commands live in observable view models; views compose the controls and forward user intent. The catalogue, artwork and preview are local, so the first run needs no service account, API key or asset server.

Select this variant when creating a new project:

```sh
npx --yes --package @tantawowa/hosanna-tools@5.4.0 hst template:create my-mvvm-app --template app-mvvm
```

Omitting `--template` creates the default `app` starter. Both variants use the same development commands and browser journey.

The catalogue entries are demo journeys. Every entry plays the same 52-second Sintel trailer, with audio. They are not separate films. Credits and source licenses are in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

## Start development

The creation command has already installed dependencies and run setup:

```sh
npm run dev
```

Open the URL printed by HST and click the app to give it keyboard focus. Use arrow keys to move, Enter for Select/OK and Backspace for Back. See the walkthrough below for the menu, details and player controls.

To restore an existing checkout instead:

```sh
nvm use
npm ci
npm run setup
npm run dev
```

## Explore the app

Home shows a featured image and two content rails. Move between cards with the arrow keys and press Enter or OK to open details. Choose **Play preview** to start the included trailer.

In the player, use the focused **Pause** button, then **Resume**. Move right to the **−10 seconds** and **+10 seconds** buttons to seek. **Replay** is available when playback finishes. Back returns to details and stops the player; Back again returns to the selected card. The Roku remote's Play/Pause, Rewind and Fast Forward keys also control playback.

To explore the grid, move Up from the top of Home to the menu, choose **Browse**, then move Down into the collection. The Home and Browse tabs keep their own selection while you open details and return.

## VS Code

```sh
code app.code-workspace
```

Alternatively use **File > Open Workspace from File**. Accept the recommended Hosanna and BrightScript extensions. **Terminal > Run Task** exposes browser development, browser/Roku builds, Roku launch and tests. Use the workspace TypeScript version when prompted.

## How the view models bind

Each screen declares a typed `viewModel` using `createViewModel()`. Hosanna's `BaseView` observes that model and schedules rendering when an `@observableField` changes. A view reads `this.viewModel` in `getViews()` and forwards button or collection events to model methods.

| View | Model in `src/app/models/` | Model responsibility |
| --- | --- | --- |
| `AppShell.ts` | `AppShellViewModel.ts` | Selected tab and tab-selection commands |
| `HomeScreen.ts` | `HomeViewModel.ts` | Home data source and opening a catalogue item |
| `BrowseScreen.ts` | `BrowseViewModel.ts` | Browse data source and opening a catalogue item |
| `DetailsScreen.ts` | `DetailsViewModel.ts` | Selected item and play/back commands |
| `PlayerScreen.ts` | `PlayerViewModel.ts` | Playback state, displayed progress and controls, and player cleanup |

Models extend the public `HsViewModel` class. They receive semantic callbacks for navigation, such as opening an item or returning to details. The view adapts those callbacks to `dispatchAction()` or `dismiss()`, and `StarterActionManager` owns the navigation routes. Models do not import screen views or hold view objects. CollectionView, TabController and the navigation controller keep their normal focus and selection behavior.

The framework forwards `start` when a view first appears, `suspend` when it disappears, `resume` when it returns, and `dispose` when an owned model is replaced on unmount. Do not call that lifecycle again from the view. Details and player views provide their `mediaId` through `getViewModelContext()`.

`PlayerViewModel` observes the public `SharedVideoPlayerState` with `@observable`. It derives the status text, elapsed time and progress used by the view, handles playback commands, and stops playback and clears its content when suspended. Disposal also releases its observations. This keeps playback behavior testable without constructing the screen's control tree.

Keep both parameters when overriding `onObservableFieldUpdated(observableFieldName, field)`, even if the model only uses one. Roku requires the complete callback signature.

Keep new screen behavior in the model and presentation in the view and AppConfig. See the [observable view model guide](https://tantawowa.github.io/hosanna-ui/docs/ui-and-interaction-observableObjects#keep-screen-behaviour-in-a-view-model) for the framework's binding and lifecycle API.

## Replace the demo content

Start with these owners:

- `src/app/catalog.ts` contains the four demo entries, image and video URLs, playback titles and formats, and Home/Browse row definitions.
- `src/app/models/` owns screen state, derived values and commands. Change behavior here.
- `src/app/AppShell.ts`, `HomeScreen.ts`, `BrowseScreen.ts`, `DetailsScreen.ts` and `PlayerScreen.ts` compose controls and bind model fields.
- `src/app/StarterActionManager.ts` routes display and play actions through the navigation controller.
- `assets/meta/app.config.json` contains presentation, collection row and card styles.

Keep app code under `src/app/` and presentation in AppConfig. HST watches source and regenerates view factories. Generated files under `src-generated/` and SDK links are ignored and should not be edited.

The included files are `assets/images/starter/{aurora,forest,ocean,city,hero}.jpg` and `assets/videos/starter-preview.mp4`. Their runtime addresses begin with `pkg:/assets/`, for example `pkg:/assets/videos/starter-preview.mp4`. The existing browser and Roku builds package these files.

Replace the catalogue metadata and artwork with your own, then set each entry's `videoUrl`, `videoTitle` and `streamFormat` for your media. The starter accepts `mp4` and `hls` formats. Keep titles, descriptions and durations accurate, and update the demo note and displayed credits in the details and player presentation to match your media. Retain the notices for any demo assets you continue to distribute. A remote catalogue or media URL introduces its own network, access and format requirements; it is not needed by this starter.

## Validate changes

```sh
npm run lint
npm test
npm run build:browser
```

The unit tests cover catalogue and playback helpers. The optional browser journey is the same one supplied by the default app. It exercises model bindings through navigation, playback, repeated Replay, cleanup and focus restoration, using Chromium. Install it once, then run the test without starting `npm run dev` first:

```sh
npm exec -- playwright install chromium
npm run test:ui
```

On Linux, use `npm exec -- playwright install --with-deps chromium` if browser system libraries are missing. `HS_TEST_HEADED=1 npm run test:ui` shows the browser. The fixture owns its server and browser lifecycle and writes failure artifacts under `test-results/`.

## Roku device

`npm ci` installs the `@tantawowa/hsc` compiler and its platform binary from the versions in `package.json` and `package-lock.json`. No compiler license key is required. Run `npx hst doctor` to check the toolchain, or `npx hst doctor --fix` to repair the installed compiler to the project's declared and locked version.

Enable developer mode on the Roku and set its developer password as `ROKU_DEVPASSWORD`. Keep this password in your secret manager or ignored `.secrets` file. For shared lab or pool hardware, reserve the physical Roku in Device Deck before deploying and release it afterwards.

```sh
npx hsc --version
npx hst secrets:init
# Edit .secrets locally, then load it for commands:
npx hst secrets:exec -- npm run build:roku
npx hst target:list --platform roku
npx hst secrets:exec -- npm run run:roku -- --device "<Roku name or IP>"
```

Device selection and credentials are local developer settings. See the [Roku setup guide](https://tantawowa.github.io/hosanna-ui/docs/environment-setup-building-for-roku) for device discovery, reservations and troubleshooting.

## Dependency updates

Commit `package.json` and `package-lock.json`. Use npm to select SDK, tools and compiler versions, then run `npm run setup`. This app does not need `hosanna.json`; appearance and build settings stay in their existing app configuration files. Keep reusable framework behavior in the SDK.

## Licenses

TantaWowa's starter code uses the MIT License. Keep `LICENSE-HOSANNA-STARTER.txt` with copies or substantial portions of the starter. You can choose your own terms for your additions. The Roku build copies the starter notice and [asset credits](./THIRD_PARTY_NOTICES.md) to `assets/licenses/hosanna-starter/`. Keep the credits for any demo media you ship.

Hosanna UI and Hosanna Tools use Apache-2.0. Check the license bundled with the installed version of `@tantawowa/hsc` for the compiler terms.
