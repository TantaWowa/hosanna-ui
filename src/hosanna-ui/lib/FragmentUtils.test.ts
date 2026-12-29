/* eslint-disable @typescript-eslint/no-explicit-any */

import { describe, it, expect, vi } from 'vitest';
import { getPath, applyDataMap, getDataMapBindingViewIds, getValueByPath } from './FragmentUtils';
import { IViewFragment, ISpecificViewFragmentCallbackHandler } from '../views/lib/AppConfig';
import { ViewStatus } from '../hosanna-api';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';

describe('getPath', () => {
  it('should return the default value if path is empty', () => {
    const content = { key: 'value' };
    const result = getPath(content, '', 'cells.default');
    expect(result).toBe('cells.default');
  });

  it('should return the value at the specified path', () => {
    const content = { key: { nestedKey: 'value' } };
    const result = getPath(content, 'key.nestedKey');
    expect(result).toBe('value');
  });

  it('should return the default value if the path does not exist', () => {
    const content = { key: 'value' };
    const result = getPath(content, 'nonexistentKey', 'cells.default');
    expect(result).toBe('cells.default');
  });

  it('should handle array indexing', () => {
    const content = { key: ['value1', 'value2'] };
    const result = getPath(content, 'key.1');
    expect(result).toBe('value2');
  });

  it('should return the default value if part of the path is undefined', () => {
    const content = { key: undefined };
    const result = getPath(content, 'key.nestedKey', 'cells.default');
    expect(result).toBe('cells.default');
  });

  it('uses only enumerable own properties in the browser', () => {
    const content = Object.create({ inherited: 'hidden', 'other.value': 'hidden' });
    Object.defineProperty(content, 'nested', { value: { value: 'hidden' }, enumerable: false });
    content['nested.value'] = 'flat';

    expect(getPath(content, 'inherited', 'fallback')).toBe('fallback');
    expect(getPath(content, 'other.value', 'fallback')).toBe('fallback');
    expect(getPath(content, 'nested.value', 'fallback')).toBe('flat');
  });

  it('supports null-prototype records and shadowed property helper names in the browser', () => {
    const content = Object.assign(Object.create(null), {
      hasOwnProperty: false,
      supportLabel: 'custom cell',
      nested: { hasOwnProperty: undefined, value: 'nested value' },
    });

    expect(getPath(content, 'supportLabel')).toBe('custom cell');
    expect(getPath(content, 'hasOwnProperty', 'fallback')).toBe(false);
    expect(getPath(content, 'nested.value')).toBe('nested value');
  });

  it('keeps browser lookups case-sensitive', () => {
    expect(getPath({ supportlabel: 'lower case' }, 'supportLabel', 'fallback')).toBe('fallback');
  });

  it('prefers a direct key over a flattened dotted key, including undefined and null', () => {
    expect(getPath({ key: { value: 'nested' }, 'key.value': 'flat' }, 'key.value')).toBe('nested');
    for (const key of [undefined, null, {}]) {
      expect(getPath({ key, 'key.value': 'flat' }, 'key.value', 'fallback')).toBe('fallback');
    }
    expect(getPath({ key: undefined }, 'key', 'fallback')).toBe('fallback');
    expect(getPath({ key: null }, 'key', 'fallback')).toBe('fallback');
  });

  it('returns a flattened dotted value directly, including undefined and null', () => {
    for (const value of [undefined, null, false, 0, '']) {
      expect(getPath({ 'key.value': value }, 'key.value', 'fallback')).toBe(value);
    }
  });

  it('preserves falsy values and explicit indexing behavior', () => {
    for (const value of [false, 0, '']) expect(getPath({ value }, 'value', 'fallback')).toBe(value);
    expect(getPath({ items: ['first', 'second'] }, 'items.01')).toBe('second');
    expect(getPath({ items: ['first', 'second'] }, 'items.1', 'fallback', true)).toBe('second');
    expect(getPath({ '1': 'object key' }, '1', 'fallback')).toBe('fallback');
    expect(getPath({ '1': 'object key' }, '1', 'fallback', true)).toBe('object key');
    expect(getPath({ items: [] }, 'items.1', 'fallback')).toBe('fallback');
  });

  it('preserves browser primitive and function own-property behavior', () => {
    const callable = Object.assign(() => undefined, { label: 'function field' });
    expect(getPath(callable, 'label', 'fallback')).toBe('function field');
    expect(getPath('abc', '1', 'fallback', true)).toBe('b');
    expect(getPath('abc', '1', 'fallback')).toBe('fallback');
    expect(getPath('abc', 'length', 'fallback')).toBe('fallback');
  });

  it('uses native own-property lookup without depending on enumerated key casing', () => {
    vi.stubGlobal('__ROKU__', true);
    // Model a native AA whose enumerated key spelling differs from its lookup key.
    // Actual case-insensitive AA lookup is covered by the Roku rig, not this JS mock.
    const keys = vi.spyOn(Object, 'keys').mockReturnValue(['supportlabel']);
    try {
      expect(getPath({ supportLabel: 'custom cell' }, 'supportLabel', 'fallback')).toBe('custom cell');
      expect(keys).not.toHaveBeenCalled();
    } finally {
      keys.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('avoids native associative-array lookup on arrays and primitive values', () => {
    vi.stubGlobal('__ROKU__', true);
    try {
      for (const content of [[], 'text', 42, false, () => undefined]) {
        expect(getPath(content, 'missing', 'fallback')).toBe('fallback');
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('getDataMapBindingViewIds', () => {
  it('collects ids from non-empty data and fn sections only', () => {
    expect(
      getDataMapBindingViewIds({
        view: { poster: { opacity: 'computed.x' } },
        data: { title: { text: 'x' }, emptyDataKey: {} },
        fn: { badge: { w: {} as any } },
      }).sort(),
    ).toEqual(['badge', 'title'].sort());
    expect(getDataMapBindingViewIds({ view: {}, data: {}, fn: {} })).toEqual([]);
  });
});

describe('applyDataMap', () => {
  it.each([false, true])('reads each current binding immediately before writing it (Roku %s)', roku => {
    vi.stubGlobal('__ROKU__', roku);
    try {
      const events: unknown[] = [];
      const data = { a: { width: 'width', height: 'missing' }, b: { opacity: 'old' } };
      const content = {
        get width() {
          events.push('read');
          return 0;
        },
        next: { value: 1 },
      };
      const child = {
        setField(field: string, value: unknown) {
          events.push([field, value]);
          if (field === 'width') data.a.height = 'width';
        },
      };
      const fragment = {
        dataMapBindingViewIds: ['a', 'b'],
        dataMapViewsById: { a: child, b: child },
        dataMap: { view: {}, data, fn: { a: { visible: { funcName: 'update' } } } },
        specificViewCallbacks: {
          update() {
            events.push('callback');
            data.b.opacity = 'next.value';
            content.next.value = 2;
            return false;
          },
        },
      } as unknown as IViewFragment;
      applyDataMap(fragment, content);
      expect(events).toEqual([
        'read', ['width', 0], 'read', ['height', 0], 'callback', ['visible', false], ['opacity', 2],
      ]);
      events.length = 0;
      fragment.dataMap = { view: {}, data: { a: { width: 'fresh', height: 'missing' } }, fn: {} };
      applyDataMap(fragment, { fresh: 7 });
      expect(events).toEqual([['width', 7], ['height', undefined]]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reads simple browser bindings without enumerating the source or invoking shadowed helpers', () => {
    const ownKeys = vi.fn(Reflect.ownKeys);
    const record = Object.assign(Object.create(null), {
      propertyIsEnumerable: false, hasOwnProperty: 0, supportLabel: 'ready',
    });
    Object.defineProperty(record, 'hidden', { value: 1, enumerable: false });
    const setField = vi.fn();
    const fragment = {
      dataMapViewsById: { a: { setField } },
      dataMap: {
        view: {}, fn: {},
        data: { a: {
          first: 'propertyIsEnumerable', second: 'hasOwnProperty', third: 'supportLabel',
          fourth: 'supportlabel', fifth: 'hidden',
        } },
      },
    } as unknown as IViewFragment;
    applyDataMap(fragment, new Proxy(record, { ownKeys }));
    expect(setField.mock.calls).toEqual([
      ['first', false], ['second', 0], ['third', 'ready'], ['fourth', undefined], ['fifth', undefined],
    ]);
    expect(ownKeys).not.toHaveBeenCalled();
  });

  it.each([false, true])('matches getPath for missing fields, numeric keys and dotted suffixes (Roku %s)', roku => {
    vi.stubGlobal('__ROKU__', roku);
    try {
      const setField = vi.fn();
      const binding = { value: '' };
      const fragment = {
        dataMapViewsById: { a: { setField } },
        dataMap: { view: {}, data: { a: binding }, fn: {} },
      } as unknown as IViewFragment;
      const record = Object.assign(Object.create({ inherited: 1 }), {
        label: '', flag: false, absent: null, '01': 3, items: [0, 4],
        nested: { 'a.b': 6 }, 'nested.a.b': 9, 'flat.key': null,
      });
      for (const source of [record, [5, 6], undefined, null, false, 'text']) {
        for (const path of ['label', 'missing', 'flag', 'absent', 'inherited', '01', '0', 'items.01', 'nested.a.b', 'flat.key', '']) {
          binding.value = path;
          applyDataMap(fragment, source);
          expect(setField).toHaveBeenLastCalledWith('value', getPath(source, path));
        }
      }
      expect(getPath(record, '01', undefined, true)).toBe(3);
      expect(getPath([5, 6], '1', 'fallback', true)).toBe(roku ? 'fallback' : 6);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses native lookup casing for a simple binding even when enumeration differs', () => {
    vi.stubGlobal('__ROKU__', true);
    try {
      const setField = vi.fn();
      const fragment = {
        dataMapViewsById: { a: { setField } },
        dataMap: { view: {}, data: { a: { value: 'supportLabel' } }, fn: {} },
      } as unknown as IViewFragment;
      // Model the two AA operations without relying on JavaScript property casing.
      const data = new Proxy({ supportlabel: 4 }, {
        get(target, key) {
          if (key === 'hasOwnProperty') return (name: string) => name.toLowerCase() === 'supportlabel';
          return Reflect.get(target, String(key).toLowerCase());
        },
      });
      applyDataMap(fragment, data);
      expect(setField).toHaveBeenCalledWith('value', 4);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not iterate constraint-only entries in dataMapViewsById', () => {
    const posterSetField = vi.fn();
    const titleSetField = vi.fn();
    const fragment: IViewFragment = {
      id: 'frag',
      styleKey: 'cells.test',
      view: {} as any,
      viewStatus: ViewStatus.Normal,
      dataMap: {
        view: {},
        data: { title: { text: 'item.title' } },
        fn: {},
      },
      dataMapViewsById: {
        poster: { id: 'poster', setField: posterSetField, update: vi.fn() } as any,
        title: { id: 'title', setField: titleSetField, update: vi.fn() } as any,
      },
      viewsById: {
        poster: {} as any,
        title: {} as any,
      },
    };

    applyDataMap(fragment, { item: { title: 'Hello' } });

    expect(titleSetField).toHaveBeenCalledWith('text', 'Hello');
    expect(posterSetField).not.toHaveBeenCalled();
  });

  it('uses binding ids compiled with a production fragment', () => {
    const titleSetField = vi.fn();
    const unrelatedSetField = vi.fn();
    const fragment: IViewFragment = {
      id: 'frag',
      styleKey: 'cells.test',
      view: {} as any,
      viewStatus: ViewStatus.Normal,
      dataMap: {
        view: {},
        data: {
          title: { text: 'item.title' },
          unrelated: { text: 'item.unrelated' },
        },
        fn: {},
      },
      dataMapBindingViewIds: ['title'],
      dataMapViewsById: {
        title: { id: 'title', setField: titleSetField } as any,
        unrelated: {
          id: 'unrelated',
          setField: unrelatedSetField,
        } as any,
      },
      viewsById: {},
    };

    applyDataMap(fragment, {
      item: { title: 'Hello', unrelated: 'not in compiled plan' },
    });

    expect(titleSetField).toHaveBeenCalledWith('text', 'Hello');
    expect(unrelatedSetField).not.toHaveBeenCalled();
  });

  it('trusts a compiled empty binding plan without rebuilding it', () => {
    const setField = vi.fn();
    const fragment: IViewFragment = {
      id: 'frag',
      styleKey: 'cells.test',
      view: {} as any,
      viewStatus: ViewStatus.Normal,
      dataMap: {
        view: {},
        data: { title: { text: 'item.title' } },
        fn: {},
      },
      dataMapBindingViewIds: [],
      dataMapViewsById: {
        title: { id: 'title', setField } as any,
      },
      viewsById: {},
    };

    applyDataMap(fragment, { item: { title: 'not applied' } });

    expect(setField).not.toHaveBeenCalled();
  });

  it('should apply data map to the fragment', () => {
    const fragment: IViewFragment = {
      id: 'fragment1',
      styleKey: 'cells.default',
      view: {} as any,
      viewStatus: ViewStatus.Normal,
      dataMap: {
        view: {
          child1: { prop: 'viewProp' }
        },
        data: {
          child1: { prop: 'dataProp' }
        },
        fn: {
          child1: { prop: 'fnProp' }
        }
      },
      dataMapViewsById: {
        child1: {
          id: 'child1',
          setField: vi.fn(),
          update: vi.fn()
        } as any
      },
      viewsById: {
        child1: {
          id: 'child1',
          setField: vi.fn(),
          update: vi.fn()
        } as any
      }
    };

    const content = { viewProp: 'viewValue', dataProp: 'dataValue', fnProp: 'fnValue' };

    applyDataMap(fragment, content);

    const child = fragment.dataMapViewsById!['child1'];
    // expect(child.setField).toHaveBeenCalledWith('prop', 'viewValue');
    expect(child.setField).toHaveBeenCalledWith('prop', 'dataValue');
  });

  it('resolves each mapped value once before logging and assigning it', () => {
    let getterReads = 0;
    const item: Record<string, unknown> = {};
    Object.defineProperty(item, 'title', {
      enumerable: true,
      get: () => {
        getterReads++;
        return 'Hello once';
      },
    });
    const setField = vi.fn();
    const fragment: IViewFragment = {
      id: 'fragment1',
      styleKey: 'cells.default',
      view: {} as any,
      viewStatus: ViewStatus.Normal,
      dataMap: {
        view: {},
        data: { title: { text: 'item.title' } },
        fn: {},
      },
      dataMapViewsById: {
        title: { id: 'title', setField } as any,
      },
      viewsById: {},
    };

    applyDataMap(fragment, { item });

    expect(getterReads).toBe(1);
    expect(setField).toHaveBeenCalledWith('text', 'Hello once');
  });

  it('keeps bound geometry logical while offsetting shape coordinates in order', () => {
    const node = new WebSGGroup();
    const setField = vi.spyOn(node, 'setField').mockReturnValue(true);
    const fragment: IViewFragment = {
      id: 'cell', styleKey: 'cells.badge', view: node, viewStatus: ViewStatus.Normal,
      dataMap: { view: {}, data: { badge: { translation: 'position' } }, fn: {} },
      viewsById: { badge: node },
      dataMapViewsById: { badge: node },
      rokuShapesById: { badge: { uri: 'pkg:/badge.9.png', translationOffset: [-4, 3], sizeOffset: [8, 2] } },
      rokuShapeDataGeometryById: { badge: {} },
    };
    applyDataMap(fragment, { position: [32, 0] });
    expect(fragment.rokuShapeDataGeometryById?.badge.translation).toEqual([32, 0]);
    expect(setField).toHaveBeenCalledExactlyOnceWith('translation', [28, 3]);

    applyDataMap(fragment, { position: ['32', '0'] });
    expect(setField).toHaveBeenLastCalledWith('translation', ['32-4', '03']);
  });

  it('applies shapeStyleKey data-map updates as ordinary field updates', () => {
    const node = {
      id: 'background',
      update: vi.fn(),
      setField: vi.fn(),
    };
    const fragment: IViewFragment = {
      id: 'fragment1',
      styleKey: 'cells.default',
      view: {} as any,
      viewStatus: ViewStatus.Normal,
      dataMap: {
        view: {},
        data: {
          background: { shapeStyleKey: 'shapeStyle' },
        },
        fn: {},
      },
      dataMapViewsById: {
        background: node as any,
      },
      viewsById: {
        background: node as any,
      },
    };

    applyDataMap(fragment, { shapeStyle: 'shapes.live' });

    expect(node.setField).toHaveBeenCalledWith('shapeStyleKey', 'shapes.live');
    expect(node.update).not.toHaveBeenCalled();
  });

  it('should not fail if fragment is undefined', () => {
    expect(() => applyDataMap(undefined as any, {})).not.toThrow();
  });

  describe('applyDataMap - Function Mapping', () => {
    it('should apply function mapping with registered callback', () => {
      const mockCallback: ISpecificViewFragmentCallbackHandler = vi.fn((data, view, field, args) => {
        return (data as any).width * (args[0] as number);
      });

      const fragment: IViewFragment = {
        id: 'fragment1',
        styleKey: 'cells.default',
        view: {} as any,
        viewStatus: ViewStatus.Normal,
        dataMap: {
          view: {},
          data: {},
          fn: {
            child1: {
              width: { funcName: 'calculateWidth', args: [0.8] }
            }
          }
        },
        dataMapViewsById: {
          child1: {
            id: 'child1',
            setField: vi.fn()
          } as any
        },
        specificViewCallbacks: {
          calculateWidth: mockCallback
        },
        viewsById: {
          child1: {
            id: 'child1',
            setField: vi.fn()
          } as any
        }
      };

      const content = { width: 100 };

      applyDataMap(fragment, content);

      expect(mockCallback).toHaveBeenCalledWith(content, fragment.dataMapViewsById!['child1'], 'width', [0.8]);
      expect(fragment.dataMapViewsById!['child1'].setField).toHaveBeenCalledWith('width', 80);
    });

    it('should handle function mapping with missing callback', () => {
      const fragment: IViewFragment = {
        id: 'fragment1',
        styleKey: 'cells.default',
        view: {} as any,
        viewStatus: ViewStatus.Normal,
        dataMap: {
          view: {},
          data: {},
          fn: {
            child1: {
              width: { funcName: 'missingCallback', args: [] }
            }
          }
        },
        dataMapViewsById: {
          child1: {
            id: 'child1',
            setField: vi.fn()
          } as any
        },
        specificViewCallbacks: {}, // No callbacks registered
        viewsById: {
          child1: {
            id: 'child1',
            setField: vi.fn()
          } as any
        }
      };

      const content = { width: 100 };

      // Should not throw and should not call setField
      expect(() => applyDataMap(fragment, content)).not.toThrow();
      expect(fragment.dataMapViewsById!['child1'].setField).not.toHaveBeenCalled();
    });

    it('should handle function mapping with multiple fields and different return types', () => {
      const widthCallback: ISpecificViewFragmentCallbackHandler = vi.fn((data, view, field, args) => {
        return (data as any).baseWidth * (args[0] as number);
      });

      const heightCallback: ISpecificViewFragmentCallbackHandler = vi.fn((data, view, field, args) => {
        return `height_${args[0]}`;
      });

      const fragment: IViewFragment = {
        id: 'fragment1',
        styleKey: 'cells.default',
        view: {} as any,
        viewStatus: ViewStatus.Normal,
        dataMap: {
          view: {},
          data: {},
          fn: {
            child1: {
              width: { funcName: 'calculateWidth', args: [0.5] },
              height: { funcName: 'calculateHeight', args: ['small'] }
            }
          }
        },
        dataMapViewsById: {
          child1: {
            id: 'child1',
            setField: vi.fn()
          } as any
        },
        specificViewCallbacks: {
          calculateWidth: widthCallback,
          calculateHeight: heightCallback
        },
        viewsById: {
          child1: {
            id: 'child1',
            setField: vi.fn()
          } as any
        }
      };

      const content = { baseWidth: 200 };

      applyDataMap(fragment, content);

      expect(widthCallback).toHaveBeenCalledWith(content, fragment.dataMapViewsById!['child1'], 'width', [0.5]);
      expect(heightCallback).toHaveBeenCalledWith(content, fragment.dataMapViewsById!['child1'], 'height', ['small']);

      expect(fragment.dataMapViewsById!['child1'].setField).toHaveBeenCalledWith('width', 100);
      expect(fragment.dataMapViewsById!['child1'].setField).toHaveBeenCalledWith('height', 'height_small');
    });

    it('should handle function mapping with undefined/null callback result', () => {
      const nullCallback: ISpecificViewFragmentCallbackHandler = vi.fn((data, view, field, args) => {
        return null;
      });

      const undefinedCallback: ISpecificViewFragmentCallbackHandler = vi.fn((data, view, field, args) => {
        return undefined;
      });

      const fragment: IViewFragment = {
        id: 'fragment1',
        styleKey: 'cells.default',
        view: {} as any,
        viewStatus: ViewStatus.Normal,
        dataMap: {
          view: {},
          data: {},
          fn: {
            child1: {
              field1: { funcName: 'nullCallback', args: [] },
              field2: { funcName: 'undefinedCallback', args: [] }
            }
          }
        },
        dataMapViewsById: {
          child1: {
            id: 'child1',
            setField: vi.fn()
          } as any
        },
        specificViewCallbacks: {
          nullCallback: nullCallback,
          undefinedCallback: undefinedCallback
        },
        viewsById: {
          child1: {
            id: 'child1',
            setField: vi.fn()
          } as any
        }
      };

      const content = {};

      applyDataMap(fragment, content);

      // setField should be called even with null/undefined results
      expect(fragment.dataMapViewsById!['child1'].setField).toHaveBeenCalledWith('field1', null);
      expect(fragment.dataMapViewsById!['child1'].setField).toHaveBeenCalledWith('field2', undefined);
    });
  });
});

describe('getValueByPath', () => {
  it('should return the default value if path is empty', () => {
    const content = { key: 'value' };
    const result = getValueByPath(content, '', 'default');
    expect(result).toBe('default');
  });

  it('should return the value at the specified path', () => {
    const content = { key: { nestedKey: 'value' } };
    const result = getValueByPath(content, 'key.nestedKey');
    expect(result).toBe('value');
  });

  it('should return the default value if the path does not exist', () => {
    const content = { key: 'value' };
    const result = getValueByPath(content, 'nonexistentKey', 'default');
    expect(result).toBe('default');
  });

  it('should handle array indexing', () => {
    const content = { key: ['value1', 'value2'] };
    const result = getValueByPath(content, 'key.1');
    expect(result).toBe('value2');
  });

  it('should return default value if array index is out of bounds', () => {
    const content = { key: ['value1'] };
    const result = getValueByPath(content, 'key.5', 'default');
    expect(result).toBe('default');
  });

  it('should return default value if accessing array index on non-array', () => {
    const content = { key: 'not-an-array' };
    const result = getValueByPath(content, 'key.0', 'default');
    expect(result).toBe('default');
  });

  it('should return the default value if part of the path is undefined', () => {
    const content = { key: undefined };
    const result = getValueByPath(content, 'key.nestedKey', 'default');
    expect(result).toBe('default');
  });

  it('should return the default value if part of the path is null', () => {
    const content = { key: null };
    const result = getValueByPath(content, 'key.nestedKey', 'default');
    expect(result).toBe('default');
  });

  it('should handle deeply nested paths', () => {
    const content = {
      level1: {
        level2: {
          level3: {
            level4: 'deep-value'
          }
        }
      }
    };
    const result = getValueByPath(content, 'level1.level2.level3.level4');
    expect(result).toBe('deep-value');
  });

  it('should return default value immediately when encountering undefined in path', () => {
    const content = {
      level1: {
        level2: undefined
      }
    };
    const result = getValueByPath(content, 'level1.level2.level3', 'default');
    expect(result).toBe('default');
  });

  it('should handle objects with getters', () => {
    const content = {
      _value: 'getter-value',
      get value() {
        return this._value;
      }
    };
    const result = getValueByPath(content, 'value');
    expect(result).toBe('getter-value');
  });

  it('should handle getters that throw errors', () => {
    const content = {
      get value() {
        throw new Error('Getter error');
      }
    };
    const result = getValueByPath(content, 'value', 'default');
    expect(result).toBe('default');
  });

  it('should handle objects with methods accessed as properties', () => {
    const content = {
      method: () => 'method-result'
    };
    // Accessing a method as a property should return the function
    const result = getValueByPath(content, 'method');
    expect(typeof result).toBe('function');
  });

  it('should handle numeric property names', () => {
    const content = {
      '0': 'zero',
      '1': 'one'
    };
    const result = getValueByPath(content, '0');
    expect(result).toBe('zero');
  });

  it('should handle array indexing in nested structures', () => {
    const content = {
      items: [
        { name: 'item1', value: 10 },
        { name: 'item2', value: 20 }
      ]
    };
    const result = getValueByPath(content, 'items.1.name');
    expect(result).toBe('item2');
  });

  it('should return default value if array element is undefined', () => {
    const content = {
      items: ['item1', undefined, 'item3']
    };
    const result = getValueByPath(content, 'items.1', 'default');
    expect(result).toBe('default');
  });

  it('should handle mixed arrays and objects', () => {
    const content = {
      data: [
        { id: 1, nested: { value: 'first' } },
        { id: 2, nested: { value: 'second' } }
      ]
    };
    const result = getValueByPath(content, 'data.1.nested.value');
    expect(result).toBe('second');
  });

  it('should return default value when content is null', () => {
    const result = getValueByPath(null, 'any.path', 'default');
    expect(result).toBe('default');
  });

  it('should return default value when content is undefined', () => {
    const result = getValueByPath(undefined, 'any.path', 'default');
    expect(result).toBe('default');
  });

  it('should handle empty string path', () => {
    const content = { key: 'value' };
    const result = getValueByPath(content, '', 'default');
    expect(result).toBe('default');
  });

  it('should handle properties that are explicitly set to undefined', () => {
    const content = {
      key: undefined
    };
    const result = getValueByPath(content, 'key', 'default');
    expect(result).toBe('default');
  });

  it('should handle properties that are explicitly set to null', () => {
    const content = {
      key: null
    };
    const result = getValueByPath(content, 'key');
    expect(result).toBe(null);
  });

  it('should return null when property is null and no default provided', () => {
    const content = {
      key: null
    };
    const result = getValueByPath(content, 'key');
    expect(result).toBe(null);
  });

  it('should handle objects with prototype properties', () => {
    class TestClass {
      instanceProp = 'instance-value';
    }
    (TestClass.prototype as any).prototypeProp = 'prototype-value';

    const content = new TestClass();
    // Should access instance property, not prototype
    const result = getValueByPath(content, 'instanceProp');
    expect(result).toBe('instance-value');
  });

  it('should handle accessing properties on primitives', () => {
    const content = {
      number: 42,
      string: 'hello'
    };
    const result1 = getValueByPath(content, 'number');
    const result2 = getValueByPath(content, 'string');
    expect(result1).toBe(42);
    expect(result2).toBe('hello');
  });

  it('should return default value when accessing property on primitive that returns undefined', () => {
    const content = {
      number: 42
    };
    // Accessing a non-existent property on a number should return default
    const result = getValueByPath(content, 'number.nonExistent', 'default');
    expect(result).toBe('default');
  });

  it('should handle complex nested structure with arrays and objects', () => {
    const content = {
      users: [
        {
          name: 'Alice',
          settings: {
            theme: 'dark',
            notifications: true
          }
        },
        {
          name: 'Bob',
          settings: {
            theme: 'light',
            notifications: false
          }
        }
      ]
    };
    const result = getValueByPath(content, 'users.0.settings.theme');
    expect(result).toBe('dark');
  });

  it('should return default value immediately on first undefined access', () => {
    const content = {
      level1: undefined
    };
    // Should return default immediately, not try to access level2
    const result = getValueByPath(content, 'level1.level2.level3', 'default');
    expect(result).toBe('default');
  });

  it('should handle objects with Symbol keys', () => {
    const sym = Symbol('test');
    const content: any = {
      regularKey: 'regular-value'
    };
    content[sym] = 'symbol-value';

    // Regular keys should work
    const result = getValueByPath(content, 'regularKey');
    expect(result).toBe('regular-value');
  });
});
