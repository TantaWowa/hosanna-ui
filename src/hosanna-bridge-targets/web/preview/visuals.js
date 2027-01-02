import { WebSGAnimatedImage } from '../sg/WebSGAnimatedImage';
import { WebSGEffect } from '../sg/WebSGEffect';
import { WebSGFloatArrayFieldInterpolator } from '../sg/WebSGFloatArrayFieldInterpolator';
import { WebSGPoster } from '../sg/WebSGPoster';
import { WebSGRectangle } from '../sg/WebSGRectangle';
import { convertField } from './nodeValues.js';

function field(state, target, name, type, readOnly = false) {
  const { view } = state;
  const key = name.toLowerCase();
  Object.defineProperty(target, key, {
    get: () => type === 'color' ? convertField(type, view[name]) : view[name],
    set: readOnly ? undefined : value => { view[name] = value; },
  });
  state.fields.declare({ name: key, type });
}

export function bindVisuals(state, target, nodes, scope, bytes, cleanup) {
  const { view, fields } = state;
  if (view instanceof WebSGAnimatedImage) {
    bindImage(state, target, bytes, cleanup);
  } else if (view instanceof WebSGEffect) {
    field(state, target, 'supported', 'boolean', true);
    field(state, target, 'borderRadius', 'floatarray');
    field(state, target, 'borderWidth', 'float');
    field(state, target, 'borderPadding', 'float');
    field(state, target, 'borderColor', 'color');
    field(state, target, 'gradientColors', 'colorarray');
    field(state, target, 'gradientStops', 'floatarray');
    field(state, target, 'gradientAngle', 'float');
    field(state, target, 'gradientCentre', 'vector2d');
    field(state, target, 'gradientRadius', 'vector2d');
    field(state, target, 'gradientStyle', 'string');
    field(state, target, 'gradientFillContent', 'boolean');
    field(state, target, 'gradientFillBorder', 'boolean');
  } else if (view instanceof WebSGPoster || view instanceof WebSGRectangle) {
    if (view instanceof WebSGPoster) {
      // Ultra 4850X applies Effect to packaged images even without an
      // explicit opt-in. The JS SDK keeps its existing upload policy.
      view.shaderCompatible = true;
      field(state, target, 'shaderCompatible', 'boolean');
    }
    Object.defineProperty(target, 'effect', {
      get: () => nodes.get(view.effect)?.top,
      set: value => { view.effect = nodes.get(value)?.view; },
    });
    fields.declare({ name: 'effect', type: 'node', subtype: 'Effect' });
  } else if (view instanceof WebSGFloatArrayFieldInterpolator) {
    field(state, target, 'key', 'floatarray');
    field(state, target, 'fieldToInterp', 'string');
    field(state, target, 'fraction', 'float');
    field(state, target, 'reverse', 'boolean');
    // On Ultra 16.0.4 keyValue consumes a nested array but reads as Invalid.
    Object.defineProperty(target, 'keyvalue', { set: value => { view.keyValue = value; } });
    fields.declare({ name: 'keyvalue', type: 'array' });
    view.resolveTarget = (id, name) => {
      const node = scope()?.findnode(id);
      if (node?.hasfield(name)) return value => node.setfield(name, value);
    };
  }
}

function bindImage(state, target, bytes, cleanup) {
  const { view, fields, observers } = state;
  view.packageBytes = bytes;
  field(state, target, 'uri', 'uri');
  Object.defineProperty(target, 'loaddisplaymode', {
    get: () => view.loadDisplayMode.toLowerCase(),
    set: value => { view.loadDisplayMode = WebSGAnimatedImage.displayMode(value); },
  });
  fields.declare({ name: 'loaddisplaymode', type: 'string' });
  for (const name of ['failedBitmapUri', 'loadingBitmapUri']) {
    let source = '';
    const key = name.toLowerCase();
    Object.defineProperty(target, key, {
      get: () => source,
      set(value) {
        if (value === source) return;
        source = value;
        if (view[name]) URL.revokeObjectURL(view[name]);
        const data = value && bytes(value);
        view[name] = data ? URL.createObjectURL(new Blob([data])) : '';
      },
    });
    fields.declare({ name: key, type: 'uri' });
  }
  for (const name of ['audioGuideText', 'mimeType']) field(state, target, name, 'string');
  for (const name of ['loadWidth', 'loadHeight', 'loadingBitmapOpacity', 'failedBitmapOpacity'])
    field(state, target, name, 'float');
  for (const name of ['mediaWidth', 'mediaHeight', 'error']) {
    field(state, target, name, name === 'error' ? 'string' : 'integer', true);
    view.observeField(name, event => observers.notifyChange(name.toLowerCase(), event.getData()));
  }
  Object.defineProperties(target, {
    state: { get: () => view.playbackState },
    control: { get: () => view.playbackControl, set: command => { view.playbackControl = command; } },
  });
  for (const name of ['state', 'control']) fields.declare({ name, type: 'string' });
  view.observeField('playbackState', event => observers.notifyChange('state', event.getData()));
  cleanup.set(view, () => {
    view.unmount();
    if (view.failedBitmapUri) URL.revokeObjectURL(view.failedBitmapUri);
    if (view.loadingBitmapUri) URL.revokeObjectURL(view.loadingBitmapUri);
  });
}
