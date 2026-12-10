import { beforeEach, describe, expect, it } from 'vitest';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';
import { addWebGlobals } from './sg-global-functions-web';
import { HsShape } from './HsShape';

describe('HsShape (web)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    addWebGlobals();
    SetGlobalAA({});
    _resetCachedDpiScale();
  });

  it('renders SceneGraph radians as CSS degrees', () => {
    const shape = new HsShape();
    shape.width = 100;
    shape.height = 50;
    shape.rotation = Math.PI / 2;
    shape.scale = [2, 3];

    shape.render();

    const transform = shape.div?.style.transform.replace(/\s+/g, ' ').trim();
    expect(transform).toContain('rotate(-90deg)');
    expect(transform).toContain('scale(2, 3)');
  });

  it('resolves shapeStyleKey through theme.compiledShapes for fragment-backed shape nodes', () => {
    SetGlobalAA({
      __hs_container: {
        appConfig: {
          get: (key: string) => key === 'theme.compiledShapes.primary'
            ? {
              fillColor: '#11223344',
              cornerRadius: 12,
              strokeColor: '#55667788',
              strokeWidth: 3,
              shadows: [{ x: 1, y: 2, blur: 4, color: '#00000066' }],
            }
            : undefined,
        },
      },
    });
    const shape = new HsShape();

    shape.update({
      shapeStyleKey: 'primary',
      width: 100,
      height: 50,
    }, true);
    shape.render();

    expect(shape.div?.style.backgroundColor).toBe('rgba(17, 34, 51, 0.267)');
    expect(shape.div?.style.borderRadius).toBe('12px 12px 12px 12px');
    expect(shape.div?.style.border).toBe('3px solid rgba(85, 102, 119, 0.533)');
    expect(shape.div?.style.boxShadow).toBe('1px 2px 4px 0px #00000066');
  });

  it('falls back to the raw theme.shapes entry when shapes are not yet compiled', () => {
    SetGlobalAA({
      __hs_container: {
        appConfig: {
          get: (key: string) => key === 'theme.shapes.primary'
            ? {
              fillColor: '#11223344',
              cornerRadius: 12,
            }
            : undefined,
        },
      },
    });
    const shape = new HsShape();

    shape.update({
      shapeStyleKey: 'primary',
      width: 100,
      height: 50,
    }, true);
    shape.render();

    expect(shape.div?.style.backgroundColor).toBe('rgba(17, 34, 51, 0.267)');
    expect(shape.div?.style.borderRadius).toBe('12px 12px 12px 12px');
  });

  it('renders the style spec wholesale when shapeStyleKey is set, ignoring inline fields', () => {
    SetGlobalAA({
      __hs_container: {
        appConfig: {
          get: (key: string) => key === 'theme.compiledShapes.primary'
            ? {
              fillColor: '#11223344',
              cornerRadius: 12,
              strokeColor: '#55667788',
              strokeWidth: 3,
            }
            : undefined,
        },
      },
    });
    const shape = new HsShape();

    shape.update({
      fillColor: '#AABBCCDD',
      cornerRadius: 4,
      shapeStyleKey: 'primary',
      width: 100,
      height: 50,
    }, true);
    shape.render();

    expect(shape.div?.style.backgroundColor).toBe('rgba(17, 34, 51, 0.267)');
    expect(shape.div?.style.borderRadius).toBe('12px 12px 12px 12px');
    expect(shape.div?.style.border).toBe('3px solid rgba(85, 102, 119, 0.533)');
  });
});
