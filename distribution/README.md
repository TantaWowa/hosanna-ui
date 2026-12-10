# Hosanna UI

Source SDK for Roku applications. The browser runtime emulates Roku for
development and testing.

Install the framework and tools in your application, then connect the SDK:

```sh
npm install --save-dev @tantawowa/hosanna-ui @tantawowa/hosanna-tools
npx hst sdk:install
```

Commit `package.json` and `package-lock.json`. On another machine, run `npm ci`
and `npx hst sdk:install`. The tooling maintains the existing `hosanna-ui` and
`src/hosanna-*` links so application imports and build paths keep working.
Generated application files stay in the application's `src-generated` directory.

Application tests can import `src/hosanna-ui/lib/test-utils.ts` from the installed
SDK. This test helper requires Vitest in the application and is not a runtime import.

The TypeScript-to-BrightScript compiler is separate from this SDK. Install the
published native executable with
`npm install --save-dev --save-exact @tantawowa/hsc@1.58.0`. It uses the bundled
Hosanna Compiler Binary License and requires no license key. The compiler is
proprietary and closed source.
With Tools 5.1.1 or later, HST resolves the compiler from `package.json` and the
lockfile. Remove legacy `transpiler-version` pins after declaring the npm package;
see [compiler migration](https://github.com/TantaWowa/hosanna-ui/blob/main/docs/npm-migration.md#existing-application).

The device chrome under `public/device-chrome/v1` is for development previews.
It must not be copied into an application's public directory or production output.

[Source and documentation](https://github.com/TantaWowa/hosanna-ui)
