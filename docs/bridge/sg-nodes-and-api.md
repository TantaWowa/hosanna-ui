# Roku SceneGraph and browser emulation

Hosanna UI targets Roku. Its browser runtime emulates Roku SceneGraph for
application development and tests; it is not a separate deployment platform.

## Shared API

Application code uses the interfaces in
[`common/sg-api.ts`](../../src/hosanna-bridge-targets/common/sg-api.ts).
Native Roku supplies the SceneGraph nodes. The browser bridge implements the
same contracts with DOM and canvas rendering where needed.

Keep application callers on the shared API. Browser-specific classes and browser
services belong in the emulation bridge, not in shared views or models.

## Browser factories and nodes

Trace both entry points in the [browser SceneGraph ownership
inventory](../../test/brs-preview/conformance/ownership.md). It includes
the paired Edge check and separates native behavior from component and
language bindings.

[`VirtualNodeUtils`](../../src/hosanna-bridge-targets/web/sg/VirtualNodeUtils.ts)
defines native names, parents and constructor policies.
[`WebSGNativeRegistry`](../../src/hosanna-bridge-targets/web/sg/WebSGNativeRegistry.ts)
resolves shared classes and host adapters for both browser paths.
[`WebFactoryFunctions`](../../src/hosanna-bridge-targets/web/sg/WebFactoryFunctions.ts)
adds JavaScript app registrations. The BrightScript host resolves XML
components and library exports before requesting a native base.
[`WebSGNode`](../../src/hosanna-bridge-targets/web/sg/WebSGNode.ts)
provides the emulated node lifecycle, fields, child hierarchy, and observers.
Specialized nodes such as
[`WebSGLabel`](../../src/hosanna-bridge-targets/web/sg/WebSGLabel.ts)
implement rendering behavior through browser APIs.

Nonvisual components under `hosanna-bridge-targets/web/brs` emulate BrightScript
services such as registry access. Their application-facing behavior must follow
the shared Roku contract.

## Development and validation

Use the browser emulator for focused development and automated tests. Build the
same application as BrightScript and SceneGraph XML for native Roku. Browser
success does not prove native rendering, scheduling, or device API behavior;
validate those differences on Roku when they affect the change.

When adding a Roku API, define its shared contract, implement the browser
emulation, and test both execution paths. See
[runtime identity](../platform-expressions.md) for the existing `roku` and `web`
identifiers. These identifiers distinguish native execution from emulation.
