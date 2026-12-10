# Roku stack trace source-map mapping

`hst roku:map-stack` resolves Roku BrightScript stack traces, compile errors, and crash-report snippets back to original TypeScript locations using generated `.brs.map` files.

The command reads from stdin by default:

```bash
pbpaste | hst roku:map-stack --source-map-root platforms/roku/src
```

It can also read from a file or a single argument:

```bash
hst roku:map-stack --file crash.txt --source-map-root platforms/roku/src
hst roku:map-stack --text "file/line: pkg:/components/source_0.brs(7475)"
```

`--source-map-root` should point at the packaged Roku source root that contains the generated BrightScript files and maps. In Hosanna app repos this is usually `platforms/roku/src`.

## Supported formats

Roku backtrace output:

```text
file/line: pkg:/components/source_0.brs(7475)
```

At-style stack traces:

```text
at $anon_528() As Dynamic (pkg:/components/source_1.brs:6636)
```

Compiler output:

```text
--- Syntax Error. (compile error &h02) in pkg:/components/source_3.brs(4710)
--- Syntax Error. (compile error &h02) in source_10.brs:8211
```

Inline references, including multiple references on one line:

```text
frames: pkg:/components/source_1.brs:260 then pkg:/components/source_1.brs:6636
```

Unmapped lines are left unchanged, which keeps framework files such as `hs_bridge_core.brs` readable when no source map exists.
