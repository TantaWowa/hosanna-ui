import { WebSGCollection } from '../sg/WebSGCollection';
import { WebSGLabelList } from '../sg/WebSGLabelList';
import { WebSGMeasuredLabel, WebSGMeasuredMonoLabel } from '../sg/WebSGMeasuredLabel';
import { bindCollection, collectionField, collectionFields } from './collection.js';
import { HOSANNA_DEFAULT_DESIGN_HEIGHT } from '@hs-src/hosanna-bridge-core/api';
import { componentSpace, taskRunner } from './scripts.js';
import { resumeScript, portBinding } from './draw.js';
import { WebSGFont } from '../sg/WebSGFont';
import { SystemDefaultRegularFontUri, SystemDefaultBoldFontUri } from '../lib/WebFontService';
import { WebSGPackageFont, namedFont, defaultSize } from '../sg/fontMetrics';
import { PreviewInfoPane, PreviewSimpleLabel, PreviewScrollingLabel } from './labels';
import { WebSGPoster } from '../sg/WebSGPoster';
import { WebSGBusySpinner } from '../sg/WebSGBusySpinner';
import { WebSGTask } from '../sg/WebSGTask';
import { closeAudio } from '../sg/audioResources';
import { bindAudio } from './audio.js';
import { WebSGTimer } from '../sg/WebSGTimer';
import { WebSGChannelStore } from '../sg/WebSGChannelStore';
import { bindChannelStore } from './channelStore.js';
import { WebSGGroup } from '../sg/WebSGGroup';
import { WebSGRSGPalette } from '../sg/WebSGRSGPalette';
import { WebSGSceneSurface } from '../sg/WebSGSceneSurface';
import { WebSGOverhang } from '../sg/WebSGOverhang';
import { WebSGPanel, WebSGPanelSet } from '../sg/WebSGPanel';
import { bindPanel } from './panels.js';
import { focusChain } from './focus.js';
import { bindTarget } from './targets.js';
import { WebSGLabel } from '../sg/WebSGLabel';
import { PreviewMultiStyleLabel } from './styledLabels';
import { WebSGScrollingLabel } from '../sg/WebSGScrollingLabel';
import { WebSGScrollableText } from '../sg/WebSGScrollableText';
import { WebSGLayoutGroup } from '../sg/WebSGLayoutGroup';
import { WebSGMaskGroup } from '../sg/WebSGMaskGroup';
import { WebNodeFieldObserverManager } from '../sg/WebNodeFieldObserverManager';
import { bindVisuals } from './visuals.js';
import { motionClock } from './motion.js';
import { WebSGZoomRowList } from '../sg/WebSGZoomRowList';
import { bindZoomRows } from './zoomRows.js';
import { WebSGTimeGrid, guideDefaults } from './timeGrid';
import { WebSGButton, WebSGButtonGroup, WebSGChoiceList } from './choices';
import './controls.css';
import { WebSGVideoSurface } from '../sg/WebSGVideoSurface';
import { bindTransport } from './transport.js';
import { bindDynamicEntry } from './dynamicEntry.js';
import { WebSGEntry, WebSGEntryEditBox } from '../sg/WebSGEntry';
import { WebSGDialog } from '../sg/WebSGDialog';
import { sceneKeys as keys } from '../sg/sceneKeys';
import { WebSGStandardModal } from '../sg/WebSGStandardModal';
import { WebSGDialogPart } from '../sg/WebSGDialogPart';
import { bindStandardDialog } from './dialog.js';
import { rectMethods } from './geometry.js';
import { aa, ro } from './values.js';
import { callResult, callType, nodeHandle, newBox, sgType } from './valueTypes.js';
import { nodeType } from './nodeTypes.js';
import { nativeTypes } from '../sg/VirtualNodeUtils';
import { nativeNodeRegistry } from '../sg/WebSGNativeRegistry';
import { WebSGNode } from '../sg/WebSGNode';
import { WebSGTargetSet } from '../sg/WebSGTargetSet';
import { WebSGTargetGroup, WebSGTargetList } from '../sg/WebSGTargetGroup';
import { nodeObservers, observerLifetime } from './nodeObservers.js';
import { nodeChildren } from './nodeChildren.js';
import { nodeFields } from './nodeFields.js';
import { convertField } from './nodeValues.js';
import { bindPoster } from './poster.js';
import { libraryRegistry } from './libraries.js';

// Package-specific renderers and nonvisual bindings. Keep the JS host,
// services and app wrappers out of the direct-compiled channel.
const native = nativeNodeRegistry({
  WebSGScene: WebSGSceneSurface,
  PlatformSGVideo: WebSGVideoSurface,
  WebSGComponentLibrary: WebSGNode,
  WebSGFont: WebSGPackageFont,
  WebSGLabel: WebSGMeasuredLabel,
  WebSGMonoSpaceLabel: WebSGMeasuredMonoLabel,
  WebSGSimpleLabel: PreviewSimpleLabel,
  WebSGInfoPane: PreviewInfoPane,
  WebSGMultiStyleLabel: PreviewMultiStyleLabel,
  WebSGScrollingLabel: PreviewScrollingLabel,
  WebSGScrollableText,
  WebSGBusySpinner,
  WebSGTimeGrid,
  WebSGPanelSet,
  WebSGPanel: { byKind: WebSGPanel },
  WebSGOverhang,
  WebSGOverhangPanelSetScene: WebSGSceneSurface,
  WebSGEntry: { byKind: WebSGEntry },
  WebSGTextEditBox: WebSGEntryEditBox,
  WebSGStandardKeyboardDialog: WebSGStandardModal.bind(undefined, 'standardkeyboarddialog'),
  WebSGButton,
  WebSGButtonGroup,
  WebSGChoiceList: { byKind: WebSGChoiceList },
  motion: WebSGNode,
  baseFallback: WebSGGroup,
});
const fields = [
  'id',
  'focusable',
  'childRenderOrder',
  'clippingRect',
  'enableRenderTracking',
  'inheritParentOpacity',
  'inheritParentTransform',
  'muteAudioGuide',
  'renderPass',
  'renderTracking',
  'displayPartialLines',
  'ellipsisText',
  'ellipsizeOnBoundary',
  'leadingEllipsis',
  'monospacedDigits',
  'truncateOnDelimiter',
  'wordBreakChars',
  'panelSize',
  'leftPosition',
  'slideDuration',
  'hasNextPanel',
  'createNextPanelOnItemFocus',
  'selectButtonMovesPanelForward',
  'suppressLeftArrow',
  'isFullScreen',
  'overhangTitle',
  'titleColor',
  'showClock',
  'clockText',
  'clockColor',
  'showOptions',
  'optionsAvailable',
  'optionsText',
  'optionsColor',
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
  'maskSize',
  'maskOffset',
  'maskBitmapWidth',
  'maskBitmapHeight',
  'color',
  'font',
  'focusedFont',
  'focusedColor',
  'textHorizAlign',
  'fontUri',
  'fontSize',
  'horizOrigin',
  'vertOrigin',
  'characterWidth',
  'infoText',
  'infoText2',
  'infoText2BottomAlign',
  'bulletText',
  'lineSpacing',
  'horizAlign',
  'vertAlign',
  'wrap',
  'numLines',
  'maxLines',
  'maxWidth',
  'scrollSpeed',
  'repeatCount',
  'isTextEllipsized',
  'hintText',
  'loadDisplayMode',
  'loadSync',
  'spinInterval',
  'clockwise',
  'maxTextLength',
  'cursorPosition',
  'active',
  ...collectionFields,
];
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

export function sceneGraph(
  canvas,
  definitions,
  environment,
  { bytes, bitmap, font, resolution, onClose, libraries, debug, mountSimulator, signal }
) {
  const components = aa(definitions);
  const host = { __hs_design_width: resolution.width, __hs_design_height: resolution.height };
  globalThis.GetGlobalAA = () => host;
  let global, activeScene;
  const nodes = new WeakMap();
  const focus = focusChain();
  let activeCall, modal, pendingListFocus;
  let clearingDialog = false;
  const rendering = () => !!activeCall && !activeCall.job;
  const clock = motionClock();
  const lifetime = observerLifetime();
  const tasks = taskRunner(lifetime);
  const cleanup = new Map();
  const loaders = libraryRegistry(libraries, components, cleanup);
  function dispose(view) {
    const state = nodes.get(view);
    if (state) state.disposed = true;
    for (const child of view.children) dispose(child);
    cleanup.get(view)?.();
    if (view instanceof WebSGTimer || view instanceof WebSGChannelStore || state?.base === 'audio' || state?.base === 'soundeffect')
      view.unmount();
    // An item label can share an application font. Drop only this label's
    // listener, without registering every detached label in the cleanup map.
    if (view instanceof WebSGLabel && view.div) view.unmount();
    cleanup.delete(view);
  }
  const stage = document.createElement('div');
  stage.style.cssText =
    'position:absolute;left:50%;top:50%;overflow:hidden;opacity:0;background-color:black';
  stage.style.width = resolution.width + 'px';
  stage.style.height = resolution.height + 'px';
  const unframed = () => {
    stage.style.left = stage.style.top = '50%';
    stage.style.transformOrigin = 'center';
    const scale = Math.min(innerWidth / resolution.width, innerHeight / resolution.height);
    stage.style.transform = 'translate(-50%,-50%) scale(' + scale + ')';
  };
  canvas.replaceWith(stage);
  const controls = mountSimulator?.(stage, unframed);
  const resize = controls ? () => controls.refresh() : unframed;
  window.addEventListener('resize', resize);
  resize();

  // A modal intercepts keys without changing the Scene's links. If a
  // list takes focus behind it, dismissal exposes that new live target.
  function showDialog(next) {
    const current = modal;
    const record = nodes.get(next);
    if (next && !(record?.view instanceof WebSGStandardModal || record?.view instanceof WebSGDialog))
      throw Error('Expected a Dialog node');
    if (record === current) return;
    if (current) {
      modal = undefined;
      current.view.hide(clearingDialog);
      if (current.view instanceof WebSGDialog) focus.release(current);
      if (current.background) URL.revokeObjectURL(current.background);
    }
    if (record) {
      modal = record;
      const uri = next.backgrounduri;
      const data = uri && bytes(uri);
      if (record.view instanceof WebSGDialog) {
        record.background = data && URL.createObjectURL(new Blob([data]));
        record.view.show(stage, record.background || '');
        if (record.input) {
          record.input.setfocus(true);
          if (record.view.inputKind === 'pinpad') {
            nodes.get(record.input).observers.notifyChange('focusvisible', record.input.focusvisible);
          }
        }
      } else record.view.show(stage, nodes.get(activeScene)?.view);
    }
    if (!current || clearingDialog) return;
    current.observers.notifyChange('wasclosed', undefined);
    // The Ultra clears the Scene field after wasClosed, including a
    // synchronous assignment in that callback. Keep detached focus links.
    if (!record && current.view instanceof WebSGStandardModal && activeScene?.dialog) {
      clearingDialog = true;
      try {
        activeScene.dialog = undefined;
      } finally {
        clearingDialog = false;
      }
    }
  }

  // XML and createChild initialize ordinary components before insertion.
  // Cells supplied by a renderer already belong to their collection.
  const childOptions = { initBeforeAttach: true };
  function createNode(name, attributes, parent, options = childOptions) {
    const local = activeCall?.namespace && activeCall.namespace + ':' + name;
    const type = local && Object.hasOwn(components, local.toLowerCase()) ? local : name;
    return node(type, attributes, parent, [], options);
  }
  const createUpdateNode = name => createNode(name, {}, undefined, { optional: true });

  function systemFont(size, bold = false) {
    const view = nodes.get(node('Font')).view;
    view.uri = bold ? SystemDefaultBoldFontUri : SystemDefaultRegularFontUri;
    view.size = size;
    return view;
  }

  function node(name, attributes = {}, parent, children = [], { clone, defer, initBeforeAttach, optional, nativeView } = {}) {
    const type = name.toLowerCase();
    const scope = aa({ global });
    const bindSpace = (receiver, job) =>
      componentSpace(components, type, { ...environment, global: receiver, getglobalaa: () => receiver }, job);
    const definition = components[type];
    const component = definition ? bindSpace(scope) : undefined;
    const base = component?.base ?? type;
    const isScene = base === 'scene' || base === 'overhangpanelsetscene';
    const nativeType = nativeTypes.get(base);
    if (nativeType?.abstract) return undefined;
    const view = nativeView ?? native.create(base);
    if (!view && !component && (optional || loaders.isLibraryName(type))) return;
    if (!view)
      throw Error('Unsupported SceneGraph node ' + (component ? component.base + ' extended by ' : '') + name);
    const pending = initBeforeAttach && component && parent;
    if (view instanceof PreviewSimpleLabel || view instanceof WebSGPackageFont) view.lookup = font;
    const nativeLabel = view instanceof WebSGMeasuredLabel || view instanceof PreviewScrollingLabel;
    // The JS bridge's system font sizes are in FHD units.
    const scaleFont = () => {
      view.font.size = Math.round((view.font.size * resolution.height) / HOSANNA_DEFAULT_DESIGN_HEIGHT);
    };
    if (view instanceof WebSGLabel) {
      view.color = '#fefefeff';
      view.lineSpacing = Math.round((12 * resolution.height) / HOSANNA_DEFAULT_DESIGN_HEIGHT);
      if (nativeLabel) {
        view.font = systemFont(
          nativeView ? view.font.size : view instanceof WebSGMeasuredMonoLabel ? (resolution.height === 720 ? 24 : 36) : defaultSize()
        );
        view.ellipsisText = '';
      } else {
        scaleFont();
        if (view instanceof PreviewMultiStyleLabel) view.ellipsisText = '';
      }
    }
    view.mount();
    if (parent && !pending && !nativeView) parent.view.appendChild(view);
    else if (isScene && defer) stage.appendChild(view.div);
    function create(key, ...args) {
      const fn = component?.functions[key?.toLowerCase()];
      if (!fn) throw Error('Missing component function ' + key);
      return fn.apply(scope, args);
    }
    function call(key, ...args) {
      if (lifetime.closed || state.disposed || !component?.functions[key.toLowerCase()]) return;
      return finish(create(key, ...args), key);
    }
    function finish(program, name) {
      const result = resume(program);
      if (!result.done) throw Error('Blocking call in SceneGraph callback ' + name);
      return result.value;
    }
    function resume(program, job) {
      const previous = activeCall;
      activeCall = { call, job, namespace: definition?.spec.namespace };
      try {
        return resumeScript(program, job ? 'task' : 'callback');
      } finally {
        activeCall = previous;
      }
    }
    const observers = new WebNodeFieldObserverManager(view);
    observers.observers = aa();
    const isList = view instanceof WebSGZoomRowList || view instanceof WebSGCollection || view instanceof WebSGTimeGrid;
    const labelList = view instanceof WebSGLabelList;
    const state = { view, call, observers, base, isScene, isList, initialFocus: component?.initialFocus };
    if (!pending) state.parent = parent;
    state.internal = clone?.source.internal;
    const target = aa({
      [ro]: 'roSGNode',
      ...nodeType(components, type),
      ...nodeChildren(state, nodes, createNode, focus),
      getscene: () => (isScene ? top : activeScene),
      ...nodeObservers(state, () => activeCall, lifetime),
      change: undefined,
      issamenode: other => nodes.get(other) === state,
      signalbeacon: beacon => view.signalBeacon(beacon),
      clone: deep =>
        node(component && base === 'node' ? 'Node' : name, {}, undefined, [], {
          clone: { source: state, deep, bare: !!component && base === 'node' },
        }),
      ...rectMethods(state, nodes),
      setfocus(on) {
        pendingListFocus?.();
        if (!on) return focus.set(state, false);
        const initial = state.initialFocus;
        state.initialFocus = undefined;
        if (initial) {
          const child = top.findnode(initial);
          if (!child) throw Error('Missing initialFocus node ' + initial);
          child.setfocus(true);
        } else if (view instanceof WebSGPanelSet && view.panels.length) {
          nodes.get(view.panels[0]).top.setfocus(true);
        } else if (view instanceof WebSGPanel && top.arraygrid) top.arraygrid.setfocus(true);
        else if (state.inputFocus) focus.set(state.inputFocus, true);
        else if (view instanceof WebSGButtonGroup && top.getchild(top.buttonfocused)) {
          top.getchild(top.buttonfocused).setfocus(true);
        } else if (labelList) {
          // A list can be asked to restate an existing focus path. Publish
          // its item once, after every focusedChild in that path is ready.
          state.enteringList = true;
          try {
            focus.set(state, true);
          } finally {
            state.enteringList = false;
          }
          if (focus.current === state && (view instanceof WebSGChoiceList || top.content?.getchildcount()))
            observers.notifyChange('itemfocused', top.itemfocused);
        } else focus.set(state, true);
        return view.focusable;
      },
      hasfocus: () => state.link === state,
      isinfocuschain: () => (view instanceof WebSGDialog && view.isInFocusChain()) || focus.contains(state),
      callfunc(key, ...args) {
        if (!component?.methods.includes(key.toLowerCase())) return;
        return call(key, ...args);
      },
      [callType]([key], ...args) {
        const name = key.toLowerCase();
        if (lifetime.closed || state.disposed || !component?.methods.includes(name) || !component.functions[name])
          return [undefined];
        const parameters = args.map(([value, tag]) => [
          nodeHandle(value), sgType(value, tag) === 'roInt' ? newBox(value, tag) : tag,
        ]);
        const result = finish(environment.invoke(component.functions[name], scope, ...parameters), key);
        result[0] = nodeHandle(result[0]);
        return callResult(result);
      },
    });
    const paletteOwner = view.paletteBinding && !(view instanceof WebSGDialog);
    const top = nodeFields(state, target, createUpdateNode, nodes, rendering, (key, value, notify) => {
      if (lifetime.closed || state.inputFields?.has(key) || (key === 'control' && (view instanceof WebSGTask || view instanceof WebSGTimer))) return;
      // Both assignments and changes to a referenced palette notify via the virtual node.
      if ((paletteOwner && key === 'palette') || (view instanceof WebSGRSGPalette && key === 'colors')) return;
      if (state.channelStoreOutputs?.has(key)) return;
      if (view instanceof WebSGCollection && key === 'content') {
        bindCollection(state, value, { node, nodes, cleanup, dispose, focus });
      }
      if (view instanceof WebSGChoiceList && ['checkeditem', 'checkedstate'].includes(key)) view.paint();
      state.refreshZoom?.(key, value);
      if (view instanceof WebSGTimeGrid) view.refresh(key);
      if (isList && key === 'content') focus.mounted(state);
      if (notify && key === 'itemfocused' && isList) focus.restateList(state);
      if (view instanceof WebSGButton) view.refresh(key);
      if (view instanceof WebSGButtonGroup) view.refresh(key, notify);
      if (view instanceof WebSGEntry) view.refresh(key);
      if (notify && !(base === 'trickplaybar' && key === 'visible')) observers.notifyChange(key, value);
      if (notify && key === 'vertfocusanimationstyle' && view instanceof WebSGChoiceList && view.hasFocus())
        observers.notifyChange('itemfocused', top.itemfocused);
      if (view instanceof WebSGEntryEditBox) view.refresh(key);
      if (isScene && key === 'dialog') showDialog(value);
      if (key === 'close' && value && modal === state) showDialog(undefined);
    });
    state.root = component ? top : parent?.root;
    if (base === 'audio' || base === 'soundeffect') bindAudio(state, target, nodes, bytes);
    if (view instanceof WebSGRSGPalette) {
      Object.defineProperty(target, 'colors', {
        get: () => view.colors,
        set: value => { view.colors = value; },
      });
      state.fields.declare({ name: 'colors', type: 'assocarray' });
      view.observeField('colors', () => observers.notifyChange('colors', top.colors));
    }
    if (paletteOwner) {
      Object.defineProperty(target, 'palette', {
        get: () => nodes.get(view.palette)?.top,
        set: value => { view.palette = nodes.get(value)?.view; },
      });
      state.fields.declare({ name: 'palette', type: 'node', subtype: 'RSGPalette' });
      view.observeField('palette', () => observers.notifyChange('palette', target.palette));
    }
    if (view instanceof WebSGTimer) {
      for (const [name, type] of Object.entries({ duration: 'time', repeat: 'boolean', control: 'string', fire: 'string' })) {
        Object.defineProperty(target, name, {
          get: () => view[name],
          set: name === 'fire' ? undefined : value => { view[name] = value; },
        });
        state.fields.declare({ name, type });
      }
      for (const key of ['control', 'fire'])
        view.observeField(key, event => observers.notifyChange(key, event.getData()));
    }
    if (view instanceof WebSGChannelStore) bindChannelStore(state, target, { node, bytes, cleanup });
    if (view instanceof WebSGCollection) target.content = undefined;
    // Dynamically constructed animations can be attached after binding.
    function motionScope() {
      let current = state;
      while (current && !current.root) current = current.parent;
      return current?.root ?? activeScene;
    }
    bindVisuals(state, target, nodes, motionScope, bytes, cleanup);
    if (nativeType.owner === 'motion' || nativeType.owner === 'WebSGColorFieldInterpolator')
      clock.bind(top, motionScope, base);
    if (view instanceof WebSGButton || view instanceof WebSGButtonGroup) {
      view.bind(top);
      for (const name of ['minwidth', 'maxwidth']) state.fields.declare({ name, type: 'float' });
    }
    if (view instanceof WebSGButton) state.fields.declare({ name: 'showfocusfootprint', type: 'boolean' });
    if (view instanceof WebSGButtonGroup) {
      state.fields.declare({ name: 'buttonheight', type: 'float' });
      state.fields.declare({ name: 'buttonfocused', type: 'integer', alwaysNotify: true });
      state.fields.declare({ name: 'buttonselected', type: 'integer' });
      state.fields.declare({ name: 'focusbutton', type: 'integer' });
      state.fields.declare({ name: 'buttons', type: 'stringarray' });
      state.fields.declare({ name: 'itemspacings', type: 'floatarray' });
      state.focusChanged = child => {
        const index = view.children.indexOf(child.view);
        if (index >= 0 && index !== top.buttonfocused) top.buttonfocused = index;
      };
    }
    if (view instanceof WebSGChoiceList) {
      view.bind(target, top);
      state.fields.declare({ name: 'checkonselect', type: 'boolean' });
      if (base === 'checklist') state.fields.declare({ name: 'checkedstate', type: 'boolarray' });
      else state.fields.declare({ name: 'checkeditem', type: 'integer' });
    }
    if (view instanceof WebSGEntryEditBox) {
      view.bind(top);
      for (const name of ['hinttextcolor', 'textcolor']) state.fields.declare({ name, type: 'color' });
      for (const name of ['active', 'clearondownkey', 'securemode']) state.fields.declare({ name, type: 'boolean' });
      state.fields.declare({ name: 'hinttext', type: 'string' });
      for (const name of ['maxtextlength', 'cursorposition']) state.fields.declare({ name, type: 'integer' });
    }
    if (view instanceof WebSGEntry) {
      for (const name of ['keycolor', 'focusedkeycolor']) state.fields.declare({ name, type: 'color' });
      if (base === 'pinpad') {
        view.bind(top);
        state.fields.declare({ name: 'pin', type: 'string' });
        for (const name of ['focusvisible', 'showpindisplay', 'securemode'])
          state.fields.declare({ name, type: 'boolean' });
        for (const name of ['pinlength', 'itemfocused']) state.fields.declare({ name, type: 'integer' });
      } else {
        const edit = node('TextEditBox');
        const child = nodes.get(edit);
        child.parent = state;
        Object.defineProperty(target, 'texteditbox', { get: () => edit });
        state.fields.declare({ name: 'texteditbox', type: 'node' });
        child.observers.observeField('text', () => {
          if (top.text !== edit.text) top.text = edit.text;
        });
        view.bind(top, child.view);
        state.fields.declare({ name: 'showtexteditbox', type: 'boolean' });
      }
    }
    nodes.set(view, state);
    state.top = scope.top = top;
    if (['WebSGDynamicEntry', 'WebSGDynamicKeyGrid', 'WebSGParentalControlPinPad', 'WebSGVoiceEntry'].includes(nativeType.owner))
      bindDynamicEntry(state, target, { node, nodes, bytes });
    if (['video', 'progressbar', 'trickplaybar'].includes(base))
      bindTransport(state, target, { node, nodes, bytes, cleanup });
    Object.defineProperty(top, 'focusedchild', { get: () => focus.child(state) });
    if (view instanceof WebSGPanel || view instanceof WebSGPanelSet) bindPanel(state, nodes, dispose, focus, node);
    if (view instanceof WebSGPanelSet || view instanceof WebSGPanel || view instanceof WebSGOverhang)
      cleanup.set(view, () => view.unmount());
    if (view instanceof WebSGOverhang) {
      Object.defineProperty(top, 'title', {
        get: () => view.title,
        set: value => {
          view.title = value;
        },
      });
    }
    if (view instanceof WebSGDialog) {
      Object.assign(target, { close: false, wasclosed: undefined, iconuri: '', buttons: [] });
      const kind = view.inputKind;
      const properties = ['title', 'message', 'optionsDialog', 'backgroundUri'];
      if (kind) {
        const key = kind === 'keyboard' ? 'text' : 'pin';
        state.input = target[kind] = node(kind);
        if (key === 'pin') properties.push(key);
        const input = nodes.get(state.input);
        input.parent = state;
        view.bindInput(input.view);
        input.observers.observeField(key, event => {
          if (top[key] !== event.getData()) top[key] = event.getData();
        });
      }
      for (const field of properties) {
        Object.defineProperty(target, field.toLowerCase(), {
          get: () => view[field],
          set: value => { view[field] = value; },
        });
      }
    }
    bindStandardDialog(state, target, node, nodes, focus);
    if (view instanceof PreviewInfoPane) {
      for (const field of ['textColor', 'infoText2Color']) {
        Object.defineProperty(target, field.toLowerCase(), {
          get: () => convertField('color', view[field]),
          set: value => {
            view[field] = '#' + (value >>> 0).toString(16).padStart(8, '0');
          },
        });
        state.fields.declare({ name: field.toLowerCase(), type: 'color' });
      }
      state.fields.declare({ name: 'bullettext', type: 'stringarray' });
    }
    for (const field of fields) {
      if ((view instanceof WebSGStandardModal || view instanceof WebSGDialogPart) &&
        (view.dialogFields.includes(field) || field === 'width' || field === 'height')) continue;
      if ((base === 'effect' || base === 'channelstore') && field !== 'id' && field !== 'focusable') continue;
      if (base === 'animatedimage' && field === 'loadDisplayMode') continue;
      if (state.inputFields && (state.inputFields.has(field.toLowerCase()) ||
          ['width', 'height', 'hintText', 'maxTextLength'].includes(field))) continue;
      if (base === 'trickplaybar' && (field === 'width' || field === 'height')) continue;
      if (view instanceof PreviewSimpleLabel && (field === 'width' || field === 'height')) continue;
      if (view instanceof WebSGMeasuredMonoLabel && field === 'ellipsisText') continue;
      if (field === 'width' && view instanceof WebSGButton) continue;
      if (view instanceof WebSGDialog && (field === 'height' || (field === 'text' && base !== 'keyboarddialog'))) continue;
      if (
        (field === 'height' || field === 'width') &&
        (view instanceof WebSGButtonGroup ||
          view instanceof WebSGChoiceList ||
          view instanceof WebSGEntry ||
          view instanceof WebSGEntryEditBox)
      )
        continue;
      if (!(field in view) || component?.fields.get(field.toLowerCase())?.alias) continue;
      Object.defineProperty(top, field.toLowerCase(), {
        get: () => {
          if (field === 'isTextEllipsized' && nativeLabel && stage.style.opacity === '0') return false;
          if (field === 'font' || field === 'focusedFont') return nodes.get(view[field])?.top ?? view[field];
          if (field === 'color' || field === 'focusedColor') return convertField('color', view[field]);
          if (field === 'clippingRect') return convertField('rect2d', view.clippingRect);
          return view[field];
        },
        set: v => {
          if (labelList && (field === 'font' || field === 'focusedFont')) {
            view[field] = nodes.get(v)?.view ?? v;
            return;
          }
          if (field === 'font' && nativeLabel) {
            if (typeof v === 'number' || typeof v === 'boolean') return;
            const preset = typeof v === 'string' && namedFont(v);
            const reference = nodes.get(v)?.view ?? v;
            view.font = preset
              ? systemFont(preset.size, preset.bold)
              : reference instanceof WebSGFont
                ? reference
                : undefined;
            return;
          }
          if (field === 'font' && nodes.get(v)?.view instanceof WebSGFont) {
            view.font = nodes.get(v).view;
            return;
          }
          if (field === 'clippingRect') {
            view.clippingRect = [v.x, v.y, v.width, v.height];
            return;
          }
          const value =
            field === 'color' || field === 'focusedColor'
              ? '#' + (v >>> 0).toString(16).padStart(8, '0')
              : /color$/i.test(field)
                ? String(v).replace(/^0x/i, '#')
                : v;
          if (view instanceof WebSGCollection && field === 'itemSize') view.setItemSize(value);
          else view[field] = view instanceof WebSGCollection ? collectionField(field, value) : value;
          if (state.refreshCollection && (collectionFields.includes(field) || field === 'visible'))
            state.refreshCollection(field);
          if (field === 'font' && typeof v === 'string') scaleFont();
        },
      });
    }
    if (view instanceof WebSGZoomRowList) bindZoomRows(state, target, { node, nodes, cleanup, dispose });
    if (view instanceof WebSGTimeGrid) {
      Object.assign(target, guideDefaults());
      for (const name of [
        'programfocused',
        'programselected',
        'channelfocused',
        'channelselected',
        'programunfocused',
        'channelunfocused',
        'jumptochannel',
      ]) {
        state.fields.declare({ name, type: 'integer', alwaysNotify: true });
      }
      for (const name of ['duration', 'contentstarttime', 'leftedgetargettime', 'jumptotime'])
        state.fields.declare({ name, type: 'time' });
      for (const name of [
        'currfocusrow',
        'currfocuscolumn',
        'channelinfowidth',
        'programhorizmargin',
        'timelabeloffset',
        'timebarheight',
        'nowbarwidth',
      ])
        state.fields.declare({ name, type: 'float' });
      for (const name of ['fillprogramgaps', 'showpasttimescreen', 'skipfocusanimations', 'drawfocusfeedback'])
        state.fields.declare({ name, type: 'boolean' });
      for (const name of ['vertfocusanimationstyle', 'channelinfocolumnlabel', 'channelnodatatext'])
        state.fields.declare({ name, type: 'string' });
      state.fields.declare({ name: 'numrows', type: 'integer' });
      state.fields.declare({ name: 'itemsize', type: 'vector2d' });
      state.fields.declare({ name: 'content', type: 'node' });
      state.fields.declare({ name: 'programfocuseddetails', type: 'assocarray' });
      view.bind(top);
      cleanup.set(view, () => view.unmount());
    }
    if (view instanceof WebSGLayoutGroup) state.fields.declare({ name: 'itemspacings', type: 'floatarray', value: [] });
    if (view instanceof WebSGTargetSet || view instanceof WebSGTargetGroup) bindTarget(state, node, nodes, dispose, cleanup);
    if (view instanceof WebSGScrollingLabel) cleanup.set(view, () => view.unmount());
    if (view instanceof PreviewMultiStyleLabel) {
      let styles;
      Object.defineProperty(top, 'drawingstyles', {
        get: () => styles,
        set: value => {
          styles = value;
          view.fontUris = new Map(
            Object.entries(value ?? {})
              .filter(([, run]) => typeof run?.fonturi === 'string')
              .map(([name, run]) => [name, run.fonturi])
          );
          view.drawingStyles = Object.fromEntries(
            Object.entries(value ?? {}).map(([key, run]) => [
              key,
              {
                fontUri: run.fonturi && font(run.fonturi),
                fontSize: run.fontsize,
                color: run.color?.replace(/^0x/i, '#'),
              },
            ])
          );
        },
      });
    }
    if (view instanceof WebSGCollection) {
      if (labelList) state.fields.declare({ name: 'focusedcolor', type: 'color' });
      Object.defineProperty(target, 'skipfocusanimations', {
        get: () => view.skipFocusAnimations,
        set: value => {
          view.skipFocusAnimations = value;
        },
      });
      for (const key of ['jumptoitem', 'jumptorowitem', 'animatetoitem', 'animatetorowitem']) {
        Object.defineProperty(target, key, {
          set: value => (key.startsWith('animate') ? view.animate(value) : view.jump(value)),
        });
      }
      const outputs = [
        'itemFocused',
        'itemUnfocused',
        'itemSelected',
        'rowItemFocused',
        'rowItemSelected',
        'currFocusRow',
        'currFocusColumn',
        'scrollingStatus',
        'vertFocusDirection',
        'horizFocusDirection',
      ];
      for (const field of outputs) {
        const key = field.toLowerCase();
        Object.defineProperty(target, key, { get: () => view[field] });
        if (view instanceof WebSGChoiceList) {
          if (['itemfocused', 'itemunfocused', 'itemselected'].includes(key))
            state.fields.declare({ name: key, type: 'integer' });
          if (key === 'vertfocusdirection') state.fields.declare({ name: key, type: 'string' });
        }
        // Roku exposes these coordinates as integerarray. Reads and event
        // snapshots both carry roInt members through the field declaration.
        if (view.isRowList && (field === 'rowItemFocused' || field === 'rowItemSelected'))
          state.fields.declare({ name: key, type: 'integerarray' });
        view.observeField(field, event => {
          if (!view.isRowList && !view.hasFocus() && (field === 'itemFocused' || field === 'itemUnfocused')) return;
          if (field === 'itemFocused' && labelList) {
            if (state.enteringList) return;
            focus.restateList(state);
          }
          observers.notifyChange(key, event.getData());
        });
      }
    }
    if (view instanceof WebSGMaskGroup) {
      let uri = '';
      Object.defineProperty(top, 'maskuri', {
        get: () => uri,
        set: value => {
          if (uri === value) return;
          uri = value;
          view.setDecodedMask(uri ? bitmap(uri) : undefined);
        },
      });
    }
    if (base === 'componentlibrary') loaders.bind(state);
    if (view instanceof WebSGPoster)
      bindPoster(state, bytes, bitmap, cleanup, resolution.height / HOSANNA_DEFAULT_DESIGN_HEIGHT);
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
    if (view instanceof WebSGTask) tasks.bind(state, scope, bindSpace, resume);
    if (view instanceof WebSGPackageFont) {
      view.uri = SystemDefaultRegularFontUri;
      Object.defineProperty(top, 'uri', {
        get: () => view.source,
        set: value => view.setSource(value),
      });
      state.fields.declare({ name: 'size', type: 'integer' });
      Object.defineProperty(top, 'size', {
        get: () => view.size,
        set: value => {
          view.size = value;
        },
      });
    }
    if (view instanceof WebSGLabel) {
      Object.defineProperty(target, 'numwrappedlines', { get: () => view.numWrappedLines });
    }
    if (isScene) {
      target.dialog = undefined;
      view.width = resolution.width;
      view.height = resolution.height;
      if (base === 'overhangpanelsetscene') {
        target.overhang = node('Overhang', {}, state);
        target.panelset = node('PanelSet', {}, state);
        nodes.get(target.panelset).view.overhang = nodes.get(target.overhang).view;
      }
      Object.defineProperties(top, {
        currentdesignresolution: {
          get: () => aa({ resolution: resolution.name, width: resolution.width, height: resolution.height }),
        },
        backgroundcolor: {
          get: () => convertField('color', view.backgroundColor),
          set: value => {
            view.backgroundColor = '#' + (value >>> 0).toString(16).padStart(8, '0');
          },
        },
        backgrounduri: {
          get: () => view.backgroundURI,
          set: value => {
            view.backgroundURI = value;
          },
        },
      });
      state.fields.declare({ name: 'backgroundcolor', type: 'color' });
      state.fields.declare({ name: 'backgrounduri', type: 'uri', alwaysNotify: true });
      view.mountBackground({
        createPoster: () => nodes.get(node('Poster')).view,
        insert: poster => top.insertchild(nodes.get(poster).top, 0),
        remove: poster => state.removeChild(nodes.get(poster).top),
        image: uri => {
          const image = bitmap(uri);
          if (image) return image;
          const data = bytes(uri);
          return data && new Blob([data]);
        },
      });
      cleanup.set(view, () => view.unmount());
    }
    for (const field of component?.fields.values() ?? []) state.fields.declare(field);
    state.fields.finish();
    if (clone) {
      clone.source.fields.copyTo(state, clone.bare);
      if (clone.deep) {
        // Constructors already created the painted dialog background or
        // graphic Poster. Clone authored children after that native child.
        for (const child of clone.source.view.children) {
          if (child !== clone.source.intrinsicChild) top.appendchild(nodes.get(child).top.clone(true));
        }
      }
    }
    // CreateScene returns this same handle to Main. Only the screen defers
    // the XML subtree and script callbacks. Ordinary nodes still start now.
    if (defer) state.beforeShow = [initialize];
    else initialize();
    return top;

    function initialize() {
      // Clones have a fresh script scope. Their XML children are copied only
      // by clone(true), and construction never replays init or onChange.
      if (!clone) {
        const own = component?.children ?? [];
        for (const [index, child] of [...own, ...children].entries()) {
          const item = node(child.type, child.attributes, state, child.children, childOptions);
          // A literal abstract child leaves the preceding XML on screen.
          // Roku stops building the tree before the containing scene's init.
          if (!item && nativeTypes.get(child.type.toLowerCase())?.abstract) {
            console.warn('Could not create node of unknown type "' + child.type + '"');
            state.xmlFailed = true;
            return;
          }
          const record = nodes.get(item);
          if (record?.xmlFailed) {
            state.xmlFailed = true;
            return;
          }
          if (record && index < own.length) record.internal = true;
          if (child.attributes.role) top[child.attributes.role.toLowerCase()] = item;
        }
      }
      for (const field of component?.fields.values() ?? []) {
        if (field.alias && (!clone || clone.deep)) state.fields.bindAlias(field, nodes, clone);
        if (field.onChange) state.observeChange(field.name, field.onChange);
      }
      state.initializing = true;
      try {
        if (!clone) for (const init of component?.initializers ?? []) finish(init.call(scope), 'init');
      } finally {
        state.initializing = false;
      }
      // The first XML onChange sees its parent and preceding attributes,
      // but the parent still enumerates only previously completed siblings.
      if (pending) state.parent = parent;
      for (const [key, value] of Object.entries(attributes)) {
        const kind = Array.isArray(top[key]) || (base === 'floatarrayfieldinterpolator' && key === 'keyvalue')
          ? 'array' : typeof top[key];
        const source =
          (base === 'colorfieldinterpolator' && key === 'keyvalue') || (base === 'effect' && key === 'gradientcolors')
            ? value.replace(/0x[0-9a-f]{8}/gi, hex => String(Number(hex)))
            : value;
        top[key] = key === 'color' || key === 'bordercolor' || component?.fields.get(key)?.alias ? source : parse(source, kind);
      }
      if (pending) {
        parent.view.appendChild(view);
        focus.mounted(state);
      }
      view.render();
      if (view instanceof WebSGPanel) parent?.addPanel?.(state);
      if (base === 'overhangpanelsetscene') top.panelset.setfocus(true);
    }
  }

  function screen() {
    let scene;
    const binding = portBinding();
    const intercepted = new Set();
    const held = new Map();
    function releaseKeys() {
      for (const view of held.values()) view.releaseKey();
      held.clear();
    }
    const key = debug ? debugKey : dispatch;
    function debugKey(event) {
      if (!event.key.startsWith('Arrow')) return dispatch(event);
      // Edge may drop keyup while a breakpoint suspends a key handler.
      // Complete each arrow tap (including repeats) before the next frame.
      if (event.type === 'keydown') {
        dispatch(event, true);
        if (!lifetime.closed) dispatch(event, false);
      }
    }
    function dispatch(event, pressed = event.type === 'keydown') {
      const grid = held.get(event.key);
      // A key pressed on the stage can be released over the toolbar.
      if (controls && event.target?.closest?.('[data-hosanna-host-control]') &&
          (pressed || (!grid && !intercepted.has(event.key)))) return;
      if (grid) {
        if (!pressed) {
          held.delete(event.key);
          grid.releaseKey(keys[event.key]);
        }
        event.preventDefault();
        return;
      }
      const action = keys[event.key];
      if (!pressed && intercepted.delete(event.key)) {
        event.preventDefault();
        return;
      }
      if (modal) {
        event.preventDefault();
        if (pressed) {
          if (!(modal.view instanceof WebSGStandardModal && action === 'back')) intercepted.add(event.key);
          modal.view.handleKey(action, () => showDialog(undefined));
        }
        return;
      }
      if (!action) return;
      const active = focus.current?.delegate ?? focus.current;
      for (let target = focus.requested ? active : nodes.get(scene); target; target = target.parent) {
        let handled = false;
        if (
          pressed &&
          (target.view instanceof WebSGCollection ||
            target.view instanceof WebSGZoomRowList ||
            target.view instanceof WebSGTargetList)
        ) {
          // Standalone grids pass OK to the component after selection. A panel
          // already advances on itemSelected, so do not advance its PanelSet twice.
          handled = target.view.handleKey(action, true);
          if (action === 'OK') {
            if (target.view instanceof WebSGCollection && !(target.view instanceof WebSGChoiceList))
              handled = handled && target.panelControl;
          } else if (handled) held.set(event.key, target.view);
        } else if (pressed) {
          handled = target.view.handleKey?.(action);
          // Stock keyboards consume the release of a navigation key only
          // when it moved focus. OK releases still reach the component.
          if (handled && (target.view instanceof WebSGEntry || target.inputFields) && action !== 'OK' && action !== 'options')
            intercepted.add(event.key);
        }
        if (handled || target.call('onKeyEvent', action, pressed)) {
          event.preventDefault();
          return;
        }
      }
      if (action === 'back' && pressed) close();
    }
    function close() {
      if (lifetime.closed) return;
      signal?.removeEventListener('abort', close);
      controls?.dispose();
      lifetime.close();
      activeScene = undefined;
      if (scene) nodes.get(scene).beforeShow = undefined;
      held.clear();
      window.removeEventListener('blur', releaseKeys);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', key, true);
      window.removeEventListener('resize', resize);
      clock.close();
      closeAudio(host);
      WebSGTimer.close(host);
      WebSGChannelStore.close(host);
      tasks.close();
      for (const dispose of cleanup.values()) dispose();
      cleanup.clear();
      modal?.view.hide();
      if (modal?.background) URL.revokeObjectURL(modal.background);
      modal = undefined;
      stage.replaceWith(canvas);
      onClose();
      binding.getmessageport()?.pushMessage({ [ro]: 'roSGScreenEvent', isscreenclosed: () => true });
    }
    if (controls) signal.addEventListener('abort', close, { once: true });
    return aa({
      [ro]: 'roSGScreen',
      ...binding,
      getglobalnode: () => nodeHandle(global),
      createscene: name => (scene = node(name, {}, undefined, [], { defer: true })),
      close,
      show() {
        if (lifetime.closed) return;
        if (scene) {
          const state = nodes.get(scene);
          const startup = state.beforeShow;
          if (!startup) return;
          // init() reads XML defaults and can register observers before
          // Main's queued writes and subscriptions replay in call order.
          activeScene = scene;
          state.beforeShow = undefined;
          for (const run of startup) run();
        }
        stage.style.opacity = '1';
        const current = focus.current;
        if (current?.panelControl) current.top.setfocus(true);
        // Roku delivers this item after show() returns. A synchronous
        // setFocus flushes it first. Dispatch the event without refocusing.
        else if (current?.base === 'labellist' && current.top.content?.getchildcount()) {
          const index = current.top.itemfocused;
          const publish = () => {
            if (pendingListFocus !== publish) return;
            pendingListFocus = undefined;
            if (!lifetime.closed && !current.disposed) current.observers.notifyChange('itemfocused', index);
          };
          pendingListFocus = publish;
          queueMicrotask(publish);
        }
        window.addEventListener('blur', releaseKeys);
        window.addEventListener('keydown', key, true);
        window.addEventListener('keyup', key, true);
      },
    });
  }
  global = node('Node');
  return {
    screen,
    node: createNode,
    renderQueue() {
      const handlers = new Map();
      return aa({
        [ro]: 'roRenderThreadQueue',
        addmessagehandler(name, key) {
          if (!activeCall || activeCall.job) return;
          const owner = activeCall.call;
          handlers.set(name, data => owner(key, data, aa()));
        },
        postmessage(name, data) {
          const handler = handlers.get(name);
          if (handler) queueMicrotask(() => handler(data));
        },
      });
    },
    get closed() {
      return lifetime.closed;
    },
    get activeTask() {
      return activeCall?.job;
    },
  };
}
