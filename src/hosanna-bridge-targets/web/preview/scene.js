import { HOSANNA_DEFAULT_DESIGN_HEIGHT } from '@hs-src/hosanna-bridge-core/api';
import { WebSGGroup } from '../sg/WebSGGroup';
import { WebSGLabel } from '../sg/WebSGLabel';
import { WebSGRectangle } from '../sg/WebSGRectangle';
import { aa, ro } from './values.js';

const types = { scene: WebSGGroup, group: WebSGGroup, label: WebSGLabel, rectangle: WebSGRectangle };
const fields = [
  'id',
  'text',
  'width',
  'height',
  'visible',
  'translation',
  'rotation',
  'scale',
  'opacity',
  'color',
  'font',
  'horizAlign',
  'vertAlign',
  'wrap',
  'numLines',
  'maxLines',
];
const keys = {
  Enter: 'OK',
  Escape: 'back',
  Backspace: 'back',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ' ': 'play',
  '*': 'options',
};
function parse(value, type) {
  switch (type?.toLowerCase()) {
    case 'integer':
    case 'float':
    case 'number':
      return Number(value ?? 0);
    case 'boolean':
      return value === 'true';
    case 'array':
    case 'vector2d':
      return JSON.parse(value ?? '[]');
    default:
      return value ?? '';
  }
}

export function sceneGraph(canvas, components, environment, bytes) {
  const host = { __hs_design_width: 1280, __hs_design_height: 720 };
  globalThis.GetGlobalAA = () => host;
  const global = aa({
    [ro]: 'roSGNode',
    addfields(values) {
      Object.assign(global, values);
      return true;
    },
    addfield(key, type) {
      global[key.toLowerCase()] = parse(undefined, type);
      return true;
    },
  });
  const nodes = new WeakMap();
  let focused;
  const stage = document.createElement('div');
  stage.style.cssText =
    'position:absolute;left:50%;top:50%;width:1280px;height:720px;overflow:hidden;opacity:0;background-size:cover';
  const resize = () => {
    stage.style.transform =
      'translate(-50%,-50%) scale(' + Math.min(innerWidth / 1280, innerHeight / 720) + ')';
  };
  canvas.replaceWith(stage);
  window.addEventListener('resize', resize);
  resize();

  function node(name, attributes = {}, parent, children = []) {
    const type = name.toLowerCase();
    const component = components[type];
    const base = component?.spec.base.toLowerCase() ?? type;
    const Owner = Object.hasOwn(types, base) ? types[base] : undefined;
    if (!Owner) throw Error('Unsupported SceneGraph node ' + name);
    const view = new Owner();
    if (attributes.id) view.id = attributes.id;
    // The bridge's system font sizes are in FHD units. XML dimensions here are HD.
    const scaleFont = () => {
      view.font.size = Math.round((view.font.size * 720) / HOSANNA_DEFAULT_DESIGN_HEIGHT);
    };
    if (view instanceof WebSGLabel) scaleFont();
    view.mount();
    if (parent) parent.view.appendChild(view);
    else if (base === 'scene') stage.appendChild(view.div);
    const scope = aa({ global });
    const functions = component?.bind({ ...environment, global: scope, getglobalaa: () => scope });
    function call(key, ...args) {
      const fn = functions?.[key.toLowerCase()];
      if (!fn) return;
      const result = fn.apply(scope, args).next();
      if (!result.done) throw Error('Blocking call in SceneGraph callback ' + key);
      return result.value;
    }
    const state = { view, parent, call };
    const top = aa({
      [ro]: 'roSGNode',
      findnode: id => nodes.get(view.findNode(id))?.top,
      boundingrect: () => view.boundingRect(),
      setfocus(on) {
        if (on) focused = state;
        else if (focused === state) focused = undefined;
        return view.setFocus(on);
      },
      hasfocus: () => focused === state,
      appendchild(child) {
        const record = nodes.get(child);
        record.parent = state;
        return view.appendChild(record.view);
      },
      createchild: kind => node(kind, {}, state),
      callfunc(key, ...args) {
        if (!component?.spec.methods.includes(key.toLowerCase()))
          throw Error('Unknown interface function ' + key);
        return call(key, ...args);
      },
    });
    nodes.set(top, state);
    nodes.set(view, state);
    state.top = scope.top = top;
    for (const field of fields) {
      if (!(field in view)) continue;
      Object.defineProperty(top, field.toLowerCase(), {
        get: () => view[field],
        set: v => {
          view[field] = field === 'color' ? String(v).replace(/^0x/i, '#') : v;
          if (field === 'font' && typeof v === 'string') scaleFont();
        },
      });
    }
    if (base === 'scene') {
      view.width = 1280;
      view.height = 720;
      Object.defineProperties(top, {
        backgroundcolor: {
          set: v => {
            stage.style.backgroundColor = String(v).replace(/^0x/i, '#');
          },
        },
        backgrounduri: {
          set: uri => {
            const data = bytes(uri);
            stage.style.backgroundImage = data
              ? 'url(' + URL.createObjectURL(new Blob([data])) + ')'
              : 'none';
          },
        },
      });
    }
    for (const field of component?.spec.fields ?? []) {
      let value = parse(field.value, field.type);
      Object.defineProperty(top, field.name, {
        get: () => value,
        set: next => {
          if (value === next) return;
          value = next;
          if (field.onChange) call(field.onChange);
        },
      });
    }
    for (const child of [...(component?.spec.children ?? []), ...children])
      node(child.type, child.attributes, state, child.children);
    call('init');
    for (const [key, value] of Object.entries(attributes)) {
      const kind = Array.isArray(top[key]) ? 'array' : typeof top[key];
      top[key] = parse(value, kind);
    }
    view.render();
    return top;
  }

  function screen() {
    let scene, port;
    function key(event) {
      const action = keys[event.key];
      if (!action) return;
      for (let target = focused ?? nodes.get(scene); target; target = target.parent) {
        if (target.call('onKeyEvent', action, event.type === 'keydown')) {
          event.preventDefault();
          return;
        }
      }
      if (action === 'back' && event.type === 'keydown') close();
    }
    function close() {
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('resize', resize);
      stage.remove();
      port?.pushMessage({ [ro]: 'roSGScreenEvent', isscreenclosed: () => true });
    }
    return aa({
      [ro]: 'roSGScreen',
      setmessageport: p => {
        port = p;
      },
      getglobalnode: () => global,
      createscene: name => (scene = node(name)),
      close,
      show() {
        stage.style.opacity = '1';
        window.addEventListener('keydown', key);
        window.addEventListener('keyup', key);
      },
    });
  }
  return { screen, node };
}
