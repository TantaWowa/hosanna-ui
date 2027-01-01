import { WebSGPanel, WebSGPanelSet } from '../sg/WebSGPanel';
import { WebSGOverhang } from '../sg/WebSGOverhang';
import { WebSGGroup } from '../sg/WebSGGroup';

export const panelTypes = {
  overhang: WebSGOverhang,
  overhangpanelsetscene: WebSGGroup,
  panelset: WebSGPanelSet,
  panel: WebSGPanel,
  gridpanel: WebSGPanel,
  listpanel: WebSGPanel,
};

export function bindPanel(state, nodes, dispose) {
  const { view, top, observers } = state;
  if (view instanceof WebSGPanelSet) {
    Object.defineProperties(top, {
      numpanels: { get: () => view.panels.length },
      leftpanelindex: { get: () => Math.max(0, view.panels.length - 2) },
    });
    view.enter = panel => nodes.get(panel).top.setfocus(true);
    state.focusChanged = child => {
      if (child?.view instanceof WebSGPanel) view.activate(child.view);
    };
    state.addPanel = panel => {
      if (!(panel.view instanceof WebSGPanel)) return;
      if (panel.view.height <= 0) panel.top.height = view.height;
      view.arrange();
    };
  }
  if (!(view instanceof WebSGPanel)) return;
  view.observeField('createNextPanelIndex', event => observers.notifyChange('createnextpanelindex', event.getData()));
  let control;
  function configure(child) {
    if (control === child) return;
    const old = nodes.get(control);
    old?.observers.unobserveField('itemfocused', select);
    old?.observers.unobserveField('itemselected', advance);
    control = child;
    const record = nodes.get(child);
    if (record) {
      view.setControl(record.view);
      record.observers.observeField('itemfocused', select);
      record.observers.observeField('itemselected', advance);
    }
  }
  function select() {
    if (top.isinfocuschain()) view.itemFocused(control.itemfocused);
  }
  function advance() {
    if (top.isinfocuschain() && view.hasNextPanel) state.parent?.view.handleKey('right');
  }
  for (const key of ['list', 'grid', 'arraygrid']) {
    Object.defineProperty(top, key, { get: () => control, set: configure });
  }
  state.focusChanged = child => {
    if (control && child?.top === control) select();
  };
  let detail;
  Object.defineProperty(top, 'nextpanel', {
    get: () => detail,
    set(value) {
      if (detail === value) return;
      const parent = state.parent;
      if (!(parent?.view instanceof WebSGPanelSet)) return;
      if (detail) {
        const old = nodes.get(detail);
        parent.view.removeChild(old.view);
        old.parent = undefined;
        dispose(old.view);
      }
      detail = value;
      if (value) parent.top.appendchild(value);
      else parent.view.arrange();
    },
  });
}
