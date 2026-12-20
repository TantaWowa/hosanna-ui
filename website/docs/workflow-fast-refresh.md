---
sidebar_position: 1
id: workflow-fast-refresh
title: Browser reload and preview
description: Check how the Roku emulator reloads generated screens, preview a built app and redeploy a native Roku package.
---

# Browser reload and preview

Run the app starter's development server from the app directory.

```bash
npm run dev
```

HST starts or reuses Vite, generation and debugger services. The
[local Tools build](./workflow-local-toolchain.md) watches both `src/` and
the directory containing a configured [Solid entry](./solid.md#register-the-entry).
Edit the authored TypeScript or TSX. The generator skips unchanged output.
A change to an imported generated module can trigger a full browser reload,
so expect in-memory state to reset.

If an edit fails to appear, check the generator output for errors and
confirm that the expected file in `src-generated/runtime/` changed. In a
custom Vite config, keep that directory visible to the watcher. After
changing `solid-entry`, stop the server, run `npm run setup` and restart it.

## Preview a production build

Check `vite.config.ts` before building a production preview of the Roku
emulator. Hosanna matches each view’s class name to the name in the
generated layout. If minification shortens the class names, a
[dialog](./solid-focus.md#open-and-close-a-dialog) can lose its title
and buttons even when it works in `npm run dev`.

If your starter predates this setting, add the following property beside
`plugins` in the object returned by `defineConfig`. If you already configure
`esbuild`, set `keepNames` in that object.

```ts
esbuild: { keepNames: true },
```

Rebuild and serve the preview from the app directory.

```bash
npm run build:browser
npx vite preview --host 127.0.0.1
```

Open the URL printed by Vite. With local Tools, the app build emits the
resolved [build config](./javascript-runtime-build-config.mdx) at
`dist/assets/meta/build-config.json`. If you use a compiled browser theme,
the build includes its assets. The preview server also handles the emulator
filesystem requests. Rebuild after changing configuration or theme inputs.
Keep previews private because the output can include resolved secret values.

## Redeploy on Roku

Changes to source, build config or assets require a new Roku build.
To redeploy an existing package unchanged, use the app's generated
directory with [a configured device](./environment-setup-building-for-roku.md#prepare-a-device).

```bash
npx hst run roku dev device --no-build \
  --source-root platforms/roku/src --device "Living Room Roku"
```

The [Hermes workflow](./roku-hermes.md) stages a separate directory. Choose
the directory for the renderer you intend to test.
