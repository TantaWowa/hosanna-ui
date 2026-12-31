import { HOSANNA_DEFAULT_DESIGN_HEIGHT } from '@hs-src/hosanna-bridge-core/api';
import { WebSGGroup } from '../sg/WebSGGroup';
import { WebSGLabel } from '../sg/WebSGLabel';
import { WebSGRectangle } from '../sg/WebSGRectangle';
import { WebSGLayoutGroup } from '../sg/WebSGLayoutGroup';
import { WebSGContentNode } from '../sg/WebSGContentNode';
import { WebNodeFieldObserverManager } from '../sg/WebNodeFieldObserverManager';
import { motionTypes, motionClock } from './motion.js';
import { WebSGChoice } from './choices';
import { bounds, layout } from './geometry.js';
import { aa, ro } from './values.js';

const types = {
  ...motionTypes,
  button: WebSGChoice,
  buttongroup: WebSGChoice,
  labellist: WebSGChoice,
  checklist: WebSGChoice,
  radiobuttonlist: WebSGChoice,
  contentnode: WebSGContentNode,
  layoutgroup: WebSGLayoutGroup,
  scene: WebSGGroup,
  group: WebSGGroup,
  label: WebSGLabel,
  rectangle: WebSGRectangle,
};
const fields = [
  'id',
  'text',
  'width',
  'height',
  'visible',
  'translation',
  'rotation',
  'scale',
  'scaleRotateCenter',
  'layoutDirection',
  'itemSpacings',
  'horizAlignment',
  'vertAlignment',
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
  let focused, activeCall, background;
  const clock = motionClock();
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
    const view = new Owner(base);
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
      const previous = activeCall;
      activeCall = call;
      try {
        const result = fn.apply(scope, args).next();
        if (!result.done) throw Error('Blocking call in SceneGraph callback ' + key);
        return result.value;
      } finally {
        activeCall = previous;
      }
    }
    const state = { view, parent, call };
    // The observed value is the script field, including fields without
    // a decorated view property. Capture the registering component's scope.
    const observers = new WebNodeFieldObserverManager(view);
    const target = aa({
      [ro]: 'roSGNode',
      subtype: () => base,
      observefield(field, callback) {
        const dispatch = activeCall;
        if (!dispatch || typeof callback !== 'string') return false;
        return observers.observeField(field.toLowerCase(), event =>
          dispatch(
            callback,
            aa({
              [ro]: 'roSGNodeEvent',
              getdata: () => event.getData(),
              getfield: () => event.getField(),
              getnode: () => event.getNode(),
              getrosgnode: () => top,
            })
          )
        );
      },
      unobservefield: field => observers.unobserveField(field.toLowerCase()),
      findnode: id => nodes.get(view.findNode(id))?.top,
      boundingrect: () => bounds(view),
      localboundingrect: () => bounds(view, true),
      getchildcount: () => view.getChildCount(),
      getchild: index => nodes.get(view.getChild(index))?.top,
      setfocus(on) {
        const initial = component?.spec.initialFocus;
        if (on && initial) {
          const child = top.findnode(initial);
          if (!child) throw Error('Missing initialFocus node ' + initial);
          return child.setfocus(true);
        }
        if (on) {
          if (focused !== state) focused?.view.setFocus(false);
          focused = state;
        } else if (focused === state) focused = undefined;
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
    const top = new Proxy(target, {
      set(obj, key, value) {
        const changed = obj[key] !== value;
        obj[key] = value;
        if (changed || ['fire', 'selected', 'itemselected', 'buttonselected'].includes(key)) {
          observers.notifyChange(key, value);
        }
        if (view instanceof WebSGChoice) view.refresh(key);
        return true;
      },
    });
    state.root = component ? top : parent?.root;
    if (Object.hasOwn(motionTypes, base)) clock.bind(top, state.root);
    if (view instanceof WebSGChoice) view.bind(top);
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
    if (base === 'contentnode') {
      Object.defineProperty(top, 'title', {
        get: () => view.title ?? '',
        set: value => view.setTitle(value),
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
            if (background) URL.revokeObjectURL(background);
            background = data ? URL.createObjectURL(new Blob([data])) : undefined;
            stage.style.backgroundImage = background ? 'url(' + background + ')' : 'none';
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
    for (const child of [...(component?.spec.children ?? []), ...children]) {
      const item = node(child.type, child.attributes, state, child.children);
      if (child.attributes.role) top[child.attributes.role.toLowerCase()] = item;
    }
    call('init');
    for (const [key, value] of Object.entries(attributes)) {
      const kind = Array.isArray(top[key]) ? 'array' : typeof top[key];
      const source =
        base === 'colorfieldinterpolator' && key === 'keyvalue'
          ? value.replace(/0x[0-9a-f]{8}/gi, hex => String(Number(hex)))
          : value;
      top[key] = parse(source, kind);
    }
    view.render();
    if (view instanceof WebSGLayoutGroup) layout(view);
    return top;
  }

  function screen() {
    let scene, port;
    function key(event) {
      const action = keys[event.key];
      if (!action) return;
      for (let target = focused ?? nodes.get(scene); target; target = target.parent) {
        const pressed = event.type === 'keydown';
        if (
          (pressed && target.view instanceof WebSGChoice && target.view.handleKey(action)) ||
          target.call('onKeyEvent', action, pressed)
        ) {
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
      clock.close();
      if (background) URL.revokeObjectURL(background);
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
