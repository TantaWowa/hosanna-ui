# Hosanna Build Config

Hosanna separates three configuration concepts:

- **App config**: UI, theming, layout, class maps, runtime app settings, and `app.config.*.json` variants under `assets/meta`.
- **Build info**: generated metadata such as version/build data.
- **Build config**: environment, platform, developer, and runtime settings that used to live in `debug-flags.*.json`.

The runtime app always loads:

```text
pkg:/assets/meta/build-config.json
```

That file is generated. Do not edit it by hand.

## Source Files

Build config source overlays live outside `assets/meta`:

```text
build-config/base.json
build-config/dev.json
build-config/qa.json
build-config/prod.json
build-config/dev.web.json
build-config/dev.roku.json
build-config/profiles/<name>.json
secrets/<env>.json
secrets/profiles/<name>.json
```

`build-config/profiles/*`, `secrets/*`, `.build-config/*`, and `assets/meta/build-config.json` are ignored. Profiles are never loaded automatically for packaged builds; pass `--profile <name>` or set `HS_BUILD_PROFILE`.

Merge order is fixed:

```text
build-config/base.json
build-config/<env>.json
build-config/<env>.<platform>.json
secrets/<env>.json
build-config/profiles/<profile>.json
secrets/profiles/<profile>.json
```

Later files override earlier files. Profiles are rejected for `prod` unless `--allow-profile-in-prod` is passed.

## Resolving

Use `hst` as the single resolver:

```bash
npx hst build-config:resolve --env dev --platform web --format json
npx hst build-config:resolve --env prod --platform roku --out assets/meta/build-config.json
npx hst build-config:resolve --env dev --platform web --profile studio --explain
```

Vite serves `/assets/meta/build-config.json` dynamically in development by invoking the resolver on each request. Edit source overlays and refresh the browser; Vite does not need to restart.

`hosanna-tools` provides shared Vite plugins for host apps:

```ts
import {
  hosannaBuildConfigHotReloadPlugin,
  hosannaBuildConfigPlugin,
} from '@tantawowa/hosanna-tools/vite';

export default defineConfig({
  plugins: [
    hosannaBuildConfigPlugin({ platform: 'web' }),
    hosannaBuildConfigHotReloadPlugin(),
  ],
});
```

The plugin serves both raw JSON and Vite `?url` / `?import` requests, preserves `?env=` and `?profile=` from the page URL, and also honors `HS_BUILD_PROFILE`.

### Production log stripping

JavaScript console stripping follows the same environment/platform overlay model as the rest of build config. Production builds strip `console.*` calls by default; `dev`, `debug`, and `qa` builds keep them by default.

Make the choice explicit in an environment overlay when desired:

```json
// build-config/prod.json
{
  "build": {
    "stripLogs": true
  }
}
```

Set `stripLogs` to `false` to retain production logs. A platform overlay can make a narrower exception:

```json
// build-config/prod.web.json
{
  "build": {
    "stripLogs": false
  }
}
```

The shared Vite plugin applies this setting to web bundles. Stripping happens during bundling, so console arguments are not evaluated at runtime. `tsconfig` remains environment-neutral; TypeScript compilation is not responsible for production optimization.

Runtime code that needs to read the build config before `ConfigurationLoader.loadBuildConfig()` should use the shared path helper:

```ts
import { getBuildConfigRuntimePath } from '@hs-src/hosanna-ui/lib/BuildConfigRuntimePath';

const buildConfig = JSON.parse(ReadAsciiFile(getBuildConfigRuntimePath()));
```

`ConfigurationLoader.loadBuildConfig()` already uses this helper.

Packaged host builds resolve once before compilation:

```bash
npx hst build-config:resolve --env prod --platform roku --out assets/meta/build-config.json
npx hst run --platform roku --target device --env prod
```

For local profiles, either pass the profile to the resolver:

```bash
npx hst build-config:resolve --env dev --platform roku --profile no-spinner --out assets/meta/build-config.json
```

or set it as an environment variable for scripts that call the resolver:

```bash
HS_BUILD_PROFILE=no-spinner npx hst run --platform roku --target device
```

Build config resolution must preserve each platform's existing bootstrap contract. Do not change native bundle export shape, bridge entrypoint lookup, JavaScript runtime selection, package ids, or launcher behavior as part of a config fix without explicit human approval. If packaged native config cannot be delivered through `assets/meta/build-config.json` and the existing launcher/bridge flow, stop and discuss the contract change first.

Web development can switch profiles without restarting Vite:

```text
http://localhost:5170/?profile=no-spinner
```

Or start Vite with a default profile:

```bash
HS_BUILD_PROFILE=no-spinner npx hst run --platform web --target web
```

The generated config includes `$buildConfig` metadata with source file names. Secret source file names may appear there, but secret values must not be logged or written to manifests.

## Runtime APIs

Prefer build-config naming:

```ts
@injectBuildConfig('remoteDebug.isEnabled')
private remoteDebugEnabled?: boolean;

const host = AppUtils.getBuildConfig<string>('remoteDebug.host');
configurationLoader.loadBuildConfig();
configurationValidator.validateBuildConfig(config);
```

Deprecated aliases still work during migration:

```ts
@injectFlag('remoteDebug.isEnabled')
AppUtils.getDebugFlag<string>('remoteDebug.host');
configurationLoader.loadDebugFlags();
configurationValidator.validateDebugFlags(config);
```

## Remote App Config

Build config can define a remote app config base URL:

```json
{
  "config": {
    "baseUrl": "https://cdn.example.com/hosanna/config"
  }
}
```

Use `buildConfig.resolveRemoteAppConfigTarget(...)` instead of hand-building app config URLs. It follows the same order as local app config resolution: explicit `appConfig`, expression variant, platform variant, then `app.config.json`.
