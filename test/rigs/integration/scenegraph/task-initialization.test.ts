import { test, expect } from '../fixture';
import { flattenHierarchy, semanticText } from '../support/assertions';
import { withBrowserPage } from '../support/browser';
import { openRig } from '../support/rig';
import { isDesktopWebTarget } from '../support/target';

const TASK_MODULE = '/src/hosanna-bridge-targets/web/sg/WebSGTask.ts';
const GLOBALS_MODULE = '/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts';
const FACTORY_MODULE = '/src/hosanna-bridge-targets/web/sg/WebFactoryFunctions.ts';

test.runIf(isDesktopWebTarget)(
  'loads task modules in fresh browser graphs and preserves task boundaries after reload',
  async ({ hs }) => {
    await withBrowserPage(hs, async appPage => {
      for (const modules of [
        [TASK_MODULE, GLOBALS_MODULE, FACTORY_MODULE],
        [GLOBALS_MODULE, TASK_MODULE, FACTORY_MODULE],
      ]) {
        // A fresh page is essential: the running app has already evaluated this graph.
        const probe = await appPage.context().newPage();
        const probeUrl = new URL('/__task-initialization-probe', appPage.url()).href;
        try {
          await probe.route(probeUrl, route => route.fulfill({
            contentType: 'text/html',
            // Keep the native import in browser-owned module text so Vitest's
            // SSR transform cannot replace it with its server import helper.
            body: `<!doctype html><title>Task module initialization probe</title><body><script type="module">
              try {
                for (const moduleUrl of ${JSON.stringify(modules)}) await import(moduleUrl);
                document.body.dataset.result = JSON.stringify({ loaded: true, error: '' });
              } catch (error) {
                document.body.dataset.result = JSON.stringify({ loaded: false, error: String(error) });
              }
            </script></body>`,
          }));
          await probe.goto(probeUrl);
          await probe.waitForFunction(() => document.body.dataset.result !== undefined);
          const result = await probe.evaluate(() => JSON.parse(document.body.dataset.result!));
          expect(result, `Native ESM import order: ${modules.join(' -> ')}`).toEqual({
            loaded: true,
            error: '',
          });
        } finally {
          await probe.close();
        }
      }
    });

    const expected = [
      'PASS - First dispatch GlobalAA is task-local',
      'PASS - First dispatch IoC is task-local',
      'PASS - Render callback GlobalAA stayed render-only',
      'PASS - Render callback IoC stayed render-only',
      'PASS - Second dispatch reused task-local state',
      'PASS - m.global field is shared',
      'PASS - scene field is shared',
    ];
    for (let run = 0; run < 2; run++) {
      const runProbe = await openRig(hs, 'Task boundaries', 'runTaskBoundaryProbe');
      await hs.wait.forData(
        () => hs.views.hierarchy(),
        hierarchy => flattenHierarchy(hierarchy).some(node => semanticText(node) === 'State: idle'),
        { timeoutMs: 30_000, description: 'Task boundaries rig to load after relaunch' },
      );
      await hs.wait.forFocus(runProbe);
      await runProbe.activate();
      const hierarchy = await hs.wait.forData(
        () => hs.views.hierarchy(),
        hierarchy => flattenHierarchy(hierarchy).some(node => semanticText(node) === 'State: passed'),
        { timeoutMs: 30_000, description: 'All task boundary probes to pass' },
      );
      const texts = flattenHierarchy(hierarchy).map(semanticText);
      for (const text of expected) {
        expect(texts).toContain(text);
      }
      await hs.proof.capture(`task-boundaries-reload-${run + 1}`, {
        description: 'Task-local AA and IoC, foreground callbacks, reused task state and shared nodes',
        includeHierarchy: true,
        includeLogs: true,
      });
    }
  },
  180_000,
);
