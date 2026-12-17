import { describe, expect, it } from 'vitest';
import { groupBindings } from './bindings.js';

async function compile(js: string, instance = 1) {
  const url = 'data:text/javascript;base64,' + Buffer.from(groupBindings(js)).toString('base64');
  return import(/* @vite-ignore */ url + '#' + instance);
}

describe('Roku module bindings', () => {
  it('retains instance names, live private state, shadowed parameters and the entry exports', async () => {
    const source = `
      var value = 0;
      var Counter = class Counter {
        update(value) { return { value }; }
        next() { return this.update(++value); }
        read() { return { value }; }
      };
      function start() { return new Counter(); }
      export { start as launch, Counter };
    `;
    const api = await compile(source);
    expect(Object.keys(api)).toEqual(['Counter', 'launch']);
    const instance = api.launch();
    expect(instance.constructor.name).toBe('Counter');
    expect(instance.next()).toEqual({ value: 1 });
    expect(instance.update(12)).toEqual({ value: 12 });
    expect(new api.Counter().read()).toEqual({ value: 1 });
    expect((await compile(source, 2)).launch().read()).toEqual({ value: 0 });
  });

  it('keeps the receiver of ordinary, optional and tagged calls', async () => {
    const { read } = await compile(`
      var callback = function () { return this; };
      var optional;
      var target = { callback };
      var tag = callback;
      function read() {
        optional = callback;
        return [(callback)(), optional?.(), tag\`ok\`, target.callback() === target];
      }
      export { read };
    `);
    expect(read()).toEqual([undefined, undefined, undefined, true]);
  });

  it('refuses namespace collisions and dependencies left outside the bundle', () => {
    expect(() => groupBindings('var __hosannaBindings = 0;')).toThrow('Reserved identifier');
    expect(() => groupBindings('export * from "somewhere";')).toThrow('self-contained');
  });
});

describe('Preparing keyboard navigation', () => {
  const marker = '// src/hosanna-bridge-lib/FocusManager.ts\n';

  it('keeps the prototype, defaults, shadowed arguments and the receiver of nested arrows', async () => {
    const source = marker + `
      var key = 'outside';
      var _FocusManager = class _FocusManager {
        handleInputEvent(key, n = this.step) {
          this.key = key;
          return () => [this.key, n, key];
        }
      };
      export { _FocusManager as FocusManager, key };
    `;
    expect(groupBindings(source)).toContain('__hsNavigation[0]');
    const { FocusManager, key } = await compile(source);
    class Owner extends FocusManager {
      step = 5;
      handleInputEvent(value: string) { return super.handleInputEvent(value); }
    }
    const instance = new Owner();
    const first = instance.handleInputEvent('first');
    instance.handleInputEvent('second');
    expect(first()).toEqual(['second', 5, 'first']);
    expect(FocusManager.prototype.handleInputEvent.length).toBe(1);
    expect(Object.keys(FocusManager.prototype)).toEqual([]);
    expect(key).toBe('outside');
  });

  it('leaves app methods and methods with special lexical scopes together', () => {
    const source = 'var FocusManager = class { handleInputEvent() { return this; } };';
    for (const js of [source, '// src/client/FocusManager.ts\n' + source,
      marker + 'var before = true;\n// src/client/FocusManager.ts\n' + source]) {
      expect(groupBindings(js)).not.toContain('__hsNavigation');
    }
    const methods = [
      'handleInputEvent() { return super.getValue(); }',
      'handleInputEvent() { return arguments[0]; }',
      'handleInputEvent(...args) { return args; }',
      'handleInputEvent(key, get = () => key) { key++; return get(); }',
      'handleInputEvent() { return function () { return this; }; }',
      'handleInputEvent() { return Local; }',
      'async handleInputEvent() { return this; }',
      'static handleInputEvent() { return this; }',
      '#value = 1; handleInputEvent() { return this.#value; }',
    ];
    for (const method of methods) {
      expect(groupBindings(marker + 'var FocusManager = class Local extends Base { ' + method + ' };'))
        .not.toContain('__hsNavigation');
    }
    expect(() => groupBindings('var __hsReceiver = {};')).toThrow('Reserved identifier');
  });
});
