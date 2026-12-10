# Native Effect reference

This BrightScript/SceneGraph host opens a fully native button gallery by default.
It also contains hybrid shadow comparisons, the original four geometry recipes
from **Poster Effect Config**, and the larger Effect Recipes comparison. It uses
no Hosanna runtime or remote services.

Reserve the Roku through the project's Device Deck workflow first. From an
installed Hosanna app/tools directory, deploy this source with the supported
native runner and normal private Roku development credentials:

```sh
npx hst roku:run --ip <reserved-device-ip> \
  --source-root <hosanna-ui>/test/roku-effect-native/app --log-output
```

## Fully native buttons

The default scene (also `dev?fixture=native-buttons`) renders every button face,
border, bevel and shadow from Rectangles and Effects. Text uses native Labels.
The arrow uses three rounded, rotated Rectangles instead of an icon image.
This path creates no Poster or MaskGroup, loads no image URI, and has no image
fallback. Unsupported/forced-off effects show a disabled message.

- D-pad selects a gallery tile; OK opens the two native shadow comparisons.
- Play cycles linear/radial shadows in the native gallery; in a comparison it
  toggles the bevel. Rewind retains the authored/diagnostic/off/shadow-only modes.
- Forward switches between native-only and hybrid views while retaining the
  selected style. The hybrid view has six panels, with fully native candidates
  in panels 3 and 6 beside the existing image-based candidates.
- Back returns to the gallery; resize and background controls remain available.

`native-shadows.json` contains only authored style data and Effect settings,
without compiled shapes, masks or image paths. Prepare it independently of
Hosanna Tools, Sharp and all rasterization:

```sh
node test/roku-effect-native/generate-native-fixture.mjs
node --test test/roku-effect-native/native-fixture.node-test.mjs
```

For an image-free device proof, deploy only these files with the existing runner:

```sh
npx hst roku:run --ip <device-ip> \
  --source-root <hosanna-ui>/test/roku-effect-native/app \
  --files manifest source/main.brs components/NativeButtonShadowScene.xml \
    components/ButtonShadowScene.brs native-shadows.json
```

This minimal package opens native mode directly. Forward reports that hybrid
data is unavailable. The full host includes both modes. `NATIVE_BUTTON_AUDIT`
records count Rectangles, Effects and image/mask nodes for each native candidate
and the entire native-only gallery/comparison. The image/mask count must be zero.

The native glass candidates restore the fixture's known flat or striped backdrop
using rounded Rectangles before applying the translucent fill. This preserves
the authored alpha and avoids self-shadow inside the face. It uses no masks,
but remains a controlled backdrop experiment rather than arbitrary backdrop
sampling or blur. Soft/inset shadows, system-font differences, and the
rectangle-built arrow remain visual approximations of Figma.

The native-only package was deployed successfully to the 3820EU Stick with no
image files included. All nine native presets and the gallery audit reported
`imagesOrMasks=0`. The isolated fixture test runs without rasterizer dependencies
and verifies that the resulting JSON contains no image/mask dependencies.

## Original Effect parity fixture

Cold-launch `dev?fixture=parity` for the original scene. Its top row contains a
Poster, asymmetric Rectangle, pill and circle. The lower
row contains four independent rounded Posters for a visual reference. It is
not a collection virtualization implementation; the Hosanna rig tests that path.

- Read `Effect.supported` in the label and `EFFECT_PARITY` console records.
- OK cycles the first Poster through asymmetric, removed and rounded effects.
- Down clears and reassigns its URI with `shaderCompatible` already enabled.
- Compare the same corners, fill and border positions against the Hosanna rig.

Capture the initial, asymmetric and removed states. Identify firmware, model
and whether evidence came from HDMI capture or Roku's developer screenshot.
Keep captures outside tracked source and use the project's evidence compression
command before sharing them. Release the reservation when finished.

Cold-launch `http://<reserved-device-ip>:8060/launch/dev?fixture=recipes` with
an ECP POST to open the separate **Effect Recipes** scene. Its `recipes.json`
matches `effectRecipeFixtures` in the Hosanna rigs app. Left/Right selects one
of 22 generated-reference/Effect comparisons; OK moves the Posters in the final
fixed-viewport control. See [recipe results](../../docs/ui/roku-effect-recipes.md)
for source inputs, native observations and approximation limits.

## Button shadow comparison

Deploy this same host, then cold-launch the new scene:

```sh
curl -X POST 'http://<device-ip>:8060/launch/dev?fixture=shadows'
```

The scene opens a three-column gallery showing eight Figma button/surface variants
and one explicit translucent-shadow probe together, including the arrow action
nested in the supplied offer-card design.
D-pad chooses a tile; OK opens its comparison; Back returns to the same tile.
Play cycles linear, radial and Poster shadows across the gallery, * forces the
image fallback, and Replay switches light/dark backgrounds. Rewind cycles the
shadow visibility modes described below. Gallery previews use a uniform 0.72
scale to fit all nine on screen.

Each hybrid comparison has six panels: (1) combined surface/shadow image,
(2) native linear shadow plus surface image, (3) fully native surface and linear
shadow, (4) separate shadow/surface Posters, (5) native radial shadow plus surface
image, and (6) fully native surface and radial shadow.
The image panels use local, precompiled assets; there is no runtime bitmap drawing.
The image baseline is **not** a Figma export or an exact Figma reference.

Left/Right selects a surface fixture.

| Preset | Surface |
| --- | --- |
| `feed-glass-pill` | Feed glass pill |
| `follow-primary-pill` | Follow primary pill |
| `watch-glass-pill` | Watch glass pill |
| `host-glass-surface` | Host glass surface |
| `watch-full-video-dark-pill` | Watch full video dark pill; authored outer shadows are disabled |
| `follow-rounded-button` | Follow rounded button |
| `offer-glass-surface` | Offer glass surface |
| `offer-arrow-button` | Offer arrow action, using the original Figma right-arrow icon |
| Rig-only probe | Translucent blue glass: 30% fill, y=12/blur=20 outer shadow over coloured stripes |

In the comparison:

- OK toggles original/fitted width and 688 px to expose nine-patch stretching.
- Up forces the image fallback, including on an effects-capable Roku.
- Down toggles light/dark panel backgrounds to expose alpha and edge differences.
- Play toggles the native bevel/glow approximation on the three candidate panels.
- Rewind cycles authored shadows, 4x diagnostic opacity, outer shadows off and
  shadows only. The diagnostic modes are labelled and do not change Figma inputs.

The 4x mode makes low-alpha shadows easier to inspect on a TV. It multiplies only
outer-shadow alpha (clamped at 1), retaining the original offset, blur reach,
colour and geometry. Shadows-only also hides surfaces, highlights, labels and
icons, so the three approximations can be judged independently. The authored
dark video pill still has no outer shadow in every mode.

Each candidate checks both the Rectangle's `effect` field and `Effect.supported`.
When unsupported or forced off, the hybrid candidates use a separate shadow
Poster plus the surface Poster, with no native shadow or bevel Effects. Fully
native candidates show a disabled message and never fall back to images.
The baseline always stays visible in the hybrid comparison.
`BUTTON_SHADOW` logs identify the preset and modes; asset failures log
`BUTTON_SHADOW_ASSET_FAILED` with the Poster ID and URI.

`shadow-source.json` records Figma node dimensions, resolved colours and the full
original effect stacks read on 5 November 2026. The host/offer surfaces are uniformly
scaled to fit their panel; the preset name appears on screen. This is a
surface experiment: portrait/artwork, content layout and exact font matching are
outside its scope. Labels use native system fonts.
The arrow SVG is a local Figma asset under `assets/offer-arrow.svg`; regeneration
rasterizes it to a 96 by 96 PNG for the native Poster, retaining its original
16 px inset inside the 128 by 128 surface.

The ninth preset is deliberately separate from the Figma references. Its striped
backdrop makes transmitted colour visible through a 30%-opaque blue surface.
For the three candidates, a MaskGroup restores this known backdrop inside the
surface before applying the transparent surface image; the shadow stays outside
it. Normal and wide masks come from the existing shape compiler. This controlled
backdrop composition proves the visual treatment only; it is not a general
backdrop-sampling implementation. The unmodified toolchain baseline demonstrates
the existing interior-darkening limitation alongside it.

Important visual limits to judge on hardware:

- Effect gradients approximate outer falloff, not Gaussian blur. Linear gradients
  retain hard side edges; radial gradients produce an elliptical falloff. The
  linear candidate extends through the blur reach and starts its fade at the
  exposed surface bottom; its earlier fade was mostly hidden behind the surface.
- Two gradient borders approximate the bright top/bottom and shaded side insets,
  preserving their separate widths but approximating their curved falloff. Soft white inner
  highlights use an overlaid gradient, not an inset blur shader.
- The current shape compiler skips inset shadows. Therefore the image baseline
  and forced fallback omit those highlights. The native bevel can also be shown
  with a shadow Poster to evaluate the hybrid approach.
- Backdrop blur is omitted in all panels. Transparent fills remain transparent.
  The compiler's shadow is drawn behind the translucent surface, while these
  Figma references request `showShadowBehindNode=false`; judge interior darkening
  as well as the outer edge. Do not claim exact glass parity from this baseline.

### Generated image fixtures

The 40 PNGs in `app/images/shadow-comparison/` are generated runtime inputs
for the hybrid comparisons. They are ignored by Git. The tracked inputs are
`shadow-source.json`, `shadow-effect-fixtures.mjs` and `assets/offer-arrow.svg`.
Hosanna Tools produces the surface/reference/shadow images and normal/wide
translucency masks; Sharp rasterizes the arrow SVG.

Generate the standalone host's fixtures before deploying with a direct `hst`
command, or use the app command that generates them before invoking the runner:

```sh
npm --prefix test/roku-effect-native run generate
npm --prefix test/roku-effect-native run run:roku -- --ip <reserved-device-ip> --log-output
```

The private Hosanna rig generates and copies these inputs to its ignored
`assets/images/rigs/button-shadows/` directory through
`npm --prefix rigs run assets:button-shadows`. Its generation, build, browser
launch, asset precompile and boundary-test commands prepare the fixtures
automatically. Disposable regression hosts generate their own copies after
installing dependencies, so parallel jobs do not share raster output.
Native-only candidates consume none of these images. Device captures remain
outside tracked source and are attached to the PR.

This script delegates rasterization and nine-patch geometry to
`generation.shapes.compile`; it does not implement a second shape compiler.
Framework `Shape` is unchanged until the native experiment is reviewed.

Validated on 5 November 2026 on a Streaming Stick 4K (3820EU), OS 16.0.4 build
853, with `Effect.supported=true`. All nine presets were captured through Roku's
developer screenshot endpoint. Normal/wide sizing, forced image fallback,
dark/light backgrounds and bevel removal/restoration were exercised. The final
device compilation and these interactions produced no warnings, runtime errors
or asset-failure records. Unsupported hardware was not available; fallback was
tested using the explicit override on the supported device. No performance or
fleet qualification is implied.

Fixture checks verified the compiled references, nine-patch guides, normal/wide
transparency masks, original icon and byte-identical regeneration. BrighterScript package
validation passed with its outdated unknown-node diagnostic `BS1128` filtered
in a temporary configuration; the real Roku compiler accepted Effect directly.
Gallery navigation, opening comparisons, returning to the selected tile, shadow
method cycling and gallery fallback/background controls were exercised on device.

Shadow visibility was checked against developer screenshots. In the original
two-column gallery, the authored Follow shadow was about 4/255 darker than its
light background eight pixels below the surface; 4x diagnostic opacity raised
that to about 16/255, and shadows-off measured zero. Shadows-only confirmed that
the PNG layers were present and the earlier linear fade was hidden under the
surface. These are diagnostic visibility samples, not Figma parity tolerances.
At authored opacity in the full comparison, the corrected linear candidate
measured about 9/255 darkening ten pixels below Follow, versus zero before the
fade adjustment. Translucent-probe captures retained distinct stripe colours
inside the surface, unchanged when outer shadow opacity increased to 4x.
Normal/wide mask geometry, forced image fallback and all four visibility modes
were also checked on the Stick.

Roku's [Effect API reference](https://developer.roku.com/dev/docs/effect)
requires OS 16 and shader support. This host also opens on older firmware and
shows the unstyled content when `effect` is unavailable. Effect rounds individual
Posters/Rectangles; it is not an arbitrary-shape mask or a child clipping group.
