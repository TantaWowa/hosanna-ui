import { getResolvableFont } from '../sg/WebSGFont';

const settings = {
  wrap: 'boolean',
  wrapDividerHeight: 'float',
  itemsPerMs: 'float',
  drawFocusFeedback: 'boolean',
  showRowCounterForShortRows: 'boolean',
  fadeOutAboveFocus: 'string',
  remainZoomedAboveFocus: 'string',
  rowHeight: 'floatarray',
  rowZoomHeight: 'floatarray',
  rowItemHeight: 'floatarray',
  rowItemZoomHeight: 'floatarray',
  rowItemAspectRatio: 'floatarray',
  rowItemYOffset: 'floatarray',
  rowItemZoomYOffset: 'floatarray',
  spacingAfterRowItem: 'floatarray',
  spacingAfterRow: 'float',
  rowWidth: 'float',
  rowTitleOffset: 'vector2darray',
  rowCounterOffset: 'vector2darray',
  rowDecorationComponentName: 'stringarray',
  itemComponentName: 'string',
  showRowTitle: 'boolarray',
  showRowCounter: 'boolarray',
  itemClippingRect: 'rect2d',
  jumpToRow: 'integer',
  animateToRow: 'integer',
  jumpToRowItem: 'integerarray',
};

const outputs = {
  currFocusRow: 'float',
  scrollingStatus: 'boolean',
  rowFocused: 'integer',
  rowUnfocused: 'integer',
  rowSelected: 'integer',
  rowItemSelected: 'integerarray',
  rowItemFocused: 'integerarray',
};

function bindFont(field, { top, view }, node, nodes) {
  // Both fields yield a Font node, including after assigning a system URI.
  let font = node('Font');
  const scale = view[field].size / 27;
  font.size = view[field].size;
  view[field] = nodes.get(font).view;
  Object.defineProperty(top, field.toLowerCase(), {
    get: () => font,
    set(value) {
      if (typeof value === 'string') {
        const tiny = value === 'font:TinySystemFont';
        const resolved = getResolvableFont(tiny ? 'font:SmallestSystemFont' : value);
        font = node('Font');
        nodes.get(font).view.uri = resolved.uri;
        font.size = (tiny ? 24 : resolved.size) * scale;
      } else if (nodes.get(value)?.base === 'font') font = value;
      else if (value?.size) font.size = value.size;
      view[field] = nodes.get(font).view;
    },
  });
}

export function bindZoomRows(state, fields, { node, nodes, dispose, cleanup }) {
  const { top, view } = state;
  for (const [field, type] of Object.entries(settings)) {
    const name = field.toLowerCase();
    if (!Object.hasOwn(fields, name)) {
      Object.defineProperty(fields, name, {
        get: () => view[field],
        set: value => {
          view[field] = value;
        },
      });
    }
    state.fields.declare({ name, type, alwaysNotify: field.startsWith('jump') || field.startsWith('animate') });
  }
  for (const [field, type] of Object.entries(outputs)) {
    const name = field.toLowerCase();
    fields[name] = view[field];
    state.fields.declare({ name, type, alwaysNotify: field !== 'currFocusRow' });
    view.observeField(field, event => {
      top[name] = event.getData();
    });
  }
  state.fields.declare({ name: 'content', type: 'node' });
  bindFont('rowTitleFont', state, node, nodes);
  bindFont('rowCounterFont', state, node, nodes);

  // Components retain their script scopes and aliases. Their scrolling
  // transform is independent of the component's SceneGraph coordinates.
  view.host = {
    create(name, parent) {
      const child = nodes.get(node(name, {}, nodes.get(parent)));
      if (!parent) child.parent = state;
      return child.view;
    },
    fields(item) {
      const target = nodes.get(item).top;
      const bound = {};
      for (const key of [
        'index',
        'rowIndex',
        'width',
        'height',
        'translation',
        'rowFocusPercent',
        'rowHeightPercent',
        'rowHasFocus',
        'itemHasFocus',
        'zoomRowListHasFocus',
        'focusPercent',
        'rowCounterText',
      ]) {
        const name = key.toLowerCase();
        if (!Object.hasOwn(target, name)) continue;
        Object.defineProperty(bound, key, {
          get: () => target[name],
          set: value => {
            target[name] = value;
          },
        });
      }
      for (const key of ['itemContent', 'rowContent']) {
        const name = key.toLowerCase();
        Object.defineProperty(bound, key, {
          get: () => nodes.get(target[name])?.view,
          set: value => {
            target[name] = nodes.get(value)?.top;
          },
        });
      }
      return bound;
    },
    title: data => nodes.get(data).top.title,
    watch(data, update) {
      const { observers } = nodes.get(data);
      observers.observeField('title', update);
      observers.observeField('change', update);
      return () => {
        observers.unobserveField('title', update);
        observers.unobserveField('change', update);
      };
    },
    dispose(item) {
      nodes.get(item).parent = undefined;
      dispose(item);
    },
  };

  let source;
  const edit = event => view.rebind(event.getData());
  const detach = () => source?.observers.unobserveField('change', edit);
  state.refreshZoom = (key, value) => {
    if (key !== 'content') return;
    detach();
    source = nodes.get(value);
    source?.observers.observeField('change', edit);
    view.content = source?.view;
  };
  cleanup.set(view, () => {
    detach();
    view.unmount();
  });
}
