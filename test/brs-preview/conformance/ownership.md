# Who constructs and renders browser SceneGraph nodes?

Use this map when a Roku node works in one browser path but the other path
ignores a field, paints different pixels or never creates it. Start with the
[shared API](../../../docs/bridge/sg-nodes-and-api.md). All `web/` paths below
are relative to `src/hosanna-bridge-targets/`.

## Refresh the observations

From the repository root use the Node version in `.nvmrc`, Microsoft Edge
and a disposable checkout. Skip setup steps already completed for this build.

```sh
npm ci
npm run monorepo:bootstrap
npm run generate
npm --prefix rigs ci
node scripts/monorepo.mjs link-consumer "$PWD/rigs"
npm --prefix rigs run setup
npm --prefix rigs run assets:precompile
node test/brs-preview/conformance/ownership.mjs
```

The [paired check](ownership.mjs) runs the rig's real Vite import graph in
one isolated Edge context and a temporary HD BrightScript ZIP through the
built preview server in another. It centers a four-title LabelList using
`boundingRect()` in each language and checks Down, Down, OK, Up. It verifies focus fill, title ink,
the focused title, ordered field callbacks and equal decoded frames at five
checkpoints. BrightScript has an extra initial focus notification on showing
the screen, also seen on Roku. The JS check calls the node's input methods.
Only the ZIP enters through the Scene event dispatcher.

Read the printed constructor table separately. The 99 unique requests in
[the probe packages](constructors.mjs) are followed by the InfoLabel and
RenderableNode aliases, an anomalous JS registration and a missing-name
control. An entry reports `subtype()` after writing and reading `id`, a
rejection or a warning. Detached requests run last so they cannot affect the
focus exercise. No service calls or device access are needed. Keep the
constructor counts out of parity scores. To review changes, compare the
table with these declarations, account for spread tables and check for new
types outside the probe set.

```sh
git grep -nE 'SGFactoryFunctions|registerWebSgNodeFactory|[Ll]ibraryNodeFactory' -- src/hosanna-bridge-targets/web packages/tools/src/generation
git grep -nE 'const (types|motionTypes|targetTypes|panelTypes|parents|spellings) =|class .* extends|import .*css' -- src/hosanna-bridge-targets/web/preview
node --test test/brs-preview/conformance/constructors.node-test.mjs
node test/brs-preview/run.mjs
```

## Follow the request

- **JavaScript.** `web/sg/sg-global-functions-web.ts` installs `CreateObject`.
  The `roSGNode` arm lowercases its key and checks `SGFactoryFunctions` in
  `WebFactoryFunctions.ts`. Generated wrappers can replace entries via
  `registerWebSgNodeFactory` (see `node-library-generator.ts`). Next come
  scoped component-library exports in `WebComponentLibraryRegistry.ts` and
  archive tasks such as `library:ExtractAssets` in `ComponentLibraryArchive.ts`.
  The factory constructs without arguments, appends non-Scene nodes when a
  global scene exists and calls `render()`. Child creation can then reparent
  the node. Tests and hosts can replace `CreateObject`. Trace the live one.
- **BrightScript.** `packages/tools/src/preview` resolves scripts, XML,
  inline code and packaged libraries and emits JavaScript. `web/preview/start.js`
  and `platform.js` connect `roSGScreen` and `roSGNode` to `scene.js`. Its
  `node()` resolves a component before choosing a native owner.
  `scripts.js` builds a fresh script space, combining fields, children,
  methods and initializers from base to derived. `libraries.js` scopes
  compiled library exports to their load lifetime. A missing library export
  can return invalid. The native lookup spreads `targetTypes`, `panelTypes`
  and `motionTypes`, then checks `baseView` in `nodeTypes.js`. It passes the
  native base name to the constructor, mounts it and attaches it to the
  parent or stage. The script handle and its virtual view have separate jobs.
- **Type identity.** `nodeTypes.js` uses XML declarations, canonical spellings
  and the shared `VirtualNodeUtils.SGComponentHierarchy` with local parent
  overrides. For example, ZoomRowList reports ItemScrollerBase, Task reports
  TaskNode, Scene reports PaletteGroup and Panel reports MaskGroup. A
  renderer's JavaScript prototype cannot answer these questions alone.
  InfoPane reports InfoLabel. RenderableNode creates a Group with special
  alias rules. MonospaceLabel reports `MonoSpaceLabel` in JS and
  `MonospaceLabel` in BrightScript.

## Registration inventory at `dfba1b4`

The static JS table has 34 nonempty keys, including four integration
entries. BrightScript has 54 explicit entries including InfoLabel. They
share 17 keys, nine of which select the same class. In Edge the public
requests with a successful `id` round trip numbered 29 in JS and 68 in
BrightScript, including 13 BrightScript base warnings. A dash denotes a
rejected request in this run. **Base** denotes a warning and only a generic
`WebSGGroup`. **Node** denotes the quiet `WebSGNode` fallback. Class names
beginning with `WebSG` do not guarantee shared ownership.

| Request | JS owner | BrightScript owner | Where to look |
| --- | --- | --- | --- |
| ContentNode, Group, LayoutGroup, MaskGroup, Poster, Rectangle | `WebSG` + request | Same | Shared node, separate field, measurement and asset adapters |
| LabelList, ZoomRowList | `WebSG` + request | Same | Shared lists and motion, including LabelList bounds. Content binding still differs. |
| Task | WebSGTask | Same | Execution, copying and resumption still differ |
| Node | WebSGNode | Node | Shared base, different property access |
| ComponentLibrary | WebSGComponentLibrary | Node | Host exports versus compiled package loader |
| Scene | WebSGScene | WebSGGroup | Stage, input, background and modal handling |
| Font | WebSGFont | WebSGPackageFont | Package URI lookup, HD and FHD metrics |
| Label | WebSGLabel | WebSGMeasuredLabel | Both in `sg/`, different text layout and measurement |
| MonospaceLabel | WebSGMonoSpaceLabel | WebSGMeasuredMonoLabel | Same split for fixed pitch |
| MultiStyleLabel | WebSGMultiStyleLabel | PreviewMultiStyleLabel | Styled runs and wrapping |
| SimpleLabel | WebSGSimpleLabel | PreviewSimpleLabel | Font lookup and paint |
| ScrollingLabel, ScrollableText, InfoPane | — | PreviewScrollingLabel, WebSGScrollableText, PreviewInfoPane respectively | Scrolling, text bounds and indicator |
| BusySpinner | — | WebSGBusySpinner | Animation lifetime |
| MarkupGrid, MarkupList, PosterGrid, RowList | — | WebSGCollection | Shared virtual layout engine, preview cell binding |
| TimeGrid | — | WebSGTimeGrid | Guide layout and clock |
| TargetSet, TargetGroup, TargetList | — | `WebSG` + request | Target fields, item construction and focus |
| Panel, ListPanel, GridPanel | — | WebSGPanel | Panel geometry and list focus |
| PanelSet, Overhang | — | `WebSG` + request | Navigation and artwork |
| OverhangPanelSetScene | — | WebSGGroup | Stage container with panel handling |
| CheckList, RadioButtonList | — | WebSGChoiceList | Check state and focus |
| Button, ButtonGroup | — | `WebSG` + request in `preview/choices.ts` | Button layout and activation |
| Dialog, KeyboardDialog, PinDialog, ProgressDialog | — | WebPreviewDialog | Modal content and routing |
| StandardMessageDialog | WebSGStandardMessageDialog | WebPreviewDialog | Different modal owners |
| StandardKeyboardDialog | WebSGStandardKeyboardDialog | Base | JS keyboard and capture listeners |
| TextEditBox | WebSGTextEditBox | WebPreviewTextEditBox | Editing and cursor |
| Keyboard, MiniKeyboard, PinPad | — | WebSGEntry | Key layout and dispatch |
| DynamicKeyboard, DynamicMiniKeyboard, VoiceTextEditBox | `WebSG` + request | Base | No specialized BrightScript owner |
| DynamicCustomKeyboard, DynamicKeyboardBase, DynamicPinPad, ParentalControlPinPad, StandardDialog, StandardPinPadDialog, StandardProgressDialog, StdDlgButton, StdDlgButtonArea | — | Base | Check actual Roku construction and controls before adding a view |
| Animation, ParallelAnimation, SequentialAnimation, Timer, ColorFieldInterpolator, FloatFieldInterpolator, Vector2DFieldInterpolator | — | WebSGNode + `motion.js` | Explicit nonvisual owners with clock and field bindings |
| AnimatedImage, Audio, ChannelStore, Effect, SoundEffect | `WebSG` + request | — | JS implementations require separate offline and effect checks |
| Video | PlatformSGVideo | — | Playback and overlays require dedicated evidence |
| ArrayGrid | — | invalid | Abstract base |

Both paths rejected these remaining requests. Distinguish an abstract or
unavailable type on a particular Roku OS from missing browser behavior
using the [device observations](constructors.mjs).

- AnimationBase, BifDisplay, DialogBase, DynamicKeyGrid, FloatArrayFieldInterpolator,
  LabelBase, ProgressBar, RSGPalette, TrickPlayBar
- StdDlgActionCardItem, StdDlgAreaBase, StdDlgBulletTextItem, StdDlgContentArea,
  StdDlgCustomItem, StdDlgDeterminateProgressItem, StdDlgGraphicItem,
  StdDlgItemBase, StdDlgItemGroup, StdDlgKeyboardItem, StdDlgMultiStyleTextItem,
  StdDlgProgressItem, StdDlgSideCardArea, StdDlgTextItem, StdDlgTitleArea

Outside those 99 requests, JS maps the empty key to WebSGNode. Its
`dynamicminipinpad` entry selects WebSGDynamicPinPad but construction throws
on a width assignment. The `hs_shape`, `asyncmanagertask`, `websocketclient`
and `ybpluginrokuvideo` registrations belong to JS integrations. Keep these
dependencies out of a native channel's import graph.

## Ownership by behavior

These are the points to split when fixing a node. Preserve the two host
entry points and the fast JS graph. Keep the shared browser implementation
in `web/sg` or its browser helpers.

| Behavior | Shared destination | Work still in `web/preview` |
| --- | --- | --- |
| Construction | One native lookup with common names, type parents and explicit fallback policy | Eliminate the parallel native table in `scene.js`. Leave XML inheritance, script names, scoped overrides and library resolution at the caller. |
| Typography | `fontMetrics.ts`, `textLayout.ts`, `WebSGMeasuredLabel.ts` and the virtual label classes | `PreviewLabel` and `PreviewMonoLabel` have moved out. `labels.ts` still repaints `PreviewScrollingLabel` over WebSGScrollingLabel and builds `PreviewSimpleLabel` and `PreviewInfoPane` over WebSGGroup. `styledLabels.ts` wraps WebSGMultiStyleLabel as `PreviewMultiStyleLabel`. Move these paints, line breaks and `scene.js` defaults together. Supply package fonts through a resolver. |
| Collections and guides | `WebSGCollection`, `WebSGGridLayout`, `WebSGGridMotion`, `WebSGZoomRowList`, `WebSGZoomRow`, `WebSGTargetGroup` and `WebSGPanel` | `collection.js`, `zoomRows.js`, `targets.js` and `panels.js` mix content, layout and focus with component creation. Move native row/cell behavior, including `timeGrid.ts`'s `WebSGTimeGrid` over WebSGGroup. Inject item creation and bind XML fields at the boundary. |
| Choices, dialogs and input | Native virtual buttons, lists, dialogs and keyboards with scene-owned input lifetime | `choices.ts` adds `WebSGButton` and `WebSGButtonGroup` over WebSGGroup and `WebSGChoiceList` over WebSGLabelList. `dialog.ts` builds `WebPreviewDialog` over WebSGStandardDialog. `entry.ts` builds `WebPreviewTextEditBox` and `WebSGEntry` over WebSGGroup. Move `entryLayout.ts` key maps and selection, cursor and modal logic with the nodes. |
| CSS | Import styles from their owning node as in `WebSGLabelList.css` | `entry.ts` loads `entry.css` for keyboards and edits plus `controls.css` for dialogs, progress animation, arrows, info panes, guides and choices. Loading a guide should never require an entry component. |
| Bounds and images | `WebSGBounds`, `WebSGCollection`, `WebSGLayoutGroup`, `WebSGPoster` and `WebSGMaskGroup` | `WebSGBounds` projects virtual rectangles. Collections use their own measured outsets in both paths. `geometry.js` still checks detached labels, unions group children and arranges layouts. `poster.js` supplies load state and object URL cleanup. Share measurement, fit, failure and cancellation. Pass package bytes and logical URIs from `packageAssets.js` and `platform.js`. |
| Native fields, children, focus and events | `VirtualSGNode`, `WebSGNode`, `@sgField` and `WebNodeFieldObserverManager` | `nodeFields.js`, `nodeValues.js`, `nodeChildren.js`, `focus.js`, `nodeObservers.js` and `scene.js` repeat defaults, equality, parenting, focus chains and notifications. Share their ordering and lifetime. Keep BRS boxing, case lookup, callback owners and message-port conversion in bindings. |
| Time and teardown | `sceneGraphMotion.ts`, virtual motion, scene and node lifecycle | `motion.js` owns the clock, interpolation and timelines. `scene.js` owns disposal and modal routing. Share animation state, frame progression and cancellation. Keep generator resumption at the script boundary. |

That accounts for 11 SceneGraph subclasses. Two more subclasses in the
preview tree serve separate interfaces. `draw.js` extends BridgeMessagePort
with `WebRoMessagePort` for wait and poll scheduling. `start.js` extends
BaseSceneLayer with `ScriptLayer` for screen drawing. `sprites.js` handles
sprites. Leave those adapters, `scripts.js` receivers, Task scope and
resumption, `values.js`, `valueTypes.js`, `operators.js` and `diagnostics.js`
independent of the native node registry.

## Measured baseline

Edge 159.0.4402.72 on `dfba1b4`. The physical references were existing
Device Deck captures from an Ultra 4850X running Roku OS 16.0.4, 1920×1080
UI and 1280×720 HD scene. Check package hashes before reusing any capture.
Follow [the gallery procedure](gallery.md) for a new leased run.

- **Original sample.** `LabelListExample` at Roku samples `35f8dcb7`, ZIP
  SHA-256 `981b7e628c4c10af97dc392af339a5cc7ed9685c2ef8963dabd54c67ab8a86b6`.
  Run the ZIP unchanged and recreate its XML titles, colors, list and
  `boundingRect()` centering in JS. Focus followed 0, 1, 2, 2, 1 through
  Down, Down, OK, Up. The sample does not log selection. The first highlight
  began at (426, 244) on Roku and in BrightScript and (450, 262) in JS.
  At (420, 198) in a 440×288 crop, pixels differing by more than 24 on
  any RGB channel ranged from 7.34–8.36% for BrightScript and 22.68–23.89%
  for JS across the five stills. Both exceeded the gallery's strict 2% limit.
  JS reported 340×192. A separate JS control centering on the 388×228
  local bounds matched all five BrightScript RGB frames exactly. This
  isolated a bounds discrepancy. See the [centering rerun](#labellist-centering-rerun).
- **Callbacks.** A separate HD typography probe (SHA-256
  `754695adfa33a6398fe7f66e40126691623fc9d7455dd7e287c660f865fc5c0a`)
  exercised plain, floating and custom-font lists. Repeat the same four
  keys on each list with Right between them. BrightScript reproduced all
  25 Roku field callbacks. JS reproduced 24, omitting the duplicate initial
  focus on screen show. The top 350 rows of all 15 list frames matched
  between browsers. The BrightScript font ruler was one pixel wider than
  Roku at sizes 25 and 27 and one pixel taller at 25.
- **Input isolation.** In a fresh JS page, focus a two-item LabelList.
  Create either StandardMessageDialog or StandardKeyboardDialog without
  attaching or showing it, then press Down. Each separately intercepted
  the key in this build. Without a dialog the list moved to item 1.
  Recheck on hardware before choosing the native input rule.

### Startup and dependencies

These observations describe one local development run. Collect new numbers
on the same machine and build when changing imports.

| Entry | How to repeat | Observed |
| --- | --- | --- |
| Hosanna JS app | Serve the rig's normal Vite entry on loopback at 1920×1080. Open five fresh Edge contexts against one server with the optional debugger disconnected. Time navigation to `hosanna:app-ready`. After settling, collect 150 `requestAnimationFrame` timestamps during Down, Down, Up, Up, pressing for 60 ms with 450 ms gaps. Toggle Auto Open Last Screen twice. | Ready in 2055–3125 ms, median 2322 ms. Each run had 149 intervals with median 16.7 ms and p95 16.7–16.8 ms. Input latency requires a separate measurement. 1,261 distinct Vite script paths including 60 under `web/sg`. No `web/preview` or BrightScript compiler browser requests. |
| Paired check | Run `ownership.mjs`. Count distinct JS script paths and inspect `previewFiles().inputs` for the generated ZIP. | JS requested 509 script paths. The BrightScript bundle had 156 esbuild inputs, including shared helpers and no Hosanna views or CollectionView. Replaying after the language changes at `2e7aced` added one input, `operators.js`. Vite requests and esbuild inputs use different units. |
| Plain `.js` | Trace `previewFiles` with `NODE_V8_COVERAGE` set to a temporary directory. Serve a script exporting `main(args, canvas)` that paints a rectangle and displays `args.id`. Inspect the server's compiler function counts and the browser network log. | Browser loaded only `/app.js` and painted the expected RGBA (35, 91, 209, 255). Bundle inputs were the script and the generated entry. Server loaded BrighterScript, constructed PreviewCompiler and called `bind([])` once. `compileFile` ran zero times. |

## LabelList centering rerun

On 2 January 2027, Edge 159.0.4402.72 at `f8153b117a` replayed the
[original sample](#measured-baseline) and its equivalent JS construction.
The reference was an Ultra 4850X with Roku OS 16.0.4 and a 1920×1080 UI.
The 1280×720 scene used the example's original centering calculation.
The JS result at `2e7aced` reproduced the baseline shift.

The four rows occupy 340×192. The list extends 24 px on each side and 6 px
above and below. Fixed wrap adds a 24 px divider. Both paths now return
`[-24, -6, 388, 228]` before translation. Centering by width and height
places the list at (446, 246). The painted 380×52 highlight starts at
(426, 244), matching the Ultra through all five checkpoints. The JS and
BrightScript frames were identical. Both still differed from Roku on
7.34–8.36% of the foreground. brs-engine 2.7.4 with brs-scenegraph 0.7.4
drew 376×44 at (428, 250) and differed on 12.14–13.05%.

### Recheck all three coordinate spaces

Use an offline Scene containing a Group and a LabelList. At each step
compare `localBoundingRect()`, `boundingRect()` and `sceneBoundingRect()`
as (x, y, width, height). Repeat at HD and FHD. Use the same numeric
translations for each scene. Keep the archives and logs outside Git.

1. Record the empty list. Set four ContentNode children and measure again.
2. Set list translation to [37, 57], then parent translation to [363, 75].
   Measure after each change.
3. Scale the list by [1.25, 0.75], then the parent by [1.5, 1.5].
   Measure each step, then replace the content with two and eleven rows.
4. Reset both transforms. Use four rows and floating focus. Restore
   fixed wrap and center using the returned width and height.

Each match requires all four numbers to agree with the leased Ultra.

| Implementation | Populated HD | Empty HD | Populated FHD | Empty FHD |
| --- | ---: | ---: | ---: | ---: |
| JS at `dfba1b4` | 9/27 | 0/3 | 9/27 | 0/3 |
| BrightScript at `dfba1b4` | 27/27 | 0/3 | 27/27 | 0/3 |
| JS and BrightScript at `f8153b117a`, each | 27/27 | 3/3 | 27/27 | 3/3 |
| brs-engine 2.7.4 | 0/27 | 0/3 | 0/27 | 0/3 |

The HD and FHD input SHA-256 prefixes were `afc7cb8febf3` and
`e134949d4304`. Separate controls (`c36bc075b90c`, `9ba1a1f3d95c`)
added five steps under each resolution. Clear the eleven-row list with
empty content, then invalid. Restore one row, clear again, reset both
transforms and finally put four rows at [24, 6]. Both paths matched all
45 rectangles per control, including the original 30. A populated HD
list at [24, 6] has a real zero parent origin.

A fresh empty list returns zero size in every space, even under scale.
Roku prints the origin as `2.14748e+09`. Both coordinates are Float and
subtracting `2147483648.0#` gave zero on device. Clearing a populated list
instead preserves the last local rectangle, including after a 500 ms wait
on the HD device. Changing parent transforms still moves that rectangle.
The JS regression also checks that the old cells leave the list and
pressing OK cannot select them.
