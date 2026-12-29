# Hosanna UI

Source SDK for Roku applications. The browser runtime emulates Roku for
development and testing.

Install the SDK, tools and native Roku compiler from the app root.
Keep npm optional dependencies enabled so the launcher can select your host binary.

```sh
npm install --save-dev --save-exact --include=optional @tantawowa/hosanna-ui @tantawowa/hosanna-tools @tantawowa/hsc@2.4.2
npx hst sdk:install
npx hsc --version
```

Commit `package.json` and `package-lock.json`. On another machine, run `npm ci`
and `npx hst sdk:install`. The tooling maintains the existing `hosanna-ui` and
`src/hosanna-*` links so application imports and build paths keep working.
Generated application files stay in the application's `src-generated` directory.

Application tests can import `src/hosanna-ui/lib/test-utils.ts` from the installed
SDK. This test helper requires Vitest in the application and is not a runtime import.

The compiler is a separate npm dependency. HSC 2.4.2 requires no license key.
Read the Hosanna Compiler Binary License included in the compiler package.
The runtime and Hosanna fragments in generated apps use 0BSD.
When upgrading to HSC 2.4.2, rebuild the Roku host and its code libraries
together. Use the matching `hs_bridge_core.brs` in each scope so the
generated calls to `hs_toStringNumeric` and `hs_toStringText` can resolve.

With Tools 5.1.1 or later, HST resolves the compiler from `package.json` and the
lockfile. Remove legacy `transpiler-version` pins after declaring the npm package.
See [compiler migration](https://github.com/TantaWowa/hosanna-ui/blob/main/docs/npm-migration.md#existing-application).

The device chrome under `public/device-chrome/v1` is for development previews.
It must not be copied into an application's public directory or production output.

Hosanna UI uses Apache-2.0. When you distribute an app containing this
framework, provide the included `LICENSE` and applicable `NOTICE` text to
recipients. Mark any modified framework files. See the
[licensing FAQ](https://tantawowa.github.io/hosanna-ui/docs/the-basics-pricing-and-licensing).

[Source and documentation](https://github.com/TantaWowa/hosanna-ui)
