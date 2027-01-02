import { WebSGStandardModal } from '../sg/WebSGStandardModal';
import { WebSGDialogPart } from '../sg/WebSGDialogPart';

const types = {
  width: 'float',
  height: 'float',
  fixedWidth: 'float',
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
    state.fields.declare({ name, type });
    if (['buttonFocused', 'buttonSelected', 'selected', 'text', 'pin', 'width'].includes(field)) {
      view.observeField(field, event => {
        if (!writing && !state.disposed) observers.notifyChange(name, event.getData());
      });
    }
  }
  // Entry nodes belong to the shared SG implementation. Attach script
  // handles to those same objects, including the actual focused key grid.
  function bindEntry(entry) {
    const input = nodes.get(entry) ?? nodes.get(node(entry.subtype(), {}, state, [], { nativeView: entry }));
    input.parent = state;
    input.internal = true;
  }
  if (view instanceof WebSGDialogPart && view.kind === 'stddlgkeyboarditem') view.onEntry = bindEntry;
  if (view instanceof WebSGStandardModal) {
    Object.defineProperty(target, 'wasclosed', { get: () => undefined });
    state.fields.declare({ name: 'wasclosed', type: 'string' });
    view.initialFocus = state.initialFocus;
    view.makePart = (kind, parent) => nodes.get(node(kind, {}, nodes.get(parent))).view;
    view.removePart = part => {
      const child = nodes.get(part);
      child.parent?.removeChild(child.top);
    };
    view.focusPart = part => {
      focus.release(state);
      focus.set(nodes.get(part?.entry?.keyGrid ?? part) ?? state, true);
    };
    if (view.entry) bindEntry(view.entry);
  }
}
