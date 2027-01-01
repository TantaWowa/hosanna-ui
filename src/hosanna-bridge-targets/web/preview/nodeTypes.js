import { SGComponentHierarchy } from '../sg/VirtualNodeUtils';
import { WebSGGroup } from '../sg/WebSGGroup';
import { WebSGNode } from '../sg/WebSGNode';

// The public hierarchy is independent of which renderer is reused. See the
// Roku OS 16 device results for group-subtype-hierarchy-probe.
const parents = {
  ...SGComponentHierarchy,
  componentlibrary: 'Node',
  task: 'TaskNode',
  tasknode: 'Node',
  renderablenode: 'Node',
  zoomrowlist: 'ItemScrollerBase',
  itemscrollerbase: 'Group',
  timegrid: 'ArrayGrid',
  radiobuttonlist: 'LabelList',
  monospacelabel: 'Group',
  infopane: 'Group',
  infolabel: 'Group',
  palettegroup: 'Group',
  texteditbox: 'PaletteGroup',
  scene: 'PaletteGroup',
  dynamickeyboardbase: 'PaletteGroup',
  panel: 'MaskGroup',
  arraygridpanel: 'Panel',
  gridpanel: 'ArrayGridPanel',
  listpanel: 'ArrayGridPanel',
  dialogbase: 'Group',
  dialog: 'DialogBase',
  standarddialog: 'DialogBase',
  parentalcontrolpinpad: 'SceneGraph::RenderableNode',
};
const spellings = new Map(
  `Node Group RenderableNode Scene OverhangPanelSetScene ContentNode ComponentLibrary Task Font Label Rectangle Poster BusySpinner
  LayoutGroup MaskGroup MultiStyleLabel ScrollingLabel ScrollableText Timer Animation ParallelAnimation
  SequentialAnimation ColorFieldInterpolator FloatFieldInterpolator Vector2DFieldInterpolator
  MarkupList MarkupGrid PosterGrid RowList ZoomRowList TimeGrid LabelList CheckList RadioButtonList
  Button ButtonGroup TextEditBox Keyboard MiniKeyboard PinPad TargetSet TargetGroup TargetList
  PanelSet Panel GridPanel ListPanel Overhang Dialog PinDialog ProgressDialog KeyboardDialog
  StdDlgButtonArea SimpleLabel InfoLabel InfoPane MonospaceLabel VoiceTextEditBox ParentalControlPinPad StdDlgButton StandardDialog
  StandardPinPadDialog StandardKeyboardDialog StandardMessageDialog StandardProgressDialog
  DynamicKeyboardBase DynamicKeyboard DynamicPinPad DynamicMiniKeyboard DynamicCustomKeyboard`
    .split(/\s+/)
    .map(name => [name.toLowerCase(), name])
);

// Support hierarchy and common fields for known types awaiting their
// specialized renderer. Unknown types still fail with their actual name.
export function baseView(base) {
  if (base === 'node' || base === 'componentlibrary') return WebSGNode;
  if (base === 'renderablenode') return WebSGGroup;
  if (spellings.has(base)) {
    console.warn('Only base SceneGraph behavior is available for ' + spellings.get(base));
    return WebSGGroup;
  }
}

export function nodeType(components, type) {
  const parentSubtype = name => {
    const key = name.toLowerCase();
    if (Object.hasOwn(components, key)) return components[key].spec.base;
    return Object.hasOwn(parents, key) ? parents[key] : '';
  };
  const definition = components[type];
  const subtype = definition
    ? definition.spec.name
    : type === 'renderablenode'
      ? 'Group'
      : type === 'infopane'
        ? 'InfoLabel'
        : spellings.get(type);
  return {
    subtype: () => subtype,
    parentsubtype(name) {
      const parent = parentSubtype(name);
      return components[parent.toLowerCase()]?.spec.name ?? parent;
    },
    issubtype(name) {
      const expected = name.toLowerCase();
      // Group recognizes its old RenderableNode alias, but a node created
      // via that alias identifies as Group without inheriting from it.
      if (definition && definition !== components[type]) return false;
      const seen = new Set();
      for (
        let key = type === 'infopane' ? 'infolabel' : type;
        key && !seen.has(key);
        key = parentSubtype(key).toLowerCase()
      ) {
        seen.add(key);
        const declared = components[key]?.spec.name.toLowerCase() ?? key;
        if (declared === expected || (key === 'group' && expected === 'renderablenode')) return true;
      }
      return false;
    },
  };
}
