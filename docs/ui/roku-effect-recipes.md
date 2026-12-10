# Poster Effect recipe proof

The **Poster Effect Recipes** screen uses the same `effectRecipeFixtures` as the
independent BrightScript host. Both show the current generated reference on the
left and an Effect candidate on the right. Previous/Next changes the recipe;
Move to midpoint exercises the fixed Shorts viewport. The native host uses
Left/Right and OK instead.

## Results on 2 November 2026

Reference device: Roku Ultra 4850X, Roku OS 16.0.4 build 842, `Effect.supported = true`. Evidence was captured through
Device Deck's HDMI input at 1280 × 720 from a 1920 × 1080 authored scene.

“Exact” below means the recipe's geometry, stops and compositing are expressible
with Effect. Raster and shader antialiasing can differ at edges. The journey
compares interior samples within each target, not absolute browser/HDMI RGB:
the capture path changes colours. This is a functional proof on one GPU and
firmware, not a fleet or performance qualification.

| Cases | Appearance | Result |
|---|---|---|
| Config rig | Rounded/asymmetric Posters, Rectangle, pill, circle; configured focus and pooled cells | Exact geometry; style changes, removal, scroll/rebind and field reset exercised |
| 1 | Full-card transparent scrim over a rounded Poster | Exact: remap the old 168 px fade to stops `0, 152/320, 1` on a 570 × 320 Rectangle with the same radius 40 |
| 2–3 | Header fade, schedule live glow | Exact linear-gradient recipes, including transparency and authored stop ranges |
| 4 | Independent fill and 12 px border | Exact: inset content by 12, reduce radius from 40 to 28, and draw an outside border with padding 0 |
| 5 | Alpha, stops, angle, padding, scale | Native-reference controls; lower bars compare ordinary source-over layers against Effect at alpha 0, 0.25, 0.5 and 1 |
| 6–12 | Seven outer-shadow geometries | Approximate only: hard translated layers omit blur. Keep the generated shadows for exact appearance |
| 13 | Authored inset-only shadow | Unsupported by Effect. The pinned publication compiler also omits inset shadows, so agreement with its PNG does not prove authored-intent parity |
| 14–17 | Launch radial/mesh, anchored/floating | Approximate only: preserve circle bounds, independent fill centre/radius and opacity; omit the 28.8 px Gaussian blur |
| 18 | TV linear background | Exact for this four-stop recipe |
| 19–21 | TV soft-orbit, onboarding-orbit, header-glow | Approximate only: no Gaussian blur. Optional outline artwork was disabled on both sides to isolate the gradient comparison |
| 22 | Moving Posters inside a stationary rounded viewport | Unsupported replacement: rounding each Poster moves the corners with the content. Keep the fixed MaskGroup |

The outer-shadow controls cover `(y, blur)` values `(4,4)`, `(8,14)`, `(8,4)`,
the two-layer `(4,4)+(4,8)`, `(4,8)`, `(8,20)` and the `(16,28)` shadow on the kids' button fixture.
All have zero x offset and spread. Mixed recipes retain their authored inset
inputs in the fixture; neither the Effect candidate nor the pinned generated
Roku reference renders those inset shadows. WebSG's separate CSS shape renderer
must not be used to claim that Effect supports them.

## Native details that affect a migration

- Check both the node's `effect` field and `Effect.supported`. Keep an existing
  rendering fallback on earlier firmware or unsupported GPUs.
- Prepare Poster `shaderCompatible` before assigning its URI.
- Gradients drawn on borders replace the border colour. WebSG now leaves the
  gradient's transparent portions transparent instead of filling them with the
  solid border colour.
- Rectangle transforms use SceneGraph's `scaleRotateCenter` and radian rotation;
  the simulator uses the same origin and conversion.
- Negative border padding overlaps the fill on this firmware and adds their
  colours. The generated-stroke replacement uses inset content with padding 0.
  Negative-padding compositing is not asserted as portable WebSG parity.
- The observed four-corner order is TL, TR, BR, BL; the current Roku reference
  describes a different order. Native `gradientRadius` defaults to `[0.5, 0.5]`.
- Effect accepts at most eight gradient colours. Check the number of stops before migrating a recipe.
- Effect does not provide blur, inset/drop shadows, arbitrary path masks, child
  clipping or an Effect field on Video. Existing video-corner chrome and fixed
  viewport masks remain separate concerns.
- A native fixed viewport uses both `MaskGroup.maskSize` and `clippingRect`.
  The mask alone does not clip all content outside its bitmap bounds on this
  firmware. The control keeps the same explicit clip on both implementations.

## Fixture provenance and replay

The authoritative inputs are `effectRecipeFixtures` in
`rigs/assets/meta/app.config.json`; `test/roku-effect-native/app/recipes.json`
contains the identical fixture for the host without Hosanna. Runtime style keys
resolve through `theme.effects`. Every reference asset is reachable from these
fixtures. These PNGs are deterministic reference inputs, not captured evidence.

Shapes were compiled with Hosanna Tools 3.32.0 `compileShapes`, preserving its
9-patch dimensions and translation/size offsets. Inputs are recorded in each
case's `source` field. The reference bitmaps cover scrims, fades, glows and
background gradients with the recorded inputs, rasterized with Sharp 0.33.5.
The fixtures retain the generator version and numeric inputs for review.

No production appearance, publication pipeline or generated asset was removed.
Framework ownership stays in the existing Image/Rectangle, fragment provider
and WebSG owners; the fragment documentation records the new style interface.

Run all three registered journeys:

```sh
npm --prefix test/rigs run test:journeys:web -- scenegraph/poster-effect.test.ts
```

For the native host, follow its README and cold launch `dev?fixture=recipes`
after installation. For the Hosanna Roku app, launch with
`defaultSpringboardRig=Poster Effect Recipes`, `appConfig=roku` and
`noAutoOpenLastScreen=true`. Record model, firmware, source revision and capture
method with any new evidence. Keep the exclusive device lease throughout the run.

Sources: [Roku Effect](https://developer.roku.com/dev/docs/effect),
[Rectangle fields](https://developer.roku.com/dev/docs/rectangle),
[Effect and child clipping](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-core-concepts-effects).
