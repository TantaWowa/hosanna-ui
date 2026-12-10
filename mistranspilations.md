# Mistranspilations and Roku Runtime Translation Notes

## GameBitmapCache browser preload entered from Roku mini golf

- Date observed: 2026-05-31
- Crash: `Function Call Operator ( ) attempted on non-function. (runtime error &he0)`
- Generated location: `platforms/roku-game/src/source/source_0.brs:719`
- Source map location: `src/hosanna-game/assets/GameBitmapCache.ts:66:23`
- User flow: launch the Roku game runtime, select mini golf.

### What happened

`MiniGolfGameController` called `bitmapCache.preloadAll(getMiniGolfTileUris())` from its constructor on Roku. `GameBitmapCache.preloadAll` entered the browser-only image preload path:

```ts
return new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`Failed to load bitmap ${uri}`));
  image.src = this.toBrowserUrl(uri);
});
```

The Roku game package does not have browser `Image` semantics, and the generated BrightScript lowered the `Promise` constructor into a call to `HsPromise`:

```brightscript
return hs_getClassByName("HsPromise")(hs_function_create(function(__hsScope, arguments)
  image = Image()
  ...
end function, ...))
```

In this package, that call target was not a function at runtime, causing the crash before the normal Roku bitmap path could create `roBitmap` objects.

### Classification

The source bug is browser-only preload code being executed from a Roku-transpiled controller. The generated BrightScript also shows a translation/runtime gap for native `Promise`: it emits a dynamic `HsPromise` constructor call, but the Roku game package did not include a callable `HsPromise` class. That is a mistranspile or bundling diagnostic candidate because it produces a runtime crash instead of either bundling the required support class or rejecting the unsupported `Promise` usage at compile time.

### Expected Roku pattern

Roku game code should create draw sources through BrightScript/Roku objects:

```ts
const bitmap = CreateObject('roBitmap', uri);
```

For packaged assets such as `pkg:/assets/images/mini-golf/bridge.png`, `roBitmap` should load directly on device. Browser image preloading and `WebRoBitmap.setPreloadedImage` are web implementation details and should not be invoked from Roku game startup.

### Fix applied

- `GameBitmapCache.makeBitmap` now calls `CreateObject('roBitmap', uri)` directly instead of retrieving `CreateObject` through `globalThis`.
- `MiniGolfGameController` skips `bitmapCache.preloadAll(...)` when `context.targetProfile === 'roku'`, so the first render lazily creates Roku `roBitmap` instances through `getOrCreate`.

### Extra generated-code note

Do not add a local `declare const CreateObject` inside Roku-transpiled modules. In `GameBitmapCache.ts`, that caused the transpiler to emit `__hs_m_GameBitmapCache_6().CreateObject.call(...)` instead of the global BrightScript `CreateObject(...)` function. Use the existing project global declaration so direct source calls emit as `CreateObject("roBitmap", uri)`.

### Follow-up diagnostic candidate

Add a compiler or lint diagnostic for Roku-transpiled game code when it uses browser-only globals (`Image`, `HTMLImageElement`, `CanvasImageSource`, `WebRoBitmap`) or native `Promise` without the Roku-compatible `HsPromise` support module being present in the build.

## SceneGraph/roScreen method probe emitted invalid BrightScript

- Date observed: 2026-05-31
- Crash: `Syntax Error. (runtime error &h02)`
- Generated location: `platforms/roku-game/src/source/source_0.brs:1268`
- Source map location: `src/hosanna-game/particles/ParticleEmitter.ts:152:6`
- User flow: launch the Roku game runtime, open Particle Lab.

### What happened

`ParticleEmitter.draw` guarded a `GameScreen` method call with `if (screen.DrawRect)`. The transpiler emitted:

```brightscript
if hs_truthy(screen.DrawRect)
  screen.DrawRect(...)
end if
```

On Roku, `screen.DrawRect` cannot be used as a value in that conditional. It is a method call target, not a property to probe for truthiness, so the runtime stopped before drawing the particle.

### Classification

This is both a source-level platform boundary violation and a useful mistranspile diagnostic candidate. Shared Roku-transpiled game code should not probe platform object methods for existence. The shared `GameScreen` contract already requires `DrawRect`, so the source should call `screen.DrawRect(...)` directly. The transpiler/linter should reject `if (screen.DrawRect)`, `typeof screen.DrawRect === 'function'`, and similar method-existence probes in Roku-compatible code.

### Fix applied

- `ParticleEmitter.draw` now calls `screen.DrawRect(...)` directly.
- `TileMapRenderer.skipOrFallback` now checks only `fallbackColor !== undefined` before calling `screen.DrawRect(...)`, removing the same method-existence probe pattern.
