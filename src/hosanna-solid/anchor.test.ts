import { beforeAll, describe, expect, it } from 'vitest';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { solidDispose, solidEffect, solidField, solidNode } from './anchor';

describe('classic Solid anchor', () => {
  beforeAll(() => { addWebGlobals(); });

  it('preserves inherited state and applies a default to an unset field', () => {
    const host = new WebSGGroup();
    host.addField('focused', 'boolean', false);
    host.setField('focused', false);
    host.addField('key', 'array', false);
    host.setField('key', undefined);
    solidField(host, 'focused', 'boolean', true);
    solidField(host, 'key', 'array', []);
    expect(host.getField('focused')).toBe(false);
    expect(host.getField('key')).toEqual([]);
  });

  it('updates a retained child and keeps key effects isolated from focus changes and other nodes', () => {
    function mount() {
      const host = new WebSGGroup();
      solidField(host, 'focused', 'boolean', false);
      solidField(host, 'key', 'array', []);
      solidField(host, 'count', 'integer', 0);
      let count = 0;
      solidEffect(host, ['key'], () => {
        if (host.getField('key')[0] === 'OK') host.setField('count', ++count);
      });
      const child = solidNode(host, 'Rectangle', { width: 400 }, [], {
        fields: ['focused'], read: () => ({ visible: host.getField('focused') }),
      });
      host.appendChild(child);
      return { host, child };
    }

    const first = mount();
    const second = mount();
    expect(first.child.getField('visible')).toBe(false);
    first.host.setField('focused', true);
    first.host.setField('key', ['OK', 0]);
    first.host.setField('key', ['OK', 1]);
    expect(first.child.getField('visible')).toBe(true);
    expect(first.host.getChild(0)).toBe(first.child);
    first.host.setField('focused', false);
    second.host.setField('focused', true);
    second.host.setField('key', ['OK', 0]);
    expect(first.child.getField('visible')).toBe(false);
    expect(second.child.getField('visible')).toBe(true);
    expect([first.host.getField('count'), second.host.getField('count')]).toEqual([2, 1]);

    solidDispose(first.host, ['key', 'focused']);
    first.host.setField('focused', true);
    first.host.setField('key', ['OK', 2]);
    second.host.setField('key', ['OK', 1]);
    expect(first.child.getField('visible')).toBe(false);
    expect([first.host.getField('count'), second.host.getField('count')]).toEqual([2, 2]);
  });
});
