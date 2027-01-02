import { aa, ro } from './values.js';

// BrightScript translation only. Offline ChannelStore responses live in WebSGChannelStore.
// Field inventory and types verified on an Ultra 4850X running Roku OS 16.0.4 (34 fields total:
// 4 inherited Node fields plus the 30 fields below).

const stringFields = ['appContext', 'channelCredData', 'command', 'nonce', 'requestedUserData'];
const integerFields = ['appLogEvent'];
const booleanFields = ['fakeServer'];
const assocInputFields = ['deltaOrder', 'request'];
const nodeInputFields = [
  'appContextEx',
  'confirmPartnerOrder',
  'order',
  'requestedUserDataInfo',
  'requestPartnerOrder',
  'upgrade',
];
const nodeOutputFields = [
  'catalog',
  'channelCred',
  'confirmPartnerOrderStatus',
  'deviceAttestationToken',
  'methodOfPaymentStatus',
  'orderStatus',
  'purchases',
  'requestPartnerOrderStatus',
  'storeCatalog',
  'storeChannelCredDataStatus',
  'userData',
  'userPaymentConsent',
  'userRegionData',
  'validatePinStatus',
];

function toBrsValue(value, lowercaseKeys) {
  if (Array.isArray(value)) {
    return value.map(item => toBrsValue(item, lowercaseKeys));
  }
  if (!value || typeof value !== 'object' || value[ro]) return value;
  const proto = Object.getPrototypeOf(value);
  if (proto !== null && proto !== Object.prototype) return value;
  const result = aa();
  for (const key of Object.keys(value)) {
    const outKey = lowercaseKeys ? key.toLowerCase() : key;
    result[outKey] = toBrsValue(value[key], lowercaseKeys && outKey !== 'context');
  }
  return result;
}

export function bindChannelStore(state, target, { node, bytes, cleanup }) {
  const { view } = state;
  view.interactiveConfirm = false;
  view.responseDelayMs = 20;
  view.createContentNode = () => node('ContentNode');
  view.readPackageFile = uri => {
    const data = bytes(uri);
    return data ? new TextDecoder().decode(data) : undefined;
  };
  cleanup.set(view, () => view.unmount());

  const outputs = new Set();
  state.channelStoreOutputs = outputs;

  function define(prop, type, { alwaysNotify = false, readOnly = false, subtype, transform } = {}) {
    const name = prop.toLowerCase();
    Object.defineProperty(target, name, {
      get: () => {
        const value = view[prop];
        return transform ? transform(value) : value;
      },
      set: readOnly
        ? undefined
        : value => {
            view[prop] = value;
          },
    });
    state.fields.declare({ name, type, alwaysNotify, subtype });
  }

  for (const prop of stringFields) {
    define(prop, 'string', { alwaysNotify: prop === 'command' });
  }
  for (const prop of integerFields) {
    define(prop, 'integer');
  }
  for (const prop of booleanFields) {
    define(prop, 'boolean');
  }
  for (const prop of assocInputFields) {
    define(prop, 'assocarray', { alwaysNotify: true });
  }
  for (const prop of nodeInputFields) {
    define(prop, 'node', { subtype: 'ContentNode' });
  }
  for (const prop of nodeOutputFields) {
    const name = prop.toLowerCase();
    outputs.add(name);
    define(prop, 'node', { alwaysNotify: true, subtype: 'ContentNode' });
    view.observeField(prop, event => {
      if (!state.disposed) state.observers.notifyChange(name, event.getData());
    });
  }

  // `order` can be updated either directly or via `deltaOrder`; forward via the virtual node.
  outputs.add('order');
  view.observeField('order', event => {
    if (!state.disposed) state.observers.notifyChange('order', event.getData());
  });

  // `requestStatus` is an associative array with lowercase Roku OS 16.0.4 keys.
  outputs.add('requeststatus');
  define('requestStatus', 'assocarray', {
    alwaysNotify: true,
    transform: value => (value === undefined ? undefined : toBrsValue(value, true)),
  });
  view.observeField('requestStatus', event => {
    if (!state.disposed) {
      const value = event.getData();
      state.observers.notifyChange('requeststatus', value === undefined ? undefined : toBrsValue(value, true));
    }
  });
}
