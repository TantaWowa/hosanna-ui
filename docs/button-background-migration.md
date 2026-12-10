# Button background migration

Button renders a configured native/hybrid FragmentView, a single Rectangle/Effect, or Image. It no longer imports or creates Shape, and no longer accepts `backgroundShapeStyleKey`.

## Application configuration

Replace each Button `backgroundShapeStyleKey` (including focused, selected and disabled states) with `backgroundImageStyleKey`, pointing to a generated descriptor under `theme.buttonBackgrounds`:

```json
{
  "uri": "pkg:/assets/images/button-backgrounds/example.9.png",
  "translationOffset": [-20, -12],
  "sizeOffset": [40, 40]
}
```

The descriptor comes from the existing Hosanna Tools shape compiler. Author the recipe under `theme.shapes` with `delivery: "embedded"` and reference its generated record rather than committing a URI or raster:

```json
{
  "theme": {
    "shapes": {
      "buttonNormal": {
        "kind": "roundRect", "cornerRadius": 40,
        "fillColor": "#0646A5FF", "delivery": "embedded"
      }
    },
    "buttonBackgrounds": {
      "buttonNormal": {
        "uri": "~theme.compiledShapes.buttonNormal",
        "translationOffset": "~theme.compiledShapes.buttonNormal",
        "sizeOffset": "~theme.compiledShapes.buttonNormal"
      }
    }
  }
}
```

Button renders the generated PNG using Image, applies the compiler offsets outside its logical bounds, and uses white tint to preserve the baked colors. Ordinary `backgroundUri` buttons continue to work.

Optionally set `backgroundRectangleStyleKey` to a Rectangle control style. Button passes its current view status to that Rectangle. With both properties configured, it checks the Rectangle effect field and Effect.supported, uses Effect when available, and otherwise uses the image. For layered shadows and bevels, set `backgroundFragmentStyleKey` to an existing fragment style. Button supplies `itemContent.width` and `itemContent.height`, the logical background bounds, and its current viewStatus. The fragment uses the existing data/computed/status bindings to size layers and show focus. It takes precedence over the single Rectangle style when Effects are supported, and otherwise selects the full generated image descriptor. Keep decorative fragments noninteractive. Supply an image descriptor for every state that needs an older-device fallback.

The native proof fragment contains only Rectangles with Effect styles. Hybrid fragments can combine native gradient shadows with a surface Poster and native bevels. Set only the image descriptor where a baked appearance is preferred. Gradients approximate shadow falloff and inset highlights; this API does not provide native blur or backdrop sampling.

## Generating assets

The rig's existing `.hosanna-tools/run.json` enables the AppConfig compiler in `hst run` / `hst build`. `hst app-config:compile` resolves the source recipes, writes deterministic nine-patch PNGs beneath the ignored generated package's `assets/generated/shapes/`, and writes `theme.compiledShapes` URI/translationOffset/sizeOffset records. Hosanna Tools serves/stages that package for the browser and Roku. No application rasterizer, copying script or toolchain change is needed.

Each `~theme.compiledShapes.<key>` field reference selects the matching field from that generated record through the existing AppConfig resolver. The 17 Button recipes use embedded delivery so both targets load the same packaged images. The browser loader retains this build-generated metadata when adding native Shape fields. Hybrid fragment surfaces reference `~theme.compiledShapes.pr1551FollowSurface` as well. Generated PNGs and hash-based metadata are not committed. These source recipes and image-generation tooling do not require the Button to instantiate Shape or HSShape.

## Compatibility and scope

This is a configuration/API migration, not automatic compatibility with old backgroundShapeStyleKey configurations. Migrate code-driven Button props and effective published configurations before adopting this framework revision. Keep the prior SDK/config pair until that migration is complete. No application or published configuration is changed by this framework branch.

All framework rig Button callers are migrated. Standalone Shape/HSShape controls, fragment shapes, masks and the asset compiler remain outside this Button change. Removing Button's dependency does not establish that the framework components can be deleted.

## Validation

Focused Button/ShapeLoader tests pass (54 tests), including real AppConfig resolution of generated image metadata, along with browser TypeScript checking and scoped rig lint. Root framework lint passes with existing warnings. On the pinned Node 24.17.0, the complete npm test command passes: 469 test files and 6,896 tests passed, with 76 tests skipped. The general rig lint command encounters its existing ignored sample-platform glob; the changed rig file passes scoped lint.

The aligned Follow candidate was observed in the browser, including native (0 image/mask nodes, 5 Effects), hybrid (1 surface image, 4 Effects), and image (1 image, 0 Effects) backgrounds. All three activate and resize from 296 to 400 pixels. On physical Roku .215 (OS 15.3), all three correctly use full-image backgrounds with 0 Effects; focus, activation and resizing were exercised.

The aligned candidate was also verified on physical Roku .193 running OS 16.0.4. The background audit reports native images=0/effects=5, hybrid images=1/effects=4, and image images=1/effects=0. Focus navigation, activation of all three Buttons, and resizing from 296 to 400 pixels were exercised; the activation counter reached 4. No runtime error was logged during that journey.

## Alignment with PR #1551

The ButtonBackgroundRig Follow preset uses the authored linear-shadow, surface and bevel-ring Effect settings and source image recipes from PR #1551 at commit dcb1bd1a15cb4b43f943a7ccc304594abbe9ab14. These are exercised through actual framework Buttons, rather than copying the experiment's interaction controller or geometry into framework code. The additional white focus outline is Button proof styling. The source recipes live in `theme.shapes.pr1551FollowReference`, `pr1551FollowSurface` and `pr1551FollowFocused` in assets/meta/app.config.json. The compiler generates all 17 assets from source recipes; output follows the locked Hosanna Tools 4.0.0 version. A fresh install, runtime browser rendering, and packaged Roku asset checks were used to verify the source-only workflow.

Three adjacent Buttons demonstrate native layers, hybrid layers, and the full generated image. Their on-screen audit inspects only background subtrees: the native candidate has zero Poster/MaskGroup nodes; the hybrid has one surface Poster; the image baseline has one Poster and no Effects. On an unsupported device, the first two also use the image. Resize changes widths from 296 to 400 while preserving height 80, matching the original preset's radius and bevel thickness. Other heights require appropriately authored effect/asset recipes.

The chosen preset is opaque. Transparent backdrop restoration, glass blur, the other eight PR presets, and fleet performance are not established by this Button check. PR #1551 remains the broader visual experiment. No change is made to that PR by this branch.

## Source-only asset verification

The follow-up removes all 17 committed Button PNGs and the standalone focus-image source file. Recipes now live with the rig AppConfig. Existing Hosanna Tools 4.0.0 generation is used without changing hosanna-tools or adding an application compiler/copy script. Generated files remain in ignored compiler output.

After a fresh locked dependency install, the browser was rechecked with generated-only images, the rig boundary check passed, and the Roku build/package check found all 17 assets with preserved layout/shadow offsets. The full framework suite passed 6,896 tests. A regression test uses the actual AppConfig resolver to verify the generated image field references survive browser Shape loading. The earlier physical screenshots document Button behavior; this asset-generation follow-up was verified by the browser and Roku build/package, without redeploying the busy physical device.

## Regression journey coverage

Open Controls → Button Backgrounds (`defaultSpringboardRig=Button%20Backgrounds`) for the native/hybrid/generated comparison. The canonical Button rig retains its original playButton focus and activation contract. The essential-controls journey covers the new background rig's renderer audit, activation and width change. Existing focus-transition and layout-bounds journeys now inspect Image backgrounds, preserve renderer identity, and account for generated shadow outsets on both targets. Generated local-image backgrounds load synchronously, matching the previous Roku Shape behavior.
