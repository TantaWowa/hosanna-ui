# Component-library asset delivery proof

This rig uses the public `AssetBundleManager` to obtain an image and Fraunces italic font exclusively from a generated ComponentLibrary ZIP. The application owns the Image and Label views. The source payload lives here, outside `assets/` and `public/`, so normal app packaging does not embed it.

`bundles.json` selects `outputFormat: "compLib"`. The semantic journey serves the two compiler-generated revisions committed under `generated/`, allowing framework CI to exercise delivery before the associated tooling release is published. The tooling repository independently tests archive generation. The server exposes only the descriptors and ZIPs. No runtime input comes from `/tmp` or the original device experiment.

## Run the regression

The journey uses the normal disposable rig host and `hst run` launcher:

```sh
node test/rigs/runner/run-semantic-journeys.mjs \
  component-libraries/component-library-assets.test.ts
```

The cases are cold extraction, a fresh-app warm cache with no second library download, missing image repair, changed version, failed library download, and failed extraction. The proof checks the loaded image dimensions, resolved cache paths, bundle manifest counts, worker count, elapsed time, and server request counts. Screenshots and logs accompany each state. ComponentLibrary extraction defaults to five balanced Task instances, capped to the number of pending files; each worker validates its own partition while copying. Unit tests additionally check partition ownership, corrupt bytes, incomplete extraction, unsafe paths, and failed cache-directory deletion.

Set `HS_RIG_ARTIFACT_DIR` to retain the report and proofs. Set `HS_TEST_VIDEO=1` for browser recordings; physical Roku video uses the HDMI capture feed.

For a physical Roku, set the current device and a LAN-reachable asset-server origin:

```sh
export ROKU_DEVICE_IP='<current Roku address>'
export ROKU_DEVPASSWORD='<developer password>'
export HS_COMPLIB_PROOF_ORIGIN='http://<test host LAN address>:6184'
HS_TEST_PLATFORM=roku HS_TEST_TARGET=device \
  node test/rigs/runner/run-semantic-journeys.mjs \
  component-libraries/component-library-assets.test.ts
```

For browser emulation with a recording:

```sh
HS_TEST_PLATFORM=browser HS_TEST_VIDEO=1 \
  node test/rigs/runner/run-semantic-journeys.mjs component-libraries/component-library-assets.test.ts
```


Browser virtual Tasks use the application's filesystem instance. Bundle readiness waits for queued browser cache writes, including the version marker, to finish. This prevents an immediate page reload from seeing the asset bytes without their marker and downloading the ZIP again. Regression tests also cover batched writes, writes after a cache clear, and required cache-commit failures.

## Manual rig

Serve the compiler output from an asset host, configure the test-only `compLibProof.baseUrl`, launch through the rig's supported `hst run` flow, and select **Component Library Assets**. The buttons expose the same six cases. The font specimen is `Wild italic WWW iii 123`.

The payload font is licensed under SIL OFL; see `source/OFL.txt`. The quadrant image is a deterministic four-color fixture created for this proof.

## Regenerate the delivery fixtures

Use the pinned Hosanna Tools 3.29.1 release containing the `compLib` compiler support. From `rigs/`, run the supported compiler for each revision, then retain only the `comp-lib-proof` descriptor and ZIP in `generated/`:

```sh
for revision in v1 v2; do
  npx hst app-config:compile --input asset-bundles/comp-lib-proof/app.config.tv.json \
    --static-bundle-manifest asset-bundles/comp-lib-proof/bundles.json \
    --generated-dir .hosanna-tools/build/comp-lib-proof/$revision/package \
    --bundle-output-dir asset-bundles/comp-lib-proof/generated/$revision \
    --bundle-revision "$revision"
done
```

These ZIPs are test-server fixtures outside the application assets/public roots. Do not copy them into the application package.

## Embedded default

The **Embedded** action reads the packaged descriptor and ZIP from `pkg:/assets/component-libraries/comp-lib-default/` through `FileManager` and `AssetBundleManager`. Its image and Poppins italic font are different from the remote-only payload, preserving the remote provenance check. The journey verifies cold extraction and warm reuse without contacting the external asset server.

Regenerate this default with the same compiler from `rigs/`:

```sh
npx hst app-config:compile --input asset-bundles/comp-lib-proof/app.config.tv.json \
  --static-bundle-manifest asset-bundles/comp-lib-proof/embedded-bundles.json \
  --generated-dir .hosanna-tools/build/comp-lib-proof/embedded/package \
  --bundle-output-dir assets/component-libraries \
  --asset-url-root pkg:/assets/component-libraries --bundle-revision default-v1
```

Retain only `comp-lib-default/` in that output directory. The generated descriptor already points to the packaged ZIP; no URI rewriting or app-owned extraction Task is required.

Browser asset servers use loopback. Set `HS_COMPLIB_PROOF_ORIGIN` to a LAN address for Roku. `HS_TEST_ASSET_PORT` allocates the asset port independently for concurrent browser shards.
