# ArrayGrid checks from Roku observations

Start with [grid-rect][rect]. It has explicit HD and FHD scenes, deterministic
states and no keys. Use the Roku Express 4K+ results as the target. All
upstream comparisons use [Marcelo Lv Cabral's recordings][upstream] at
`187104278b5f98eff0e6e0b363f65935812a1158`. The upstream study below uses saved brs-engine runs.
The replay section compares freshly captured Edge runs. Both engine motion traces use a simulated Roku TV
OS 16.0 profile. Measure Hosanna separately.

## Recheck the specialized grids

Use the [contributor steps](../../../website/docs/platforms/contribute-scenegraph.md#check-a-zooming-row-or-program-guide)
for the four external FHD packages. These are manual replays outside the
automated selections below. Keep the source ZIP hash, OS, design resolution,
viewport, key timings and both preview revisions with the captures.

- On the Ultra 4850X running OS 16.0.4, the unset ZoomRowList row slots
  measured 1536 × 371 at y = 0, 413 and 826. The first expanded item
  measured 570.67 × 321 with a 50-pixel top offset. A collapsed item
  measured 362.67 × 204 with a 38-pixel offset. `rowItem0_0` returned an
  empty rectangle. Measure blue pixels independently of that field.
- A separate five-row check used 42 pixels between rows and added 50
  pixels to the focused height. Raising collapsed height from 172 to
  173 took total content from 1078 to 1083 pixels. The reported second
  slot moved from y = 214 to 265. The positions cycle relative to the
  current row even with `wrap=false`. This does not enable remote wrap.
- The FHD guide starts at (60, 150). Its 320-pixel channel column leaves
  a scale of 320 pixels per half hour. The first white interior measures
  318 × 76 at (381, 151). Use an 80 ms press and wait at least 780 ms
  before the next directional press. A program callback precedes the
  channel callback after a vertical move. Count repeated program events
  when revealing more of the same program.
- Align the two Edge launches at the probe's boot cue before comparing
  inputs. Reserve the physical Roku exclusively through Device Deck on
  `ms` using the [refresh procedure](refresh.md). Release on every exit.

## Replay ArrayGrid navigation

Follow [the Edge setup](README.md#replay-in-microsoft-edge), including
the sparse checkout additions. Each selection runs the same pinned package
in both previews. Keep the output and any accepted references outside Git.

```sh
suite=test/brs-preview/conformance
engine_modules="$out/engine/node_modules"
BRS_ENGINE_CHECKOUT="$reference" BRS_ENGINE_MODULES="$engine_modules" \
  node --test "$suite/arraygrid.node-test.mjs"
replay_grid() {
  node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" --out "$out" "$@"
}
replay_grid grid-ok-midmotion-probe grid-ok-midmotion-probe-rest
replay_grid rowlist-short-row-probe-fixedFocusWrap rowlist-short-row-probe-fixedFocus rowlist-short-row-probe-floatingFocus
replay_grid rowlist-empty-row-probe rowlist-row-removal-probe focus-populate-buttons-probe-grid
replay_grid grid-focus-motion-probe list-focus-motion-probe
replay_grid rowlist-focus-motion-probe focus-motion-edge-probe
replay_grid grid-rect-probe-hd grid-rect-probe-fhd
```

The tests check known agreements and prove the comparator catches real
differences. The replay command is stricter. It exits 1 on any difference,
missing measurement, unsupported call or timeout. Check `results[].device`
for callback order and `device.outcomes` for destinations. A correct
selection can coexist with missing scroll events. The separate `baseline`
compares the live engine to its saved run where one exists. The OK and
short row probes have only device recordings.

The report records input groups, launch arguments, reference provenance and
frame paths. A group follows its prompt and a 250 ms compositor wait. Key
offsets within a group are milliseconds from its start. A press defaults to
100 ms. The comparisons ignore timestamps, serial numbers and boot profiles.
The short row and OK checks replace each consecutive run of fractional
samples on one axis with one movement event, retaining integer landings,
duplicate callbacks and field order.

| Selection | What to check |
| --- | --- |
| `grid-ok-midmotion-probe` | Right, Right and Down with OK after 90, 180 and 90 ms. Two Left presses at 0 and 80 ms precede OK at 160 ms. Direction presses last 40 ms. On Roku, the selected items are 1, 2, 6 and 4. Check the second focus callback before each selection. |
| `grid-ok-midmotion-probe-rest` | Repeat the first pair, then Right and OK 650 ms apart, then OK alone. The last two selections of item 2 have no extra focus callback. |
| `rowlist-short-row-probe-*` | From ready, press Right five times, Down, Right, Down, Up, Up. The short row is re-entered at column 0 for fixed wrap and 1 for fixed and floating focus. The floating Right at the end of the row has no callback, so Down follows after 800 ms. |
| `rowlist-empty-row-probe` | At rest and after each Down, expect [0,−1], [1,0], [2,−1]. Check the two jumps and content indices. |
| `rowlist-row-removal-probe` | Before removal, after removal and after Down, compare the list fields and first replacement cell. The moved item becomes 1600×100 in A and retains 220×300 in B. The manifest selects FHD. The recorded display is unknown. |
| `focus-populate-buttons-probe-grid` | Compare all A1–A6 events, ending with item 3 in the refilled eight-item grid. The button cases are excluded. |
| `grid-focus-motion-probe` | Allow about three minutes. Each numbered step keeps the key prompt, discrete grid fields and item focus flags together. Count all 72 actions, including those with no new focus. The two Downs start 150 ms apart. Each hold lasts 1.2 s. Check steps 26–29 and 62–65 for wraps and releases. |
| `list-focus-motion-probe` | Run 32 prompts for LabelList and MarkupList with floating and fixed wrap focus. Keep both calls if a double press emits two `itemFocused` events. The 56 steps also include jumps, animations and skipped movement. |
| `rowlist-focus-motion-probe` | Run 33 prompts across the three RowLists. Check `rowItemFocused` during the pause, again after release, and relative to the falling edge of `scrollingStatus`. Stop before the separate ZoomRowList at step 57. |
| `focus-motion-edge-probe` | Check 20 focus snapshots and 53 ordered events from case A through completion. A fractional position strictly between rows 0 and 3 counts as moving. Exclude startup and poster dimensions. |

For fixed wrap, compare the ring after the seventh key (frame 8). For fixed
focus, compare after returning to the short row (frame 10). Each uses a
matched HD Roku JPEG. The check measures the outer white edges as
`[x, y, width, height]` in the first row band with zero pixel tolerance.
Roku's wrap ring is at [245,105,190,130]. Hosanna initially reported the
right item while painting its ring at [76,116,168,108]. The fixed control
checks that both previews use the same center even when ring sizes differ.

For a verified [local refresh](refresh.md#grid-rectangles), add
`--references "$accepted"` to the final rectangle command. Keep the two
resolution variants separate. The named `mg_base` controls and `mg_2x2`
failure below also run as focused tests against the pinned recordings.

## Motion and event order in Edge

The OK probe truncates fractions to two decimal places. One Edge replay
printed column 0 immediately after `itemUnfocused=0`, then 0.14 on the
next frame. Strict replay retains this extra event. The live contract
allows the prior position once immediately after blur if the next event
shows the same axis moving. A missing moving sample, a changed integer
position or any other difference in order fails that check.

Use `WebSGGridMotion.test.ts` to advance the clock deterministically.
The preview test in `grids.mjs` sends a reversal, a 1.2 s hold with an
extra keydown and an early OK through the normal keyboard route. The
inherited grid test moves two different labels from item `focusPercent`
callbacks before the destination is published.

The HD grid replay matches all 75 ordered groups and 72 projected steps
against the Express 4K+ trace. A step with no focus change also counts.
Check individual positions in the output, since the group comparison
omits fractional samples. For the first Right, the Express reached column
0.50 at 70 ms and 0.94 at 204 ms. Hosanna reached 0.51 at 71 ms and 0.94
at 205 ms. At step 27 a held Down reached row 2.97 after 1,194 ms on
Roku and row 3.01 after 1,206 ms in Hosanna. Both reached row 4.

Keep the original Express OS 16.0 list comparison. Steps 5, 19 and 47
each include two landings in that recording. On a separate 4850X Ultra
running OS 16.0.4, the same HD package and 32 prompts yielded a single
landing on all four double presses. The Ultra drove a 1920 × 1080
display. The host issued ECP keypresses 150.6–151.9 ms apart, measured
at dispatch. The original package SHA-256 was
`de83df413876ce27a602d00d309dc4cad7dbb8d5a1f565028a9769710ad1cced`.
The two runs are independent observations. Preserve their different
outcomes and keep raw device data outside Git.

On the RowLists, seven groups differ despite matching destinations.
Inspect interim item blur on horizontal holds (9, 28 and 47), item or
row focus on fixed wrap (23, 30 and 35), and incoming row focus before
`itemFocused` on the floating double Down (45). These callbacks remain
in the strict comparison.

### Reversals on a long list

A separate HD check on the same Ultra pairs a 512-item fixed-wrap
MarkupList with a 36-item floating MarkupGrid. Use seven visible list
items and three columns by five rows of grid items. Both controls use
the same custom item. Count its initializations and content callbacks
across both controls. Log direction, scrolling, item focus, blur, selection
and the item's `itemHasFocus` after the first move.

Send these keys at the indicated milliseconds from the first press.
Hold the two starred keys for 1,200 ms each.

| Control | Keys |
| --- | --- |
| List | Down 0, Up 90, Down 850, Down 1350, Up 1450, Down* 2200, Up* 4100 |
| Transfer | Play 6200 puts focus on the grid |
| Grid | Right 7100, Left 7210, Right 8300, Right 9200, Left 9350, Down 10400, Up 10500, OK 11600 |

Three paired Edge runs ended at list item 1 and selected grid tile 1.
Hosanna matched all 81 discrete Ultra events each time. The reference
engine emitted 76. Both browsers created 22 cells before the first move,
28 in total, with 28 binds. The Ultra created 63 and bound 74 times.
Across 371 animation frame intervals per list run, the median was
16.7 ms in both browsers. The 95th percentile was 16.7–16.8 ms in
Hosanna and 16.7 ms in the reference engine. These intervals measure
browser frame cadence only.

## Replace a page while away

Run `node test/brs-preview/run.mjs` for a small offline regression. Each
custom grid in `checkReturn` verifies the XML identity of a distant item
under pressure, the new content of the first hidden item, event order
and the visible labels after a return. The final clear should leave no
item labels. Run `npx vitest run WebSGLabel.test.ts` for font listeners
after unmount and reuse.

The separate FHD comparison uses three local 48-row packages with four
rows visible. Each row holds four items in MarkupGrid, one in MarkupList
and twelve in RowList. Only four columns are visible in RowList. Use
**Play, Down, OK, Play, Play, Down, Up** ten times per package. The first
Play jumps to row 32, 35, 38, 41 or 29 in turn, then repeats the sequence.
The second replaces rows 0 and 1 with the same number of items. The third
returns to item 0. Check the title version, indices and identity inside
the focus callback, then the poster number, badge and selected marker in
the settled frame. Record 31 groups per control, one for launch and one
per Play, including the keys that follow it.

Use the same bytes for hardware and both previews. The SHA-256 digests
identify the external packages used for the recorded run.

| Package | SHA-256 |
| --- | --- |
| ReturnMarkupGrid | `aac3323fc939c335383ba8b82438479c978c5ff02161b19b4217e3bff8bf1a93` |
| ReturnMarkupList | `65ab64afe5dcc5d084f7545fecc2f8eac5e7762a7fe6ed29dbb1c026aba0e4fa` |
| ReturnRowList | `95222017c7cfe85901be2c19ac70e6a5ba6c118d2d796025d879e4cca405a687` |

In Edge, hold each key for 75 ms and wait 635 ms after release before
capture. Sample animation frame intervals for 545 ms after keydown.
Take V8 snapshots of the page and its workers at startup and after
trips 1, 5 and 10. Count distinct per-instance markers. Keep snapshots
in memory and save only aggregate counts outside Git. On the Ultra,
report creations separately because the device log cannot measure
retention. See [the results](../../../website/docs/platforms/scenegraph-coverage.md#returning-to-a-replaced-page).

## Settled geometry in Hosanna

In Edge the two accepted grid-rect references match all 861 records each,
including the leading signed zero in the translated LayoutGroup child.
After a row edit, compare the same item's component scope, dimensions and
focus fields. The banner removal, empty row and grid population checks
match 26, 25 and 38 selected records respectively. The three short-row
checks match all 29 destinations, the ordered movement fields and both
HD border rectangles. The reference engine still differs on those borders.

For focused checks, run `npx vitest run WebSGCollection.test.ts WebSGGridMotion.test.ts`
and `node test/brs-preview/run.mjs` after building Tools. Two independent
Ultra 4850X checks on OS 16.0.4 guide these tests.

- **Visible columns at FHD.** Start with a 600-wide RowList and 200-wide
  cells. Right four times puts the center at x 500. Down into a row of
  150-wide cells reaches index 3. With width 100 it reaches index 5 at
  zero spacing or 4 with gap 20. Width 140 with gap 20 lands on 2 because
  the next cell extends beyond x 600. Returning Up reaches 3 in that case.
  Check the clipped pixels separately from the linear slot positions.
- **PosterGrid captions.** Use 512 × 288 posters at (130,160), 20 units
  between cells, two columns and five rows. With one default caption
  line the row pitch is 352 HD or 362 FHD. Right then Down focuses item
  3 at (532,0) in the grid. Its outer border in the scene is
  [655,153,526,346] HD or [651,149,534,364] FHD. The 23-unit allowance
  plus 21 HD or 31 FHD per line agrees with the [caption traces][captions].
  Zero lines reserve no extra space.

## Grid rectangles · Roku OS 16.0.4

Match resolution, case, state, node and part in order. Per resolution,
40 cases span 58 states and **859 measurement lines** between boot and
done. In the saved engine comparison, 817 match verbatim. Three more match numerically (`lg_*` child `b`
translation x −0 vs 0). The same 39 lines differ at both resolutions.
Count each measurement once across its coordinate spaces.

| Case and differences | Roku in design units | Engine |
| --- | --- | --- |
| `mg_2x2` (3), `mg_tracks` (4) | Slots 200×50, or tracks of widths 150/80 and heights 60/90 | Component size 100×100 |
| `mg_hidden` (3), `mg_scrolled` (8) | Hidden slots retain 100×100. After jumping to 4, item 0 is 300×60 at y −280 and item 3 at −70 | Hidden and missing cells return empty rects. Item 0 is 100×100 at y 104 HD or 116 FHD |
| Six `ml_*` cases (16) | Populated items and focus slots measure 300×60 | 100×100 |
| `zr_base` (5) | Both own rects start at (100,100) with scene dimensions. After jumping to [1,2], row 0 and its second cell have y 360. Cell 1_2 has x 0 | Own size 0×0. Row and cell y 396 HD or 414 FHD. Cell 1_2 has x 240 |

**34 differences share one cause.** [The engine][parts] reads the drawn
component's cached bounds for flat grids. Compute the layout slot even
offscreen. Test the grid extent separately. Both runs give `mg_2x2` a
parent rect of (78,78,464,200) HD or (78,78,464,218) FHD including final
spacing and the [36/54 allowance][extent]. In `zr_base/s1`, both give
`focusItem` x 240 even though Roku gives `item1_2` x 0.

Use the 120 `rl_*`, 544 `x_*` and 41 `a_chain` agreements as controls.

- Jump to [0,5] in the 600-wide RowList. Floating focus puts the item at
  x 480 and cell 0_0 at −120. Fixed and fixed-wrap give 0 and −600.
  After [3,7], row 0 retains its x offset. Missing cell 2_5 gives
  (0,−120,0,0) in `x_float`. Vertical floating adds 120 to both the
  focused y and this missing cell's y.
- Check `a_chain` MarkupGrid item 1. Its sub-rect is (120,0,100,100),
  local (0,0,100,100), relative to g1 (130,90,50,50) and scene
  (230,140,50,50). An unrelated ancestor returns the sub-rect.

### Refresh targets

Use `manifest-hd` for HD or `manifest` for FHD with unchanged source,
components and packaged poster. Require matching boot resolution and
every line through the named stop. [Scripted waits][waits] exclude
launch, rendering and logging overhead.

| Last complete measurement | Lines including boot | Minimum wait | Check |
| --- | ---: | ---: | --- |
| `mg_2x2/s0/g/focusItem` | 11 | 4.4 s | Five agreeing `mg_base` records and three genuine slot differences |
| `mg_hidden/s0/g/focusItem` | 26 | 8 s | Visibility and focus-feedback independence |
| `x_float/s2/g/item5_9` | 264 | 34.4 s | Two jumps, row memory and off-window geometry |
| `done` | 861 | 71.6 s | All states including ZoomRowList, transforms and LayoutGroup |

Use the [reviewed refresh path](refresh.md#grid-rectangles) for
`grid-rect-probe-hd` and `grid-rect-probe-fhd`. The shorter stops above help
diagnose a failed run. Only the full trace through `done` can become a
reference. In [both Edge previews](README.md#replay-in-microsoft-edge),
report unvisited states and unsupported calls such as `sceneBoundingRect`.

## Moving focus outlines

The January 1, 2027 replay compared [three offline controls](gallery.md#capture-matching-journeys)
on an Ultra 4850X (OS 16.0.4, 1080p display and 1280 × 720 scene) with
Hosanna `317035d915` and brs-engine 2.7.4 with brs-scenegraph 0.7.4 in
Edge 159.0.4402.72. Start from the original Roku examples at
`35f8dcb7`. Use identical local feed and image substitutions on each
target. The gallery retains the full control SHA-256 and the original
score separately. Follow [Device Deck setup and release](refresh.md)
on `ms`. Never commit captures or private endpoint files.

For the longer diagnostic replay, let the scene settle. On AdvancedRowList,
press Right 1,080 ms before the sequence to enter the row. Send taps
Right, Left, Right, Left, Right, Left at 0, 755, 1,490, 2,260, 3,085 and
3,840 ms. Reverse Right at 4,750 with Left at 4,890. Send Right at 5,715,
Down at 6,480 and Up at 7,260. Hold Down at 8,150 and Right at 10,150
for 1,200 ms each. Interrupt Left at 12,150 with Select at 12,285.
Use Roku ECP keypress and 60 ms Edge taps. The largest observed dispatch
offset from schedule was 3 ms. Align once on the first horizontal motion.
This alignment cannot measure key latency.

Decode every frame at native size. On the HD grayscale plane inspect
x = 20…1259 and y = 80…634. Find runs of at least 154 pixels at levels
174 or higher. Pair horizontal bars with endpoints within 6 pixels
of the widest run. Require both upright edges to span over 85% of the
height. Check width, height and stroke against independent stills.
The HDMI feed shifted the top edge down one pixel relative to the
Ultra screenshots. Exclude the menu before entering AdvancedRowList.
All frames after entry had a detectable outline.

| Control and ZIP prefix | Outer box on Ultra and Hosanna at first focus (x, y, width, height) | brs-engine box | Right landing x on Ultra, Hosanna, engine |
| --- | --- | --- | --- |
| GridPanelExample `25f3657c73` | 123, 152, 526, 346 | 125, 152, 522, 349 | 655, 655, 657 |
| PosterGridExample `f09e0881f1` | 123, 153, 526, 346 | 125, 151, 522, 349 | 655, 655, 657 |
| AdvancedRowList `0bacdaeea5` | 517, 134, 210, 210 | 520, 137, 204, 204 | 717, 717, 720 |

In the extended replay, use the latest Edge compositor frame at each
60 Hz boundary. Compare to 15 fps HDMI. Time the six isolated taps
from the first sample more than 4 px from rest to the first within 1 px
of landing. The table gives the median in ms and the furthest horizontal
edge on the 140 ms reversal. Each triple lists Ultra, Hosanna, brs-engine.

| Control | Median visible travel (ms) | Peak left edge x on reversal | Repeated intermediate samples |
| --- | --- | --- | --- |
| GridPanelExample | 333, 283, 283 | 562, 535, 657 | 4, 0, 0 |
| PosterGridExample | 367, 283, 267 | 550, 537, 657 | 5, 0, 1 |
| AdvancedRowList | 333, 267, 250 | 664, 672, 720 | 4, 0, 0 |

Sample every seventh pixel in the y = 80…639 band. Count a repeat when
x stays unchanged during travel and fewer than 50 sampled pixels change
by more than 20 gray levels. Gaps between new positions reached 200 ms on HDMI.
The capture cannot distinguish a missed source frame from a held image.
Each position has about 67 ms HDMI or 17 ms Edge sampling uncertainty.
The gallery uses a separate shorter journey and 40 ms Edge samples.
Never stretch a browser animation to match repeated HDMI images.

- A snap has one transition without intermediate positions. Sparse
  footage alone cannot prove one. A fixed vertical outline with tiles
  scrolling beneath it is expected. The moving horizontal stroke
  measured 5 px on Ultra and Hosanna and 7 px on brs-engine.
- AdvancedRowList logged 16 focus and selection events. The Ultra and
  Hosanna agreed in order, including the intermediate row 1 and final
  row 4 during the Down hold. The reference reached row 3 and repeated
  the last-column callback on the Right hold. GridPanelExample and
  PosterGridExample printed no focus callbacks. MarkupGridExample turned
  off its outline in favor of custom feedback.
- Isolate RowList and MarkupGrid with 3 × 3 and 5 × 5 HD content, a
  180 × 100 tile and 20 px gaps. Hold once with zero, one, two and
  three more cells available after the first landing. Observe
  `currFocusRow`, `currFocusColumn`, `scrollingStatus`, focus and
  selection. The Ultra eased over one pitch in about 333 ms, then
  accelerated once across the remaining cells after the pause. A hold
  directly into an edge emitted the landing on release only. The two
  diagnostics matched all 116 ordered discrete events in Hosanna.
- The unchanged TargetGroup controls use a different owner. With the
  extended keys, FloatingFocusWrap selected 4 on Ultra and Hosanna, 2
  on brs-engine. TwoRowFixedFocus selected 0 on the Ultra and brs-engine.
  Hosanna reported `itemSelected = -1` before and after this grid change.

## [Grid focus motion][focus] · HD, Roku OS 16.0

Match numbered steps and grid over 72 actions. **52 of 56** `itemFocused`
events agree. All four grids reject the third Right at the edge.

| MarkupGrid / PosterGrid steps | Roku | Engine CLI |
| --- | --- | --- |
| 26 / 62, two Downs 150 ms apart with wrapping | 10 → 1 | 10 → 13 |
| 27 / 63, hold Down for 1.2 s | 1 → 13 | 13 → 7 |

The upstream CLI holds a keypress for 300 ms. Recheck the double press
with explicit releases. Repeat the hold from identical starting positions.

- First floating MarkupGrid Right, timed between `scrollingStatus` edges,
  takes 356 ms on Roku and 352 ms in the engine. Roku clears old item
  focus, emits `itemUnfocused`, then direction, lands the column at +337 ms
  and publishes new focus before scrolling ends.
- Jumps have no scrolling pulse. Roku sends focus callbacks before the
  writer logs its return, the engine after. Skipped Down still pulses.
  Roku sends direction `down` after the falling edge on all four grids,
  the engine before landing.
- Step 13 at row 0.48, column 1.55 gives item 2 focusPercent 0.52 on
  Roku. At row 0.48, column 1.57 the engine gives 0.30 using an
  [axis product][percent]. Refresh diagonals and interrupted steps at
  matched progress before generalizing.
- Check initial row/column callbacks (eight zeros only on Roku), extra
  engine `itemUnfocused=-1` on entry, `focusRow`/`focusColumn` (arrays vs
  scalars) and `wrapDividerHeight` (36 vs 24). Capture FHD separately.
  A full HD trace takes about 158 s.

## [RowList motion rectangles][motion] · Roku OS 16.0.4

The manifest declares FHD. Neither trace confirms scene resolution. All
11 ordered key prompts yield the same final rectangles. **Six openings
differ** for cell 0_0.

- Right and Left (3, 4, 9, 10) start at x 490 and 164 respectively on
  Roku. The engine already reports 164 and 490. Horizontal movement
  animates even with skip. Focus publishes before the falling edge.
- Instant Up and Down (8, 11) open at y 0 and −494 on Roku, using new
  row tops with the previous label band. The engine opens at −530 and 36.
  Roku publishes `rowItemFocused` twice after scrolling ends, the engine once.

Check each [axis callback][row] at its own progress. For this fixture
add `36 − 566p` for row p in [0,1], or `−530 − 124(p − 1)` in [1,2],
to row tops 0, 530, 690 and 1220. Subtract `326 × currFocusColumn` from
row 0's x positions 490 and 816 during slides. All five rects per callback
fit within 0.005 design units for 166 Roku callbacks (one initial) and
200 engine callbacks. Check paint separately. In the 1920×1080 rest JPEG
the banner at x 500 starts at y 674. Subtract the list's y 144 to get
530, **36 above** the reported 566.

## [Hero grid][hero] · FHD, Roku OS 16.0

Only Roku has a trace and four frames. Replay the 20 keys against both
previews and check 21 focus events including entry. Fitting rows preserve
the [indicator slot][slot]. Down twice from [3,2] reaches [5,2], Up three
times reaches Drama [2,0], then Down re-enters at [3,0]. Down from [5,3]
clamps to [6,2]. Capture other focus styles separately.

The JPEGs are 1280×720. Scan row 200 and column 200 for the outermost
white border pixels (all RGB channels ≥170). Outer bounds start at (102,125).
Hero → Action, Action → Drama, Drama → Grid and Drama at rest measure
751×346, 266×321, 266×217 and 266×366 pixels respectively. Remove 8 pixels
per edge and multiply by 1.5 for approximate FHD item sizes. Compare
[ring interpolation][slot] at matching row progress and the fixed top edge.
Only the rest frame shows the [counter][counter]. Refresh at native FHD.

## Implementation boundaries

Keep geometry and navigation in [WebSGCollection][collection] and expose
rect methods through the [preview bindings][bindings]. [Separate layout
reads from paint][layout] so queries neither instantiate hidden RowList
cells nor advance animations. The [frame clock][clock] adapts the [per-axis
model][axes] to update visible cells and the incoming row. Compare input
latency and frame cost during hold, reverse and OK before and after changes.

Check LabelList and TimeGrid navigation separately. The [3930X OS 16.0
hierarchy][hierarchy] records both under ArrayGrid and ZoomRowList under
ItemScrollerBase. Keep direct JavaScript and share calculations locally.
Importing the interpreter or CollectionView would add runtime cost and
couple preview nodes to a different focus model. Leave production Roku
unchanged. Adapted code must retain the [MIT notice][license] for Marcelo
Lv Cabral and Sean Barag.

## Reproduce from the catalog

Use Bash or zsh and the [metadata checkout](README.md) as `$reference`.
These commands read pinned Git objects offline. Inspect the linked device
JPEGs separately. Leave upstream drivers, captures and apps outside Git.

```bash
BRS_ENGINE_CHECKOUT="$reference" node --test test/brs-preview/conformance/catalog.node-test.mjs
arraygrid_trace() {
  git --no-replace-objects --no-lazy-fetch -C "$reference" cat-file blob \
    "187104278b5f98eff0e6e0b363f65935812a1158:test/simulator/probes/$1-probe/$2.txt"
}
for resolution in hd fhd; do
  printf '%s\n' "$resolution"
  paste <(arraygrid_trace grid-rect device-trace-$resolution) \
        <(arraygrid_trace grid-rect engine-trace-$resolution) |
    awk -F '\t' '$1 != $2 { split($1,k,"[|]"); delta[k[2]]++ }
      END { for (name in delta) print name,delta[name] }' | sort
done
arraygrid_landings() {
  arraygrid_trace grid-focus-motion "$1" |
    awk -F '[|]' '$4=="step" { step=$5 } $4=="lf" && $5~/[.]itemFocused=/ {print step,$5}'
}
paste <(arraygrid_landings device-trace-os16.0) <(arraygrid_landings engine-trace) |
  awk -F '\t' '$1 != $2 { print; differences++ } END {print NR, "landings,", differences, "differences"}'
for source in device-trace engine-trace; do
  printf '%s\n' "$source"
  arraygrid_trace rowlist-motion-rect "$source" |
    awk -F '[|]' '$3=="await" { move++ } $3=="field" && $4~/^currFocus/ { samples++; next }
      $3=="field" { split($4,v," "); print move+0,v[1],v[2] } END {print "axis samples",samples}'
done
arraygrid_trace rowlist-hero-grid device-trace-os16.0
```

[upstream]: https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes
[captions]: https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/postergrid-captions-probe
[rect]: https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/grid-rect-probe
[focus]: https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/grid-focus-motion-probe
[hero]: https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/rowlist-hero-grid-probe
[motion]: https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/rowlist-motion-rect-probe
[waits]: https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/grid-rect-probe/source/main.brs#L7-L17
[hierarchy]: https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/group-subtype-hierarchy-probe/device-trace.txt#L7-L14
[parts]: https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes/ArrayGrid.ts#L1755-L1821
[extent]: https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes/ArrayGrid.ts#L2639-L2654
[percent]: https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes/ArrayGrid.ts#L1051-L1086
[axes]: https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes/ArrayGrid.ts#L825-L980
[row]: https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes/RowList.ts#L770-L900
[slot]: https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes/RowList.ts#L1498-L1535
[counter]: https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes/RowList.ts#L1811-L1822
[layout]: https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/docs/scenegraph-layout-passes.md
[license]: https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/LICENSE
[clock]: ../../../src/hosanna-bridge-targets/web/sg/WebSGGridMotion.ts
[collection]: ../../../src/hosanna-bridge-targets/web/sg/WebSGCollection.ts
[bindings]: ../../../src/hosanna-bridge-targets/web/preview/scene.js
