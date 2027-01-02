import { WebSGStandardModal } from '../sg/WebSGStandardModal';
import { WebSGDialogPart } from '../sg/WebSGDialogPart';

const types = {
  width: 'float', height: 'float', fixedWidth: 'float', percent: 'float',
  primaryIcon: 'uri', secondaryIcon: 'uri', primaryIconVertOffset: 'float', secondaryIconVertOffset: 'float',
  buttonSelected: 'integer', buttonFocused: 'integer', numLines: 'integer', numVisibleButtons: 'integer',
  buttons: 'stringarray', buttonsEx: 'array', bulletText: 'stringarray', bottomMessage: 'stringarray',
  drawingStyles: 'assocarray', palette: 'node', keyGrid: 'node', textEditBox: 'node',
  scrollbarThumbColor: 'color', scrollbarFocusedThumbColor: 'color',
};

// Bind only the fields of the requested subtype, including values generated
// by the shared control when it handles a remote press or a layout change.
export function bindStandardDialog(state, target, node, nodes, focus) {
  const { view, observers, top } = state;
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
      get: () => type === 'node' ? nodes.get(view[field])?.top : view[field],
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
      focus.set(nodes.get(part) ?? state, true);
    };
    if (view.inputKind) {
      const input = node(view.inputKind);
      const key = view.inputKind === 'pinpad' ? 'pin' : 'text';
      const record = nodes.get(input);
      record.parent = state;
      view.bindInput(record.view);
      if (input.texteditbox) view.textEditBox = nodes.get(input.texteditbox).view;
      record.observers.observeField(key, event => {
        if (top[key] !== event.getData()) top[key] = event.getData();
      });
    }
  }
}
