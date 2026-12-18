# __APP_DISPLAY_NAME__

A reusable TypeScript library for Hosanna Roku apps and their browser emulator. `CounterService` demonstrates state owned by each instance without depending on a running application or a platform API.

## Develop

The creator installs dependencies and runs `npm run setup`. To restore this project on another machine:

```bash
nvm use
npm ci
npm run setup
code app.code-workspace
npm test
npm run lint
npm run test:package
```

Edit `src/library/CounterService.ts` and export your public API from `src/index.ts`. Keep shared code within Hosanna's TypeScript subset. These JavaScript and TypeScript checks run in Node.js.

## Consume the package

```bash
npm pack
# In a separate application:
npm install /absolute/path/to/__APP_NAME__-0.1.0.tgz
```

JavaScript consumers import `__APP_NAME__`, which loads compiled CommonJS and TypeScript declarations. TypeScript bundlers can import the original source:

```typescript
import { CounterService } from '__APP_NAME__/source';
```

For a native Roku build, expose the installed source through an app-owned link. The compiler excludes raw `node_modules` paths. From the consuming app root on macOS or Linux:

```bash
mkdir -p src/library-dependencies
ln -s ../../node_modules/__APP_NAME__/src src/library-dependencies/shared
```

Add `src/library-dependencies/shared` to the app's `.gitignore`, and recreate the link after restoring a checkout. Keep the package in `package.json` and the lockfile. Add `src/library-dependencies/**/*.ts` to the compiler project's `files` and the Roku TypeScript project's `include` if their existing `src/**/*.ts` patterns do not already cover it. Import the app-visible source path:

```typescript
import { CounterService } from '@hs-src/library-dependencies/shared';

const counter = new CounterService();
const count = counter.increment();
```

`npm run test:package` installs the actual tarball in a fresh temporary consumer, executes the public JavaScript entry, and typechecks the TypeScript source entry. The tarball includes source and built output, excluding tests, the framework and development tools. To also check the exact linked-source Roku consumer, pass an app's npm-installed compiler:

```bash
npm run test:package -- --compiler /absolute/path/to/app/node_modules/.bin/hsc
```

This optional check installs the SDK, creates the documented source link, compiles a fresh SceneGraph consumer and verifies that the resulting BrightScript contains the library implementation and no missing module references. It uses the compiler already installed in the app and does not install or update it. No compiler license key is required.

Run the consuming app's browser-emulator and native Roku builds when your library changes. A source-library package is different from a Roku `ComponentLibrary` archive. Use the `component-library` starter for independently loaded SceneGraph nodes.

## Publish

Choose your package name, license and version in `package.json`, add a license file, and remove `private: true` when you are ready to publish. `npm pack` builds the package first. Commit `package-lock.json` and verify `npm run lint`, `npm test`, and `npm run test:package` before publishing.

## Licenses

TantaWowa's starter code uses the MIT License. Keep `LICENSE-HOSANNA-STARTER.txt` with copies or substantial portions of the starter. You can choose your own terms for your additions. The npm package includes the starter notice.

Hosanna UI and Hosanna Tools use Apache-2.0. Check the license bundled with the installed version of `@tantawowa/hsc` for the compiler terms.
