import { WebSGLayoutGroup } from '../sg/WebSGLayoutGroup';
import { bounds, layout } from './geometry.js';

function relayout(view) {
  for (const child of view.children) relayout(child);
  if (view instanceof WebSGLayoutGroup) layout(view);
}

// BrightScript also accepts one value in place of a per-row array.
export function collectionField(field, value) {
  if (['rowItemSize', 'rowItemSpacing', 'rowLabelOffset'].includes(field) && typeof value?.[0] === 'number')
    return [value];
  if (['showRowLabel', 'showRowCounter'].includes(field) && typeof value === 'boolean') return [value];
  return value;
}

// Instantiate each item through the regular XML component path so callbacks,
// inherited scripts and child lookups belong to the individual item.
export function collectionRows(state, content, node, nodes, cleanup) {
  const { view } = state;
  function cell(data, row, column) {
    const poster = view.kind === 'postergrid' || (view.isRowList && !view.itemComponentName);
    const item = node(poster ? 'Group' : view.itemComponentName, {}, state);
    const record = nodes.get(item);
    const sizes = view.rowItemSize;
    const [width, height] = sizes[Math.min(row, sizes.length - 1)] ?? view.size;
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
            horizalign: 'center',
          },
          record
        );
      }
    } else {
      item.index = view.isRowList ? column : row * view.numColumns + column;
      item.rowindex = row;
      item.itemcontent = data;
      relayout(record.view);
      // LayoutGroup centers its cross axis around the supplied translation.
      for (const child of record.view.children) {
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
    return {
      view: record.view,
      focus(active, rowActive) {
        if (poster) return;
        if (view.isRowList) item.rowlisthasfocus = view.hasFocus();
        item.focuspercent = Number(active);
        item.itemhasfocus = active;
        if (view.isRowList) {
          item.rowfocuspercent = Number(rowActive);
          item.rowhasfocus = rowActive;
        }
      },
    };
  }
  const rows = [];
  const count = content?.getchildcount() ?? 0;
  if (view.isRowList) {
    for (let r = 0; r < count; r++) {
      const data = content.getchild(r);
      const cells = Array.from({ length: data.getchildcount() }, (_, c) => () => cell(data.getchild(c), r, c));
      function heading(show, text, horizalign) {
        if (!show[Math.min(show.length - 1, r)]) return;
        return node(
          'Label',
          {
            text,
            horizalign,
            width: String(view.itemSize[0]),
            height: '32',
            color: view.rowLabelColor,
          },
          state
        );
      }
      const label = heading(view.showRowLabel, data.title, 'left');
      const counter = heading(view.showRowCounter, '', 'right');
      if (label) {
        const { observers } = nodes.get(data);
        const refresh = () => {
          label.text = data.title;
        };
        observers.observeField('title', refresh);
        cleanup.set(nodes.get(label).view, () => observers.unobserveField('title', refresh));
      }
      rows.push({ cells, label: nodes.get(label)?.view, counter: nodes.get(counter)?.view });
    }
  } else {
    const cols = view.numColumns;
    if (!Number.isInteger(cols) || cols < 1) throw Error('Expected positive collection numColumns');
    for (let i = 0; i < count; i++) {
      if (i % cols === 0) rows.push({ cells: [] });
      rows.at(-1).cells.push(cell(content.getchild(i), rows.length - 1, i % cols));
    }
  }
  return rows;
}
