import { perRow } from '../sg/WebSGGridLayout';
import { getResolvableFont } from '../sg/WebSGFont';
import { getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';

const settings = {
  wrap: 'boolean',
  wrapdividerheight: 'float',
  itemsperms: 'float',
  drawfocusfeedback: 'boolean',
  showrowcounterforshortrows: 'boolean',
  fadeoutabovefocus: 'string',
  remainzoomedabovefocus: 'string',
  rowheight: 'floatarray',
  rowzoomheight: 'floatarray',
  rowitemheight: 'floatarray',
  rowitemzoomheight: 'floatarray',
  rowitemaspectratio: 'floatarray',
  rowitemyoffset: 'floatarray',
  rowitemzoomyoffset: 'floatarray',
  spacingafterrowitem: 'floatarray',
  spacingafterrow: 'float',
  rowwidth: 'float',
  rowtitleoffset: 'vector2darray',
  rowcounteroffset: 'vector2darray',
  rowdecorationcomponentname: 'stringarray',
  itemcomponentname: 'string',
  showrowtitle: 'boolarray',
  showrowcounter: 'boolarray',
  itemclippingrect: 'rect2d',
};

function bindFont(key, scale, { top, view }, node, nodes) {
  // Both fields yield a Font node, including after assigning a system URI.
  let font = node('Font');
  font.size = 27 * scale;
  Object.defineProperty(top, key, {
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
      view.paint();
    },
  });
}

export function bindZoomRows(state, fields, { node, nodes, dispose, cleanup }) {
  const { top, view } = state;
  const scale = getWebDesignHeightFromGlobalAa() / 1080;
  Object.assign(fields, {
    content: undefined,
    wrap: true,
    wrapdividerheight: 54 * scale,
    itemsperms: 0.003,
    drawfocusfeedback: true,
    showrowcounterforshortrows: false,
    rowitemaspectratio: [16 / 9],
    fadeoutabovefocus: 'focusisattop',
    remainzoomedabovefocus: 'focusisattop',
    currfocusrow: -1,
    rowfocused: -1,
    rowunfocused: -1,
    rowselected: -1,
    rowitemselected: [],
    rowitemfocused: [],
    scrollingstatus: false,
    jumptorow: -1,
    animatetorow: -1,
    jumptorowitem: [],
  });
  for (const [name, type] of Object.entries(settings)) state.fields.declare({ name, type });
  state.fields.declare({ name: 'currfocusrow', type: 'float' });
  state.fields.declare({ name: 'content', type: 'node' });
  for (const name of ['rowfocused', 'rowunfocused', 'rowselected', 'jumptorow', 'animatetorow'])
    state.fields.declare({ name, type: 'integer', alwaysNotify: true });
  for (const name of ['rowitemfocused', 'rowitemselected', 'jumptorowitem'])
    state.fields.declare({ name, type: 'integerarray', alwaysNotify: true });
  bindFont('rowtitlefont', scale, state, node, nodes);
  bindFont('rowcounterfont', scale, state, node, nodes);

  // A row has its own content and script scopes. Like the device's internal
  // rows, its scrolling transform is not part of the component's SG space.
  function createRow(data, index, parent) {
    const group = nodes.get(node('Group'));
    group.parent = state;
    parent.append(group.view.div);
    const strip = nodes.get(node('Group', {}, group));
    const items = new Map();
    const label = node('Label', {}, group);
    const counter = node('Label', { horizalign: 'right' }, group);
    const name = perRow(fields.rowdecorationcomponentname, index, '');
    const decoration = name ? node(name, {}, group) : undefined;
    if (decoration) decoration.rowcontent = data;
    const source = nodes.get(data);
    const update = () => {
      const title = perRow(fields.showrowtitle, index, true) ? data.title : '';
      if (label.text !== title) label.text = title;
    };
    update();
    source.observers.observeField('title', update);
    const changed = () => view.paint();
    source.observers.observeField('change', changed);

    function size(component, frame, cell) {
      // Offscreen wrapped cells continue to receive percentage and offset
      // changes. Their actual sizes are committed as they enter the clip.
      if (!cell) component.height = frame.height;
      else {
        if (!frame.parked || !component.height) component.height = frame.parked ? frame.baseHeight : frame.itemHeight;
        if (!frame.parked || !component.width) component.width = frame.itemWidth;
        if (component.translation[1] !== frame.itemY) component.translation = [0, frame.itemY];
      }
      if (component.rowfocuspercent !== undefined) component.rowfocuspercent = frame.focus;
      if (component.rowheightpercent !== undefined) component.rowheightpercent = frame.zoom;
      if (component.rowhasfocus !== undefined) component.rowhasfocus = frame.selected;
    }

    return {
      paint(frame) {
        const count = data.getchildcount();
        const style = group.view.div.style;
        style.marginTop = frame.y + 'px';
        style.opacity = String(frame.opacity);
        const text = count ? frame.column + 1 + ' of ' + count : '';
        const display =
          perRow(fields.showrowcounter, index, true) &&
          (fields.showrowcounterforshortrows || count * frame.pitch > frame.width);
        update();
        if (label.font !== fields.rowtitlefont) label.font = fields.rowtitlefont;
        if (counter.font !== fields.rowcounterfont) counter.font = fields.rowcounterfont;
        const [titleX, titleY] = perRow(fields.rowtitleoffset, index, [0, 0]);
        const [x, y] = label.translation;
        if (x !== titleX || y !== titleY) label.translation = [titleX, titleY];
        const [width, counterY] = perRow(fields.rowcounteroffset, index, [0, 0]);
        if (counter.width !== (width || frame.width)) counter.width = width || frame.width;
        if (counter.translation[1] !== counterY) counter.translation = [0, counterY];
        if (counter.opacity !== frame.focus) counter.opacity = frame.focus;
        if (counter.text !== (display ? text : '')) counter.text = display ? text : '';
        if (decoration) {
          size(decoration, frame, false);
          if (decoration.rowcountertext !== undefined) decoration.rowcountertext = text;
        }
        if (!fields.itemcomponentname) return;
        const first = Math.min(frame.column, Math.max(0, count - 1));
        const last = frame.pitch > 0 ? Math.min(count, first + Math.ceil(frame.width / frame.pitch)) : first;
        for (let i = first; i < last; i++) {
          const content = data.getchild(i);
          let item = items.get(i);
          if (!item) {
            item = node(fields.itemcomponentname, {}, strip);
            items.set(i, item);
            item.index = i;
            item.rowindex = index;
          }
          size(item, frame, true);
          if (item.itemcontent !== content) item.itemcontent = content;
          if (item.zoomrowlisthasfocus !== undefined) item.zoomrowlisthasfocus = view.hasFocus();
          if (item.itemhasfocus !== undefined) item.itemhasfocus = frame.selected && i === first;
          if (item.focuspercent !== undefined) item.focuspercent = i === first ? frame.focus : 0;
          nodes.get(item).view.div.style.marginLeft = (i - first) * frame.pitch + 'px';
        }
        for (const [i, item] of items) {
          if (i >= first && i < last) continue;
          const record = nodes.get(item);
          record.parent = undefined;
          dispose(record.view);
          strip.view.removeChild(record.view);
          items.delete(i);
        }
      },
      dispose() {
        source.observers.unobserveField('title', update);
        source.observers.unobserveField('change', changed);
        group.parent = undefined;
        dispose(group.view);
        group.view.div.remove();
      },
    };
  }

  let source;
  const edit = event => view.rebind(event.getData());
  const detach = () => source?.observers.unobserveField('change', edit);
  state.refreshZoom = (key, value) => {
    if (key === 'content') {
      detach();
      source = nodes.get(value);
      source?.observers.observeField('change', edit);
      view.rebind();
    } else if (key === 'jumptorowitem') view.move(value[0], value[1]);
    else if (key === 'jumptorow' || key === 'animatetorow') view.move(value, undefined, key === 'animatetorow');
    else if (key === 'itemcomponentname' || key === 'rowdecorationcomponentname') view.rebuildRows();
    else if (Object.hasOwn(settings, key)) view.paint();
  };
  view.bind(fields, top, createRow);
  cleanup.set(view, () => {
    detach();
    view.unmount();
  });
}
