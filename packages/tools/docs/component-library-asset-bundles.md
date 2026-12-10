# Component-library asset bundles

Use `compLib` to deliver an existing Hosanna asset bundle as one Roku-compatible ComponentLibrary ZIP. Applications keep using `AssetBundleManager.ensureBundle()` and `resolve()`; ordinary application Image and Label views consume the resulting `cachefs:/` paths.

## Generate a library

Set `outputFormat` on a static bundle:

```json
{
  "schemaVersion": 1,
  "bundles": [{
    "bundleId": "brand-assets",
    "sourceDir": "source",
    "outputFormat": "compLib",
    "assets": [
      { "key": "logo", "source": "logo.png" },
      { "key": "font", "source": "brand.ttf" }
    ]
  }]
}
```

Paths in a static bundle manifest are relative to that manifest. Generate through the existing compiler:

```sh
npx hst app-config:compile --expression tv --platform roku \
  --static-bundle-manifest asset-bundles/bundles.json
```

`--bundle-output-format compLib` selects this format as the default for generated theme and static bundles. The default remains `files`; a static bundle's `outputFormat` overrides the default. Supported `hst run` configuration accepts `appConfigCompiler.bundleOutputFormat: "compLib"` through the existing configuration layers.

Set `appConfigCompiler.fontDelivery: "bundled"` to include theme fonts. This handles both `{ "uri": "pkg:/assets/fonts/body.ttf", "size": 18 }` entries and existing `"pkg:/assets/fonts/body.ttf, 18"` strings, as well as HTTP(S) font sources. Generated font references use `cachefs:/` and retain their sizes. Multiple sizes share one file. System-font names and existing cache references remain unchanged; an object entry can explicitly override delivery to `embedded`.

The output contains `asset-bundle.json` and `library.zip`. The ZIP contains the payload, library manifest, `hosanna-assets.json`, and the minimal `ExtractAssets` Task. Loose payload files are omitted for this transport unless another file-delivered descriptor sharing the cache bundle needs them. Keep source payloads outside packaged app assets and serve the generated output from your asset host. Browser requests require the host's normal CORS configuration.

## Runtime contract

The generated descriptor retains the existing bundle id, version, asset keys, URLs, and filenames. It adds:

```json
{
  "compLib": { "uri": "/asset-bundles/brand-assets/library.zip", "libraryName": "HsAssets..." },
  "assets": [{ "key": "logo", "url": "/asset-bundles/brand-assets/logo.png", "fileName": "logo.png", "size": 1234, "crc32": 123456789 }]
}
```

Use the generated namespace and integrity values. `crc32` is a signed 32-bit integer, matching Roku `roByteArray.GetCRC32()`. AppConfig resolves the library URI through the same origin/base-URL rules as existing asset URLs. Direct callers supply an absolute URI.

Roku loads the ComponentLibrary and invokes its exported extraction Task. Browser emulator SceneGraph nodes implement the same archive and Task contract internally. The virtual implementation supports Hosanna-generated asset libraries, not arbitrary BrightScript components or executable code from a ZIP.

Readiness follows extraction and size/CRC verification. Files are staged with `.partial` names; the version marker is committed after verification. A complete cache needs no library request. Missing or corrupt files trigger extraction; a changed version invalidates the bundle. Required failures reject with the existing bundle failure manifest. CRC detects incomplete or changed bytes; it is not a cryptographic authenticity mechanism.

The virtual implementation currently decodes ZIPs in JavaScript and limits compressed archives to 64 MiB and expanded entries to 128 MiB. Account for archive, decoded payload, and filesystem bridge memory when choosing bundle sizes for low-memory devices.

The framework proof lives in `hosanna-ui/rigs/asset-bundles/comp-lib-proof`; its semantic journey covers cold, warm, missing cache, version change, failed download, and failed extraction through the public framework API.

Asset servers that already have an `AssetBundleConfig` and its file bytes can use the same packager through the public API:

```ts
import { createComponentLibraryBundle } from '@tantawowa/hosanna-tools/app-config';

// The URL of this bundle's directory, with no trailing slash.
const bundleUrlRoot = `https://assets.example.com/asset-bundles/${bundle.bundleId}`;
const output = createComponentLibraryBundle(bundle, filesByRelativePath, bundleUrlRoot);
// Persist/serve output.get('library.zip') and the enriched bundle descriptor.
```

The function adds each file's size and CRC32 and sets `bundle.compLib`. Pass all descriptor files in the map; a missing file fails packaging. This is the same implementation used by `hst app-config:compile` with `compLib` output.
