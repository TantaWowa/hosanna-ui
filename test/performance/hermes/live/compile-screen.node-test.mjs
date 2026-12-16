import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundleScreen } from './compile-screen.mjs';
import { prepareNavigation } from './prepare-navigation.mjs';
import ts from 'typescript';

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

test('preparing a handler keeps method identity, defaults, lexical this and late dispatch', async () => {
  const { source } = await bundleScreen({
    stdin: { contents: `
      let calls = 0;
      export class FocusManager {
        constructor(value) { this.value = value; }
        handleInputEvent(key, n = this.value) {
          calls++;
          const report = () => this.value + n;
          return [key, calls, report()];
        }
      }
    ` },
  });
  assert.match(source, /__liveHandlers\[0\]/);
  const { FocusManager } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const a = new FocusManager(4);
  const b = new FocusManager(7);
  assert.equal(a.handleInputEvent, b.handleInputEvent);
  assert.deepEqual(a.handleInputEvent('Right'), ['Right', 1, 8]);
  assert.deepEqual(a.handleInputEvent.call(b, 'Left', 2), ['Left', 2, 9]);
});

test('unsupported scopes and unrelated classes are left intact', () => {
  function prepare(contents) {
    const file = ts.createSourceFile('screen.js', contents, ts.ScriptTarget.ES2020);
    return prepareNavigation(file).text;
  }
  const input = `
    const Other = class { handleInputEvent() { return this; } };
    const FocusManager = class Named extends Other {
      handleInputEvent() { return super.handleInputEvent(); }
      reportInputEvent() { return arguments[0]; }
      copyInputEvent() { return function() { return this; }; }
      copyInputEventBack() { return Named; }
      shouldHandleNavigationInput(x, read = () => x) { x++; return read(); }
      async focusOnNextControlInDirection() { return this; }
    };
  `;
  assert.equal(prepare(input), input);
  assert.throws(() => prepare('const __liveReceiver = 1;'), /name collision/);
});

test('only the HSC Task can install its command registry', async () => {
  const { source } = await bundleScreen({
    stdin: {
      resolveDir: import.meta.dirname,
      contents: `export { __hosanna_integrateGeneratedInfo as install } from '@hs-generated-async/AsyncManager-generated-map';`,
    },
  });
  const api = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  assert.throws(() => api.install(), /Only the HSC Task/);
});
