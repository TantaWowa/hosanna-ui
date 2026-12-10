---
sidebar_position: 1
id: tools-transpiler
title: Hosanna Compiler
description: Hosanna Compiler concepts, commands, diagnostics, supported APIs, and output.
---

# Hosanna Compiler

The Hosanna Compiler (`hsc`) converts TypeScript to BrightScript. Applications declare `@tantawowa/hsc` in `package.json`; npm installs the launcher and matching native compiler. Run it through `npx hsc`, an npm script, or an HST Roku build. See [Compiler setup](./environment-setup-transpiler-license-and-tool-setup.md).

## Role

`hsc` reads an `hsconfig.json` project file, resolves the TypeScript program, applies Hosanna build flags and transpile options, emits BrightScript/SceneGraph output, and reports Hosanna diagnostics. For Roku builds, it is the step that turns shared TypeScript into packaged BrightScript-compatible source.

![TypeScript-to-Roku compilation pipeline including typed analysis, diagnostics, lowering, BrightScript and XML output, bridge helpers, and source maps](/img/diagrams/typescript-roku-build-pipeline.svg "diagram:typescript-roku-build-pipeline")

Default usage:

```bash
npx hsc --project platforms/hsconfig-roku.json
npx hsc --project hsconfig.json
```

If `--project` is omitted, `hsc` uses `hsconfig.json` in the current working directory.

## Current CLI Options

Use `npx hsc --version` to inspect the installed build selected by your application. Compiler 1.58.0 is available from public npm without a license key. `npx hsc --help` exposes these options:

| Option | Purpose |
| --- | --- |
| `--project` | Path to the `hsconfig.json` project file. |
| `--update` | Print instructions for updating the compiler through npm or HST. |
| `--diagnosticLevel` | Minimum diagnostic type to print: `error`, `warn`, `hint`, `info`, or `transpileError`. Defaults to `warn`. |
| `--logLevel` | Console output level: `off`, `log`, `error`, `warn`, `info`, `debug`, or `trace`. |
| `--clearCache` | Clear the build cache for the project output directory, then build. |
| `--ignoreVersionMismatch` | Ignore a mismatch with a legacy `hosanna.json` compiler pin. New npm applications do not need this file. |
| `--forceRebuild` | Rebuild even when the build cache reports no changes. |
| `--buildFlags` | Override `hsconfig` build flags, for example `PERF_A:true,PERF_B:false`. |
| `--transpileOptions` | Override `hsconfig` transpile options, for example `logLevel:off,emitLogTimings:false`. |

## Config Notes

Important `hsconfig` fields include:

- `files`: source files included in the compile.
- `outDir`: generated output directory.
- `tsConfig`: TypeScript config used for the program.
- `buildFlags`: compile-time flags.
- `transpileOptions`: compiler behavior such as logging output.
- `diagnosticExcludePaths` and `diagnosticFilters`: display filtering for known diagnostics.
- `libraryMode`: Roku library output mode, either `standalone` or `code` when building libraries.

For Roku component libraries, `libraryMode: "standalone"` emits generated SceneGraph wrappers and a library manifest. For code libraries, `libraryMode: "code"` emits plain BrightScript modules plus a generated `CODE_LIBRARY_README.md`; `@node` and `@taskNode` entrypoints belong in standalone component libraries, not code libraries.

`transpileOptions.enableAsyncAwait` is an **experimental, default-off** Roku option. It enables only the documented scheduled async/await subset, not general JavaScript async compatibility. See [Experimental Async/Await on Roku](/hosanna-ui/docs/javascript-runtime-async-await) before enabling it; that guide includes the exact grammar limits, scheduler behavior, ESLint setup, device evidence, and rollback steps.

## Persistent Diagnostic Config

The compiler supports persistent diagnostic configuration for users and projects. These files are diagnostic-only, so they can change diagnostic levels, severity overrides, filters, and excluded diagnostic paths without changing source files, output directories, build flags, or other compile behavior.

`hsc` loads diagnostic config in this order:

1. Built-in defaults.
2. Global `.hsc` config.
3. Project-local `.hsc` config.
4. Project `hsconfig`.
5. CLI flags and programmatic options.

Later entries win. `diagnosticSeverityOverrides` are merged by diagnostic code, so a project can override one global diagnostic without dropping the rest. Arrays such as `diagnosticFilters` and `diagnosticExcludePaths` are replaced as whole arrays by the later config.

Global config is optional at:

```bash
~/.hsc/config.json
```

You can point `hsc` at a different global file with an absolute path:

```bash
HSC_CONFIG=/absolute/path/to/config.json npx hsc --project platforms/hsconfig-roku.json
```

Project-local config is optional at:

```bash
.hsc/config.json
```

The local config is resolved from the effective project cwd, which comes from the `hsconfig` location and its `cwd` field when present.

Supported persistent diagnostic keys:

```json
{
  "diagnosticLevel": "warn",
  "diagnosticSeverityOverrides": {
    "HS-1138": "hint"
  },
  "diagnosticFilters": [
    { "codes": ["HS-1138"], "src": "src/hosanna-ui/lib/debug-overlay/**" }
  ],
  "diagnosticExcludePaths": []
}
```

Use `diagnosticSeverityOverrides` to demote noisy but still-correct diagnostics. For example, this demotes `HS-1138` to a hint:

```json
{
  "diagnosticSeverityOverrides": {
    "HS-1138": "hint"
  }
}
```

At the default `diagnosticLevel` of `warn`, that keeps `HS-1138` out of normal build output. Run with `--diagnosticLevel hint` when you want to see hint-level diagnostics again.

Severity overrides accept `error`, `warn`, `info`, and `hint`. `diagnosticLevel` accepts the compiler's existing levels: `error`, `warn`, `info`, `hint`, and `transpileError`. Diagnostic codes can be written as `HS-1138`, `hs-1138`, `"1138"`, or `1138`; the compiler normalizes them to `HS-1138`. Invalid JSON, invalid values, invalid code formats, invalid field types, relative `HSC_CONFIG` paths, and missing explicit `HSC_CONFIG` files fail with an error that includes the config file path.

## Diagnostics

Compiler diagnostics use `HS-xxxx` codes. They are printed with source locations, grouped when repeated, and filtered through `diagnosticExcludePaths` / `diagnosticFilters`.

Use `hs:disable` comments sparingly when a diagnostic has been reviewed and the runtime behavior is intentional. Some ESLint rules map to the same HS codes, so one suppression can intentionally quiet both lint and compiler output.

See [Linter and Diagnostics](/hosanna-ui/docs/tools-linter-and-diagnostics) for suppression shape and mapped rule examples.
