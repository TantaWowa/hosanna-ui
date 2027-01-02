import { WebSGDynamicEntry } from '../sg/WebSGDynamicEntry';
import { WebSGDynamicKeyGrid } from '../sg/WebSGDynamicKeyGrid';
import { WebSGParentalControlPinPad } from '../sg/WebSGParentalControlPinPad';
import { WebSGVoiceEntry } from '../sg/WebSGVoiceEntry';

// The virtual nodes own their children. Give each one a script handle and
// bridge its real field notifications rather than maintaining a second buffer.
export function bindDynamicEntry(state, target, { node, nodes, bytes }) {
  const { view, top } = state;
  const fields = new Set();
  state.inputFields = fields;
  function bind(type, ...properties) {
    for (const property of properties) {
      const name = property.toLowerCase();
      const readOnly = ['keyFocused', 'keySelected', 'pinSuccess', 'isDictating'].includes(property);
      Object.defineProperty(target, name, {
        get: () => view[property],
        set: readOnly
          ? undefined
          : value => {
              if (value !== view[property] || ['mode', 'disableKey', 'enableKey'].includes(property))
                view[property] = value;
            },
      });
      state.fields.declare({ name, type });
      fields.add(name);
      view.observeField(property, event => state.observers.notifyChange(name, event.getData()));
    }
  }
  function child(childView, name) {
    const handle = node(childView.subtype(), {}, state, [], { nativeView: childView });
    const record = nodes.get(handle);
    record.internal = true;
    if (name) {
      Object.defineProperty(target, name, { get: () => handle });
      state.fields.declare({ name, type: 'node' });
    }
    return record;
  }

  if (view instanceof WebSGDynamicEntry) {
    bind('string', 'domain', 'hint', 'text');
    bind('boolean', 'hideTextBox', 'constrainKeysToButtons');
    if (state.base === 'dynamicpinpad') bind('boolean', 'optionsKeyToggleFocus');
    state.inputFocus = child(view.keyGrid, 'keygrid');
    child(view.textEditBox, 'texteditbox');
    if (state.base === 'dynamiccustomkeyboard') view.onKeySelected = value => top.callfunc('keySelected', value);
  } else if (view instanceof WebSGDynamicKeyGrid) {
    bind('string', 'disableKey', 'enableKey', 'keyFocused', 'keySelected', 'mode');
    bind('boolean', 'focusVisible', 'horizWrap', 'vertWrap');
    bind('integerarray', 'jumpToKey');
    bind('uri', 'keyDefinitionUri');
    view.readDefinition = uri => {
      const data = bytes(uri);
      return data && new TextDecoder().decode(data);
    };
  } else if (view instanceof WebSGVoiceEntry) {
    bind('string', 'text', 'hintText', 'voiceEntryType', 'voiceInputRegexFilter', 'fontUri');
    bind('uri', 'backgroundUri');
    bind('color', 'textColor', 'hintTextColor');
    bind('integer', 'cursorPosition', 'maxTextLength', 'fontSize');
    bind('float', 'width', 'height');
    bind(
      'boolean',
      'active',
      'clearOnDownKey',
      'secureMode',
      'secureLastCharacter',
      'voiceEnabled',
      'showUnderscores',
      'centerUnderscores',
      'disableVoiceUnderscoreControl',
      'isDictating',
      'leadingEllipsis'
    );
  } else if (view instanceof WebSGParentalControlPinPad) {
    bind('boolean', 'showPinDisplay');
    bind('string', 'pinSuccess');
    bind('color', 'pinDisplayTextColor', 'keyColor', 'focusedKeyColor');
    state.inputFocus = child(view.layout);
    state.inputFocus.delegate = state;
  }
}
