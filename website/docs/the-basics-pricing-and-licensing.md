---
sidebar_position: 1
id: the-basics-pricing-and-licensing
title: Licensing FAQ
description: Learn what you can ship in a commercial Roku app, which notices to include and what changes when you distribute the compiler.
---

# Licensing FAQ

## Can I sell a Roku app and keep its source private?

Yes. You can build commercial apps with Hosanna UI without paying a framework
royalty or publishing your app's source code. You choose the license for your
own code. Keep the licenses and notices that apply to the code and assets you
ship. Support and other paid services depend on your agreement with TantaWowa.

## What do I need to include in my app?

Hosanna UI and the source code for Hosanna Tools in the framework repository use the
[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). When you ship
the framework in an app, give recipients a copy of the license. If the SDK
includes a `NOTICE` file, provide the applicable attributions as well. Mark
any framework files you change prominently as modified. Keep the applicable notices in any source you
redistribute.

The [Roku packaging guide](./deployment-packaging.md#license-files) lists
the files to include and explains how to make them readable in your app.

## Can I reuse a starter or sample?

Yes. For starter code supplied with `LICENSE-HOSANNA-STARTER.txt`, keep the
[MIT license](https://opensource.org/license/mit) and copyright notice with
copies or substantial portions of that code. The UI and game sample repositories
include their own MIT licenses. Check the terms supplied with older starters.

Third-party assets have their own terms. For example, if you keep the Sintel
trailer from an app starter, preserve the credit and license listed in its
`THIRD_PARTY_NOTICES.md`. Check [other third-party notices](./thanks-and-notices.md)
for fonts, images, media and dependencies.

## Does the compiler license apply to my app?

Using `hsc` to compile your own TypeScript does not change its license. Check
the `LICENSE` in the [compiler package](https://www.npmjs.com/package/@tantawowa/hsc)
selected by your lockfile. Run `npx hsc --version` to identify your build.

- **HSC 2.3.0 from npm** includes the Hosanna Compiler Binary License in
  `LICENSE`. It permits personal and commercial use without activation.
  The Hosanna runtime and generated fragments use the terms in
  `LICENSE-0BSD`. See `THIRD_PARTY_NOTICES.txt` for bundled dependencies.
- **Releases carrying MPL-2.0 and 0BSD** use the
  [Mozilla Public License 2.0](https://www.mozilla.org/en-US/MPL/2.0/) for the
  compiler. The [Zero-Clause BSD license](https://opensource.org/license/0bsd)
  covers the Hosanna runtime helpers and snippets the compiler includes in
  generated output. You can ship those helpers without attribution. The
  framework and other dependencies keep their own licenses.
- **Earlier compiler releases** retain their original terms. For example,
  `@tantawowa/hsc@1.58.0` includes the Hosanna Compiler Binary License. It
  permits commercial use without a license key. See
  [compiler setup](./environment-setup-transpiler-license-and-tool-setup.md).

## What if I modify or redistribute the compiler?

For MPL-2.0 releases, you can keep internal changes private. If you distribute
the compiler outside your organization, keep the license notices and make the
covered source, including any changes to covered files, available to recipients
under MPL-2.0. If you ship an executable, tell recipients how to obtain the
matching source. See [Mozilla's distribution guidance](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).

## Can I use the Hosanna name or logo?

You can describe a genuine connection in plain text, such as “Built with
Hosanna UI”. Give a fork its own name and branding, identify its maintainer,
and make its independence clear. Avoid implying that TantaWowa endorses or
publishes your product. See the [trademark policy](https://github.com/TantaWowa/hosanna-ui/blob/main/TRADEMARKS.md)
and [contact TantaWowa](./thanks-contact-us.md) for permission to use a logo.
