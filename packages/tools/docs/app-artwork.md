# App artwork

HST prepares launcher and launch/loading artwork for a selected app. Applications own approved
source images and the manifest; HST owns resizing, platform validation and
Roku package resource selection. Downloading a remote branding bundle belongs to the
calling application tool. Download/extract it locally before invoking HST.
Runtime middleware images and `pkg:/` build-config asset references do not
supply launcher artwork.

## Select a manifest

```json
{
  "schemaVersion": 1,
  "apps": {
    "example": {
      "artwork": "raw-assets/example/artwork.json",
      "displayName": "Example"
    }
  }
}
```

Put this selection in `.hosanna-tools/run.json`. `artwork` and `displayName`
follow platform/app/default precedence. Roku runs stage an
isolated package whose manifest references the selected images.

Each artwork manifest uses `schemaVersion: 1`. All paths are local, relative to
the manifest, and must resolve inside the project. Absolute remote URLs and
runtime `pkg:/` URIs are not supported. No directory name conventions are needed.

```json
{
  "schemaVersion": 1,
  "icon": "icon-1024.png",
  "roku": {
    "channel": { "hd": "channel-hd.png", "fhd": "channel-fhd.png" },
    "splash": { "sd": "splash-sd.jpg", "hd": "splash-hd.jpg", "fhd": "splash-fhd.jpg" }
  },
  "web": { "maskableIcon": "approved-maskable.png", "loadingScreen": { "image": "loading-web.png", "backgroundColor": "#142536" } }
}
```

The shared `icon` is an approved square composition of at least 512×512.
`web.icon` can override it. Browser outputs include 192px/512px icons and a 32px
PNG favicon; `web.favicon` can select a distinct square source.
`web.maskableIcon` requires its own explicit composition.
Roku requires separate 290×218 HD and 540×405 FHD channel images. Optional
splash selection requires 720×480 SD and 1280×720 HD images, with an optional
1920×1080 FHD image, following the [Roku manifest contract](https://developer.roku.com/dev/docs/channel-manifest).

Browser loading artwork is optional and separate from launcher icons.
`web.loadingScreen.image` keeps its full composition over an opaque `#RRGGBB`
background. HST inserts no startup delay and does not rewrite runtime views.

## One preparation API

```ts
import { prepareAppArtwork } from '@tantawowa/hosanna-tools/artwork';

const prepared = await prepareAppArtwork({
  cwd: process.cwd(), app: 'example', platform: 'browser',
  manifest: 'raw-assets/example/artwork.json',
});
```

The API selectors are `browser` for Roku emulation and `roku` for native Roku.
They do not introduce additional application platforms.
The result contains platform resources and a receipt of source/output hashes.
Missing required roles, invalid dimensions, transparency where unsupported, or
missing files fail with the app, platform, role and source path. Only the
selected platform's required roles are validated.

Downloaders may call `validateAppArtworkManifest(value)` from the same `/artwork`
entry point before activating a local manifest. It validates the complete schema;
`prepareAppArtwork()` additionally decodes and validates the selected target's
source images. Neither API downloads artwork.

Web loading metadata contains a project-relative `source`, a
content-hashed public `src`, and `backgroundColor`.

Outputs live under `.hosanna-tools/artwork/<app>/<platform>/<input-hash>`.
Add `.hosanna-tools/artwork/` to the project's `.gitignore`. Hashes include the
recipe version and source bytes. Existing outputs are verified before reuse;
authored artwork is never swapped. Roku package staging uses a sibling directory,
outside immutable raster output directories.

## Browser integration

```ts
import { hosannaAppArtworkPlugin } from '@tantawowa/hosanna-tools/vite';

// `prepared.web` comes from the preparation above.
plugins: [
  hosannaAppArtworkPlugin({ artwork: prepared.web }),
  // Existing PWA owner keeps manifest identity, start URL, scope and SW policy.
]
```

The artwork plugin serves exact prepared bytes in development, emits them in
production, and sets favicon links. Supply `pwaManifest` and
`manifestUrl` to serve an existing PWA identity during development. If another
plugin emits the same production icons, set `emitIcons: false`. No development
service worker is added. Existing multi-instance applications can map prepared
files into their existing manifest/worker pipeline.

The default loading surface appears as soon as the HTML head executes and is
removed on `hosanna:app-ready` or `pagehide`. It preserves the supplied image's
aspect ratio and adds no startup delay. Use `loadingScreen: 'defer'` when a host
bootstrap selects among multiple prepared app identities, or `false` when the
page owns its loading presentation. Loading images are still served/emitted
when `emitIcons` is false.

For deferred selection, import `renderHosannaLoadingScreenFunction` from `/vite`.
It returns a function expression accepting the selected prepared loading role:

```ts
const bootstrap = `(${renderHosannaLoadingScreenFunction()})(${JSON.stringify(selected.web.loadingScreen)});`;
```

Call it in the document head before application startup. It accepts `undefined`
for identities without a loading role. Pages that never start Hosanna, such as
an offline explanation page, should omit the call.

## Package and runtime verification

Roku `--app-package` cannot be combined with artwork selection: rebuild the
package from source so it contains the selected images. The browser emulator
uses browser artwork. Apps without an artwork selection retain existing assets.

Receipts verify selected inputs and generated bytes. Verify the Roku package
manifest and files separately; launch appearance still requires observing the
app on a reserved Roku or in its browser emulator.
