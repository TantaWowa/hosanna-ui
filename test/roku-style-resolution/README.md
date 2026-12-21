# Recursive style performance

Run the same check as a pull request from the framework root with Node 24.

```sh
npm ci
npm run monorepo:bootstrap
npm run regressions:run -- --suite=roku-style-resolution
```

Locally the suite builds a disposable production Roku rig. PR and nightly jobs
reuse the production build from the same job. The test runs its generated
BrightScript and bridge in a pinned, isolated simulator with a benchmark entry
point. It needs no physical device or credentials.

Each round resolves 350 uncached cards, 175 localized URL dictionaries and
40 constraint layouts. Input construction and result checks run outside the
timer. The benchmark reverses the order on alternate rounds and discards two
warm-ups. The gate compares each median across ten rounds with the median time
for 10,500 copies of the card's two dictionaries in plain BrightScript.

Read the ratios in the **Roku recursive style performance** step or the
`roku-style-resolution/run.log` regression artifact. Lower is faster.
The fixed control helps separate runner load from extra work in the resolver.
The limits in `run.mjs` apply to simulator ratios only. Use a reserved physical
Roku for device times. When recalibrating, compare repeated runs under load
with an intentionally slower revision and check that it still fails.
