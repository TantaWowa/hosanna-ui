# Rive animation runtime

Hosanna executes raw Rive `.riv` files. There is no Hosanna conversion,
sprite-atlas, or repackaging stage.

## Binary reader

The implementation follows Rive's official runtime format:

1. Validate the `RIVE` fingerprint.
2. Read major version, minor version, and file id as LEB128 varuints.
3. Read the property table-of-contents and its two-bit backing types.
4. Read each runtime object as a core type key followed by property/value pairs.
5. Stop each object's property stream at property key `0`.

The reader and object importer are ports of the corresponding MIT-licensed
Rive runtime code:

- [`RuntimeHeader`](https://github.com/rive-app/rive-runtime/blob/main/include/rive/runtime_header.hpp)
- [`BinaryReader`](https://github.com/rive-app/rive-runtime/blob/main/src/core/binary_reader.cpp)
- [`readRuntimeObject`](https://github.com/rive-app/rive-runtime/blob/main/src/file.cpp)

`RiveCoreSchema.generated.ts` is generated from Rive's official `dev/defs`
object/property definitions. Regenerate it from a Rive runtime checkout:

```sh
node scripts/generate-rive-core-schema.mjs /path/to/rive-runtime
```

The generated file records its source revision.

## Loading and CacheFS

`RiveManager.ensureFile()` accepts either a local/package path or a remote URL.
Remote `.riv` files are downloaded through `AssetBundleManager`. The manager
then parses the unchanged binary and:

- exposes its artboards and linear animations;
- writes embedded `FileAssetContents` byte ranges directly to CacheFS;
- downloads caller-supplied external asset URLs into the same cache directory;
- reports readiness only after required assets exist.

```ts
const file = await riveManager.ensureFile({
  fileId: 'volume-bars',
  fileUrl: '/assets/rive/volume_bars.riv',
  artboardName: 'Bars',
  version: '7.0',
});
```

## Rendering and animation

`SGRiveAnimator` builds live SceneGraph nodes from the decoded artboard. The
current runtime profile supports transform hierarchies, rectangles, solid
fills, images, text backed by embedded or externally supplied fonts, opacity,
animated colors, linear keyframes, hold keyframes, and Rive cubic easing.
Static full-rectangle image meshes are treated as metadata around their parent
images, with image transforms applied directly to SceneGraph posters.

Before playback, Hosanna inspects the selected artboard. It rejects arbitrary
vector paths, strokes, gradients, clipping, skinning, mesh vertex deformation,
non-rectangular meshes, mixed-style text runs, text modifiers, nested artboards,
and other drawable features that the SceneGraph profile cannot yet render
faithfully. The error explicitly says the animation will not play correctly.
Unsupported vector shapes should be baked/rasterized as image assets. Required
embedded image and font bytes are extracted into CacheFS; referenced assets must
be supplied through `externalAssetUrls`.

Playback supports:

- play, pause, stop, and restart;
- once, loop, and ping-pong;
- exact progress from `0` to `1`;
- exact source frame seeking;
- smooth movement to a progress or frame;
- playback between progress values or source frames.

The animation clock uses Hosanna's `TimerService`, while SceneGraph mutations
are limited to properties on the active timeline.

## Compatibility boundary

Rive major format versions are intentionally strict. Hosanna currently accepts
major version 7 and rejects other major versions instead of attempting a
heuristic parse. Minor-version additions can be skipped through the file ToC
when their backing type is present.

Format reference:
https://rive.app/docs/runtimes/advanced-topic/format
