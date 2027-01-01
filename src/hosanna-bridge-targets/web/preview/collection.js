import { getResolvableFont } from '../sg/WebSGFont';
import { WebSGLayoutGroup } from '../sg/WebSGLayoutGroup';
import { perRow } from '../sg/WebSGGridLayout';
import { getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';
import { bounds, layout } from './geometry.js';

export const collectionFields = [
  'itemComponentName',
  'itemSize',
  'basePosterSize',
  'itemSpacing',
  'rowItemSize',
  'rowItemSpacing',
  'rowHeights',
  'rowSpacings',
  'columnWidths',
  'columnSpacings',
  'variableWidthItems',
  'focusXOffset',
  'rowWidth',
  'rowHeight',
  'rowItemHeight',
  'rowItemAspectRatio',
  'spacingAfterRowItem',
  'spacingAfterRow',
  'rowLabelOffset',
  'showRowLabel',
  'showRowCounter',
  'rowLabelColor',
  'caption1NumLines',
  'focusRow',
  'focusColumn',
  'wrapDividerHeight',
  'numColumns',
  'numRows',
  'drawFocusFeedback',
  'horizFocusAnimationStyle',
  'rowFocusAnimationStyle',
  'vertFocusAnimationStyle',
];

function relayout(view) {
  for (const child of view.children) relayout(child);
  if (view instanceof WebSGLayoutGroup) layout(view);
}

// BrightScript also accepts one value in place of a per-row array.
export function collectionField(field, value) {
  if (['rowItemSize', 'rowItemSpacing', 'rowLabelOffset'].includes(field) && typeof value?.[0] === 'number')
    return [value];
  if (['showRowLabel', 'showRowCounter', 'variableWidthItems'].includes(field) && typeof value === 'boolean')
    return [value];
  if (
    [
      'focusXOffset',
      'focusRow',
      'focusColumn',
      'rowHeights',
      'columnWidths',
      'rowSpacings',
      'columnSpacings',
      'rowHeight',
      'rowItemHeight',
      'rowItemAspectRatio',
      'spacingAfterRowItem',
    ].includes(field) &&
    typeof value === 'number'
  )
    return [value];
  return value;
}

// LabelList uses the same visible window and clock as custom lists.
// Resolve each system font once per list, retaining script edits to size.
export function bindListStyle(state, target, nodes) {
  const { view } = state;
  const scale = getWebDesignHeightFromGlobalAa() / 1080;
  function systemFont(value) {
    const font = getResolvableFont(value);
    font.size = Math.round(font.size * scale);
    return font;
  }
  for (const key of ['font', 'focusedfont']) {
    let font = systemFont(key === 'font' ? 'font:MediumSystemFont' : 'font:MediumBoldSystemFont');
    Object.defineProperty(target, key, {
      get: () => nodes.get(font)?.top ?? font,
      set(value) {
        font = nodes.get(value)?.view ?? (typeof value === 'string' ? systemFont(value) : getResolvableFont(value));
        view.paint();
      },
    });
  }
  Object.assign(target, { color: -1, focusedcolor: 255, texthorizalign: 'left' });
}

function labelCell(state, data, width, height, node, nodes) {
  const { top, view } = state;
  const label = node('Label', { text: data.title, width, height, vertalign: 'center' }, state);
  const item = nodes.get(label).view;
  if (view.implicitPanel) item.div.classList.add('hs-panel-label');
  return {
    view: item,
    focus(active) {
      const font = active ? top.focusedfont : top.font;
      const color = active ? top.focusedcolor : top.color;
      if (item.font !== (nodes.get(font)?.view ?? font)) label.font = font;
      if (label.color !== color) label.color = color;
      if (item.horizAlign !== top.texthorizalign) label.horizalign = top.texthorizalign;
      if (item.div.dataset.focused !== String(active)) item.div.dataset.focused = String(active);
    },
  };
}

function bindRowTitle(label, data, nodes, cleanup) {
  cleanup.get(label)?.();
  const { observers } = nodes.get(data);
  const refresh = () => {
    nodes.get(label).top.text = data.title;
  };
  refresh();
  observers.observeField('title', refresh);
  cleanup.set(label, () => observers.unobserveField('title', refresh));
}

// Instantiate each item through the regular XML component path so callbacks,
// inherited scripts and child lookups belong to the individual item.
function collectionRows(state, content, node, nodes, cleanup, reusable) {
  const { view } = state;
  function cell(data, row, column, width, height, initialFocus, recycled) {
    if (view.kind === 'labellist') return labelCell(state, data, width, height, node, nodes);
    const poster = view.kind === 'postergrid' || (view.isRowList && !view.itemComponentName);
    const previous = reusable.get(data);
    const item =
      previous?.top ?? nodes.get(recycled)?.top ?? node(poster ? 'Group' : view.itemComponentName, {}, state);
    const record = nodes.get(item);
    if (view.isRowList && !poster) {
      record.rowItem = { data, row, column };
      reusable.delete(data);
    }
    item.width = width;
    item.height = height;
    if (poster) {
      const [w, h] = view.isRowList ? [width, height] : view.basePosterSize;
      node(
        'Poster',
        {
          width: String(w),
          height: String(h),
          ...(view.isRowList ? { loaddisplaymode: 'scaleToZoom' } : {}),
          uri: data.hdgridposterurl || data.hdposterurl || '',
        },
        record
      );
      if (!view.isRowList && view.caption1NumLines) {
        node(
          'Rectangle',
          {
            width: String(w),
            height: String(height - h),
            translation: JSON.stringify([0, h]),
            color: '0x000000bb',
          },
          record
        );
        node(
          'Label',
          {
            width: String(w),
            height: String(height - h),
            translation: JSON.stringify([0, h]),
            text: data.shortdescriptionline1 || data.title,
            font: 'font:SmallBoldSystemFont',
            vertalign: 'center',
            horizalign: 'center',
          },
          record
        );
      }
    } else {
      item.index = view.isRowList ? column : row * view.numColumns + column;
      if (view.isRowList) item.rowindex = row;
      if (!previous) {
        // A newly realized, already-focused grid item sees the focus
        // edge before its content callback. A recycled cell binds first.
        if (initialFocus && !view.isRowList && !recycled) item.itemhasfocus = true;
        item.itemcontent = data;
        relayout(record.view);
        // LayoutGroup centers its cross axis around the supplied translation.
        for (const child of recycled ? [] : record.view.children) {
          if (
            child instanceof WebSGLayoutGroup &&
            child.vertAlignment === 'center' &&
            child.layoutDirection.startsWith('horiz')
          ) {
            const [x, y] = child.translation;
            child.translation = [x, y - bounds(child, true).height / 2];
          }
        }
      }
    }
    return {
      view: record.view,
      progress(percent, rowPercent) {
        if (poster) return;
        if (view.isRowList && item.rowfocuspercent !== undefined && item.rowfocuspercent !== rowPercent)
          item.rowfocuspercent = rowPercent;
        if (item.focuspercent !== undefined && item.focuspercent !== percent) item.focuspercent = percent;
      },
      focus(active, rowActive) {
        if (poster) return;
        const focused = view.hasFocus();
        if (view.isRowList) {
          if (item.rowlisthasfocus !== undefined && item.rowlisthasfocus !== focused) item.rowlisthasfocus = focused;
        } else if (item.gridhasfocus !== undefined && item.gridhasfocus !== focused) item.gridhasfocus = focused;
        if (item.itemhasfocus !== undefined && item.itemhasfocus !== active) item.itemhasfocus = active;
        if (view.isRowList && item.rowhasfocus !== undefined && item.rowhasfocus !== rowActive)
          item.rowhasfocus = rowActive;
      },
    };
  }
  const fhd = getWebDesignHeightFromGlobalAa() === 1080;
  const variable = view.variableWidthItems;
  const rows = [];
  const count = content?.getchildcount() ?? 0;
  if (view.isRowList) {
    for (let r = 0; r < count; r++) {
      const data = content.getchild(r);
      const cells = Array.from(
        { length: data.getchildcount() },
        (_, c) => (w, h, active, recycled) => cell(rows[r].key.getchild(c), r, c, w, h, active, recycled)
      );
      const widths = perRow(variable, r, false)
        ? cells.map((_, c) => data.getchild(c)[fhd ? 'fhditemwidth' : 'hditemwidth'])
        : undefined;
      function heading(show, text, horizalign) {
        if (!show[Math.min(show.length - 1, r)]) return;
        return node(
          'Label',
          {
            text,
            horizalign,
            width: String(view.itemSize[0]),
            height: fhd ? '36' : '24',
            font: 'font:SmallSystemFont',
            color: view.rowLabelColor,
          },
          state
        );
      }
      const label = nodes.get(heading(view.showRowLabel, data.title, 'left'))?.view;
      const counter = heading(view.showRowCounter, '', 'right');
      if (label) bindRowTitle(label, data, nodes, cleanup);
      rows.push({ cells, widths, key: data, label, counter: nodes.get(counter)?.view });
    }
  } else {
    const cols = view.numColumns;
    if (!Number.isInteger(cols) || cols < 1) throw Error('Expected positive collection numColumns');
    for (let i = 0; i < count; i++) {
      if (i % cols === 0) rows.push({ cells: [] });
      const row = rows.length - 1;
      rows[row].cells.push((w, h, active, recycled) =>
        cell(content.getchild(i), row, i % cols, w, h, active, recycled)
      );
    }
  }
  return rows;
}

export function bindCollection(state, value, { node, nodes, cleanup, dispose, focus }) {
  const { view } = state;
  cleanup.get(view)?.();
  const content = nodes.get(value);
  let paintPending = false;
  let attached = true;
  let rows;
  function refresh(edit = false, field) {
    paintPending = false;
    // A surviving item keeps its XML component and script scope when a
    // preceding row is removed. Rebind its absolute row and dimensions.
    const reusable = new Map();
    const stale = [...view.children];
    const reuse = edit && field !== 'itemComponentName';
    if (reuse) {
      for (const child of stale) {
        const record = nodes.get(child);
        if (record.rowItem) reusable.set(record.rowItem.data, record);
      }
    }
    const defer = !view.hasFocus() && (!edit || !view.isRowList);
    rows = collectionRows(state, value, node, nodes, cleanup, reusable);
    view.setRows(rows, { edit, defer, resize: !!field });
    for (const child of stale) {
      const record = nodes.get(child);
      if (reuse && record.rowItem && !reusable.has(record.rowItem.data)) continue;
      if (record.rowItem) record.top.itemhasfocus = false;
      record.parent = undefined;
      dispose(child);
      view.removeChild(child);
    }
    reusable.clear();
    if (defer) schedulePaint();
    if (!field) focus.mounted(state);
  }
  function schedulePaint() {
    if (paintPending) return;
    paintPending = true;
    queueMicrotask(() => {
      if (paintPending) view.finishContent();
      if (paintPending && view.visible && !view.hasFocus()) view.paint();
      paintPending = false;
    });
  }
  // A Task can replace several rows in one turn. An unfocused, empty
  // flat grid exposes its first index immediately. Focused grids notify
  // only after the edit has settled, including a same-index refill.
  let pending = false;
  // A same-shape replacement updates realized XML cells before replaceChildren
  // returns, even offscreen. Untouched slots still read lazily from the new row.
  function replace(index) {
    if (!view.customCells) return false;
    const row = rows[view.isRowList ? index : Math.floor(index / view.numColumns)];
    const data = value.getchild(index);
    if (!row || !data) return false;
    function bind(slot, column) {
      if (typeof slot === 'function') return;
      const item = view.isRowList ? data.getchild(column) : data;
      const record = nodes.get(slot.view);
      if (record.rowItem) record.rowItem.data = item;
      record.top.itemcontent = item;
      relayout(record.view);
    }
    if (view.isRowList) {
      if (row.widths || row.cells.length !== data.getchildcount()) return false;
      row.key = data;
      if (row.label) bindRowTitle(row.label, data, nodes, cleanup);
      row.cells.forEach(bind);
    } else bind(row.cells[index % view.numColumns]);
    return true;
  }
  function changed(event) {
    const change = event.getData();
    if (!pending && !(change?.operation === 'set' && replace(change.index1))) {
      if (!view.isRowList && !view.hasFocus() && view.itemFocused < 0 && value.getchildcount()) refresh(true);
      pending = true;
      queueMicrotask(() => {
        if (pending) refresh(true);
        pending = false;
      });
    }
    state.observers.notifyChange('content', value);
  }
  state.refreshCollection = field => {
    if (!value) return;
    if (field === 'visible') schedulePaint();
    else refresh(true, field);
  };
  if (view.kind === 'labellist') view.onPanelResize = () => refresh(true, 'itemSize');
  content?.observers.observeField('change', changed);
  cleanup.set(view, () => {
    view.onPanelResize = undefined;
    attached = false;
    view.cancelMotion();
    state.refreshCollection = undefined;
    pending = false;
    paintPending = false;
    content?.observers.unobserveField('change', changed);
  });
  refresh();
  if (content && view.kind !== 'zoomrowlist') {
    // Content exposes the initial position after the script turn even if
    // the observer was installed immediately after assigning content.
    queueMicrotask(() => {
      if (!attached || view.scrollingStatus) return;
      state.observers.notifyChange('currfocusrow', view.currFocusRow);
      if (!view.isList && !view.isRowList) state.observers.notifyChange('currfocuscolumn', view.currFocusColumn);
    });
  }
}
