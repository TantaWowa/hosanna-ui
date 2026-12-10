# Roku glass rendering

Open **Images → Roku Glass Rendering** on Roku or its browser emulator. Both use
the same 1920×1080 background, 1140×520 panel, content and remote controls.

The three modes are:

1. **Generated reference** — the bundled Hosanna Tools 9-patch.
2. **Live alpha** — translucent SceneGraph rectangles over the same background.
3. **Opaque control** — opaque rectangles with crisp borders and content wells.

Use Left/Right to move between buttons, OK to apply a mode, and Back to return
to the Springboard. Each mode has a separate fragment identity to prevent stale
presentation when switching.

## Generated asset

The declarative source is `assets/meta/roku-glass-asset-source.json`. Regenerate
it with the installed Hosanna Tools command:

```sh
npx hst app-config:compile \
  --input assets/meta/roku-glass-asset-source.json \
  --platform roku \
  --generated-dir src-generated/app-config/roku-glass-rendering \
  --shape-delivery runtime \
  --font-delivery embedded \
  --bundle-id roku-glass-rendering \
  --bundle-config-key rokuGlassRendering \
  --bundle-output-dir asset-bundles \
  --asset-url-root /asset-bundles \
  --rebuild \
  --verbose
```

`asset-bundles/roku-glass-rendering/asset-bundle.json` identifies the generated
PNG and version. Base `app.config.json` carries that exact manifest and the
compiler-produced `compiledShapes` descriptor, so browser and Roku resolve the
same image. After regeneration, copy the updated descriptors into the base
configuration. Keep the PNG and manifest as compiler output.

## Packaged Roku copy

A Roku launch must not depend on an asset host, so `app.config.roku.json`
overrides `assetBundles.rokuGlassRendering` with a ComponentLibrary packaged in
the channel at `assets/component-libraries/roku-glass-rendering/`. Regenerate it
whenever the hosted bundle changes; the bundle id, version and asset keys must
match the hosted manifest:

```sh
npx hst app-config:compile \
  --input assets/meta/roku-glass-asset-source.json \
  --platform roku \
  --generated-dir .hosanna-tools/build/roku-glass-packaged/package \
  --shape-delivery runtime \
  --font-delivery embedded \
  --bundle-id roku-glass-rendering \
  --bundle-config-key rokuGlassRendering \
  --bundle-output-format compLib \
  --bundle-output-dir .hosanna-tools/build/roku-glass-packaged/out \
  --asset-url-root pkg:/assets/component-libraries \
  --rebuild
```

Copy `asset-bundle.json` and `library.zip` from the output's
`roku-glass-rendering/` folder into `assets/component-libraries/roku-glass-rendering/`,
and copy the descriptor into `app.config.roku.json`. Do not point
`--bundle-output-dir` at `assets/component-libraries`: the compiler prunes the
other libraries tracked there.

## Device proof

Reserve the physical Roku through Device Deck, then build and launch through
Hosanna Tools. Use FHD output and capture all three modes from the same revision
and device. Record model, OS version, output resolution and capture method.
Inspect panel corners, border clarity, 9-patch seams, alpha fringes, foreground
legibility and remote focus. All three modes must preserve the same content
geometry and switch without stale surfaces. Browser proof verifies emulator
behavior; physical output still needs a Roku capture.
