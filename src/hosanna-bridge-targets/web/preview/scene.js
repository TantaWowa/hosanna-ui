import { HOSANNA_DEFAULT_DESIGN_HEIGHT } from '@hs-src/hosanna-bridge-core/api';
import { WebSGGroup } from '../sg/WebSGGroup';
import { WebSGLabel } from '../sg/WebSGLabel';
import { WebSGRectangle } from '../sg/WebSGRectangle';
import { WebSGLayoutGroup } from '../sg/WebSGLayoutGroup';
import { WebSGContentNode } from '../sg/WebSGContentNode';
import { WebNodeFieldObserverManager } from '../sg/WebNodeFieldObserverManager';
import { motionTypes, motionClock } from './motion.js';
import { WebSGChoice } from './choices';
import { WebSGEntry } from './entry';
import { WebPreviewDialog } from './dialog';
import { WebSGTextEditBox } from '../sg/WebSGTextEditBox';
import { bounds, layout } from './geometry.js';
import { aa, ro } from './values.js';

const types = {
  ...motionTypes,
  keyboard: WebSGEntry,
  minikeyboard: WebSGEntry,
  pinpad: WebSGEntry,
  texteditbox: WebSGTextEditBox,
  dialog: WebPreviewDialog,
  progressdialog: WebPreviewDialog,
  pindialog: WebPreviewDialog,
  keyboarddialog: WebPreviewDialog,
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
  'hintText',
  'maxTextLength',
  'cursorPosition',
  'active',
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
  let focused, activeCall, background, modal;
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

  // A dialog owns remote input until it closes. Keep the previous target so
  // closing a dialog doesn't restart the scene's initialFocus chain.
  function showDialog(next) {
    const current = modal;
    const record = nodes.get(next);
    if (next && !(record?.view instanceof WebPreviewDialog)) throw Error('Expected a Dialog node');
    if (record === current) return;
    if (current) {
      modal = undefined;
      current.view.hide();
      focused?.top.setfocus(false);
      current.restore?.top.setfocus(true);
      current.restore = undefined;
    }
    if (record) {
      modal = record;
      record.restore = focused;
      const uri = next.backgrounduri;
      record.view.show(stage, uri ? bytes(uri) : undefined);
      (record.input ?? next).setfocus(true);
    }
    // An observer may immediately show another dialog.
    if (current) current.top.wasclosed = true;
  }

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
        if (changed || ['fire', 'selected', 'itemselected', 'buttonselected', 'wasclosed'].includes(key)) {
          observers.notifyChange(key, value);
        }
        if (view instanceof WebSGChoice || view instanceof WebSGEntry || view instanceof WebPreviewDialog)
          view.refresh(key);
        if (base === 'scene' && key === 'dialog') showDialog(value);
        if (view instanceof WebPreviewDialog) {
          if (key === 'close' && modal === state) showDialog(undefined);
          if (state.input && (key === 'pin' || key === 'text')) state.input[key] = value;
        }
        return true;
      },
    });
    state.root = component ? top : parent?.root;
    if (Object.hasOwn(motionTypes, base)) clock.bind(top, state.root);
    if (view instanceof WebSGChoice || view instanceof WebSGEntry) view.bind(top);
    if (view instanceof WebSGTextEditBox) {
      view.width = 500;
      view.height = 60;
      view.backgroundColor = '#1e112dff';
      view.div.classList.add('hs-text-edit');
      view.div.addEventListener('input', () => observers.notifyChange('text', view.text));
    }
    nodes.set(top, state);
    nodes.set(view, state);
    state.top = scope.top = top;
    state.observers = observers;
    if (view instanceof WebPreviewDialog) {
      const kind = base === 'keyboarddialog' ? 'keyboard' : base === 'pindialog' ? 'pinpad' : undefined;
      if (kind) {
        const key = kind === 'keyboard' ? 'text' : 'pin';
        state.input = target[kind] = node(kind);
        target[key] = '';
        nodes.get(state.input).observers.observeField(key, event => {
          if (top[key] !== event.getData()) top[key] = event.getData();
        });
      }
      view.bind(top, nodes.get(state.input)?.view);
    }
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
    const intercepted = new Set();
    function key(event) {
      if (focused?.view instanceof WebSGTextEditBox && event.key !== 'Escape') return;
      const action = keys[event.key];
      const pressed = event.type === 'keydown';
      if (!pressed && intercepted.delete(event.key)) {
        event.preventDefault();
        return;
      }
      if (modal) {
        event.preventDefault();
        if (pressed) {
          intercepted.add(event.key);
          if (action === 'back' || (action === 'options' && modal.top.optionsdialog)) showDialog(undefined);
          else if (modal.input) nodes.get(modal.input).view.handleKey(action);
        }
        return;
      }
      if (!action) return;
      for (let target = focused ?? nodes.get(scene); target; target = target.parent) {
        if (
          (pressed && (target.view instanceof WebSGChoice || target.view instanceof WebSGEntry) &&
            target.view.handleKey(action)) ||
          target.call('onKeyEvent', action, pressed)
        ) {
          event.preventDefault();
          return;
        }
      }
      if (action === 'back' && event.type === 'keydown') close();
    }
    function close() {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', key, true);
      window.removeEventListener('resize', resize);
      clock.close();
      modal?.view.hide();
      modal = undefined;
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
        window.addEventListener('keydown', key, true);
        window.addEventListener('keyup', key, true);
      },
    });
  }
  return { screen, node };
}
