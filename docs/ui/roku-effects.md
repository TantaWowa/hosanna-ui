# Configured Roku effects

Roku OS 16 adds `Effect` to `Poster` and `Rectangle`. Hosanna's `Image` and
`Rectangle` views accept `effectStyleKey`, resolved from `theme.effects` in
AppConfig. Fragment-backed collection cells accept the same key on their
SceneGraph children and in their status/data bindings.

```json
{
  "theme": {
    "effects": {
      "poster": { "borderRadius": [40] },
      "posterFocused": {
        "borderRadius": [12, 64, 24, 48],
        "borderWidth": 8,
        "borderColor": "#FF8040FF"
      }
    }
  },
  "controls": {
    "Image": {
      "card": {
        "normal": { "effectStyleKey": "poster", "loadDisplayMode": "scaleToFill" }
      }
    }
  }
}
```

Use `Image({...}).styleKey('controls.Image.card')` or set `effectStyleKey` on an
Image/Rectangle view. A fragment uses `effectStyleKey: "poster"` on its base
Poster, with `effectStyleKey: "posterFocused"` in its focused status. Use an
empty key to remove the effect. Each style is complete: omitted fields reset to
Effect defaults, so a focused border cannot leak into a normal or recycled cell.
Each cell owns its mutable Effect node; changing focus cannot change its neighbors.

For existing shape themes, use `shapeStyleKey: "card"` inside the Effect style.
This reads `theme.shapes.card.cornerRadius` (a number, `"pill"`, or four corner
values) and uses the shared shape resolver against the target's current width
and height. An explicit zero stays square. A resolved shape's radius takes
precedence over the native `borderRadius` array; the theme remains the source
of truth. Shape fills, strokes and shadows are not copied to the effect.

The framework prepares `shaderCompatible` before an Image's URI. Applying an
effect to an already loaded Poster clears and restores the URI after preparing
it. The browser simulator implements the same preparation requirement, rounded
content, borders and gradients. Rectangle effects do not clip child nodes.

Effects require both the OS API and a supported GPU/configuration. The framework
checks the target's `effect` field before creating an Effect and checks
`Effect.supported`. Unsupported targets retain ordinary square content. This
API does not introduce arbitrary path masks, ellipses or subtree clipping.
Keep existing mask/shape rendering where those are required.

The four-radius order is passed through unchanged. The current Roku API reference
describes clockwise from top right, while the native OS 16.0.4 probes used for
the Poster Effect work render clockwise from top left. The asymmetric rig makes
this discrepancy visible; verify the target firmware before depending on
individual corners. A single radius avoids this discrepancy.

Sources: [Effect reference](https://developer.roku.com/dev/docs/effect),
[Effect scope and subtree behavior](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-core-concepts-effects).

## Repeatable rigs

In the private `rigs/` app, open **Images → Poster Effect Config**. Its geometry
comes from `rigs/assets/meta/app.config.json`:

1. Confirm rounded Image and collection Posters, an asymmetric Rectangle, pill
   and circle. Read the capability label.
2. Activate **Change image**, then **Clear effect**, and check the top-left
   image changes and then returns to square corners.
3. Press Up to enter the collection and Right through at least 18 of 24 items.
   Focused cells gain the asymmetric orange border; neighboring cells remain
   rounded without a border.
4. Return to the buttons and activate **Rebind cells**. Labels advance to set 1;
   scroll again and check that recycled cells retain their correct styles.

The **Poster Effect** rig retains the lower-level gradient, border padding,
mutation, replacement and bitmap-preparation probes.

**Poster Effect Recipes** compares 22 fixture appearances with their generated
references. See [the recipe results and provenance](roku-effect-recipes.md).

Run the registered browser journeys from the framework root:

```sh
npm --prefix test/rigs run test:journeys:web -- scenegraph/poster-effect.test.ts
```

The independent BrightScript host in
[`test/roku-effect-native`](../../test/roku-effect-native/README.md) provides the
OS reference without Hosanna. Native hardware evidence must identify the model,
firmware and capture method. Simulator passes do not establish GPU performance
or device-wide compatibility.
