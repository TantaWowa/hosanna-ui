import { WebSGCollection } from '../sg/WebSGCollection';
import { collectionRows } from './collection.js';
import { HOSANNA_DEFAULT_DESIGN_HEIGHT } from '@hs-src/hosanna-bridge-core/api';
import { componentSpace, taskRunner } from './scripts.js';
import { WebSGPoster } from '../sg/WebSGPoster';
import { WebSGBusySpinner } from '../sg/WebSGBusySpinner';
import { WebSGTask } from '../sg/WebSGTask';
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
  markuplist: WebSGCollection,
  markupgrid: WebSGCollection,
  postergrid: WebSGCollection,
  rowlist: WebSGCollection,
  task: WebSGTask,
  poster: WebSGPoster,
  busyspinner: WebSGBusySpinner,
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
  'loadDisplayMode',
  'spinInterval',
  'clockwise',
  'maxTextLength',
  'cursorPosition',
  'active',
  'itemComponentName',
  'itemSize',
  'basePosterSize',
  'itemSpacing',
  'rowItemSize',
  'rowItemSpacing',
  'rowHeights',
  'rowLabelOffset',
  'showRowLabel',
  'rowLabelColor',
  'caption1NumLines',
  'numColumns',
  'numRows',
  'drawFocusFeedback',
  'rowFocusAnimationStyle',
  'vertFocusAnimationStyle',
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
    case 'node':
      return undefined;
    case 'int':
    case 'integer':
    case 'float':
    case 'number':
      return Number(value ?? 0);
    case 'boolean':
      return value === 'true';
    case 'array':
    case 'vector2d': {
      const items = JSON.parse(value ?? '[]');
      return Array.isArray(items) ? items : [items];
    }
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
  const tasks = taskRunner();
  const cleanup = new Map();
  function dispose(view) {
    for (const child of view.children) dispose(child);
    cleanup.get(view)?.();
    cleanup.delete(view);
  }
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
    const scope = aa({ global });
    const component = Object.hasOwn(components, type)
      ? componentSpace(components, type, { ...environment, global: scope, getglobalaa: () => scope })
      : undefined;
    const base = component?.base ?? type;
    const Owner = Object.hasOwn(types, base) ? types[base] : undefined;
    if (!Owner)
      throw Error(
        'Unsupported SceneGraph node ' + (component ? component.base + ' extended by ' : '') + name
      );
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
    function create(key, ...args) {
      const fn = component?.functions[key?.toLowerCase()];
      if (!fn) throw Error('Missing component function ' + key);
      return fn.apply(scope, args);
    }
    function call(key, ...args) {
      if (!component?.functions[key.toLowerCase()]) return;
      return finish(create(key, ...args), key);
    }
    function finish(program, name) {
      const result = resume(program);
      if (!result.done) throw Error('Blocking call in SceneGraph callback ' + name);
      return result.value;
    }
    function resume(program) {
      const previous = activeCall;
      activeCall = call;
      try {
        return program.next();
      } finally {
        activeCall = previous;
      }
    }
    function parentSubtype(name) {
      const key = name.toLowerCase();
      if (Object.hasOwn(components, key)) return components[key].spec.base;
      const parent = view.parentSubtype(key);
      return typeof parent === 'string' ? parent : '';
    }
    const state = { view, parent, call };
    // The observed value is the script field, including fields without
    // a decorated view property. Capture the registering component's scope.
    const observers = new WebNodeFieldObserverManager(view);
    const target = aa({
      [ro]: 'roSGNode',
      subtype: () => type,
      parentsubtype: parentSubtype,
      issubtype(name) {
        const expected = name.toLowerCase();
        const seen = new Set();
        for (let current = type; current && !seen.has(current); current = parentSubtype(current)) {
          seen.add(current);
          if (current.toLowerCase() === expected) return true;
        }
        return false;
      },
      setfields(values) {
        for (const [key, value] of Object.entries(values)) top[key.toLowerCase()] = value;
        return true;
      },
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
        const initial = component?.initialFocus;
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
        if (!component?.methods.includes(key.toLowerCase())) throw Error('Unknown interface function ' + key);
        return call(key, ...args);
      },
    });
    const top = new Proxy(target, {
      set(obj, key, value) {
        const changed = obj[key] !== value;
        obj[key] = value;
        if (view instanceof WebSGCollection && key === 'content') {
          for (const child of view.children) dispose(child);
          view.removeChildrenIndex(view.getChildCount(), 0);
          view.setRows(collectionRows(state, value, node, nodes));
        }
        if (changed || ['fire', 'selected', 'itemselected', 'buttonselected', 'wasclosed'].includes(key)) {
          observers.notifyChange(key, value);
        }
        if (view instanceof WebSGChoice || view instanceof WebSGEntry || view instanceof WebPreviewDialog)
          view.refresh(key);
        if (view instanceof WebSGTask && key === 'control') tasks.control(top, value, create, resume);
        if (base === 'scene' && key === 'dialog') showDialog(value);
        if (view instanceof WebPreviewDialog) {
          if (key === 'close' && modal === state) showDialog(undefined);
          if (state.input && (key === 'pin' || key === 'text')) state.input[key] = value;
        }
        return true;
      },
    });
    state.root = component ? top : parent?.root;
    if (Object.hasOwn(motionTypes, base)) clock.bind(top, parent?.root ?? state.root, base);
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
    if (view instanceof WebSGCollection) {
      for (const field of [
        'itemFocused',
        'itemUnfocused',
        'itemSelected',
        'rowItemFocused',
        'rowItemSelected',
      ]) {
        const key = field.toLowerCase();
        Object.defineProperty(target, key, { get: () => view[field] });
        view.observeField(field, event => observers.notifyChange(key, event.getData()));
      }
    }
    if (view instanceof WebSGPoster) {
      let uri = '';
      view.observeField('loadStatus', event => observers.notifyChange('loadstatus', event.getData()));
      Object.defineProperties(top, {
        bitmapwidth: { get: () => view.bitmapWidth },
        bitmapheight: { get: () => view.bitmapHeight },
        loadstatus: { get: () => view.loadStatus },
        uri: {
          get: () => uri,
          set: value => {
            if (value === uri) return;
            if (view.uri) URL.revokeObjectURL(view.uri);
            uri = value;
            const data = value && bytes(value);
            view.uri = data ? URL.createObjectURL(new Blob([data])) : '';
            if (uri && !data) view.loadStatus = 'failed';
          },
        },
      });
      cleanup.set(view, () => {
        if (view.uri) URL.revokeObjectURL(view.uri);
        view.uri = '';
        view.unmount();
      });
    }
    if (view instanceof WebSGBusySpinner) {
      target.poster = node('Poster', {}, state);
      view.setPoster(nodes.get(target.poster).view);
      Object.defineProperty(top, 'control', {
        get: () => view.control,
        set: value => {
          view.control = value;
        },
      });
      cleanup.set(view, () => view.unmount());
    }
    if (view instanceof WebSGTask) {
      for (const field of ['functionName', 'state', 'control']) {
        Object.defineProperty(top, field.toLowerCase(), {
          get: () => view[field],
          set: value => {
            view[field] = value;
          },
        });
      }
      view.state = 'stop';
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
    for (const field of component?.fields.values() ?? []) {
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
    for (const child of [...(component?.children ?? []), ...children]) {
      const item = node(child.type, child.attributes, state, child.children);
      if (child.attributes.role) top[child.attributes.role.toLowerCase()] = item;
    }
    for (const init of component?.initializers ?? []) finish(init.call(scope), 'init');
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
          (pressed &&
            (target.view instanceof WebSGCollection ||
              target.view instanceof WebSGChoice ||
              target.view instanceof WebSGEntry) &&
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
      tasks.close();
      for (const dispose of cleanup.values()) dispose();
      cleanup.clear();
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
