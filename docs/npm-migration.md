# Migrate an application to npm

Hosanna UI 2 and Hosanna Tools 5 use npm for framework installation. The app's
`package.json` declares the framework, tools and compiler, and
`package-lock.json` records their resolved versions. Application imports and
`src/hosanna-*` paths stay the same.

## Existing application

Start from a clean application checkout. Save any local framework edits before
replacing an SDK directory.

```sh
npm install --ignore-scripts --save-dev --save-exact --include=optional @tantawowa/hosanna-ui@2.8.1 @tantawowa/hosanna-tools@5.4.4 @tantawowa/hosanna-eslint-plugin@2.2.0 @tantawowa/hsc@2.4.2
npx hst sdk:migrate --replace-existing
```

Apps using Vitest must also use a version supported by Tools 5: `>=3.2.0 <5`.
Upgrade older Vitest installations before installing the new tools.

The migration resolves the installed npm SDK, removes the old framework source
settings from `hosanna.json`, replaces the application `hosanna-ui` entry with
a link to that package, and repairs the registered framework source links.
It also removes the private source override left by older tools. Legacy
compiler settings are preserved by SDK migration. After adding the npm
compiler dependency, remove `transpiler-version` from the legacy file. Package versions belong in the
manifest and lockfile. Package version selection does not require
`hosanna.json`; remove a legacy file containing only a compiler pin after
moving that pin to npm, and preserve any
overrides still in use. AppConfig, build-config and HST/compiler project files
remain separate.

The prerequisite install skips lifecycle scripts so an old `postinstall` cannot
invoke a removed command before migration. Migration updates recognized old
install, update and generation scripts. Custom scripts using removed source
modes or generating inside the SDK require manual updates; the command reports
them before changing the app. Run your app's setup scripts after migration.

An existing SDK directory requires `--replace-existing`. Migration preserves
that directory as `hosanna-ui.before-npm`, including its Git history. Move any
existing backup before replacing another real SDK directory. Migration refuses a Git checkout with
uncommitted changes or a Git worktree/submodule directory; move those with the
appropriate Git commands first. An old link to an external checkout is replaced
without changing that checkout. Integration failures restore the configuration
and links.

Update scripts that invoke `bin/hsc` to use `hsc` inside npm scripts or
`npx hsc` in the terminal. Remove compiler activation and license-key secrets.
The compiler is a separate npm package, `@tantawowa/hsc`, installed above.
Run `npx hsc --version` and `npx hst doctor` to check it.

Review and commit the changed app manifests, lockfile, any remaining legacy
configuration, and `.gitignore`. Run the app's generation, Roku browser-emulator
build and native Roku build commands.

HST resolves the declared `@tantawowa/hsc` package. Check the compiler terms
shipped with that version when upgrading.

## Rebuild Roku code libraries with HSC 2.4.2

Use the matching `hs_bridge_core.brs` in every scope. A host compiled
with HSC 2.4.2 can call `hs_toStringNumeric` and `hs_toStringText`.

Build the host app and its code libraries with the same compiler. Libraries
using explicit receivers or registered method tables require core ABI 2.
Include one matching `hs_bridge_core.brs` in every scope that uses them.

Exercise a saved callback after the library initializes. A library built
with an older compiler can load successfully and then fail when it borrows
a zero-argument callback that relies on an implicit receiver.

## Subsequent installs and upgrades

```sh
npm ci
npx hst sdk:install
npx hst doctor
```

`npm ci` restores the locked framework, tools and matching native compiler.
`npx hst doctor --fix` repairs supported installation problems using the
project-selected compiler version, without upgrading it. To select a different
compiler, use `npx hst compiler:install <version>` or update `@tantawowa/hsc`
with npm, then commit the manifest and lockfile.

`sdk:install` integrates an already installed npm framework. It reports missing
packages and legacy settings rather than downloading another SDK.

To upgrade, install the desired framework version with npm and run
`sdk:install` again. Commit the updated manifest and lockfile. Use your existing
application setup script to run the integration step in CI.

The old framework `git-url`, `sdk-version`, `branch`, `distribution`, `flavour`,
`platforms`, and local-source settings are removed. Git/Keygen framework
downloads, fork synchronization, `framework:update`, and shared/embedded source
installation modes are no longer available in Tools 5.

## Develop against a local framework

Use a normal npm local dependency pointing to a Hosanna UI checkout:

```sh
npm install --save-dev /absolute/path/to/hosanna-ui
npx hst sdk:install
```

If the app still has an old SDK directory or link, run `sdk:migrate
--replace-existing` instead of `sdk:install` once. The package resolver is the
same for registry packages, local dependencies and npm links. The repository's
`rigs/` app declares `file:..` and uses this path for live framework development.

To verify the distributable itself, build `npm run package:source` in the
framework checkout, then install the resulting `dist/source/*.tgz` in the app.
Return to an exact registry version before committing an application release.
