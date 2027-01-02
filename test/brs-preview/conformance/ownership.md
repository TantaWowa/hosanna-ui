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
node test/brs-preview/conformance/visual-fields.mjs
node test/brs-preview/conformance/video-transport.mjs
node test/brs-preview/conformance/timers.mjs
node test/brs-preview/conformance/vertical-layout.mjs
node test/brs-preview/conformance/dialogs.mjs
node test/brs-preview/conformance/standard-dialogs.mjs
node test/brs-preview/conformance/dynamic-entry.mjs
node test/brs-preview/conformance/scene-background.mjs
node test/brs-preview/conformance/opacity.mjs
node test/brs-preview/conformance/color-interpolation.mjs
node test/brs-preview/conformance/rectangle-edges.mjs
node test/brs-preview/conformance/positions.mjs
node test/brs-preview/conformance/font-activation.mjs
node test/brs-preview/conformance/poster-pivots.mjs
node test/brs-preview/conformance/row-posters.mjs
```

The [paired check](ownership.mjs) runs the rig's real Vite import graph in
one isolated Edge context and a temporary HD BrightScript ZIP through the
built preview server in another. It centers a four-title LabelList using
`boundingRect()` in each language and checks Down, Down, OK, Up. It verifies focus fill, title ink,
the focused title, ordered field callbacks and equal decoded frames at five
checkpoints. BrightScript has an extra initial focus notification on showing
the screen, also seen on Roku. The JS check calls the node's input methods.
Only the ZIP enters through the Scene event dispatcher.

The [vertical stack check](vertical-layout.mjs) measures painted pixels,
node boxes and complete frames in both paths. An Ultra 4850X running
16.0.4 at FHD placed 100 and 80 pixel rectangles at y=540 and 640 with
top alignment, 450 and 550 with center, and 360 and 460 with bottom.
Adding a 20 pixel gap to the centered pair moved the tops to 440 and
560. `WebSGLayoutGroup` arranges the visible children in design units.
`WebSGNodeBounds` measures nested groups, grids and detached labels.
Horizontal origins, live resizing and transformed layouts need separate
probes.

The [Timer check](timers.mjs) creates a JavaScript Timer through the
rig bridge and an XML Timer in an offline channel. Under the same paused
Edge clock, check every command and the visible label after two starts,
a restart from `fire`, a repeat and close. Both factories select
`sg/WebSGTimer.ts`. The node owns deadlines, cancellation, normalizing
control values and notifying observers. The BrightScript adapter in
`preview/scene.js` exposes typed fields and forwards the node's events.
The host closes only its own timers, including detached ones. JS scene
unmount and BrightScript screen close both call `WebSGTimer.close`.

Use the [original timer replay](README.md#replay-in-microsoft-edge) to
exercise a running clock. A zero-duration restart inside `fire` can share
the expired deadline's millisecond. The preview uses that comparison to
model the two [observed outcomes](../../../website/docs/platforms/scenegraph-coverage.md#timer-control-and-callbacks).
The exact device scheduling rule remains unknown.

The [font check](font-activation.mjs) blocks a JavaScript font response
until the first measurement, then compares the settled FHD image with an
equivalent channel that changes a missing font URI to the same packaged
face. The shared `sg/textLayout.ts` and `sg/labelPaint.ts` own fitting
and painting. `WebFontService` coalesces JS requests by family and
notifies the labels still waiting for that face. The channel loader
registers its package fonts before executing BrightScript. Use
`replaceLabelText` to preserve child nodes during a row repaint.
The ordinary single-line JS path still writes text directly.

The [position check](positions.mjs) moves a Group and its Label together
in both hosts. It checks logical fields, layout, retained text, style
mutations and painted pixels before and after the return. A 488 ms Down
hold starts a second LabelList step. Up interrupts that step and the
wrapped first row must land at y = 414.

Keep translation in `WebSGGroup.setPosition()`. Edge can report an inline
value of `168px` for `167.99998px` while the box remains at 167.984375.
The CSS setter compares the underlying values without a layout read.
Comparing serialized strings can skip the last frame. Rounding every
step would also discard valid fractional positions.

To check the [unchanged gallery sample](gallery.md), replay
`CheckListExample` with Down, OK, Down, OK, Up. Use a fresh output directory
for each of six runs. Compare the last frame and the four row positions
across runs, then compare the focus, check marks and text against the
leased Ultra and brs-engine. The sample logs no field callbacks. Use a
separate four-item CheckList with `checkedState` set to
`[true, false, true, false]` and observe `itemFocused`, `itemUnfocused`,
`itemSelected`, `checkedState` and `scrollingStatus` before setting focus.

The [Poster check](poster-pivots.mjs) builds eight Full HD tiles in both
hosts. JavaScript updates scale on animation frames. The channel uses
`Animation` and `Vector2DFieldInterpolator`. Compare the painted parent
and child edges separately from the three reported rectangles. Follow
[Check Poster pivots](../../../website/docs/platforms/contribute-scenegraph.md#check-poster-pivots)
to refresh the reference or replay the grid and list controls.

Leave translation to `WebSGGroup`. Ordinary Posters use its transform
origin directly. For a nine-patch, `WebSGPoster` sizes the box to preserve
the caps, applies the pivot offset once before rotation and scales children
from the local origin. Measure the unscaled box in local coordinates.
Project it into the parent before applying any ancestor transforms.
The BrightScript adapter passes the original image name alongside the
package URL so the shared node can recognize a nine-patch even for a blob.

The [opacity check](opacity.mjs) builds the same eight trees from JavaScript
fields and generated XML. Each runs through its usual renderer. It compares
three 32 × 32 interior patches per tile with a 4850X on Roku OS 16.0.4.
For each mean RGB channel it allows three levels against the Ultra and no
difference between the two Hosanna paths. The [rectangle replay](gallery.md)
adds five 16 × 16 patches in each unchanged original at 0 and 2,200 ms.
Keep those checks separate from the gallery’s full masks.

The [HD edge check](rectangle-edges.mjs) compares the same two hosts
with 25 red-channel readings from a 4850X on OS 16.0.4, HD on a 1080p
display. It allows six levels per reading and checks two additional
trailing edges at negative origins. Right moves the board by one unit on
each axis, Up hides it, Down restores it and Left returns it. Keep exact
logical bounds while hidden and compare the returned frames byte for byte.
The JavaScript side also checks viewport size and switching an Effect
between parent and child while changing their colors.

The same board includes 16 paired fills. Compare the mean red difference
between two 92-pixel strips, one at the last row or column before the
join and one six pixels inside. On a 4850X with OS 16.0.4 the visible
gap moves from the fourth to the second pair in each row after Right.
Keep each signed reading within ten levels. The earlier 50-level
classification missed faint lines. See [the original and blind inputs](../../../website/docs/platforms/roku-rectangle-capture.md#touching-opaque-rectangles).

`WebSGGroup` projects the fields onto the display grid once in scene
coordinates, then maps the paint box back to local units. Moving a Group
invalidates only paths marked for this calculation. `WebSGRectangle`
paints the solid fill behind its real children. Keep paint adjustments
out of field values, input, bounds and language bindings. A screenshot
encoder belongs only in the [capture diagnostics](gallery.md).

For an HD join, compare integer display spans after truncating the
origin and extent separately. Share only the matching edge of consecutive
opaque fills with equal colors and equal spans on the other axis.
`VirtualSGNode` reports changes to immediate neighbors during insertion
and removal. `WebSGRectangle` keeps the unjoined box so an edit to either
sibling can restore both clips without a layout read or a sibling scan.

When changing opacity, follow `WebSGGroup`’s paint update through
`WebSGRectangle`, `WebSGPoster` and `WebSGLabel`. Only propagate a changed
multiplier. Never write a descendant’s local field to achieve a fade.
A Rectangle can tint its fill independently of its children. A Poster
reuses the bitmap layer for a translucent parent or an Effect. A loading
or failure image can have its own opacity. Compound artwork that draws as
one surface keeps its existing compositing boundary. Check attach, detach,
reparenting, disabled inheritance, clipping, loading and removal in
`WebSGOpacity.test.ts` and `WebSGPoster.effect.test.ts`.

Read the printed constructor table separately. The 99 unique requests in
[the probe packages](constructors.mjs) are followed by the InfoLabel and
RenderableNode aliases, an anomalous JS registration and a missing-name
control. An entry reports `subtype()` after writing and reading `id`, a
rejection or a warning. Detached requests run last so they cannot affect the
focus exercise. No service calls or device access are needed. Keep the
constructor counts out of parity scores. To review changes, compare the
table with the native catalog and the two sets of host adapters. Check
for new types outside the probe set.

```sh
git grep -nE 'SGFactoryFunctions|registerWebSgNodeFactory|[Ll]ibraryNodeFactory' -- src/hosanna-bridge-targets/web packages/tools/src/generation
git grep -nE 'nativeNodeRegistry|nativeTypes|class .* extends|import .*css' -- src/hosanna-bridge-targets/web/{sg,preview}
node --test test/brs-preview/conformance/constructors.node-test.mjs
node test/brs-preview/run.mjs
```

## Follow the request

Start with `web/sg/VirtualNodeUtils.ts`. Each row describes the canonical
name, Roku parent, optional implementation and exceptions. An ancestor can
exist without a constructor. Keep this module free of renderer imports so
directly constructed nodes can use the same identity rules. In
`web/sg/WebSGNativeRegistry.ts`, `nativeNodeRegistry` binds shared classes
and the adapters available in that host. A family such as `WebSGCollection`
receives the requested lowercase kind. Ordinary constructors take no
arguments. No node is instantiated when building the registry.

- **JavaScript.** `web/sg/sg-global-functions-web.ts` installs `CreateObject`.
  Its `roSGNode` branch lowercases the key. `WebFactoryFunctions.ts` copies
  the resolved constructors into `SGFactoryFunctions` alongside app integrations.
  A generated wrapper may replace an entry with `registerWebSgNodeFactory`.
  Unresolved names go to scoped exports in `WebComponentLibraryRegistry.ts`,
  then archive tasks in `ComponentLibraryArchive.ts`. Overrides keep their
  own defaults and cannot change ZIP registrations. The host appends
  non-Scene nodes to the global scene when present and calls `render()`.
- **BrightScript.** `packages/tools/src/preview` compiles scripts, XML
  and packaged libraries to JavaScript. `web/preview/platform.js` connects
  `roSGScreen` and `roSGNode` to `scene.js`. Script requests and XML children
  both reach `node()`. It resolves the component and script space first,
  then constructs the native base through the registry. The host mounts
  the view, attaches children and wires script handles. `scripts.js` owns
  per-instance fields, methods and initializers. `libraries.js` owns the
  lifetime of scoped exports. Missing exports and abstract ArrayGrid can
  return invalid. A warning and a generic Group require an explicit
  `base` policy. Unknown types still identify the unsupported request.
- **Identity.** `VirtualSGNode` and `web/preview/nodeTypes.js` use the same
  name and ancestry helpers. The latter adds live component declarations
  and rejects stale library handles. InfoPane reports InfoLabel.
  RenderableNode reports Group without inheriting Group. The native parent
  of Effect is Node even though its browser class extends Group.

### Scene backgrounds at `b6853e7`

`web/sg/WebSGSceneSurface.ts` owns the initial Poster, image lifetime,
layer order, fill and field changes. JavaScript's `WebSGScene` adds
window and app hosting. It hides the initial Poster on the registered
app Scene just as `BaseApp.prepareScene` does on Roku. A standalone
JavaScript Scene keeps the default image. Neither imports the compiler.

The BrightScript host binds Scene and OverhangPanelSetScene to that
same surface. `web/preview/scene.js` supplies package bytes or decoded
bitmaps, script node handles, child change events and signed color
conversion. Only the screen's own Scene mounts on the stage.
[scene-background.mjs](scene-background.mjs) checks both hosts.

### Color interpolation at `c0e85c9`

Edge 159.0.4402.72 constructed 37 of 99 requested nodes in JavaScript
and 68 of 99 in BrightScript, including 13 base warnings. Both factories
now construct `WebSGColorFieldInterpolator`. It converts the keys once
per binding and shares the packed color calculation across direct
fraction writes and the BrightScript animation clock. Keep interval
selection in `sceneGraphMotion.ts` and script field access in the binding.
The [paired check](color-interpolation.mjs) compares fields before paint
and samples the visible rectangle after compositing. Follow
[Check color interpolation](../../../website/docs/platforms/contribute-scenegraph.md#check-color-interpolation)
to verify the device readings and replay the original sample.

### Default RowList cells at `3bb01c04`

Both factories create `WebSGRowList`, a `WebSGCollection` subclass.
Keep default cell size and image framing in `WebSGRowList.posterCell`.
JavaScript supplies native ContentNodes. The BrightScript binding creates
the script handles and resolves the package URI. A custom item component
retains its own image policy. PosterGrid still uses its own layout.

The [paired Edge test](row-posters.mjs) checks four edge colors per visible
tile, clipping of the next tile, an intermediate focus frame, six ordered
input callbacks and seven matching JS and BrightScript frames through
content replacement. To compare with the [Ultra observations](../../../website/docs/platforms/scenegraph-coverage.md#default-rowlist-posters),
use Right, Right, Right, Down, Left, OK. Record initial focus separately
from the focus callback after replacing content. Those two callbacks
still differ from the device and are tracked in [852](https://app.clickup.com/t/1247bx0p852).

### Shared target nodes at `5821273854`

Edge 159.0.4402.72 constructed **36 of 99** requested nodes in JavaScript
and **68 of 99** in BrightScript, including 13 base warnings. TargetSet,
TargetGroup and TargetList account for the three new JavaScript successes.
The original survey below records the earlier split.

Both factories now use the same target classes. In [the Edge check](ownership.mjs)
the JS host supplies rectangles through `setItems` and `setTargetSet`.
It holds Right, releases, reverses and presses OK twice while the old
cell is still between slots. The [BrightScript check](../targets.mjs)
uses XML cells, script fields and remote input. The shared node owns the
live position, selection, held steps and focus notifications. The XML
binding constructs component instances, maps fields and publishes the
focus chain before the first item callback. JS construction alone does
not provide an XML component host. See the [Ultra measurements](../../../website/docs/platforms/scenegraph-coverage.md#selection-while-a-target-is-moving)
for the original packages and separate active-row checks.

### Registry checks at `839af9b9c9`

Edge 159.0.4402.72 returned 33 successful JS requests of 99, up from 29,
and the same 68 in BrightScript, including 13 base warnings. All previous
JS successes still worked. MarkupGrid, MarkupList, PosterGrid and RowList
now use the shared collection constructor in both hosts. This verifies
construction and an `id` round trip only. Both hosts report MonospaceLabel
with that spelling. The separate RenderableNode control now returns Group
in JS too. The table below preserves the original survey.

On the [unchanged LabelList package and Roku reference](#measured-baseline),
the JS recreation and ZIP matched each other's decoded RGB at all five
checkpoints. All three showed a 380×52 focus rectangle at (426, 244).
Both browsers still differed from Roku on 7.34–8.36% of the foreground,
above the strict 2% limit. On separate HD and FHD list controls, JS
matched 24 shared callbacks and BrightScript matched all 25, including
the first screen-show event. The two browser paths matched all 15
list crops per resolution. Eight ordinary JS rig frames including a
setting toggle matched the pre-change build (`6ba7247`) pixel for pixel.

The unchanged ZIP gained one input, `WebSGNativeRegistry.ts`. Its browser
bundle grew from 787,339 to 788,056 bytes relative to `3373a7f`. The
paired check guards the import boundary in both directions. Plain
`hst preview example.js` loaded only `/app.js` with the input script and
the generated entry. The Node server still loads BrighterScript on this
path. That pre-existing host dependency is separate from the browser graph.

### Legacy dialogs at `3351e5a`

`Dialog`, `KeyboardDialog`, `PinDialog` and `ProgressDialog` now resolve to
`web/sg/WebSGDialog.ts` in both hosts. The class renders the backdrop,
panel, text, nine-patch, hint and spinner. It uses `WebSGEntry.ts` and
`entryLayout.ts` for the same keyboard and PIN controls as the standalone
BrightScript nodes. The JavaScript scene attaches listeners while the
dialog is visible. The BrightScript host resolves package URLs and wires
script observers and child identities. Standard dialogs have separate
owners.

`dialogs.mjs` compares the HD and FHD results with the Ultra's panel
bounds and event order. In Edge the basic dialog, PIN pad and keyboard
control frames matched between JS and BrightScript byte for byte at
both resolutions. The test checks rotation separately from settled
stills. Detached nodes must leave keys alone, and closing a dialog
must preserve app observers on the same field.

### Standard dialogs

The JS and BrightScript paths share `WebSGStandardModal`,
`WebSGDialogPart`, `WebSGDynamicEntry` and `WebSGStandardModal.css`.
Only a presented dialog captures scene input. The ordinary Hosanna keyboard
utility can opt into its desktop editor by adding `buttonRoles`.
`web/preview/dialog.js` binds field names, maps generated part and
focus handles and forwards native changes to script observers.
`standard-dialogs.mjs` compares HD panel bounds, caller focus, selection,
scrolling and custom content in both hosts. Check the
[device procedure and reuse decisions](../../../website/docs/platforms/contribute-scenegraph.md#check-standard-dialogs).
The historical detached-input result below predates this change.

Run `node test/brs-preview/conformance/dialog-items.mjs` for the paired
graphic and radio example. The shared parts own the artwork Poster,
the background's painted Poster, the card order and the radio selection.
The BrightScript binding maps script handles to those same objects.
Deep clones retain one copy of each intrinsic child. The native registry
marks `DialogBase` abstract. The XML loader retains earlier siblings
and stops before scene init on an invalid literal base.

Refresh the FHD card example and the separate HD controls using
[the original inputs and key sequences](../../../website/docs/platforms/contribute-scenegraph.md#check-standard-dialogs).
Keep the paired Edge recording separate from the Ultra's settled stills
when measuring motion.

At `63f9553`, Edge 159.0.4402.72 kept all 49 keys on both
`StandardKeyboardDialog` and `KeyboardDialog` during navigation.
Open each through an HD JS Scene. Dispatch Right three times and Left
three times, repeat 20 times, and read the focus tile bounds after each
keydown and keyup pair. Discard the warm-up and alternate the order over
eight paired batches. The median batch time divided by 120 was 0.058 ms
for Standard (0.055–0.069) and 0.025 ms for legacy (0.021–0.041).
This includes synchronous dispatch and layout, excluding paint and
animation completion. In the compiled custom download panel, 60 Down
and Up pairs preserved the paragraph and added no DOM children. It sent
122 focus events, including the two initial events.

## Local Video, TrickPlayBar and ProgressBar

Both browser paths use `web/sg/WebSGVideoSurface.ts` for single local
files and `web/sg/WebSGTransportBars.ts` for controls. The JS subclass
`WebSGVideo.ts` retains app-bound playback, playlists, streams and casting.
It builds the private transport children on first inspection or file play.
`web/preview/transport.js` maps package bytes, field types, native child
handles and observers. A ZIP cannot request remote playback. Replacing
content or closing a host detaches listeners, revokes owned media URLs
and invalidates pending callbacks.

We reviewed `src/extensions/scenegraph/factory/NodeFactory.ts` and the
[upstream nodes at 1871042](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes).
The MIT notice accompanies the adapted code.

| Node | Reuse and observations |
| --- | --- |
| Video | We checked `Video.ts` for control ownership. The shared player uses browser media events and the Ultra's observed error and retry order. No engine runtime, remote player, boxed values or thumbnail decoder enter the channel. |
| TrickPlayBar | We adapted `TrickPlayBar.ts` child order, hash-mark reuse, formatting and ticker geometry. The OS 16 trace and a local 4850X on 16.0.4 distinguish the hidden and visible labels. |
| ProgressBar | `ProgressBar.ts` supplied field defaults. The Ultra exposed four real Poster children and two different progress owners inside Video, so the shared node also lays out and paints the track and fill. |

[video-transport.mjs](video-transport.mjs) uses FFmpeg with libx264 to
generate a silent temporary control. [The unit tests](../../../src/hosanna-bridge-targets/web/sg/WebSGVideoSurface.test.ts)
also cover app playlists, callbacks, shutdown and retained child identity.
See the [capture recipe and limitations](../../../website/docs/platforms/contribute-scenegraph.md#check-local-video)
before changing the controls. This supersedes the historical registration
table below for these three types.

## AnimatedImage, Effect, FloatArrayFieldInterpolator and RSGPalette

Both factories construct the same four classes in `web/sg`.
`preview/visuals.js` translates package bytes, script field types and
component-local target lookup. The WebP decoder, corner interpolation,
palette subscriptions and effect paint stay in the browser nodes. The
JS host supplies its lazy Lottie player separately. Do not import that
player or the BRS compiler into the other browser path.

The paths below refer to Marcelo Lv Cabral's
[SceneGraph extension at 187104278b5f98eff0e6e0b363f65935812a1158](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph).
Compare `factory/NodeFactory.ts` against `WebSGNativeRegistry.ts` when
adding a class. Keep plain JS values and the shared renderer. Retain
the MIT notice in `sceneGraphMotion.ts` with any adapted code.

| Node | Reuse decision | Focused checks |
| --- | --- | --- |
| AnimatedImage | Compared `nodes/AnimatedImage.ts` and the mode list in `nodes/Poster.ts`. Use the 4850X's lowercase mode, asynchronous media size and decoder events. Retain the bounded WebP patch decoder and the SDK load status. | `WebSGAnimatedImage.test.ts`, `animated-image-node-probe` and three painted frames in [visual-fields.mjs](visual-fields.mjs). |
| Effect | Compared `nodes/Effect.ts`. Reused the SDK's shared Rectangle and Poster layers. Roku measured a radius of `[0.5, 0.5]` and top-left-first order. A border without corner radii stays square. | `WebSGPoster.effect.test.ts`, the nine panels in `effect-demo` and the paired corner crops. |
| FloatArrayFieldInterpolator | Adapted key pairing, reverse and elementwise blending from `nodes/Interpolator.ts` and `nodes/FloatArrayFieldInterpolator.ts` to the existing numeric track. Reused the easing curves from `SGUtil.ts`. Skip mismatched arrays. A directly written fraction updates the target on the Ultra. | `WebSGFloatArrayFieldInterpolator.test.ts`, `sceneAnimation.test.ts`, `animation-control-probe` and [the component scope check](../run.mjs). |
| RSGPalette | Compared `nodes/RSGPalette.ts`. Use the Ultra's ContextualNode parent and replaceable, case-insensitive colors. Detach observers when swapping a palette or disposing its owner. | `WebSGRSGPalette.test.ts`, the four constructor identities in [ownership.mjs](ownership.mjs) and local-to-scene fill changes in both hosts. |

See the [refresh procedure](../../../website/docs/platforms/contribute-scenegraph.md#check-animated-images-and-effects).
On Edge 159.0.4402.72, one-second windows recorded 60 callbacks from
the preview's Main loop when idle, 180 while both animation and WebP
were running, 60 while paused and 0 after closing the screen. Count
`requestAnimationFrame` callbacks separately from presented frames.
These values describe one session on a 60 Hz display.

## Offline audio ownership

`WebSGNativeRegistry.ts` constructs the same Audio and SoundEffect nodes
in both hosts. The channel adapter `preview/audio.js` translates fields,
ContentNode handles and package bytes. `sg/audioResources.ts` tracks
active resources by scene. Closing either host releases detached players
and cancels pending starts. Keep media operations in the shared nodes and
`lib/audio/WebSoundEffectPlayer.ts`.

Compared `factory/NodeFactory.ts` and the following node implementations in
[brs-engine at 187104278b5f98eff0e6e0b363f65935812a1158](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph).
Keep the MIT notices with the adapted defaults and control dispatch.

| Node and source | Reuse and device differences | Checks |
| --- | --- | --- |
| `nodes/Audio.ts` | Adapted field defaults, case-insensitive control dispatch and rounded duration. Used the Ultra's zero notification interval, stopped state and missing-file sequence. | `WebSGAudio.test.ts`, [Edge playback](audio.mjs) and the [Audition replay](../../../website/docs/platforms/contribute-scenegraph.md#check-offline-audio) |
| `nodes/SoundEffect.ts` | Adapted defaults and control handling. Reused Hosanna's browser player with the measured five-stream limit. A muted stop leaves the Ultra's published state unchanged. | `WebSGSoundEffect.test.ts`, `WebSoundEffectPlayer.test.ts`, Edge playback and the Intervals replay |

In Edge 159, time 2,000 calls to `CreateObject("roSGNode", name)`,
`subtype()` and `unmount()` in the JS bridge. Discard two warmup batches
and take the median of eleven. On `e066db22`, Audio took 7.4 ms,
SoundEffect 0.8 ms and Node 0.3 ms. With the shared nodes these measured
2.8, 0.6 and 0.4 ms. Across all 26,000 idle Audio constructions the count
of created media elements fell from 26,000 to zero. Neither run requested
animation frames. This measures idle allocation only.

## Dynamic input ownership

Both hosts use `sg/WebSGDynamicEntry.ts`, `WebSGDynamicKeyGrid.ts`,
`WebSGVoiceEntry.ts` and `WebSGParentalControlPinPad.ts`.
`preview/dynamicEntry.js` gives the existing children BrightScript handles,
maps field types and callbacks, and resolves package bytes. No control is
created twice. Keep navigation, editing and geometry in the shared nodes.
The JS host adds direct typing and history to non-secure keyboards and
retains its existing standalone voice editor. The passive channel nodes
never open that editor or call a speech or account API. The JS compatibility
alias `DynamicMiniPinPad` now constructs a `DynamicPinPad`.

The upstream paths below refer to Marcelo Lv Cabral's
[SceneGraph nodes at 187104278b5f98eff0e6e0b363f65935812a1158](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes).
Retain the MIT notices in `dynamicKeyLayout.ts` and `entryLayout.ts` when
moving the adapted sizing, navigation, mode or character-page code.

| Nodes | Upstream source and reuse | Focused checks |
| --- | --- | --- |
| DynamicKeyGrid, DynamicCustomKeyboard | Adapted whole-pixel slots and section gaps from `kdf/KeyDefinition.ts`, aligned neighbor ranking from `DynamicKeyGrid.ts`, and key dispatch from `DynamicKeyboardBase.ts`. The Ultra restated focus after disabling an unrelated key. | `custom-kdf-width-probe`, `keyselected-return-probe` and [XML selection](../dynamic-entry.mjs) |
| DynamicKeyboard, DynamicMiniKeyboard | Reused the existing `Keyboard.ts` pages and adapted one-shot Shift and Caps Lock logic from `DynamicKeyboardBase.ts`. Used measured sizes and the Ultra's cursor-before-text order on deletion. Only custom keyboards call the override. | `dynamic-keyboard-modes-probe`, [paired grids](dynamic-entry.mjs) and the limit and deletion tests |
| DynamicPinPad | Compared `DynamicPinPad.ts` and retained the four-slot, secure default. The shared buffer always masks secure selections. | Masked length, options highlight, boundary delegation and dialog callbacks in `WebSGDynamicEntry.test.ts` |
| VoiceTextEditBox | Compared `VoiceTextEditBox.ts` and `TextEditBox.ts`. Retained the existing browser text buffer, with measured HD and FHD anchors and no channel speech service. | `texteditbox-vertical-anchor-probe`, local cursor, hints and clear-on-down |
| ParentalControlPinPad | Reviewed `ParentalControlPinPad.ts`. The Ultra reports `SceneGraph::RenderableNode` as parent. Reused the local four-slot renderer and excluded registry validation. | Constructor replay, local navigation, hidden display and masked count |

Run `npx vitest run src/hosanna-bridge-targets/web/sg/WebSGDynamicEntry.test.ts`
and `node test/brs-preview/run.mjs`. Run the Edge commands above to verify
registration, events and pixels. The generic historical rows below describe
the older checkout only. See the website's
[hardware procedure](../../../website/docs/platforms/contribute-scenegraph.md#check-dynamic-input)
for the same-input comparison and the remaining private child gaps.

To check navigation cost, mount each keyboard with
`forDialog('keyboard', changed)`, focus it, press Right three times then
Left three times and repeat that cycle 20 times. Read the focus tile's
`getBoundingClientRect()` after each key. Warm up with one batch, alternate
the two controls for eight paired batches and check that the same 49
buttons remain attached. Edge 159 on `5f3373c` measured median batch time
divided by 120 of 0.014 ms for Keyboard (0.013–0.015) and 0.037 ms for
DynamicKeyboard (0.035–0.068). These figures include synchronous layout
and exclude paint, dispatch to the browser and animation completion.

### Remaining adapters by follow-up

Use the implementation names below to locate the split. A shared class
can still have different host behavior.

| Follow-up | Adapter or behavior to check |
| --- | --- |
| [X3 text](https://app.clickup.com/t/1247bx0p8hj) | Font, Label, MonospaceLabel, SimpleLabel, MultiStyleLabel, ScrollingLabel, WebSGScrollableText and InfoPane/InfoLabel. Keep package lookup at the host. |
| [X4 collections](https://app.clickup.com/t/1247bx0p8hp) | Collection cell creation, ZoomRowList, TimeGrid, TargetSet/Group/List, Panel, ListPanel, GridPanel, PanelSet, Overhang and OverhangPanelSetScene. |
| [X5 input](https://app.clickup.com/t/1247bx0p8hr) | Choice lists, buttons, standalone entry and text edits, standard dialogs and base-only controls. The [dynamic input check](#dynamic-input-ownership) exercises the shared grid, and the ownership check covers the JS DynamicMiniPinPad alias. |
| [X6 drawing](https://app.clickup.com/t/1247bx0p8ht) | Scene versus stage, bounds, poster and mask assets, WebSGBusySpinner, JS Effect and AnimatedImage. |
| [X7 state](https://app.clickup.com/t/1247bx0p8hu) | Field defaults, children, focus and observer ordering. |
| [X8 lifecycle](https://app.clickup.com/t/1247bx0p8hv) | Motion and Timer, ComponentLibrary and Task lifetime. Check Video and ChannelStore separately from [shared audio](#offline-audio-ownership). |
| [X9 integration](https://app.clickup.com/t/1247bx0p8hy) | Check both graphs again, including the HST server's eager `PreviewCompiler.bind([])` on the JS path. Keep app integrations outside native channels. |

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
| Label | WebSGLabel | WebSGMeasuredLabel | Shared fitting and painting for wrapped text of known width. Single-line JS retains DOM measurement. |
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
| ColorFieldInterpolator | WebSGColorFieldInterpolator | WebSGColorFieldInterpolator + `motion.js` | Shared HSV tracks and packed keys. The BrightScript adapter supplies the script target and clock. |
| Timer | WebSGTimer | WebSGTimer | Shared deadlines, field events and shutdown. Originally BrightScript only. |
| Animation, ParallelAnimation, SequentialAnimation, FloatFieldInterpolator, Vector2DFieldInterpolator | — | WebSGNode + `motion.js` | Explicit nonvisual owners with clock and field bindings |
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
| Construction | `VirtualNodeUtils` and `WebSGNativeRegistry` | Keep XML inheritance, script names, scoped adapters and library resolution at the caller. |
| Typography | `fontMetrics.ts`, `textLayout.ts`, `WebSGMeasuredLabel.ts` and the virtual label classes | `PreviewLabel` and `PreviewMonoLabel` have moved out. `labels.ts` still repaints `PreviewScrollingLabel` over WebSGScrollingLabel and builds `PreviewSimpleLabel` and `PreviewInfoPane` over WebSGGroup. `styledLabels.ts` wraps WebSGMultiStyleLabel as `PreviewMultiStyleLabel`. Move these paints, line breaks and `scene.js` defaults together. Supply package fonts through a resolver. |
| Collections and guides | `WebSGCollection`, `WebSGGridLayout`, `WebSGGridMotion`, `WebSGZoomRowList`, `WebSGZoomRow`, `WebSGTargetGroup` and `WebSGPanel` | `collection.js`, `zoomRows.js`, `targets.js` and `panels.js` mix content, layout and focus with component creation. Move native row/cell behavior, including `timeGrid.ts`'s `WebSGTimeGrid` over WebSGGroup. Inject item creation and bind XML fields at the boundary. |
| Choices, dialogs and input | Native virtual buttons, lists, dialogs and keyboards with scene-owned input lifetime | `choices.ts` adds `WebSGButton` and `WebSGButtonGroup` over WebSGGroup and `WebSGChoiceList` over WebSGLabelList. `dialog.js` binds standard dialog script fields and native identities. Legacy dialogs now use the shared `WebSGDialog`, `WebSGEntry` and `WebSGEntryEditBox` classes. |
| CSS | Import styles from their owning node as in `WebSGLabelList.css` | Both dialog families and entry own their styles. The preview retains `controls.css` for arrows, info panes, guides and choices. |
| Bounds and images | `WebSGBounds`, `WebSGNodeBounds`, `WebSGCollection`, `WebSGLayoutGroup`, `WebSGPoster` and `WebSGMaskGroup` | `WebSGBounds` projects virtual rectangles. Collections use their own measured outsets in both paths. `geometry.js` adapts rectangle calls and BrightScript field types. `collection.js` requests layout after updating cells. `poster.js` supplies load state and object URL cleanup. Share measurement, fit, failure and cancellation. Pass package bytes and logical URIs from `packageAssets.js` and `platform.js`. |
| Native fields, children, focus and events | `VirtualSGNode`, `WebSGNode`, `@sgField` and `WebNodeFieldObserverManager` | `nodeFields.js`, `nodeValues.js`, `nodeChildren.js`, `focus.js`, `nodeObservers.js` and `scene.js` repeat defaults, equality, parenting, focus chains and notifications. Share their ordering and lifetime. Keep BRS boxing, case lookup, callback owners and message-port conversion in bindings. |
| Time and teardown | `WebSGTimer.ts`, `sceneGraphMotion.ts`, virtual motion, scene and node lifecycle | `motion.js` owns the animation clock, scalar and vector blending and timelines. `scene.js` owns disposal and modal routing. Share animation state, frame progression and cancellation. Keep generator resumption at the script boundary. |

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
