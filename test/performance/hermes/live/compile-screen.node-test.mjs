import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundleScreen } from './compile-screen.mjs';

test('the live bundle keeps its mutable state private and preserves constructor names', async () => {
  const { source } = await bundleScreen({
    stdin: { contents: `
      let value = 0;
      export function step(value) { return value + 1; }
      export class Counter {
        next() { return value = step(value); }
        read(n = this.next()) { return { n, value }; }
      }
    ` },
  });
  const url = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
  const a = await import(url + '#a');
  const b = await import(url + '#b');
  assert.deepEqual(Object.keys(a), ['Counter', 'step']);
  const counter = new a.Counter();
  assert.equal(counter.constructor.name, 'Counter');
  assert.deepEqual(counter.read(), { n: 1, value: 1 });
  assert.deepEqual(counter.read(), { n: 2, value: 2 });
  assert.equal(new b.Counter().next(), 1);
});

test('plain, optional and tagged calls preserve the original receiver', async () => {
  const { source } = await bundleScreen({
    stdin: { contents: `
      const handler = function () { return this; };
      let optional;
      const tag = function () { return this; };
      export function dispatch() {
        optional = handler;
        return [handler(), optional?.(), tag\`token\`];
      }
    ` },
  });
  const api = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  assert.deepEqual(api.dispatch(), [undefined, undefined, undefined]);
});

test('unavailable host features fail explicitly if requested', async () => {
  const { source } = await bundleScreen({
    stdin: {
      resolveDir: import.meta.dirname,
      contents: `
        export { RemoteDebugClient } from '../../../../src/hosanna-ui/lib/debugger/RemoteDebugClient';
        export { mountHosannaDebugOverlay } from '../../../../src/hosanna-ui/lib/debug-overlay/HosannaDebugOverlay';
        export { RiveManager } from '../../../../src/hosanna-ui/lib/rive/RiveManager';
      `,
    },
  });
  const api = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  assert.throws(() => new api.RemoteDebugClient(), /RemoteDebugClient.ts is unavailable/);
  assert.throws(() => api.mountHosannaDebugOverlay(), /HosannaDebugOverlay.ts is unavailable/);
  assert.throws(() => new api.RiveManager(), /RiveManager.ts is unavailable/);
});
