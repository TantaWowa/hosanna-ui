---
sidebar_position: 1
id: tools-transpiler
title: Hosanna Compiler
description: Build TypeScript for Roku with hsc, configure diagnostics and explore the compiler source and tests.
---

# Hosanna Compiler

The Hosanna Compiler (`hsc`) translates TypeScript into BrightScript for Roku.
Hosanna Tools runs it during a Roku build. You can also run it directly to
inspect the generated code or investigate a diagnostic.

**3,732 regression tests passed in 5 minutes 2 seconds** in the December 26,
2026 CI run. A separate comparison checked **8,142 projects across 9,646
compiler invocations**. [Explore the results](./tools-compiler-testing.md)
to see what ran, which tests were skipped and how to repeat a check.

## Compiler handbook

If you're building your first app, [set up the compiler](./environment-setup-transpiler-license-and-tool-setup.md)
and [run the Roku build](#role). If you're working on the compiler,
[find the matching source](./tools-compiler-internals.md#find-the-matching-source)
in the [GitHub repository](https://github.com/TantaWowa/hosanna-compiler).

| Start here | What you'll learn |
| --- | --- |
| [How the compiler works](./tools-compiler-internals.md) | Follow the project from type checking through name resolution to the scripts a Roku component loads. |
| [Read the generated BrightScript](./tools-compiler-output.md) | Build a two-module example, decode its source map and see how closures and array operations translate. |
| [Language limits and workarounds](./tools-compiler-language.md) | Choose a safe representation for values, compare records and move work off the scene thread. |
| [Incremental builds](./tools-compiler-incremental.md) | Predict what an edit invalidates and compare a cached result with a clean build. |
| [Compiler test coverage](./tools-compiler-testing.md) | Check the evidence for correct results, diagnostic ranges, emitted files and error recovery. |
| [How the tests stay fast](./tools-compiler-test-speed.md) | Explore two real CI timelines and see where the runner can reuse work safely. |

The [HSC 2.3.0 npm package](https://www.npmjs.com/package/@tantawowa/hsc/v/2.3.0)
includes the Hosanna Compiler Binary License. The runtime helpers and
Hosanna fragments in generated apps use 0BSD. Access to the compiler
source requires repository permission. Check the
[licensing FAQ](./the-basics-pricing-and-licensing.md) for your version.

## Role

`hsc` reads the project configuration, checks the TypeScript and applies
[build flags](./javascript-runtime-conditional-compilation.md). It writes
BrightScript, runtime helpers and, when configured, SceneGraph XML and
source maps. Hosanna Tools uses these files to [package the Roku app](./deployment-packaging.md).

![TypeScript-to-Roku compilation pipeline including typed analysis, diagnostics, lowering, BrightScript and XML output, bridge helpers, and source maps](/img/diagrams/typescript-roku-build-pipeline.svg "diagram:typescript-roku-build-pipeline")

Run the command that matches your project's configuration file.

```bash
npx hsc --project platforms/hsconfig-roku.json
npx hsc --project hsconfig.json
```

If `--project` is omitted, `hsc` uses `hsconfig.json` in the current working directory.

## Current CLI Options

Use `npx hsc --version` to identify the build selected by your application
and `npx hsc --help` to check its options.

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
