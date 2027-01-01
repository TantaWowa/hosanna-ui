import { WebSGPanel, WebSGPanelSet } from '../sg/WebSGPanel';
import { WebSGOverhang } from '../sg/WebSGOverhang';
import { WebSGGroup } from '../sg/WebSGGroup';
import { WebSGCollection } from '../sg/WebSGCollection';
import { aa } from './values.js';

export const panelTypes = {
  overhang: WebSGOverhang,
  overhangpanelsetscene: WebSGGroup,
  panelset: WebSGPanelSet,
  panel: WebSGPanel,
  gridpanel: WebSGPanel,
  listpanel: WebSGPanel,
};

function readOnly({ view, top, observers }, fields) {
  for (const field of fields) {
    const key = field.toLowerCase();
    Object.defineProperty(top, key, { get: () => view[field] });
    view.observeField(field, event => observers.notifyChange(key, event.getData()));
  }
}

function bindSet(state, nodes, dispose, focus, node) {
  const { view, top } = state;
  readOnly(state, ['numPanels', 'leftPanelIndex', 'isGoingBack', 'slidingStatus']);
  Object.defineProperty(top, 'goback', {
    get: () => false,
    set: on => {
      if (on && !view.isGoingBack) view.handleKey('back');
    },
  });
  // The two arrow Posters are addressable children, even when hidden.
  view.arrows = [65, 1169.7].map((x, i) => {
    const arrow = node('Poster', {}, state);
    arrow.width = arrow.height = 45;
    arrow.translation = [x, 48];
    arrow.visible = false;
    const record = nodes.get(arrow);
    record.view.div.classList.add(i ? 'hs-arrow-right' : 'hs-arrow-left');
    return record.view;
  });
  view.enter = panel => focus.enterPanel(nodes.get(panel));
  view.retire = panel => {
    const old = nodes.get(panel);
    if (old.parent !== state) return;
    focus.release(old);
    view.removePanel(panel);
    view.removeChild(panel);
    old.parent = undefined;
    dispose(panel);
  };
  state.focusChanged = child => {
    if (child.view instanceof WebSGPanel) view.activate(child.view);
  };
  state.addPanel = panel => {
    if (!(panel.view instanceof WebSGPanel)) return;
    if (panel.view.height <= 0) panel.top.height = view.height;
    view.arrange(panel.view);
    if (view.panels.length === 1 && panel.top.focusable) panel.top.setfocus(true);
  };
  state.replacePanel = (panel, index, detach, insert) => {
    if (!(panel.view instanceof WebSGPanel)) return false;
    const panels = view.panels;
    const previous = nodes.get(panels[index]);
    const existing = panels.indexOf(panel.view);
    if (!previous) return false;
    if (index !== panels.length - 1 || previous === panel || (existing >= 0 && existing < index - 2)) return true;
    const childIndex = view.children.indexOf(previous.view);
    const focused = focus.contains(previous);
    if (panel.view.height <= 0) panel.top.height = view.height;
    detach(previous);
    dispose(previous.view);
    insert(panel, childIndex);
    if (focused) panel.top.setfocus(true);
    top.change = aa({ operation: 'set', index1: childIndex, index2: childIndex });
    return true;
  };
}

export function bindPanel(state, nodes, dispose, focus, node) {
  const { view, top, observers } = state;
  if (view instanceof WebSGPanelSet) return bindSet(state, nodes, dispose, focus, node);
  state.isPanel = true;
  readOnly(state, ['isOffscreenLeft', 'createNextPanelIndex']);
  view.onMove = position => observers.notifyChange('translation', position);
  let control;
  function sizeList() {
    const record = nodes.get(control);
    if (record?.base === 'labellist') record.view.setPanelWidth(view.width);
  }
  if (state.base === 'listpanel') view.observeField('width', sizeList);
  function configure(child) {
    if (control === child) return;
    const old = nodes.get(control);
    old?.observers.unobserveField('itemfocused', select);
    old?.observers.unobserveField('itemselected', advance);
    if (old) {
      old.panelControl = false;
      if (state.base === 'listpanel' && old.base === 'labellist') old.view.setPanelWidth();
    }
    control = child;
    const record = nodes.get(child);
    if (record) {
      view.setControl(record.view);
      record.panelControl = true;
      if (state.base === 'listpanel') sizeList();
      record.observers.observeField('itemfocused', select);
      record.observers.observeField('itemselected', advance);
    }
  }
  function select() {
    if (top.isinfocuschain()) view.itemFocused(control.itemfocused);
  }
  function advance() {
    const parent = state.parent?.view;
    if (parent instanceof WebSGPanelSet && top.isinfocuschain() && view.selectButtonMovesPanelForward)
      parent.handleKey('right');
  }
  for (const key of ['list', 'grid', 'arraygrid']) {
    Object.defineProperty(top, key, { get: () => control, set: configure });
  }
  state.focusChanged = child => {
    // LabelList publishes itemFocused after the panel focus path settles.
    if (child.view instanceof WebSGCollection && child.base !== 'labellist' && child.top === control) select();
  };
  let detail;
  Object.defineProperty(top, 'nextpanel', {
    get: () => detail,
    set(value) {
      if (detail === value) return;
      const parent = state.parent;
      if (!(parent?.view instanceof WebSGPanelSet)) return;
      const old = nodes.get(detail);
      detail = value;
      if (old?.parent === parent) {
        if (value) return parent.top.replacechild(value, parent.view.panels.indexOf(old.view));
        parent.view.retire(old.view);
      }
      if (value) parent.top.appendchild(value);
      else parent.view.arrange();
    },
  });
}
