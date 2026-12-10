---
sidebar_position: 2
id: testing-integration-testing
title: Integration Testing
description: Choose between in-process integration tests and full Hosanna application regression tests.
---

# Integration Testing

Hosanna applications use two complementary kinds of integration test:

- Vitest tests that exercise several TypeScript modules in one process.
- Full application tests that launch a real Hosanna target, drive it through the test command plane, and inspect rendered state.

Use an in-process test when the behavior does not depend on a launched application, platform input, focus routing, rendering, or persistence. Use a full application test when the contract crosses one of those boundaries.

## Full application regression tests

The Hosanna testing package integrates a launched application with Vitest. It provides semantic control and image locators, deterministic waits, remote and capable-browser touch input, registry preconditions, screenshots, reports, failure artifacts, and full-run video on supported transports.

Start with [Regression Testing Overview](./testing/regression-testing/overview.md), then follow [Installation and Setup](./testing/regression-testing/setup.md) for a runnable project layout.

The app starter includes a complete journey in `test/ui/browse-playback.test.ts`. Run it from the generated project with `npm run test:ui`.

## Unit and integration boundaries

Keep most logic in fast [unit tests](./testing-unit-testing.md). Promote a scenario to the launched regression suite when it must prove one or more of these contracts:

- application startup and test-run handshake;
- focus movement or restoration after navigation;
- remote, touch, or text input routing;
- screen, control, collection, image, or registry state from a real runtime;
- platform transport behavior;
- screenshot evidence or a visual baseline.

Do not reproduce every unit-level branch through the UI. A focused default regression suite should protect high-value journeys and leave exhaustive data permutations to lower-level tests.

## Related pages

- [Writing and Running Tests](./testing/regression-testing/writing-and-running.md)
- [Framework Architecture](./testing/regression-testing/architecture.md)
- [Troubleshooting and Best Practices](./testing/regression-testing/troubleshooting.md)
