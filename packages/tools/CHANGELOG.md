# Changelog

Current Hosanna UI targets Roku only. The browser runtime emulates Roku for
development and testing. Older entries record targets that have since been retired.

## 5.4.4

- New projects use Hosanna UI 2.8.1. The app, MVVM, game and component
  library starters install HSC 2.4.2. The library starter has no compiler
  dependency. Existing projects keep their pins until you update them.

## 5.4.3

- All five starters install Hosanna UI 2.8.0 and ESLint plugin 2.2.0.
  The app, MVVM, game and component library starters keep HSC 2.4.0.

## 5.4.2

- All five starters install ESLint plugin 2.1.3 so node dictionary checks match HSC.
- The app, MVVM, game and component library starters now install HSC 2.4.0.
  Rebuild a host app and its code libraries together when upgrading to this
  compiler. Existing projects keep their current compiler until you update it.

## 5.4.1

- New projects install Hosanna UI 2.7.0 and ESLint plugin 2.1.2. The app,
  MVVM, game and component library starters use HSC 2.3.0.
- The app and MVVM starters type their Roku scene callbacks explicitly.
- Solid screen generation preserves types for installed hooks, tuple
  elements, methods on props and service updates. Errors in the original
  screen are still reported at their TypeScript locations.

See [Tools releases](https://github.com/TantaWowa/hosanna-ui/releases?q=tools)
for the monorepo history. The entries below cover the standalone package.

# [4.0.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.32.0...v4.0.0) (2026-11-03)


### Bug Fixes

* **shapes:** fit precompiled pill patches to declared dimensions ([#163](https://github.com/TantaWowa/hosanna-tools/issues/163)) ([111288b](https://github.com/TantaWowa/hosanna-tools/commit/111288bba74d8f8c6028e69769bac554211b3b83))
* support recovery of tagged npm publications ([f68734c](https://github.com/TantaWowa/hosanna-tools/commit/f68734c1e0107c3473663d01a062c5ec1fa88724))

# [3.32.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.31.1...v3.32.0) (2026-10-03)


### Features

* allow SDK installs without consumer dependency changes ([fedae6d](https://github.com/TantaWowa/hosanna-tools/commit/fedae6d984f7344f8a784306b3587d445c37af63))

## [3.31.1](https://github.com/TantaWowa/hosanna-tools/compare/v3.31.0...v3.31.1) (2026-10-01)


### Bug Fixes

* allow slow Apple simulator app installs ([#162](https://github.com/TantaWowa/hosanna-tools/issues/162)) ([e24f121](https://github.com/TantaWowa/hosanna-tools/commit/e24f1213f07292278a848a010ddeed6262af1ee1))

# [3.31.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.30.0...v3.31.0) (2026-10-01)

# [3.30.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.29.4...v3.30.0) (2026-09-30)


### Features

* launch installed apps with generic runtime values ([#160](https://github.com/TantaWowa/hosanna-tools/issues/160)) ([4d841e2](https://github.com/TantaWowa/hosanna-tools/commit/4d841e2ece19a296c511996750f42aa248191d09))

## [3.29.4](https://github.com/TantaWowa/hosanna-tools/compare/v3.29.3...v3.29.4) (2026-09-21)


### Bug Fixes

* **testing:** restart Roku test sessions after deployment ([#159](https://github.com/TantaWowa/hosanna-tools/issues/159)) ([eecca96](https://github.com/TantaWowa/hosanna-tools/commit/eecca967bb3ec2bfa349c89df9d0f4623de71fe1))

## [3.29.3](https://github.com/TantaWowa/hosanna-tools/compare/v3.29.2...v3.29.3) (2026-09-17)


### Bug Fixes

* **testing:** preserve browser keyboard and dialog ownership ([14c2d75](https://github.com/TantaWowa/hosanna-tools/commit/14c2d756561e2813412f58c0e765b08fdacfa7e7))

## [3.29.2](https://github.com/TantaWowa/hosanna-tools/compare/v3.29.1...v3.29.2) (2026-09-16)


### Bug Fixes

* keep component-library extraction silent ([#154](https://github.com/TantaWowa/hosanna-tools/issues/154)) ([6152ca6](https://github.com/TantaWowa/hosanna-tools/commit/6152ca688560f2433f1a6fc00cb34b821fe88da0))

## [3.29.1](https://github.com/TantaWowa/hosanna-tools/compare/v3.29.0...v3.29.1) (2026-09-11)

# [3.29.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.28.1...v3.29.0) (2026-09-08)


### Bug Fixes

* **android:** preserve runtime identity and strip disabled logging ([#149](https://github.com/TantaWowa/hosanna-tools/issues/149)) ([d26d5e8](https://github.com/TantaWowa/hosanna-tools/commit/d26d5e8080765fee588f17281022c15c52cd35af))

## [3.28.1](https://github.com/TantaWowa/hosanna-tools/compare/v3.28.0...v3.28.1) (2026-08-29)


### Bug Fixes

* **vite:** preserve consumer plugin compatibility ([#146](https://github.com/TantaWowa/hosanna-tools/issues/146)) ([6c6df4f](https://github.com/TantaWowa/hosanna-tools/commit/6c6df4fb879b2d4537ea8a0938d26c66c685a6b9))

# [3.28.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.27.0...v3.28.0) (2026-08-29)


### Bug Fixes

* **testing:** support native debugger fallback identity ([#145](https://github.com/TantaWowa/hosanna-tools/issues/145)) ([bd69522](https://github.com/TantaWowa/hosanna-tools/commit/bd6952272ad42484fbd9895d7a8a3333fd97f528))

# [3.27.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.26.0...v3.27.0) (2026-08-29)


### Features

* **build:** isolate browser and Roku outputs ([#144](https://github.com/TantaWowa/hosanna-tools/issues/144)) ([b61cf37](https://github.com/TantaWowa/hosanna-tools/commit/b61cf3790de5124231c178c894380cce2b3c2f58))

# [3.26.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.25.0...v3.26.0) (2026-08-28)


### Features

* package versioned code bundle descriptors ([#143](https://github.com/TantaWowa/hosanna-tools/issues/143)) ([a6f1bb9](https://github.com/TantaWowa/hosanna-tools/commit/a6f1bb9c96b82de3d6536f6d4a907358fe2873f2))

# [3.25.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.24.0...v3.25.0) (2026-08-27)

# [3.24.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.23.0...v3.24.0) (2026-08-27)


### Bug Fixes

* **license:** unify activated credentials across tooling ([#141](https://github.com/TantaWowa/hosanna-tools/issues/141)) ([f4fdf2a](https://github.com/TantaWowa/hosanna-tools/commit/f4fdf2a7c8786a9fe2b4e2dd762a44fb906ff107))
* **mcp:** reject correlated SetError responses with app error message ([#140](https://github.com/TantaWowa/hosanna-tools/issues/140)) ([7abe2d9](https://github.com/TantaWowa/hosanna-tools/commit/7abe2d9c73663deb8542d12b84c7b69e094e43b8))

# [3.23.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.22.0...v3.23.0) (2026-08-22)


### Bug Fixes

* **testing:** restart Roku before deep-link relaunch ([#138](https://github.com/TantaWowa/hosanna-tools/issues/138)) ([23f0241](https://github.com/TantaWowa/hosanna-tools/commit/23f0241ef32713032c0435b5a1bade20b423eeee))

# [3.22.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.21.0...v3.22.0) (2026-08-21)


### Features

* capture tvOS input for debug overlay ([#136](https://github.com/TantaWowa/hosanna-tools/issues/136)) ([5f32391](https://github.com/TantaWowa/hosanna-tools/commit/5f3239152609f61eb30e6d5ee587c8b7cd77db8b))
* **testing:** harden native rendering capture ([#137](https://github.com/TantaWowa/hosanna-tools/issues/137)) ([cb698c6](https://github.com/TantaWowa/hosanna-tools/commit/cb698c6eda8fa75cdadf54e2938fc0ac27f50bda))

# [3.21.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.20.0...v3.21.0) (2026-08-20)


### Features

* **testing:** support configurable startup-ready phases ([#134](https://github.com/TantaWowa/hosanna-tools/issues/134)) ([78ab335](https://github.com/TantaWowa/hosanna-tools/commit/78ab335fb7e90d938a0697c0fbc5e8eaa911de39))

# [3.20.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.19.0...v3.20.0) (2026-08-20)


### Features

* **ci:** add config-driven project actions ([#135](https://github.com/TantaWowa/hosanna-tools/issues/135)) ([195e8ff](https://github.com/TantaWowa/hosanna-tools/commit/195e8ffca2cd68956de5701dd934e5f766dfc836))

# [3.19.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.18.1...v3.19.0) (2026-08-17)


### Bug Fixes

* **roku:** preserve installed channel during deploy ([#133](https://github.com/TantaWowa/hosanna-tools/issues/133)) ([3a0ec15](https://github.com/TantaWowa/hosanna-tools/commit/3a0ec15129747e36729d68a1f48f8ab5c014d2d9))

## [3.18.1](https://github.com/TantaWowa/hosanna-tools/compare/v3.18.0...v3.18.1) (2026-08-15)


### Features

* repair required SDK consumer dependencies ([#131](https://github.com/TantaWowa/hosanna-tools/issues/131)) ([3769461](https://github.com/TantaWowa/hosanna-tools/commit/3769461106db8501f8a5470519eab156fc3c674f))

# [3.18.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.17.0...v3.18.0) (2026-08-14)


### Features

* **web-tv:** add Browser, Tizen, and webOS tooling ([#129](https://github.com/TantaWowa/hosanna-tools/issues/129)) ([b2982a8](https://github.com/TantaWowa/hosanna-tools/commit/b2982a8942ac7250bb1d6568b845a71f0d32b5d4))

# [3.17.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.16.0...v3.17.0) (2026-08-13)


### Features

* **native:** add AnimatedImage dependencies ([#128](https://github.com/TantaWowa/hosanna-tools/issues/128)) ([40dd06c](https://github.com/TantaWowa/hosanna-tools/commit/40dd06c5c082948f6db77da696de16977d8c0de0))

# [3.16.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.15.6...v3.16.0) (2026-08-09)


### Features

* **web:** add reusable PWA build scaffolding ([1810af6](https://github.com/TantaWowa/hosanna-tools/commit/1810af6e4c69ee350bbdb54bbd97333623008ad6))

## [3.15.6](https://github.com/TantaWowa/hosanna-tools/compare/v3.15.5...v3.15.6) (2026-08-08)

## [3.15.5](https://github.com/TantaWowa/hosanna-tools/compare/v3.15.4...v3.15.5) (2026-08-08)

## [3.15.4](https://github.com/TantaWowa/hosanna-tools/compare/v3.15.3...v3.15.4) (2026-08-08)


### Bug Fixes

* target the selected CarPlay simulator ([#125](https://github.com/TantaWowa/hosanna-tools/issues/125)) ([de3f823](https://github.com/TantaWowa/hosanna-tools/commit/de3f8235ff7fc09cb455053eb7a424786d7604d9))

## [3.15.3](https://github.com/TantaWowa/hosanna-tools/compare/v3.15.2...v3.15.3) (2026-08-08)

## [3.15.2](https://github.com/TantaWowa/hosanna-tools/compare/v3.15.1...v3.15.2) (2026-08-08)

## [3.15.1](https://github.com/TantaWowa/hosanna-tools/compare/v3.15.0...v3.15.1) (2026-08-08)


### Bug Fixes

* clean generated Roku outputs before builds ([804c9b5](https://github.com/TantaWowa/hosanna-tools/commit/804c9b5d3ba2d439240fdf8cd534cdd14ec3964b))
* preserve missing exact static mappings ([85c09e2](https://github.com/TantaWowa/hosanna-tools/commit/85c09e291935eef810fdf9f999591a38eb4c00f1))

# [3.15.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.14.1...v3.15.0) (2026-08-06)


### Features

* **roku:** enforce package size limit ([#121](https://github.com/TantaWowa/hosanna-tools/issues/121)) ([8cbf870](https://github.com/TantaWowa/hosanna-tools/commit/8cbf870e2022f5782f9759eef5a390070cdb4198))

## [3.14.1](https://github.com/TantaWowa/hosanna-tools/compare/v3.14.0...v3.14.1) (2026-08-05)


### Bug Fixes

* **vite:** narrow esbuild drop type for Vite plugin compatibility ([be1de3a](https://github.com/TantaWowa/hosanna-tools/commit/be1de3a6e2bb71c16a960afe3dfd467658a8d509))

# [3.14.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.13.0...v3.14.0) (2026-08-05)


### Bug Fixes

* allow custom Roku package environments ([1aa47a2](https://github.com/TantaWowa/hosanna-tools/commit/1aa47a2f970568abc44b65e0e1f7766a9b19a123))
* validate static bundles before writing ([f943fcf](https://github.com/TantaWowa/hosanna-tools/commit/f943fcfcf76ab0868b5d595cb78fb49b8b0db34c))


### Features

* precompile static asset bundles with app config ([6f6b909](https://github.com/TantaWowa/hosanna-tools/commit/6f6b90923505441ae672e264207ec8efa255158e))

# [3.13.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.12.1...v3.13.0) (2026-07-31)


### Bug Fixes

* bound Apple simulator commands ([fa047fe](https://github.com/TantaWowa/hosanna-tools/commit/fa047fe5c4fea30367d9a725cd28a556f00a7ef3))
* bound Apple simulator control commands ([5b11797](https://github.com/TantaWowa/hosanna-tools/commit/5b1179700290fd0d4d393580bcaaff4cdb0dd573))
* configure Apple run asset server ([f582a4c](https://github.com/TantaWowa/hosanna-tools/commit/f582a4c585acfdf4332dbc80f6cbe6188d9f9609))
* require LAN host for Apple devices ([2488ea7](https://github.com/TantaWowa/hosanna-tools/commit/2488ea7d82e2e67fd1f20b30a7e1c7256ffd4c3f))

## [3.12.1](https://github.com/TantaWowa/hosanna-tools/compare/v3.12.0...v3.12.1) (2026-07-22)

# [3.12.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.11.0...v3.12.0) (2026-07-22)


### Features

* add cross-platform video capture ([e6a8a95](https://github.com/TantaWowa/hosanna-tools/commit/e6a8a95def9708ab388234f37bed7cb580e782cd))

# [3.11.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.10.2...v3.11.0) (2026-07-20)


### Bug Fixes

* **apple:** honor overlay launch flags ([3493dee](https://github.com/TantaWowa/hosanna-tools/commit/3493deece5735e85b4e43213ca0b84341b68a716))
* **debugger:** harden app heartbeat and dynamic port binding ([5afe71c](https://github.com/TantaWowa/hosanna-tools/commit/5afe71c3afacec9201044e89f9e15819becfa36b))


### Features

* **build-config:** add generic Roku asset server URL ([9976c60](https://github.com/TantaWowa/hosanna-tools/commit/9976c6040503cea3055825c27f4643f8f351d973))

## [3.10.2](https://github.com/TantaWowa/hosanna-tools/compare/v3.10.1...v3.10.2) (2026-07-18)

## [3.10.1](https://github.com/TantaWowa/hosanna-tools/compare/v3.10.0...v3.10.1) (2026-07-17)

# [3.10.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.9.0...v3.10.0) (2026-07-17)

# [3.9.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.8.0...v3.9.0) (2026-07-15)

# [3.8.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.7.8...v3.8.0) (2026-07-15)

## [3.7.8](https://github.com/TantaWowa/hosanna-tools/compare/v3.7.7...v3.7.8) (2026-07-14)


### Bug Fixes

* **native:** normalize managed SDK migrations ([#92](https://github.com/TantaWowa/hosanna-tools/issues/92)) ([540c18c](https://github.com/TantaWowa/hosanna-tools/commit/540c18c99d05e0765800aeff5fa00526f1f423cb))

## [3.7.7](https://github.com/TantaWowa/hosanna-tools/compare/v3.7.6...v3.7.7) (2026-07-14)

## [3.7.6](https://github.com/TantaWowa/hosanna-tools/compare/v3.7.5...v3.7.6) (2026-07-14)


### Bug Fixes

* keep local SDK source overrides private ([a1636ac](https://github.com/TantaWowa/hosanna-tools/commit/a1636ace063d99fb4b25519749b95f1410e55948))

## [3.7.5](https://github.com/TantaWowa/hosanna-tools/compare/v3.7.4...v3.7.5) (2026-07-14)

## [3.7.4](https://github.com/TantaWowa/hosanna-tools/compare/v3.7.3...v3.7.4) (2026-07-14)

## [3.7.3](https://github.com/TantaWowa/hosanna-tools/compare/v3.7.2...v3.7.3) (2026-07-14)

## [3.7.2](https://github.com/TantaWowa/hosanna-tools/compare/v3.7.1...v3.7.2) (2026-07-14)


### Bug Fixes

* tolerate npm registry propagation ([311c72c](https://github.com/TantaWowa/hosanna-tools/commit/311c72cfa190c6af0c6097c91caefbfd34061494))

## [3.7.1](https://github.com/TantaWowa/hosanna-tools/compare/v3.7.0...v3.7.1) (2026-07-14)


### Bug Fixes

* ignore shared SDK symlink ([054948c](https://github.com/TantaWowa/hosanna-tools/commit/054948c15b58c2eee1fa49f2c226d16245709d34))

# [3.7.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.6.2...v3.7.0) (2026-07-14)


### Features

* **roku:** add Hosanna command sender ([2cc8d0a](https://github.com/TantaWowa/hosanna-tools/commit/2cc8d0ab62779ccb8da8c07a4bfb4fe7fb0e97df))
* support immutable full-source SDK modes ([181edaf](https://github.com/TantaWowa/hosanna-tools/commit/181edaf647d6222a9c259a6af00e638681b60d26))

## [3.6.2](https://github.com/TantaWowa/hosanna-tools/compare/v3.6.1...v3.6.2) (2026-07-11)


### Bug Fixes

* ship TypeScript runtime dependency ([10d37c2](https://github.com/TantaWowa/hosanna-tools/commit/10d37c26f1b0bd2be647b8165f6cfa73c96138a8))

## [3.6.1](https://github.com/TantaWowa/hosanna-tools/compare/v3.6.0...v3.6.1) (2026-07-11)


### Bug Fixes

* allow public Keygen config examples in source archives ([aee354a](https://github.com/TantaWowa/hosanna-tools/commit/aee354a7a76868f985d7089787b8fe827cf8af62))


### Features

* support full-source Keygen installs ([2893b8f](https://github.com/TantaWowa/hosanna-tools/commit/2893b8f4996b804d41f391956a5f209ede65a34a))

# [3.6.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.5.1...v3.6.0) (2026-07-10)

## [3.5.1](https://github.com/TantaWowa/hosanna-tools/compare/v3.5.0...v3.5.1) (2026-07-07)


### Bug Fixes

* **updater:** drop the 1.31.0 version gate on the hosanna-bridge-core symlink ([2e5bbf3](https://github.com/TantaWowa/hosanna-tools/commit/2e5bbf368c8e348e5dbccb36c356ebd0e5254a8f))

# [3.5.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.4.0...v3.5.0) (2026-07-07)


### Bug Fixes

* **run:** skip adb probes of offline emulators in target discovery ([1053ed4](https://github.com/TantaWowa/hosanna-tools/commit/1053ed42b72a4257b834548a0b5cd9b433663623))

# [3.4.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.3.0...v3.4.0) (2026-07-03)


### Features

* **mcp/diff_focus:** capture programmatic setFocus origins ("who set focus") ([#72](https://github.com/TantaWowa/hosanna-tools/issues/72)) ([100d7f2](https://github.com/TantaWowa/hosanna-tools/commit/100d7f2d15157f51e6ccd5abc84681994e62e1e8))

# [3.3.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.2.0...v3.3.0) (2026-07-01)


### Bug Fixes

* stage Roku build config after HSC ([56d7af4](https://github.com/TantaWowa/hosanna-tools/commit/56d7af4c298ffb4e530b282fcd52276f139c57c0))

# [3.2.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.1.0...v3.2.0) (2026-06-22)

# [3.1.0](https://github.com/TantaWowa/hosanna-tools/compare/v3.0.0...v3.1.0) (2026-06-22)

# [3.0.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.26.0...v3.0.0) (2026-06-22)


### Bug Fixes

* forward Roku deploy timeout through hst run ([36d6c31](https://github.com/TantaWowa/hosanna-tools/commit/36d6c313515aa37fdf72ca1fc8a59e6829446686))
* run native build-only through native executor ([b0f59a4](https://github.com/TantaWowa/hosanna-tools/commit/b0f59a4a64eedeac65d23ffc481f6d1cf74d8642))
* stabilize Roku run tests ([cfead4b](https://github.com/TantaWowa/hosanna-tools/commit/cfead4b9798829d450c7b5a0d3b162a5117e38d6))

# [2.26.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.25.0...v2.26.0) (2026-06-20)

# [2.25.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.24.0...v2.25.0) (2026-06-20)

# [2.24.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.23.0...v2.24.0) (2026-06-18)

# [2.23.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.22.0...v2.23.0) (2026-06-14)


### Bug Fixes

* fetch client remotes before framework sync pushes ([c2afb69](https://github.com/TantaWowa/hosanna-tools/commit/c2afb695095c28a85794a508b47eea9f456e2d2f))
* force SDK repair during env auto-fix ([7c38d3d](https://github.com/TantaWowa/hosanna-tools/commit/7c38d3dbb13d203a94356f68aec00d5c56e15c05))


### Features

* **cli:** overhaul hst command surface ([dea1288](https://github.com/TantaWowa/hosanna-tools/commit/dea1288660549e966328e34d66b584034b25b9b3))
* framework distribution — tier-1 fork sync + license-gated keygen installs ([57e2701](https://github.com/TantaWowa/hosanna-tools/commit/57e27011a1caa473b3fac1ff0d8e11ef0ceb1c46))

# [2.22.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.21.0...v2.22.0) (2026-06-13)


### Features

* **device:** add unified `hst device:list` and `hst device:run` commands backed by shared device drivers, configured device loading, Roku SSDP discovery, and TCP log streaming ([#70](https://github.com/TantaWowa/hosanna-tools/issues/70)) ([451d4db](https://github.com/TantaWowa/hosanna-tools/commit/451d4db4eafe095631d8798d0d43deda24194cf3))
* **updater:** add a semver-keyed framework source symlink registry with `symlink-extra-folders` and `symlink-registry` project overrides ([#69](https://github.com/TantaWowa/hosanna-tools/issues/69)) ([2ad4ac7](https://github.com/TantaWowa/hosanna-tools/commit/2ad4ac7eee06a866bde058dbd0b18f2eba7eebee))


### Bug Fixes

* **device:** keep `device:run` log streaming alive until process exit and preserve caller cwd for Roku deploy/source-map resolution ([#70](https://github.com/TantaWowa/hosanna-tools/issues/70)) ([451d4db](https://github.com/TantaWowa/hosanna-tools/commit/451d4db4eafe095631d8798d0d43deda24194cf3))
* **updater:** reject path traversal in symlink folder entries and create parent folders for nested symlink paths ([#69](https://github.com/TantaWowa/hosanna-tools/issues/69)) ([2ad4ac7](https://github.com/TantaWowa/hosanna-tools/commit/2ad4ac7eee06a866bde058dbd0b18f2eba7eebee))


### Documentation

* add internal keygen distribution TODO and test plan ([477199d](https://github.com/TantaWowa/hosanna-tools/commit/477199ddfe832235548cc35691b4d96b8aaef69b))

# [2.21.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.20.0...v2.21.0) (2026-06-10)


### Features

* hst game prep-level — normalize Tiled exports to the Hs2d runtime subset ([#67](https://github.com/TantaWowa/hosanna-tools/issues/67)) ([1cba8b8](https://github.com/TantaWowa/hosanna-tools/commit/1cba8b8a7eb719544926269807584964c254a3e3))

# [2.20.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.19.0...v2.20.0) (2026-06-04)


### Bug Fixes

* address embeddable API review feedback ([540277e](https://github.com/TantaWowa/hosanna-tools/commit/540277e619c9de533532667c8098176efd36292e))


### Features

* expose hosanna tools as library API ([9c6eff0](https://github.com/TantaWowa/hosanna-tools/commit/9c6eff061c1c4e63436ab33f5da4b22ae6b070d8))

# [2.19.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.18.0...v2.19.0) (2026-06-02)


### Features

* add build config resolver ([b5dbd58](https://github.com/TantaWowa/hosanna-tools/commit/b5dbd589305f659948417ad60ca17d38f78d1bd1))

# [2.18.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.17.0...v2.18.0) (2026-05-13)


### Features

* **cli:** add option to keep temporary recordings and implement cleanup functionality ([83e348a](https://github.com/TantaWowa/hosanna-tools/commit/83e348a8c5d3a567a4d187c91e0345ef2fb95320))
* **cli:** add RASP export functionality and enhance CLI commands ([440a7ef](https://github.com/TantaWowa/hosanna-tools/commit/440a7ef6202ada3ec026c9a06e76c0444f500cb7))
* **cli:** update RASP export functionality and improve YAML handling ([c3ce539](https://github.com/TantaWowa/hosanna-tools/commit/c3ce53913f8d1bccdc47601dce347517e8abf97e))

# [2.17.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.16.0...v2.17.0) (2026-05-11)


### Features

* **ci:** prepare runtime debug flags ([34f7e4b](https://github.com/TantaWowa/hosanna-tools/commit/34f7e4bb06b04756c16c73b15456a4997752a30e))

# [2.16.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.15.0...v2.16.0) (2026-04-29)


### Bug Fixes

* **env-info:** improve branch sync status checks in evaluateEnv function ([dad93c1](https://github.com/TantaWowa/hosanna-tools/commit/dad93c16d9a1331fcf67bf299f951ee5db9c112e))
* **release:** verify npm publish before next bump ([e9fb8ba](https://github.com/TantaWowa/hosanna-tools/commit/e9fb8ba65e5af2c6b22e88a5289529e29fc534cf))


### Features

* **tests:** add unit tests for CVDiagnosticEngine functionality ([5933c66](https://github.com/TantaWowa/hosanna-tools/commit/5933c664aa2e4d1236539eaf34c76c157385ca94))


### Reverts

* Revert "bump" ([afb0b4b](https://github.com/TantaWowa/hosanna-tools/commit/afb0b4b4c1003cfed945ccbb493f023036ceac77))

# [2.16.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.15.0...v2.16.0) (2026-04-29)


### Bug Fixes

* **env-info:** improve branch sync status checks in evaluateEnv function ([dad93c1](https://github.com/TantaWowa/hosanna-tools/commit/dad93c16d9a1331fcf67bf299f951ee5db9c112e))


### Features

* **tests:** add unit tests for CVDiagnosticEngine functionality ([5933c66](https://github.com/TantaWowa/hosanna-tools/commit/5933c664aa2e4d1236539eaf34c76c157385ca94))

# [2.15.0](https://github.com/TantaWowa/hosanna-tools/compare/v2.14.1...v2.15.0) (2026-04-14)


### Bug Fixes

* **mcp:** address Copilot review comments on PR [#54](https://github.com/TantaWowa/hosanna-tools/issues/54) ([e3207d9](https://github.com/TantaWowa/hosanna-tools/commit/e3207d91d6e6c657dac3d483f81ff623024da34b))
* **mcp:** address Copilot review comments on PR [#55](https://github.com/TantaWowa/hosanna-tools/issues/55) ([2214747](https://github.com/TantaWowa/hosanna-tools/commit/2214747bede68c0cf85d5babc1c212e64d3339b1))
* **mcp:** address follow-up Copilot comments on PR [#55](https://github.com/TantaWowa/hosanna-tools/issues/55) ([0a3ce04](https://github.com/TantaWowa/hosanna-tools/commit/0a3ce041f741f5a759676bb1c11180f8ff77dfc8))


### Features

* **cdp:** introduce CDP endpoint management and refactor related imports ([6c88088](https://github.com/TantaWowa/hosanna-tools/commit/6c88088b9b7ce4980686b89c687247b5f821150b))
* **cli:** enhance cloud-agent-setup command with detailed help and epilog ([a565d1c](https://github.com/TantaWowa/hosanna-tools/commit/a565d1c80ad88d022a7005b816a2018fd46f32b4))
* **cli:** secrets:* commands and env:cloud-agent-setup ([#58](https://github.com/TantaWowa/hosanna-tools/issues/58)) ([f8ce0f9](https://github.com/TantaWowa/hosanna-tools/commit/f8ce0f9d82216aad448b730728e489466817b071))
* **mcp:** add Roku deploy tools, CV diagnostic engine, and diagnostic report endpoint ([420a9cb](https://github.com/TantaWowa/hosanna-tools/commit/420a9cb94b08896086edcb6b5b46c60c4018d382))
* **mcp:** add token tracker and compact mode for get_collection_view ([9dd08a8](https://github.com/TantaWowa/hosanna-tools/commit/9dd08a8518ce1afe4f323ddb043af3d4c318d37c))
* **mcp:** enhance CV recording and diagnostics with key sequence extraction and event handling ([1821b94](https://github.com/TantaWowa/hosanna-tools/commit/1821b94ae9c3c5bbcc9b21c450a90b4c4d2eec03))

## Unreleased

### Fixed

- `secrets:list` without `--template` now lists `.secrets` keys (yargs always populates option keys; detection uses `argvIncludesSecretsTemplateFlag()` on raw argv).
- `env:cloud-agent-setup --start-app`: await spawn success or `error` before `unref` so spawn failures reject instead of crashing the process.
- `command-debugger.test.ts`: wait for management HTTP port after `startCommandDebugger` so CI does not hit `fetch` ECONNREFUSED from racing `listen`.

### Added

- **`secrets:*` commands** — `secrets:list`, `secrets:check`, `secrets:exec`, and `secrets:init` for portable `.secrets` / `.secrets.example` workflows (list keys without values, validate, run commands with env injection, scaffold from template).
- **`env:cloud-agent-setup`** — Restores debug flags from `DEBUG_FLAGS_*_BASE64`, writes a minimal `debug-flags.dev.json` when needed, patches `remoteDebug` for agents, and optionally starts the command debugger and `npm run dev`.
- **Docs:** README and MCP README now document **Cursor Settings → Add Custom MCP** (command/args/env) for `hosanna-mcp`, and how that relates to Cloud Agents + `env:cloud-agent-setup`. `AGENTS.md` includes a short MCP snippet for app repos.

## [2.14.1](https://github.com/TantaWowa/hosanna-tools/compare/v2.13.0...v2.14.1) (2026-04-05)


### Features

* **mcp-server:** add debug command script and enhance timeout management ([7171185](https://github.com/TantaWowa/hosanna-tools/commit/7171185641c0824cb15c74595dbe8d4fcb6c71b2))
* **mcp-server:** add Hosanna debugger MCP server, tools, and docs ([637aac3](https://github.com/TantaWowa/hosanna-tools/commit/637aac3aa6bb71e5b04174811c93e0aab9045977))
* **mcp-server:** add performance tracking tools for frame timing and resource utilization ([14f8839](https://github.com/TantaWowa/hosanna-tools/commit/14f88394e12e713953defd7294334002a3af7fdb))
* **mcp-server:** add reload_web_app tool for web app reload functionality ([1659506](https://github.com/TantaWowa/hosanna-tools/commit/16595069f44fda6c3f7913bdf7534677efef5431))
* **mcp-server:** enhance app log management with appId filtering ([bcbaf15](https://github.com/TantaWowa/hosanna-tools/commit/bcbaf153dcf3ecfd1e3954fd7a619bcbc5df65ea))
* **mcp-server:** enhance Hosanna debugger client with connection diagnostics and tools ([095ce6e](https://github.com/TantaWowa/hosanna-tools/commit/095ce6ee26c21dc53ef4c5aedc90d12e129850a6))
* **mcp-server:** enhance HosannaDebuggerClient with app status caching and command matching ([1d92fd9](https://github.com/TantaWowa/hosanna-tools/commit/1d92fd9f0a2716ce1091a34c8cddf2f12b4c8e95))
* **mcp-server:** implement app log management tools in Hosanna debugger ([568f56a](https://github.com/TantaWowa/hosanna-tools/commit/568f56a27d8fee20098fcfbd9216dfe4cc278d40))

## [2.14.0] - 2026-04-04

### Added
- **Hosanna debugger MCP server** (`hosanna-mcp`): Model Context Protocol server with tools for driving and inspecting Hosanna apps during development ([637aac3](https://github.com/Tantawowa/hosanna-tools/commit/637aac3))
- MCP tools including app logs, performance/frame timing, resource utilization, connection diagnostics, and remote control key events
- `reload_web_app` MCP tool to trigger a reload of the web dev app ([1659506](https://github.com/Tantawowa/hosanna-tools/commit/1659506))
- Debug command script and improved timeout handling for the MCP server ([7171185](https://github.com/Tantawowa/hosanna-tools/commit/7171185))

### Changed
- `HosannaDebuggerClient`: app status caching, command matching, and related MCP reliability improvements ([1d92fd9](https://github.com/Tantawowa/hosanna-tools/commit/1d92fd9))
- Command debugger: improved key event handling and error logging ([a42bb31](https://github.com/Tantawowa/hosanna-tools/commit/a42bb31))
- Documentation layout: removed outdated demo/cheatsheet assets; README updates for MCP usage ([8b79b5c](https://github.com/Tantawowa/hosanna-tools/commit/8b79b5c))

## [2.13.0] - 2026-03-03

### Added
- Command debugger management API: keypress endpoints for simulating remote control input on connected apps
  - `POST /keypress/:key?appId=xxx` – full key press (down + up)
  - `POST /keydown/:key?appId=xxx` – key down only
  - `POST /keyup/:key?appId=xxx` – key up only
- Command debugger: ECP-like device commands via `PostToDevice` with `http.fetch` – send HTTP requests to Roku devices (port 8060) for `/query`, `/launch`, and key events
- Include git hash in build information and update CLI output ([2cdad40](https://github.com/Tantawowa/hosanna-tools/commit/2cdad40))

## [2.12.0] - 2026-03-02

### Changed
- `local-release.sh` now auto-sets `GITHUB_TOKEN` from `gh auth token` when not in env
- Improved error handling and logging in run-roku and roku-stack-resolver ([6f59f90](https://github.com/Tantawowa/hosanna-tools/commit/6f59f90))

## [2.11.0] - 2026-02-21

### Added
- Added `r` key in run-roku log mode to redeploy without restarting (press `r` while streaming logs to rebuild and redeploy)
- Added `local-release.sh` script for local npm publishing, mirroring CI release steps ([dc754fa](https://github.com/Tantawowa/hosanna-tools/commit/dc754fa))
- Added `--applySourceMapToPaths` option to control source map resolution for stack traces when `--log-output` is enabled ([cbd2ba8](https://github.com/Tantawowa/hosanna-tools/commit/cbd2ba8))
- Added `assignPortConnectionTimeoutMs` option for command debugger to release port when apps fail to connect via WebSocket ([7432ce6](https://github.com/Tantawowa/hosanna-tools/commit/7432ce6))

### Changed
- Refactored roku-stack-resolver: removed `formatOriginalSource`, integrated logic into `formatMapping`, improved `processLine` handling ([dde27b2](https://github.com/Tantawowa/hosanna-tools/commit/dde27b2))
- Enhanced connection timeout handling for unconnected apps in command debugger ([27a7dfd](https://github.com/Tantawowa/hosanna-tools/commit/27a7dfd))

### Fixed
- Enhanced error handling in run-roku for test environments to skip infinite waits and propagate errors ([5f546c7](https://github.com/Tantawowa/hosanna-tools/commit/5f546c7))

## [2.10.0] - 2026-02-10

### Added
- Added `adm-zip` type declaration file for improved TypeScript support

### Changed
- Improved debugger checks and port handling in CLI and dev-runner ([159ba46](https://github.com/Tantawowa/hosanna-tools/commit/159ba46))
- Enhanced TCP fallback logic in dev-runner and updated README ([c8d1daf](https://github.com/Tantawowa/hosanna-tools/commit/c8d1daf))

### Fixed
- Mocked `process.exit` in dev-runner tests and clarified re-export comment ([7f17296](https://github.com/Tantawowa/hosanna-tools/commit/7f17296))

## [2.9.0] - 2026-02-08

### Added
- Added multi-app support with management port for command debugger ([2356056](https://github.com/Tantawowa/hosanna-tools/commit/2356056))
- Added `appName` option for multi-app support in CLI and dev-runner ([b103f66](https://github.com/Tantawowa/hosanna-tools/commit/b103f66))
- Added `defaultAppName` option for enhanced app identification in command debugger ([5ad5295](https://github.com/Tantawowa/hosanna-tools/commit/5ad5295))
- Added port availability checks to prevent conflicts in CLI and port-utils ([bb21987](https://github.com/Tantawowa/hosanna-tools/commit/bb21987))
- Enhanced existing debugger detection and app disconnection handling ([eba90f8](https://github.com/Tantawowa/hosanna-tools/commit/eba90f8))
- Enhanced port management and app disconnection handling in command debugger ([a39cc5b](https://github.com/Tantawowa/hosanna-tools/commit/a39cc5b))

### Changed
- Updated dependencies and cleaned up project structure ([04968cd](https://github.com/Tantawowa/hosanna-tools/commit/04968cd))
- Simplified error handling and cleaned up whitespace in generation-utils and command-debugger ([1f4d4f5](https://github.com/Tantawowa/hosanna-tools/commit/1f4d4f5))

### Removed
- Removed Python virtual environment and related files from the project ([ae2fcd1](https://github.com/Tantawowa/hosanna-tools/commit/ae2fcd1))

## [2.8.0] - 2026-02-06

### Added
- Added 9-patch image generation functionality ([73d6958](https://github.com/Tantawowa/hosanna-tools/commit/73d6958))
- Enhanced `generateAll` and `handleFileChange` functions in generation-utils ([3b742ce](https://github.com/Tantawowa/hosanna-tools/commit/3b742ce))
- Enhanced branch sync detection and logging in env command ([26eb62e](https://github.com/Tantawowa/hosanna-tools/commit/26eb62e))

### Changed
- Optimized padding logic in 9-patch image generation ([85edcf3](https://github.com/Tantawowa/hosanna-tools/commit/85edcf3))
- Cleaned up whitespace and improved code readability in generation-utils ([d4c159b](https://github.com/Tantawowa/hosanna-tools/commit/d4c159b))

### Fixed
- Fixed default output directory for 9-patch images in CLI ([c80c1a8](https://github.com/Tantawowa/hosanna-tools/commit/c80c1a8))

## [2.7.2] - 2026-01-14

### Added
- Added version command to CLI
- Enhanced logging options across CLI commands
- Enhanced env-info to include warnings for branch configuration in hosanna.json

### Fixed
- Fixed process return code handling for env --fix command to properly exit early when fixes are applied
- Fixed environment check logic for better accuracy

### Changed
- Improved test coverage for env --fix early exit behavior

## [2.7.1] - 2026-01-14

### Fixed
- Fixed changelog entry for deprecated 'publish-roku' command to correctly reference 'roku:package' instead of 'roku:publish'

## [2.7.0] - 2026-01-14

### Added
- Added deprecated 'publish-roku' command with warning to use 'roku:package' instead
- Enhanced CLI commands for Roku deployment with improved deployment options
- Added port usage checking in dev-runner before starting servers

### Changed
- Refactored run-roku functionality to support both zip files and folders, with added logging capabilities

### Fixed
- Fixed run-roku eslint issues with explicit any type usage in deploy options
- Removed git tag creation step from release workflow (now handled by release tool)

## [2.6.0] - 2025-01-XX

### Fixed
- Fixed CI workflows to properly install optional dependencies by adding `optionalDependencies` to package.json for rollup platform-specific packages (`@rollup/rollup-linux-x64-gnu` and `@rollup/rollup-darwin-x64`)
- Simplified all CI workflow files to use `npm ci` instead of complex workarounds, matching the approach used in hosanna-ui

## [2.5.0] - 2025-11-24

### Added
- Added state types reflection file generation ([2da9417](https://github.com/Tantawowa/hosanna-tools/commit/2da9417))

### Changed
- Updated hosanna-release-tool version ([0b7c23d](https://github.com/Tantawowa/hosanna-tools/commit/0b7c23d))

### Fixed
- Fixed CI workflow conditional expression parsing by replacing GitHub Actions expressions with shell if/else statements ([58148ee](https://github.com/Tantawowa/hosanna-tools/commit/58148ee))
- Fixed generation to prevent read error on deleted view files in watch mode ([6a828e7](https://github.com/Tantawowa/hosanna-tools/commit/6a828e7))
- Fixed CI workflows to use npm install instead of npm ci for optional dependencies ([510f672](https://github.com/Tantawowa/hosanna-tools/commit/510f672))
- Fixed CI workflows to ensure optional dependencies are installed in all workflows ([847d90d](https://github.com/Tantawowa/hosanna-tools/commit/847d90d))
- Fixed CI workflows to ensure optional dependencies are installed on Ubuntu ([86b8100](https://github.com/Tantawowa/hosanna-tools/commit/86b8100))
- Fixed package lock file ([b86135f](https://github.com/Tantawowa/hosanna-tools/commit/b86135f))
- Fixed publish-roku command to improve env var handling and error diagnostics ([a3a5f42](https://github.com/Tantawowa/hosanna-tools/commit/a3a5f42))

## [2.4.1] - 2025-11-19

### Fixed
- Fixed `clean` command not removing folders ([99f9ae56](https://github.com/Tantawowa/hosanna-tools/commit/99f9ae569dd6d29a18dfebbe2885cf4fe72480ce))

## [2.4.0] - 2025-11-19

### Fixed
- Fixed `renderImports` to convert absolute paths to relative paths when importing generated types from generated struct files ([478dc84b](https://github.com/Tantawowa/hosanna-tools/commit/478dc84b7f25259469fe2f602c918db4c3c554e8))

## [2.3.0] - 2025-11-19

### Fixed
- Fixed `getModuleKey` to only import generated types from generated struct files ([5b2a61c](https://github.com/Tantawowa/hosanna-tools/commit/5b2a61cce0877eea22b7faef8e6f88e16f1b84ad))
- Ensured custom interfaces (e.g., event types) are imported from source files instead of generated files ([5b2a61c](https://github.com/Tantawowa/hosanna-tools/commit/5b2a61cce0877eea22b7faef8e6f88e16f1b84ad))
- Updated generated struct detection to check both `importInfo.path` and `moduleKey` ([5b2a61c](https://github.com/Tantawowa/hosanna-tools/commit/5b2a61cce0877eea22b7faef8e6f88e16f1b84ad))
- Simplified `cleanGeneratedFolder` to delete the entire folder instead of iterating through contents ([5b2a61c](https://github.com/Tantawowa/hosanna-tools/commit/5b2a61cce0877eea22b7faef8e6f88e16f1b84ad))

## [2.2.0] - 2025-11-19

### Added
- Introduced npm pre-release publishing and PR-based sync for smoother release cycles. ([24db203](https://github.com/Tantawowa/hosanna-tools/commit/24db203e4ac1e28b7183186fb66432f24c9138e1))
- Implemented a three-stage release workflow system for better release management. ([5cfba5b](https://github.com/Tantawowa/hosanna-tools/commit/5cfba5b343993e1b1430d7ea40e6046d68f75a24))
- Added manual release and delete workflows with detailed documentation. ([43178b2](https://github.com/Tantawowa/hosanna-tools/commit/43178b2d30aaf410de82077903406e0a876c39de))

### Changed
- Migrated release process to `@tantawowa/hosanna-release-tool`, simplifying workflows by removing ~1000 lines of boilerplate and adding `.hrt-config.json` for configuration. ([8da4647](https://github.com/Tantawowa/hosanna-tools/commit/8da4647f5fb9b52011753572a33f5406ecf59899))
- Updated `hosanna-release-tool` to v0.10.0 and standardized branch detection using `github.ref_name`. ([04eb065](https://github.com/Tantawowa/hosanna-tools/commit/04eb065fb4f0bb5a02f0f7c5d9c76c07bf3e592c))
- Refactored sync workflow to use `update-main` command, reducing complexity from ~180 to ~90 lines. ([13be3b0](https://github.com/Tantawowa/hosanna-tools/commit/13be3b03cf3c71609e2bfe149b66f792608a9b19))
- Standardized branch naming from `releases/` to `release/` for consistency. ([ef023e3](https://github.com/Tantawowa/hosanna-tools/commit/ef023e3b3f899ec6a20178c4784449957dbb2be2))
- Refactored `dev-runner` to call functions directly instead of spawning `hst` CLI. ([9bee4d9](https://github.com/Tantawowa/hosanna-tools/commit/9bee4d9b59d4412f6a04b7ee4d537a3c4ca3bb01))
- Updated `delete-release` workflow to use version input with enhanced validation and feedback. ([004d614](https://github.com/Tantawowa/hosanna-tools/commit/004d614324661d9eddd401477f24bd1bfe4c3cbe))

### Removed
- Eliminated outdated scripts and dependencies like `ai-changelog-generator` and `resolve-version-number`; functionality now handled by `hosanna-release-tool`. ([5555b32](https://github.com/Tantawowa/hosanna-tools/commit/5555b32fe34ddc2fcaa5d9b6743a18bff3a9c4fe))
- Removed duplicate CI workflow and `delete-release.yml` file. ([2a374f8](https://github.com/Tantawowa/hosanna-tools/commit/2a374f88ea5a62e9c6d640e25e5ce34b901a062e))
- Removed `npm ci` step from release workflow to streamline the process. ([38488b0](https://github.com/Tantawowa/hosanna-tools/commit/38488b03ae25738be2c129386e1a04ab4f7907fd))

### Fixed
- Fixed build scripts to ensure proper functionality. ([296072c](https://github.com/Tantawowa/hosanna-tools/commit/296072cbfe8334daf8e428caa228463ae6d3e6de))
- Ensured `sync-main-to-release` workflow runs `npm ci` before version validation. ([e02054e](https://github.com/Tantawowa/hosanna-tools/commit/e02054e88912364dbc91079a7b69cfce08148544))
- Fixed sync workflows to create PRs instead of direct merges, with improved error handling. ([9bef602](https://github.com/Tantawowa/hosanna-tools/commit/9bef6029ff1531e8edb115a06f6ef6a87ec6c140))
- Improved `delete-release` summary to accurately track deletion results for branches, tags, and drafts. ([6f457cc](https://github.com/Tant

## [2.1.0] - 2025-11-10

### Fixed
- Resolved issue with intersection types (e.g., 'IIdentifiable & JsonData') where only one type was imported. Now, all types from intersection types are correctly extracted and imported.
- Added handling for `IntersectionType` in `extractTypeReferences` function and legacy code path for state fields.
- Included test case to verify that both types from an intersection are properly imported.

## [2.0.0] - 2025-10-31

### Added
- New `run:roku` command for deploying existing Roku packages.
- New `--root-keys` option for `extract-ci-config` with default keys (`env`, `remoteDebug`, `services`, `appController`, `config`, `remoteStyleFile`).
- New CI commands: `extract-ci-config` for exporting debug-flags as base64 env vars, and `restore-debug-flags` for restoring them.
- New `create-ci-pkg` command for generating small, CI-friendly Roku packages with base64-only option.
- Support for base64 key package input in `publish-roku`.
- Comprehensive tests for new CLI features, filtering, error handling, and CI commands.
- Warnings for missing root keys in debug-flags files.
- Assets directory to `.gitignore` to prevent committing environment files.
- Deploy function to `roku-deploy` type definitions.

### Changed
- **Breaking Change**: Renamed all CLI commands from kebab-case to colon-separated namespacing for better organization (e.g., command groups like `run:*`, `package:*`, `generate:*`, `install:*`, `ci:*`, `env:*`).
- Updated README with comprehensive CLI documentation.
- Updated CLI help text with command group overview.
- Enhanced error handling for `restore-debug-flags` to handle malformed input.
- Improved logging for rekeying and packaging steps in `create-ci-pkg`.

### Removed
- Removed `create-view` command due to niche usage and lack of adoption.

## [1.22.0] - 2025-10-16

### Added
- Added verbose logging support to all CLI commands for enhanced debugging and transparency.

## [1.21.0] - 2025-10-16

### Added
- Added `parseGenerationMode` helper function in CLI for better mode handling.
- Added null safety checks in `RuntimeEmitter` and `TypesEmitter` for improved robustness.
- Added `@hs-src` alias support for source file imports in generation.
- Added cleanup for legacy `AsyncManager-generated-map` file without extension.

### Changed
- Changed default generation mode from `runtime` to `both`.
- Consolidated `clean` and `clean-generated` CLI commands into a single `clean` command handling both generated folder and legacy file cleanup.
- Improved import handling and alias resolution in generation, including support for exported interfaces in type detection and enhanced path resolution for Hosanna SDK imports.
- Updated `OutputLocator` to use dynamic namespaces for virtual test paths in generation.
- Improved backward compatibility logic for test scenarios in generation.

### Fixed
- Resolved build errors from `GenerationMode` enum conversion by updating CLI mode usage to enum values and removing unreachable `Runtime` mode checks.
- Fixed TypeScript compilation errors in CLI.
- Fixed namespace resolution and test failures in generation with updated regex patterns in utils.
- Fixed source type imports for inherited views in generation.
- Restored runtime generation compatibility by reverting to state interface types for parent classes in `RuntimeEmitter` and `TypesEmitter`.
- Restored return type annotations (`: this`) in generated type definitions for proper TypeScript IntelliSense and navigation in fluent interfaces.
- Fixed lint errors across the codebase.
- Fixed indentation consistency in CLI command definitions.
- Fixed command handler file detection and cleanup by updating `mapContainsHandlerForFile` to look in the correct generated folder location.
- Fixed `@hs-src` import path generation for inheritance types by stripping `src/` prefix from paths when generated struct files don't exist.

## [1.20.0] - 2025-10-15

### Added
- Support for parent struct inheritance with configurable type arguments in struct generation, enabling flexible view hierarchies and improved type safety.
- New `ParentStructInfo` interface for parent struct metadata.
- Comprehensive tests for struct generator functionality.
- Updated `.gitignore` to properly ignore generated struct files.

### Fixed
- Corrected generic type parameter handling in `TypesEmitter` by extracting parameter names for use in return types.

### Changed
- Consolidated `clean` and `clean-generated` CLI commands into a single `clean` command that handles both generated folder cleanup and legacy file removal.

## [1.19.7] - 2025-10-14

### Fixed
- Fixed `hst env --fix` to check environment status after applying fixes, ensuring exit code 0 on successful fixes.
- Updated environment info collection to occur post-fix for accurate final validation.
- Ensured exit code reflects the post-fix environment state instead of pre-fix state.

## [1.19.6] - 2025-10-14

### Fixed
- Fixed `updateSdk` to respect `exitOnCompletion` parameter in error cases, not just success cases.
- Ensures `hst env --fix` does not exit with code 1 when `updateSdk` encounters errors during environment fixes.
- Only exits with error code when `exitOnCompletion` is true; otherwise, re-throws errors for caller handling.
- Maintains existing behavior for direct CLI usage.

## [1.19.5] - 2025-10-14

### Changed
- Removed `hosanna-tools` version matching checks as version management is now handled by Node.
- Retained informational warnings about local vs. global installation availability.

### Fixed
- Updated git verbose logging to use `HOSANNA_UPDATER_VERBOSE` exclusively, ignoring the global flag.

## [1.19.4] - 2025-10-14

### Changed
- Refactored environment fix process to remove tools version handling, focusing solely on SDK and transpiler fixes for improved clarity and maintainability.
- Updated `FixAction` type to exclude 'tools' option, simplifying action types.

### Removed
- Removed `hosanna-tools-version` tracking from `hosanna.json` to simplify version management, relying on `package.json` instead.
- Eliminated automatic tools version updates in `env --fix` command.
- Updated tests to reflect the removal of `hosanna-tools-version` functionality.

## [1.19.3] - 2025-10-14

### Added
- Added global `--verbose` flag to enable verbose logging across all CLI commands.
- Added informative logging for `HOSANNA_UI_GIT_URL` environment variable override, displaying original and overridden URLs.

### Fixed
- Fixed updater to skip remote origin checks when `HOSANNA_UI_GIT_URL` override is active, preventing confusing error messages.

## [1.19.2] - 2025-10-14

### Added
- Support for `HOSANNA_UI_GIT_URL` environment variable to override the `git-url` in `hosanna.json`, facilitating custom repository URLs for CI/CD and forks.
- Comprehensive tests for the environment variable override functionality.
- Improved test infrastructure with `process.exit` mocking.

## [1.19.1] - 2025-10-14

### Changed
- Refactored verbose logging in `cleanExtraRemotes` and `getRepoIssues` functions to be conditional, reducing unnecessary console output and improving readability.
- Enhanced logging in `ensureRemoteOrigin` and `runGit` functions with a verbose mode mechanism, optimizing performance by limiting debug output to when verbose mode is enabled.

## [1.19.0] - 2025-10-14

### Added
- Added extensive logging to `runGit`, `ensureRemoteOrigin`, `cleanExtraRemotes`, and `getRepoIssues` for better debugging.

### Changed
- Updated `sdk-manager.test.ts` to align with the new command format for `ls-remote`.

### Fixed
- Fixed `ls-remote` commands by adding the `-C` flag with `repoDir` to ensure proper directory context.
- Resolved 'Repository not found' errors by ensuring git commands execute from the correct directory.
- Corrected PAT authentication to work reliably from any directory.

## [1.18.0] - 2025-10-14

### Fixed
- Resolved issues with the SDK manager functionality.

## [1.17.0] - 2025-10-14

### Fixed
- Resolved path-related issue to ensure proper functionality

## [1.16.0] - 2025-10-14

### Fixed
- Fixed 'Repository not found' errors by ensuring consistent directory handling for all git commands
- Updated `ensureRemoteOrigin` and `cleanExtraRemotes` to use `runGit()` for proper cwd handling
- Ensured all git operations work consistently regardless of execution location

## [1.15.0] - 2025-10-14

### Changed
- Refactored updater module for improved git command handling and robustness:
  - Extracted `-C` flag and set as `cwd` in spawn options for better git command execution.
  - Stored original working directory to avoid issues with `process.chdir()`.
  - Normalized repository URLs and calculated repo paths relative to the original cwd.
  - Consolidated spawn options for cleaner git command spawning.

## [1.14.0] - 2025-10-14

### Changed
- Optimized repository cloning with a shallow clone (depth=100) and tag fetch, resulting in ~90% faster downloads while retaining full tag access.

### Fixed
- Resolved git `ls-remote` authentication failure with URL-embedded Personal Access Tokens (PATs) by enabling credential helpers for remote operations.

### Security
- Ensured security by restricting credential usage to `ls-remote` and `fetch` commands only.

## [1.13.0] - 2025-10-14

### Added
- Support for OAuth2 and SSH Git URLs in the updater
- Environment variables to prevent authentication interference
- Test coverage for SSH URL remote switching

### Fixed
- Test isolation for `HOSANNA_UI_GIT_URL` environment variable

## [1.12.0] - 2025-10-14

### Added
- Introduced `cleanExtraRemotes` function to remove problematic git remotes.
- Added `fetchFromOrigin` function with fallback strategies for fetch failures.

### Changed
- Updated `updateSdk` to use origin-only fetching instead of `fetch --all`.
- Updated tests to reflect new resilient fetch behavior.

### Fixed
- Made git fetch in `sdk-manager` resilient to broken extra remotes.

## [1.11.0] - 2025-10-13

### Changed
- Refactor struct generator to separate value and type imports in generated structs.

### Fixed
- Export State interfaces in generated struct files.
- Add test to verify State interface exports.
- Update existing test to expect State interface in exports.

## [1.10.0] - 2025-10-13

### Changed
- Reduced verbose CLI output for struct generation by showing progress summaries instead of individual file messages
- Removed redundant 'completed' messages during struct generation
- Added progress updates every 5-10 files processed for better visibility

### Fixed
- Resolved `@hs-src` aliases in parent view inheritance with proper path resolution logic
- Corrected `EPGCurrentTimeMarkerState` to extend `ImageState` instead of `ViewState`
- Added test case for `@hs-src` alias resolution in parent views

## [1.9.0] - 2025-10-13

### Added
- Enforced local-only `hsc` installations in environment checks.
- Prioritized local `./bin/hsc` over global PATH `hsc`.
- Added `hscInstallType` field to track installation location.
- Included comprehensive unit tests for `hsc` detection scenarios.

### Changed
- Rejected global `hsc` usage with clear error messages directing to `npx hst env --fix`.

## [1.8.0] - 2025-10-13

### Added
- Support for `LOCAL_SDK` override in `sdk-version` and `branch` fields
- Comprehensive tests for `LOCAL_SDK` override scenarios

### Changed
- Skip SDK version checks when `LOCAL_SDK` override is active
- Updated README to reflect that `hst env --fix` handles framework versions
- Updated error messages to reference `hst env --fix` instead of `hst update`
- Removed `updateSdk` import from CLI as it is no longer used
- Removed auto-fix step from PR preparation documentation

### Removed
- Deprecated `update` CLI command

## [1.7.0] - 2025-10-13

### Added
- **compiler-installer**: Added support for configurable cache directory via `HSC_CACHE_DIR` environment variable, defaulting to `/tmp/hsc-cache` for local development, with CI support for project-relative paths.
- **vscode**: Added CI workflow to GitHub Actions configuration for better management alongside release workflows.

### Changed
- **install-compiler**: Refactored version checking to only look in the local `./bin/hsc` folder, removing PATH-based checks, and updated CLI help text to reflect local installation with caching.
- **compiler-installer**: Removed unused functions (`resolveHscPath()`, `readHscVersion()`, `isNodeModulesPath()`) as part of code cleanup after switching to local-only version checking.

### Fixed
- **compiler-installer**: Fixed test isolation by improving cache directory cleanup and using detected platform for cache filenames instead of hardcoded values.
- **compiler-installer**: Ensured tests work on any platform by detecting the actual runtime platform instead of hardcoding architectures like `arm64`.
- **compiler-installer**: Fixed directory handling in tests by properly managing working directories and enabling previously skipped tests (4 tests unskipped).

## [1.6.0] - 2025-10-13

### Fixed
- Moved `source-map` from `devDependencies` to `dependencies` to resolve runtime error 'cannot find module sourcemap'.
- Removed unused `@jridgewell/sourcemap-codec` from `devDependencies`.

## [1.5.0] - 2025-10-13

### Added
- Implemented local compiler installation to `./bin/hsc` with shared caching in `/tmp/hsc-cache/` for improved project isolation.
- Simplified compiler installer configuration by hardcoding Keygen account/product IDs and requiring only the `HSC_LICENSE_KEY` environment variable.
- Added comprehensive tests for the new compiler caching behavior.
- Enhanced `clean-generated` to remove legacy `AsyncManagerCommands.ts` files from both `src` folder and project root.

### Changed
- Updated tests for `clean-generated` to verify cleaning of `AsyncManagerCommands.ts` while maintaining backward compatibility for other cleaning behaviors.
- Temporarily skipped failing CI tests for compiler installer to address environment-specific issues.

## [1.4.0] - 2025-10-13

### Fixed
- Updated `clean-generated` CLI command to remove all legacy generated files by filtering files with `-generated-` instead of just `-generated-struct.ts`.
- Added comprehensive unit tests to verify the updated filtering logic.

## [1.3.0] - 2025-10-10

### Added
- New semantic commit and PR generator commands for improved cursor functionality.
- GitHub Copilot chat instructions in VSCode settings to guide users on commit message generation.

### Changed
- Standardized quotes and added a default version in the release workflow for consistency in CI processes.

## [1.2.0] - 2025-10-09

### Added
- Introduced `configure-hosanna-url` command to update `git-url` in `hosanna.json` via CLI or environment variable.
- Added auto-fix functionality for SDK, compiler, and tools version mismatches in CLI environment command.
- Added comprehensive tests for environment checks, auto-fix behavior, struct generation, and inheritance resolution.
- Introduced new npm "dev" script to run watch, lint, and tests concurrently.
- Added `eslint-disable` comments to generated `AsyncManagerCommands.ts` and `AsyncManager-generated-map.ts` files to prevent linting issues.
- Added new test cases for aggregate view generation, inheritance resolution, and version normalization.

### Changed
- Refactored environment issue handling in `fixAllEnvironmentIssues` for better code structure and readability.
- Enhanced CLI environment reporting with detailed checks, conditional version change output, and improved user feedback.
- Updated CLI command descriptions for `generate`, `clean`, `create-view`, and `generate-structs` to clarify default behaviors and root folder usage.
- Modified `clean` and `clean-generated` commands to handle both generated and old-style files.
- Refactored `findAllTSFiles` to handle original file paths instead of symbolic links for accurate file discovery.
- Updated struct generation logic to prevent circular dependencies by removing unnecessary view class imports and adjusting `createHosannaView` method.
- Changed default generated folder to `src-generated` in project root for consistent file placement.
- Enhanced `collectEnvInfo` in CLI to include local and global installation checks for better environment reporting.

### Fixed
- Fixed version comparison by normalizing versions to handle 'v' prefix differences.
- Resolved linting issues with targeted fixes and updates to generated file handling.
- Corrected struct generation output for aggregate views and inheritance chains through updated logic and tests.

## [1.1.0] - 2025-10-06

### Added
- **Enhanced `update-sdk` command** with `force` and `skip-install` options to manage local changes and npm installations.
- **In-memory cache** for file existence checks in `import-utils` to optimize performance.
- **Source map generation** integrated into struct generation for improved debugging with `source-map` dependency.
- **File filtering option** in CLI for generation commands using regex patterns.
- **Inheritance chain resolution** for state interfaces in struct generation.
- **Import handling improvements** for generated files, including alias conversions and relative path resolution.
- **New CLI command `clean-generated`** to remove files in specified generated folders.
- **Roku publishing functionality** with `publish-roku` command, supporting packaging and signing via `roku-deploy`.
- **State interface generation** in `RuntimeEmitter` for better type safety.
- **Regression tests** for source map generation of Button, Label, and Image components.

### Changed
- **Simplified npm publish command** in release workflow by removing `--provenance` flag.
- **Updated GitHub Actions permissions** to include `id-token` for enhanced security.
- **Refactored logging** in generation utilities and SDK manager for conditional verbosity.
- **Improved source map generation logic** for better accuracy and IDE integration.
- **Enhanced import resolution** and path handling in generation utilities for consistency.
- **Refactored command handler generation** to support new folder structures and options.
- **Updated ESLint configurations** to ignore generated files and standardize import paths.
- **Streamlined struct generation** by removing unused imports and legacy code.

### Fixed
- **Corrected git command** in SDK manager tests for accurate tag retrieval.
- **Optimized command handler generation** by filtering files with decorators.
- **Enhanced struct generation logging** with progress updates and removed unnecessary output.
- **Fixed source map generation** for view functions and class declarations.
- **Initialized `classDeclarationLocation`** in struct-generator to prevent undefined errors.
- **Updated ESLint disable comments** for generated imports and types to maintain consistency.
- **Adjusted generated folder paths** and import handling to prevent circular dependencies.
