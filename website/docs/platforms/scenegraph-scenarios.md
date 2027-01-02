---
id: platforms-scenegraph-scenarios
title: SceneGraph replay results for 72 nodes
description: Compare construction, events, still frames and movement in Hosanna and brs-engine against recorded Roku observations.
---

# SceneGraph replay results for 72 nodes

Use the [constructor table](#constructor-results) to check a node's type and
parent. For what a viewer sees, start with [the sample results](#sample-results).
For example, both previews constructed a `TargetGroup` under `Group`. After
the same seven keys, Roku and Hosanna ended on item 24. The last
`itemFocused` value in brs-engine was 23.

This snapshot keeps the **44 Missing and 28 Partial** names from the
[original inventory][original]. The [current inventory](./scenegraph-coverage.md#node-inventory)
can change independently. On January 1, 2027, we tested [Hosanna e3d0842][build]
and [brs-engine 2.7.4 with brs-scenegraph 0.7.4][engine] in Microsoft Edge
159.0.4402.72. The Ultra 4850X ran Roku OS 16.0.4 with a 1920 × 1080 UI.
The probes and samples below used 1280 × 720 scenes. The separate panel
slide trace came from an Express 4K+.

| Constructor result | Hosanna | brs-engine |
| --- | ---: | ---: |
| Match | 29 | 39 |
| Match with a base behavior warning | 14 | 0 |
| Mismatch | 0 | 31 |
| Unsupported | 28 | 1 |
| Unmeasured on Roku | 1 | 1 |
| **Total** | **72** | **72** |

A match covers only creation, the returned subtype and the immediate
parent. Only Hosanna reports the base warning. Neither column counts
working controls. At [060ecee][earlier], Hosanna threw on `Font` and
reported `Node` for the parent of `Task`. At [e3d0842][build], both
matched the Ultra. The other 70 constructor results stayed the same.

## Sample results

We ran each [original Roku sample][samples] from the same ZIP on the Ultra
and both previews. No live responses were needed. The links below identify
the original source at `35f8dcb`. The [replay instructions](./contribute-scenegraph.md#compare-the-72-nodes)
describe how to repeat the checks. Events, stills and motion outside these
specific observations are **unmeasured** in this snapshot, including every
node that appears only in the constructor table.

### Events and input

| Case and inputs | Roku | Hosanna | brs-engine |
| --- | --- | --- | --- |
| [FloatingFocusWrap][wrap] at launch | `itemFocused` reports 0 | Missing callback | Missing callback |
| [FloatingFocusWrap][wrap] after Right, Right, Down, Up, Left, Left, Left | Five focus callbacks with values 1, 2, 1, 0, 24 | Match, including the five preceding unfocus callbacks | Mismatch, focus values 2, 4, 2, 0, 23 and ten unfocus callbacks |
| [ListPanelExample][list] after Down, Down, Up | Focus goes from the first row to the second, third and back to the second | Match | Match |
| [DialogExample][dialog] after OK, Options, OK | Open, close, reopen | Match | Match |
| [ProgressDialogExample][progress] after OK, wait over three seconds, OK | Open, close on timer, reopen | Match | Match |
| [SimpleTask][task] at launch and two 2.15 s waits | The counter advances at both checks | Advances on each wait | Advances on each wait |

For the wrap callbacks we checked the first seven inputs of a second
Ultra recording of the same ZIP. Down and Up produced no change in focus.
The first launch callback is scored separately. A [later target replay](./scenegraph-coverage.md#selection-while-a-target-is-moving)
matched that callback in Hosanna and checked OK during a reversal.
The dialog and list rows describe visible responses. We did not record
their internal callback order.
The Task check compares progress only. Startup times and screenshot delays
make the absolute numbers differ.

### Still frames

| Case and checkpoint | Roku | Hosanna | brs-engine |
| --- | --- | --- | --- |
| [FloatingFocusWrap][wrap] at rest and after each key | Blue fill 300 × 376 at y 172. Left edges 28, 220, 490, 490, 490, 220, 28, 28 | 8/8 rectangles match. Lettering is heavier | 0/8 blue fills. The final heading still shows 0 |
| [ListPanelExample][list] at rest and after each key | Highlight fill at (109, 161), 512 × 52 | 4/4 fills match. The type is heavier | 0/4 match. Fill at (87, 163), 376 × 44 |
| [LayoutGroupColorsExample][layout] at launch | Top left red tile starts at (50, 115) | Origin matches | Origin matches |
| [PanelExample][panel] at launch | Dark panel starts near (104, 154) | Within one pixel. Title is heavier | Within one pixel |
| [TextEditBoxExample][edit] at launch | Pale field without a caret | Dark field with a caret | Pale field without a caret |
| [DialogExample][dialog] after OK | Info icon, divider and left-aligned message | Narrower, no icon or divider, centered message | Icon and divider present, lighter backdrop |
| [ProgressDialogExample][progress] after OK | Divider above a spinner | Smaller spinner, missing divider | Divider present, lighter backdrop |

Coordinates are HD pixels. We measured the colored fills separately from
borders, text and shadows. A matching origin says nothing about the rest
of the image. The Ultra images are JPEGs. Edge screenshots are PNGs.

### Movement

In [FloatingFocusWrap][wrap], both Edge sessions received 90 ms presses
spaced 1.2 seconds apart. After the first Right, Hosanna showed a shrinking
tile at about 109 ms and a growing one at 191 ms. At 311 ms the new fill
was stationary. The engine image had already changed at 30 ms, with no
intermediate state in the following samples. In [ListPanelExample][list],
the first Hosanna sample at 35 ms already showed the new row. We saw
intermediate scrolling positions only in the engine. The Ultra screenshots only show settled
states. The timing of those transitions on the Ultra remains unmeasured.

The [PanelSet slide probe][slide] does include a device motion trace.
The [same HD key sequence][keys] covers two quick Rights, a Right-to-Left
reversal, replacement and a zero-duration slide. The [paired test][focus]
compares each log entry at its original index, preserving extra callbacks.
The reference is an Express 4K+ on OS 16.0.

| PanelSet observation | Roku | Hosanna | brs-engine |
| --- | --- | --- | --- |
| Ordered events | 221 | 221/221 | 73/221 in the same position, 226 delivered |
| Geometry before each step, including arrows | 22 records | 22/22 | 0/22. The first arrow starts at x 64 instead of 65 |
| Completed slide intervals | 16 | 16 within tolerance | 18, including two extra zero-length intervals |
| First incoming panel C | x 2320 | Mismatch at x 1280 | Mismatch at x 1280 |

The event count includes focus, keys, steps, actions and field changes.
One inserted event can shift later rows. A geometry mismatch can be as
small as one arrow coordinate. Timing tolerance is 80 ms, or 130 ms for
the reversal because the device sent that second key later.

## Constructor results

Each [input](#constructor-packages) identifies the package used in both
previews. **Original** is the classification at [6b1a299][original].
The preview columns show [e3d0842][build] and the [pinned engine][engine].
See the [device expectations][constructors] and [comparison test][test].

- **Match** means the requested name, reported subtype and parent agree
  with Roku, or the preview and Roku both return `invalid`.
- **Base** means the names agree and Hosanna warned that only base
  behavior was available.
- **Mismatch** gives the observed parent. An empty parent is an empty
  string. The Ultra returned subtype `InfoLabel` for `InfoPane`, while
  brs-engine returned `InfoPane`.
- **Unsupported** records an exception before the complete type result
  or an `invalid` where Roku returned a node. In particular, throwing on
  `DialogBase` differs from returning `invalid`.
- **Unmeasured** means there was no device result. We list what each
  preview returned without assigning a match.

| Node | Original | Input | Roku parent or result | Hosanna | brs-engine |
| --- | --- | --- | --- | --- | --- |
| AnimatedImage | Missing | [schema](#constructor-packages) | Group | Unsupported (exception) | Match |
| Animation | Partial | [schema](#constructor-packages) | AnimationBase | Match | Mismatch (Node) |
| Audio | Missing | [detached](#constructor-packages) | Node | Unsupported (exception) | Match |
| BifDisplay | Missing | [detached](#constructor-packages) | Group | Unsupported (exception) | Unsupported (invalid) |
| ChannelStore | Missing | [extra](#constructor-packages) | Unmeasured | Unmeasured (exception) | Unmeasured (Node) |
| ComponentLibrary | Missing | [detached](#constructor-packages) | Node | Unsupported (exception) | Match |
| Dialog | Partial | [schema](#constructor-packages) | DialogBase | Match | Mismatch (Group) |
| DialogBase | Missing | [schema](#constructor-packages) | invalid | Unsupported (exception) | Match |
| DynamicCustomKeyboard | Missing | [detached](#constructor-packages) | DynamicKeyboardBase | Base | Match |
| DynamicKeyboard | Missing | [detached](#constructor-packages) | DynamicKeyboardBase | Base | Match |
| DynamicKeyGrid | Missing | [detached](#constructor-packages) | PaletteGroup | Unsupported (exception) | Mismatch (Group) |
| DynamicMiniKeyboard | Missing | [detached](#constructor-packages) | DynamicKeyboardBase | Base | Match |
| DynamicPinPad | Missing | [detached](#constructor-packages) | DynamicKeyboardBase | Base | Match |
| Effect | Missing | [schema](#constructor-packages) | Node | Unsupported (exception) | Match |
| FloatArrayFieldInterpolator | Missing | [schema](#constructor-packages) | BaseFieldInterpolator | Unsupported (exception) | Mismatch (Node) |
| Font | Partial | [schema](#constructor-packages) | Node | Match | Match |
| GridPanel | Partial | [schema](#constructor-packages) | ArrayGridPanel | Match | Mismatch (Panel) |
| InfoPane | Missing | [schema](#constructor-packages) | InfoLabel / Group | Unsupported (exception) | Mismatch (Group) |
| Keyboard | Partial | [detached](#constructor-packages) | Group | Match | Match |
| KeyboardDialog | Partial | [detached](#constructor-packages) | Dialog | Match | Match |
| LayoutGroup | Partial | [schema](#constructor-packages) | Group | Match | Match |
| ListPanel | Partial | [schema](#constructor-packages) | ArrayGridPanel | Match | Mismatch (Panel) |
| MarkupGrid | Partial | [schema](#constructor-packages) | ArrayGrid | Match | Match |
| MarkupList | Partial | [schema](#constructor-packages) | ArrayGrid | Match | Match |
| MaskGroup | Partial | [schema](#constructor-packages) | Group | Match | Match |
| MiniKeyboard | Partial | [detached](#constructor-packages) | Group | Match | Match |
| MonospaceLabel | Missing | [schema](#constructor-packages) | Group | Base | Mismatch (Label) |
| MultiStyleLabel | Partial | [schema](#constructor-packages) | LabelBase | Match | Mismatch (Group) |
| Overhang | Partial | [schema](#constructor-packages) | Group | Match | Match |
| OverhangPanelSetScene | Partial | [root](#constructor-packages) | Scene | Match | Match |
| Panel | Partial | [schema](#constructor-packages) | MaskGroup | Match | Mismatch (Group) |
| PanelSet | Partial | [schema](#constructor-packages) | Group | Match | Match |
| ParentalControlPinPad | Missing | [detached](#constructor-packages) | SceneGraph::RenderableNode | Base | Mismatch (PinPad) |
| PinDialog | Partial | [detached](#constructor-packages) | Dialog | Match | Match |
| PinPad | Partial | [detached](#constructor-packages) | Group | Match | Match |
| Poster | Partial | [schema](#constructor-packages) | Group | Match | Match |
| PosterGrid | Partial | [schema](#constructor-packages) | ArrayGrid | Match | Match |
| ProgressBar | Missing | [schema](#constructor-packages) | Group | Unsupported (exception) | Match |
| ProgressDialog | Partial | [schema](#constructor-packages) | Dialog | Match | Match |
| RowList | Partial | [schema](#constructor-packages) | ArrayGrid | Match | Match |
| RSGPalette | Missing | [schema](#constructor-packages) | ContextualNode | Unsupported (exception) | Mismatch (Node) |
| SimpleLabel | Missing | [schema](#constructor-packages) | Group | Unsupported (exception) | Match |
| SoundEffect | Missing | [detached](#constructor-packages) | Node | Unsupported (exception) | Match |
| StandardDialog | Missing | [schema](#constructor-packages) | DialogBase | Base | Mismatch (Group) |
| StandardKeyboardDialog | Missing | [detached](#constructor-packages) | StandardDialog | Base | Match |
| StandardMessageDialog | Partial | [schema](#constructor-packages) | StandardDialog | Match | Match |
| StandardPinPadDialog | Missing | [detached](#constructor-packages) | StandardDialog | Base | Match |
| StandardProgressDialog | Missing | [schema](#constructor-packages) | StandardDialog | Base | Match |
| StdDlgActionCardItem | Missing | [schema](#constructor-packages) | StdDlgItemBase | Unsupported (exception) | Mismatch (Group) |
| StdDlgBulletTextItem | Missing | [schema](#constructor-packages) | StdDlgItemBase | Unsupported (exception) | Mismatch (Group) |
| StdDlgButton | Missing | [schema](#constructor-packages) | Group | Base | Mismatch (Button) |
| StdDlgButtonArea | Missing | [schema](#constructor-packages) | StdDlgAreaBase | Base | Mismatch (ButtonGroup) |
| StdDlgContentArea | Missing | [schema](#constructor-packages) | StdDlgAreaBase | Unsupported (exception) | Mismatch (Group) |
| StdDlgCustomItem | Missing | [schema](#constructor-packages) | StdDlgItemBase | Unsupported (exception) | Mismatch (Group) |
| StdDlgDeterminateProgressItem | Missing | [schema](#constructor-packages) | StdDlgItemBase | Unsupported (exception) | Mismatch (Group) |
| StdDlgGraphicItem | Missing | [schema](#constructor-packages) | StdDlgItemBase | Unsupported (exception) | Mismatch (empty) |
| StdDlgItemGroup | Missing | [schema](#constructor-packages) | StdDlgItemBase | Unsupported (exception) | Mismatch (empty) |
| StdDlgKeyboardItem | Missing | [detached](#constructor-packages) | StdDlgItemBase | Unsupported (exception) | Mismatch (Group) |
| StdDlgMultiStyleTextItem | Missing | [schema](#constructor-packages) | StdDlgItemBase | Unsupported (exception) | Mismatch (Group) |
| StdDlgProgressItem | Missing | [schema](#constructor-packages) | StdDlgItemBase | Unsupported (exception) | Mismatch (Group) |
| StdDlgSideCardArea | Missing | [schema](#constructor-packages) | StdDlgAreaBase | Unsupported (exception) | Mismatch (Group) |
| StdDlgTextItem | Missing | [schema](#constructor-packages) | StdDlgItemBase | Unsupported (exception) | Mismatch (Group) |
| StdDlgTitleArea | Missing | [schema](#constructor-packages) | StdDlgAreaBase | Unsupported (exception) | Mismatch (Group) |
| TargetGroup | Partial | [schema](#constructor-packages) | Group | Match | Match |
| TargetList | Partial | [schema](#constructor-packages) | TargetGroup | Match | Match |
| Task | Partial | [schema](#constructor-packages) | TaskNode | Match | Mismatch (Node) |
| TextEditBox | Partial | [schema](#constructor-packages) | PaletteGroup | Match | Mismatch (Group) |
| TimeGrid | Missing | [schema](#constructor-packages) | ArrayGrid | Base | Match |
| TrickPlayBar | Missing | [detached](#constructor-packages) | Group | Unsupported (exception) | Match |
| Video | Missing | [detached](#constructor-packages) | Group | Unsupported (exception) | Match |
| VoiceTextEditBox | Missing | [detached](#constructor-packages) | TextEditBox | Base | Match |
| ZoomRowList | Missing | [schema](#constructor-packages) | ItemScrollerBase | Match | Mismatch (ArrayGrid) |

## Constructor packages

The [probe builder][constructors] records full SHA-256 digests and rebuilds
the original HD ZIPs in memory. All four run without keys. We checked the
bytes against the captured inputs. Additional untracked types preserve
the original execution order and do not count toward 72.

| Input | Tracked nodes | SHA-256 prefix | Action |
| --- | ---: | --- | --- |
| schema | 49 | `51f1665e5d53` | Create each type and read its subtype and parent. |
| detached | 21 | `5116f117878b` | Create without attaching to the scene, entering text or starting media. |
| root | 1 | `2a3d672d374e` | Create an XML scene extending `OverhangPanelSetScene` through `roSGScreen`. |
| extra | 1 | `95a2f76d09fe` | Check `ChannelStore` only in the isolated previews. No service calls. |

Physical captures used an exclusive Device Deck reservation. Keep the
original apps, screenshots and traces outside Git. Check a separate scenario
before claiming rendering, playback, service or input support.

## Revisions and checks

Use these Git revisions in a Hosanna UI checkout. Only tests and guides
changed between the measured runtime and the replay code. For example,
run `git show fcbc7cb:test/brs-preview/conformance/constructors.mjs`
to inspect the node names, expected types and package digests.

| Revision | Evidence |
| --- | --- |
| `6b1a299cdd703ed02183f01018bf23f73267a3f1` | Initial rows in `website/docs/platforms/scenegraph-coverage.md` |
| `060eceeb98d526d85942613f8ff0c2fa263f0b63` | Earlier preview before the Font and Task changes |
| `e3d0842a535c170bdc1d742244eca78faaa1cdd7` | Preview used for every comparison on this page unless explicitly marked earlier |
| `fcbc7cb13000b34708a558a56b0e43f264d552ea` | [Replay the constructors](./contribute-scenegraph.md#compare-the-72-nodes) or [repeat the panel interaction](./contribute-scenegraph.md#check-focus-during-input) |

In `test/brs-preview/conformance/`, `constructors.node-test.mjs` compares
type observations and reports each row. `focus-cases.mjs` defines the
slide inputs, and `focus.node-test.mjs` compares their results.

[original]: #revisions-and-checks
[earlier]: #revisions-and-checks
[build]: #revisions-and-checks
[constructors]: #revisions-and-checks
[test]: #revisions-and-checks
[focus]: #revisions-and-checks
[keys]: #revisions-and-checks
[engine]: https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158
[slide]: https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/panelset-slide-probe
[samples]: https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components
[wrap]: https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/screen%20elements/target_group/FloatingFocusWrap
[list]: https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/sliding%20panels/ListPanelExample
[dialog]: https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/dialogs/DialogExample
[progress]: https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/dialogs/ProgressDialogExample
[task]: https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/control/SimpleTask
[panel]: https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/sliding%20panels/PanelExample
[edit]: https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/widgets/TextEditBoxExample
[layout]: https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/lists%20and%20grids/LayoutGroupColorsExample
