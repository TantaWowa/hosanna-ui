# BrightScript probe catalog

Use the Node version in `.nvmrc` and Git 2.49 or later. From the Hosanna UI
root, prepare a disposable, metadata-only checkout of
[Lv Cabral's probes](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes).
Skip the clone and checkout steps if you already have this revision.

```sh
out=$(mktemp -d)
reference="$out/brs-engine"
revision=187104278b5f98eff0e6e0b363f65935812a1158
git clone --filter=blob:none --no-checkout --revision="$revision" https://github.com/lvcabral/brs-engine.git "$reference"
git -C "$reference" sparse-checkout set --no-cone --stdin <<'PATTERNS'
/LICENSE
/test/simulator/probes/*/README.md
/test/simulator/probes/**/manifest*
/test/simulator/probes/**/*-trace*.txt
PATTERNS
git -C "$reference" checkout --detach "$revision"
node test/brs-preview/conformance/catalog.mjs "$reference" > "$out/catalog.json"
BRS_ENGINE_CHECKOUT="$reference" node --test test/brs-preview/conformance/catalog.node-test.mjs
```

The catalog reads local Git objects at the pinned commit. It ignores working
tree edits and never runs upstream code. The clone above omits the apps and
captures. Keep those, raw traces and generated files outside Hosanna UI.
The JSON includes the upstream MIT notice and paths relative to the external
checkout. Without `BRS_ENGINE_CHECKOUT`, the local tests skip the pinned data check.

## Read the results

`readCatalog(checkout)` returns the same data as the CLI. The 132 top-level
probe directories have **85 paired**, **4 device-only**, **8 engine-only**
and **35 without original text traces**. A pair means both sources have
a trace in the directory. They may cover different cases or inputs.

- Each `probe.apps` entry points to a manifest and lists its declared
  `resolutions` and alternate manifests in `alternatives`. There are 156 app
  roots including nested cases, plus five alternate manifests.
- Filter `probe.traces` by `source`, `derived === false`, `resolution` and
  the exact `variant` (filename suffix or `default`). For example,
  `grid-rect-probe` has one original device and one engine trace each for
  `hd` and `fhd`. Check the same scenario and OS before comparing a pair.
  Prefer device observations. Keep missing or ambiguous references explicit.
- The 108 device and 114 engine traces exclude 12 decoded pixel traces.
  `images` separates device captures from engine snapshots and reserves
  `derived` for generated comparisons. Images and `otherResults` such as
  node dumps never count as traces.
- `model` and `os` on engine records describe the simulated profile. A
  device README can supply missing details or a compatible OS patch.
  `readmeLine` identifies that note. Conflicting notes have a
  `conflictingReadmeLine` and cannot override the recording.
- `resolutionSource` identifies the trace, filename or README describing
  the scene. A reported `profileResolution` may differ. The manifest alone
  cannot establish a recorded resolution. Unknown fields are omitted.
- `readme`, `scripts` and top-level `helpers` locate recording instructions,
  case lists, drivers and decoders. Review the inputs before replay.
  Inventory does not authorize running a probe or accessing a device.
