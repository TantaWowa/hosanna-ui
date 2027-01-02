import { WebSGStandardModal } from '../sg/WebSGStandardModal';
import { WebSGDialogPart } from '../sg/WebSGDialogPart';

const types = {
  width: 'float',
  height: 'float',
  fixedWidth: 'float',
  graphicWidth: 'integer',
  graphicHeight: 'integer',
  graphicUri: 'uri',
  selectedIndex: 'integer',
  percent: 'float',
  primaryIcon: 'uri',
  secondaryIcon: 'uri',
  primaryIconVertOffset: 'float',
  secondaryIconVertOffset: 'float',
  buttonSelected: 'integer',
  buttonFocused: 'integer',
  numLines: 'integer',
  numVisibleButtons: 'integer',
  buttons: 'stringarray',
  buttonsEx: 'array',
  bulletText: 'stringarray',
  bottomMessage: 'stringarray',
  drawingStyles: 'assocarray',
  keyGrid: 'node',
  textEditBox: 'node',
  scrollbarThumbColor: 'color',
  scrollbarFocusedThumbColor: 'color',
};

// Bind only the fields of the requested subtype, including values generated
// by the shared control when it handles a remote press or a layout change.
export function bindStandardDialog(state, target, node, nodes, focus) {
  const { view, observers } = state;
  if (!(view instanceof WebSGStandardModal || view instanceof WebSGDialogPart)) return;
  for (const field of view.dialogFields) {
    const name = field.toLowerCase();
    const type = types[field] ?? (Array.isArray(view[field]) ? 'stringarray' : typeof view[field]);
    if (field === 'drawingStyles') {
      // Keep the original AA on the script side, including case-sensitive
      // keys and per-resolution sizes. SG uses its ordinary JS field names.
      let styles;
      Object.defineProperty(target, name, {
        get: () => styles,
        set(value) {
          styles = value;
          view.drawingStyles = Object.fromEntries(
            Object.entries(value ?? {}).map(([key, run]) => [
              key,
              { fontUri: run?.fonturi, fontSize: run?.fontsize, color: run?.color },
            ])
          );
        },
      });
      state.fields.declare({ name, type });
      continue;
    }
    let writing = false;
    Object.defineProperty(target, name, {
      get: () => (type === 'node' ? nodes.get(view[field])?.top : view[field]),
      set(value) {
        writing = true;
        try {
          view[field] = type === 'node' ? nodes.get(value)?.view : value;
        } finally {
          writing = false;
        }
      },
    });
    state.fields.declare({ name, type, alwaysNotify: field === 'selectedIndex' });
    if (
      ['buttonFocused', 'buttonSelected', 'selected', 'selectedIndex', 'iconStatus', 'text', 'pin', 'width'].includes(
        field
      )
    ) {
      view.observeField(field, event => {
        if (!writing && !state.disposed) observers.notifyChange(name, event.getData());
      });
    }
  }
  // Share the actual painted Poster, background and entry children.
  state.intrinsicChild = view.graphic ?? view.background;
  function bindChild(child) {
    const record = nodes.get(child) ?? nodes.get(node(child.subtype(), {}, state, [], { nativeView: child }));
    record.parent = state;
    record.internal = true;
    return record.top;
  }
  if (view.graphic) {
    const poster = bindChild(view.graphic);
    view.setGraphicUri = uri => {
      poster.uri = uri;
    };
  }
  if (view instanceof WebSGDialogPart && view.kind === 'stddlgkeyboarditem') view.onEntry = bindChild;
  if (view instanceof WebSGStandardModal) {
    bindChild(view.background);
    Object.defineProperty(target, 'wasclosed', { get: () => undefined });
    state.fields.declare({ name: 'wasclosed', type: 'string' });
    view.initialFocus = state.initialFocus;
    view.makePart = (kind, parent) => nodes.get(node(kind, {}, nodes.get(parent))).view;
    view.removePart = part => {
      const child = nodes.get(part);
      child.parent?.removeChild(child.top);
    };
    view.focusPart = part => {
      const next = nodes.get(part?.entry?.keyGrid ?? part) ?? state;
      focus.release(state, part?.itemGroup ? next : undefined);
      focus.set(next, true);
    };
    if (view.entry) bindChild(view.entry);
  }
}
