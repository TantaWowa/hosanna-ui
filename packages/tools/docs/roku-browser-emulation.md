# Roku and browser emulation

Hosanna Tools launches native Roku or Roku emulated in a browser. `browser` is
the canonical browser platform name; `web` remains an alias. Browser launches
use the `rokufhd` or `rokuhd` device preset, with `rokufhd` as the default.
Other platform names and device presets are rejected before launch.

## Commands

```bash
npx hst run browser dev emulator
npx hst run roku dev emulator --device rokuhd
npx hst build browser prod emulator
npx hst build roku dev device --hsc-project platforms/hsconfig-roku.dev.json
npx hst target:list --platform roku --target device --json
npx hst run roku dev device --device living-room
```

Reserve a physical Roku through Device Deck before launching on it.
`hst build` prepares output without installing or launching the app.
`hst run roku ... device` builds and deploys to the selected Roku.
`emulator` is the public browser target; the internal target value is `web`.
Legacy `sim` and `simulator` target aliases also mean Roku browser emulation.

## Run configuration

Project defaults live in `.hosanna-tools/run.json`:

```json
{
  "schemaVersion": 1,
  "defaults": {
    "platforms": {
      "browser": {
        "target": "web",
        "device": "rokufhd"
      },
      "roku": {
        "target": "device",
        "device": "living-room",
        "hsconfig": "platforms/hsconfig-roku.dev.json"
      }
    }
  }
}
```

Browser emulation selects the `web` build-config overlay. A physical Roku
selects the `roku` overlay. The physical device name is ignored when switching
to browser emulation; use `--device rokuhd` to select the smaller Roku preset.

Physical device recording uses the assigned capture card. Browser tests can
record through Playwright. See [Video capture](video-capture.md).

## Preview a trusted local Roku package

After `npm ci` and `npm run monorepo:bootstrap` in a `brs-support`
checkout, use that copy of HST to run a channel from any directory.
The native channel needs no Hosanna dependencies.

```sh
HST="$PWD/node_modules/.bin/hst"
"$HST" preview "/path/to/My Channel"
"$HST" preview ./channel.zip
"$HST" preview ./main.brs
"$HST" preview ./main.js
```

To use the current directory, run `"$HST" preview` inside the channel.
The CLI prints the selected input type, path and URL. A staged channel
contains `manifest`, `source/`, optional `components/` and the assets at
their final package paths. Nested paths like `pkg:/images/brand/logo.png`
resolve from that root. Only point preview at a trusted channel directory
whose contents can be served locally. It skips dotfiles, `node_modules`,
build metadata and scripts, and rejects symbolic links in the staged files.

If a folder contains several channels, select one by path. HST detects
a single project in the current folder. For multiple candidates, select
a configuration or the staged manifest explicitly.

```sh
"$HST" preview ./rokudeploy.json
"$HST" preview ./bsconfig.json --debug
"$HST" preview ./manifest
```

Use `rokudeploy.json` for native packages and `bsconfig.json` to compile
BrighterScript projects. HST reads JSON with comments, local `extends`,
`rootDir`, relative `files` patterns, exclusions and `src`/`dest` mappings.
Include `manifest` and map the entry point under `source/`. For example,
`{"src":"artwork/mark.png","dest":"images/brand/mark.png"}` lets a
Poster load `pkg:/images/brand/mark.png`. The BrighterScript build
uses the Tools compiler, including manifest `bs_const` overrides, script
imports and namespaces. It generates local maps for the original sources
even with `sourceMap` disabled in the normal build.

Keep all inputs inside the selected project. Preview builds a local
snapshot without deploying, invoking package scripts or writing to the
configured staging directory or ZIP. It rejects symbolic links and
project hooks such as `plugins` and `require` before compiling. For
projects requiring these hooks, Hosanna or Roku Solid builds, use the
usual build and pass the resulting staged manifest or ZIP. For fast
Hosanna development keep using `hst run browser dev emulator`.

For channel inputs the CLI prints the SHA-256 of the complete ZIP. The
loopback responses identify it with `X-HST-Channel-SHA256`. The browser's
`/assets.zip` contains runtime resources only. HST never serves the full
channel archive. To check a supplied ZIP, use `shasum -a 256 ./channel.zip`.

The default `--timing fast` starts the script as soon as its assets are
ready. To compare a packaged channel with a device, run
`"$HST" preview ./channel.zip --timing native`. The CLI prints the active
timing mode. Native timing counts page load and asset decoding toward the
manifest's `splash_min_time` in milliseconds. Missing and zero values add
no wait. Standalone BRS and JavaScript files always use fast timing.
You can still add `--debug` or pass launch arguments in the URL.

Inside Tools, `previewFiles(input, resources, debug, launch, timing)` returns the
server routes, an encoded `search` string and a channel snapshot for project,
staged and ZIP inputs. The snapshot retains the manifest, package and asset
paths, source URLs, local maps and build diagnostics. The Roku launcher in
`src/preview/roku-channel.ts` takes the snapshot and a caller-owned lease.
It verifies a private copy of the ZIP before upload and launches the dev
channel explicitly with the captured query. Release the lease in the
caller's cleanup on every exit.

Locally built ZIPs exclude source maps, BrighterScript and TSX sources,
mapped TypeScript and offline response overrides. If a supplied ZIP includes
debug files, the device launcher asks for a clean ZIP or staging directory.
The local browser can still inspect the original archive.

Add `--debug` to inspect local BrightScript and inline XML at their original
`file:` URLs in Edge. Packaged sources in a ZIP and embedded sources that
have no matching file stay under `pkg:/`.

Open the printed loopback URL in Edge. Add query parameters such as
`?id=42` to pass strings to the entry point. Enter sends OK, Escape sends Back and the
arrow keys send directions. Space sends Play. Page Up and Page Down send
Rewind and Fast Forward. Use Ctrl+C to stop. Restart after editing.
The default port is ephemeral. Use `--port` to keep the same local storage
origin between runs. Only open trusted code. This development server executes
JavaScript and serves the compiled program and package assets locally.

Put BrightScript entry points under `source/` at the channel or ZIP root.
The preview follows [Roku's launch order](https://developer.roku.com/dev/docs/dev-environment#entry-points).
It calls `RunUserInterface` when present and falls back to `Main`.
The CLI parses BrightScript and component XML in Node. It resolves
manifest flags such as `bs_const=debug=true;trace=false` in source files,
imported component scripts and inline CDATA before bundling JavaScript.
The browser executes those functions directly. Screen swaps and message
waits yield to the browser. A busy loop without a yield can stall the page.
For JavaScript, use a module with top-level code or export a named or default
main function that accepts a launch object and a canvas.

The preview supports roScreen drawing and input, SceneGraph content,
controls and animation. XML components can include inline CDATA and package or
relative script paths. An exact match takes precedence over a unique
case-insensitive match. Ambiguous references fail with the component path.
XML attributes decode escaped text and numeric character references once.
Each component instance has its own function bindings,
m and GetGlobalAA(). The global node is shared across the screen. The same
function name can appear in separate components. Duplicate names inside one
space fail compilation. This follows [Roku's script scope rules](https://developer.roku.com/dev/docs/runtime-functions).
A custom XML component can extend another component. Base initializers run
first and use the derived overrides. Tasks run cooperatively, yielding at
sleep or wait. Blocking render callbacks, live network services, streaming
audio and raw namespace syntax in standalone `.brs` files are outside this subset. Numeric
conversions and device APIs are approximate.

The simulated Ultra has a Full HD display. Use `scene.currentDesignResolution`
for layout. The SceneGraph stage uses 1920 × 1080 for `ui_resolutions=fhd`
or `ui_resolutions=hd, fhd` and defaults to 1280 × 720. A space before
`=` changes the key on the tested Ultra. The browser scales the stage to
the viewport. Explicit `roScreen` sizes remain independent.

Use `npx hst preview channel.zip --resources responses.zip` for historical
URLs. Store the bytes for `https://example.org/data.xml` at
`https/example.org/data.xml` in the second archive. Original source stays
in the app ZIP. A missing offline GetToString returns an empty string with
status 404. Missing posters report failed.

To check two component instances, private fields, shared scripts, reload,
plain JavaScript and screen drawing, run `node test/brs-preview/run.mjs`
from the repository root after bootstrap. For stock packages, zip the contents
of Roku's [KeyEventsExample](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/events%20and%20observers/KeyEventsExample)
or the [LabelExample and RectangleExample](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/screen%20elements/renderable%20nodes)
directories individually. Expect OK to toggle the label in the first sample
and centered content in the others.

### Inspect BrightScript source in Edge

Open the preview URL and use **Sources** in Edge DevTools. Search for the
original filename with **Open file**. For a ZIP, check the full path, such
as `pkg:/components/Card.xml`. Inline BrightScript maps to the CDATA in that
XML file. A standalone script uses its absolute `file:` URL. Set a breakpoint
on an executable line and reload to catch startup code.

For BrightScript inputs, the preview serves a version 3 source map at
`/app.js.map` on the same loopback origin. It includes the original text and
can contain private code and local paths. The preview keeps this map in
memory and excludes it from `/assets.zip`. Stop the server when done.
JavaScript input follows its existing module path.

To check the mapping after changing the compiler, run
`npm --prefix packages/tools test -- src/preview` and rebuild Tools. From
the repository root run `node test/brs-preview/run.mjs` to verify actual
Edge pauses and resumed output. Source-map lookups use one-based lines and
zero-based columns. Reverse the lookup and check the original source and
line before binding a breakpoint. Readers can otherwise select a nearby
statement for a skipped conditional branch.

### Check an upstream source map

Use a private preview ZIP. Keep `source/Main.brs.map` next to the compiled
`source/Main.brs`. A trailing `'//# sourceMappingURL=./Main.brs.map`
also identifies the map. The version 3 map’s optional `file` must resolve
to the generated file. Use relative paths or `pkg:/` identities and provide
the original text in `sourcesContent` or at the corresponding package path.
The selected standalone `.brs` file can use an adjacent `.brs.map` with
embedded source. ZIPs never resolve map paths on the host.

For a staged HSC build, a source root of `../..` can refer to the project
above the channel. Preview uses the embedded project path, for example
`pkg:/src/logic/SceneLogic.ts`. To follow generated TypeScript back to a
Solid component, include a matching `src/logic/SceneLogic.ts.map` that
names the actual TSX source. A file list alone supplies no positions.
The current standalone Solid catalog emits generated TypeScript with no
TSX map and excludes HSC maps from its release ZIP.

Run `npx hst preview ./channel.zip --debug` and set a breakpoint on a mapped
statement in Edge. Reload, inspect a local, then resume. Repeat without
the last map. A missing, inconsistent or malformed link should leave the
last verified location in the call stack. Generate maps alongside their
outputs because positions alone cannot detect all stale builds.

### SceneGraph sample checks

The following checks passed in Edge with unedited packages from
[Roku UX samples at 35f8dcb7](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components).
To repeat a check, open the sample directory containing `manifest` and run
`zip -r /tmp/channel.zip .` with a fresh output path. From the project root,
run `npx hst preview /tmp/channel.zip`. Use a separate archive per example.

| Example directory | Observed behavior |
| --- | --- |
| ContentNodeExample | OK advances through 12 titles and returns to the first. |
| RectangleRotatedExample | A 288 × 512 rectangle sits at screen center. |
| ZORectanglesExample, PCRectanglesInheritExample | Blue overlaps green above red. Nested offsets and opacity accumulate. |
| LayoutGroupColorsExample | Seven rows line up with 20 pixels between adjacent swatches. |
| ButtonExample, ButtonGroupExample | Focus starts on the first button. Down moves from OK to Cancel in the group. |
| LabelListExample, CheckListExample, RadioButtonListExample | Up and Down stop at each end. OK toggles a check or moves the single radio selection. |
| TimerExample, EventObserverExample | Text alternates every two or five seconds respectively. The moving label reverses direction. |
| AnimationColorExample, AnimationV2DExample | Color and position each change and return over five seconds. |
| AnimationParallelExample, AnimationSequentialExample | Rectangles move together or take turns before the cycle repeats. |
| KeyboardExample, MiniKeyboardExample | Use the arrows and Enter to type. Press `*` to change case. |
| PinPadExample | Enter six digits. The pad masks them and ignores a seventh. |
| TextEditBoxExample | The focused field shows its hint. |
| DialogExample | Press Enter, then `*` to dismiss. Enter opens the dialog again. |
| KeyboardDialogExample, PinDialogExample | Enter opens the dialog. Arrows move focus, Enter selects and Escape returns to the scene. |
| ProgressDialogExample | Enter shows the spinner. The sample timer closes it after three seconds. |
| ExtendingCustomComponents | The base initializer calls the derived color override. The 200 × 200 red square appears at (860, 440) because the HD scene uses the Full HD display size to position it. |
| SimpleTask, TaskExample | A counter advances every two seconds. OK moves between titles in the XML feed. |
| PosterExample, PosterGridExample | A centered poster loads. Arrow keys move the grid outline between captions. |
| RowListExample, SimpleRowList | Focus moves between custom items. Floating focus keeps the column on Down. |
| MarkupGridExample, MarkupListExample, SimpleMarkupList | The focused item changes its mask or cursor. Right transfers focus to the adjacent grid. |
| SimpleBusySpinner, BusySpinnerExample | The packaged poster rotates after loading. |
| PosterAnimation, AnimationFloatExample | The poster fades out and back over a cycle. |
| ScrollingLabelExample, ScrollableTextExample | Long text moves under a clip. Use Up, Down and page keys to scroll the text pane. |
| MultiStyleLabelExample | Packaged fonts, colors, sizes and a TV glyph appear. OK prints both ellipsis flags. |
| OverhangExample, GridPanelExample | Check the header and clock, then navigate the grid inside its panel. |
| AdvancedRowList | Enter each panel with Right. Check the title, counter, mixed row geometry and custom item overlay. |
| TwoRowFixedFocus | Right and Left move items across a fixed slot. Up and Down switch layouts. |
| MaskGroupExample | The mask repeatedly fades a translated poster. |
| SimpleAnimatedSprite | Four sprite regions cycle on roScreen. Right speeds up playback and Left slows it. |

The checks used local replacement images for external URLs and a local
sample XML feed for TaskExample, MarkupGridExample, PosterGridExample and
GridPanelExample. RowList creates items as they enter the visible window
and retains visited items. Row counters follow the focused row. Floating
focus preserves the visible column between rows with separate scroll offsets.
Per-item widths, cell recycling and native scroll timing remain open.

The preview implements the file-backed subset of `dfNewBitmapSet` and the
remote codes used by `bslUniversalControlEventCodes`. Repeated empty
`GetMessage()` calls in the main loop yield to the browser between swaps.
Other busy loops can still block the page.

The preview uses the emulator's Roku keyboard layout for both keyboard sizes.
It masks PINs immediately. Dialog support covers these remote input and dismissal
paths. Custom dialog buttons, voice input and device keyboard preferences are
outside this subset.

The controls approximate system styling and fit short vertical lists. LayoutGroup
places its children at construction. Animation supports linear float, color and 2D
vector tracks with start, stop and top-level repeat. Named field callbacks run
in the observing component. Screen close cancels pending updates. These checks
cover local HD packages and do not establish device timing or pixel parity.
