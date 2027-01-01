// HD constructor observations on a leased Ultra 4850X (OS 16.0.4, 1920×1080 UI).
// Freeze the 6b1a299 inventory even as new bindings land. Each row records the
// name requested, original status, package, and parent of the named type.
// InfoPane reports a different subtype. No physical ChannelStore test.
import { strToU8, zipSync } from 'fflate';

export const inventory = [
  ['AnimatedImage', 'Missing', 'schema', 'Group'],
  ['Animation', 'Partial', 'schema', 'AnimationBase'],
  ['Audio', 'Missing', 'detached', 'Node'],
  ['BifDisplay', 'Missing', 'detached', 'Group'],
  ['ChannelStore', 'Missing', 'extra', undefined],
  ['ComponentLibrary', 'Missing', 'detached', 'Node'],
  ['Dialog', 'Partial', 'schema', 'DialogBase'],
  ['DialogBase', 'Missing', 'schema', 'invalid'],
  ['DynamicCustomKeyboard', 'Missing', 'detached', 'DynamicKeyboardBase'],
  ['DynamicKeyboard', 'Missing', 'detached', 'DynamicKeyboardBase'],
  ['DynamicKeyGrid', 'Missing', 'detached', 'PaletteGroup'],
  ['DynamicMiniKeyboard', 'Missing', 'detached', 'DynamicKeyboardBase'],
  ['DynamicPinPad', 'Missing', 'detached', 'DynamicKeyboardBase'],
  ['Effect', 'Missing', 'schema', 'Node'],
  ['FloatArrayFieldInterpolator', 'Missing', 'schema', 'BaseFieldInterpolator'],
  ['Font', 'Partial', 'schema', 'Node'],
  ['GridPanel', 'Partial', 'schema', 'ArrayGridPanel'],
  ['InfoPane', 'Missing', 'schema', 'InfoLabel / Group'],
  ['Keyboard', 'Partial', 'detached', 'Group'],
  ['KeyboardDialog', 'Partial', 'detached', 'Dialog'],
  ['LayoutGroup', 'Partial', 'schema', 'Group'],
  ['ListPanel', 'Partial', 'schema', 'ArrayGridPanel'],
  ['MarkupGrid', 'Partial', 'schema', 'ArrayGrid'],
  ['MarkupList', 'Partial', 'schema', 'ArrayGrid'],
  ['MaskGroup', 'Partial', 'schema', 'Group'],
  ['MiniKeyboard', 'Partial', 'detached', 'Group'],
  ['MonospaceLabel', 'Missing', 'schema', 'Group'],
  ['MultiStyleLabel', 'Partial', 'schema', 'LabelBase'],
  ['Overhang', 'Partial', 'schema', 'Group'],
  ['OverhangPanelSetScene', 'Partial', 'root', 'Scene'],
  ['Panel', 'Partial', 'schema', 'MaskGroup'],
  ['PanelSet', 'Partial', 'schema', 'Group'],
  ['ParentalControlPinPad', 'Missing', 'detached', 'SceneGraph::RenderableNode'],
  ['PinDialog', 'Partial', 'detached', 'Dialog'],
  ['PinPad', 'Partial', 'detached', 'Group'],
  ['Poster', 'Partial', 'schema', 'Group'],
  ['PosterGrid', 'Partial', 'schema', 'ArrayGrid'],
  ['ProgressBar', 'Missing', 'schema', 'Group'],
  ['ProgressDialog', 'Partial', 'schema', 'Dialog'],
  ['RowList', 'Partial', 'schema', 'ArrayGrid'],
  ['RSGPalette', 'Missing', 'schema', 'ContextualNode'],
  ['SimpleLabel', 'Missing', 'schema', 'Group'],
  ['SoundEffect', 'Missing', 'detached', 'Node'],
  ['StandardDialog', 'Missing', 'schema', 'DialogBase'],
  ['StandardKeyboardDialog', 'Missing', 'detached', 'StandardDialog'],
  ['StandardMessageDialog', 'Partial', 'schema', 'StandardDialog'],
  ['StandardPinPadDialog', 'Missing', 'detached', 'StandardDialog'],
  ['StandardProgressDialog', 'Missing', 'schema', 'StandardDialog'],
  ['StdDlgActionCardItem', 'Missing', 'schema', 'StdDlgItemBase'],
  ['StdDlgBulletTextItem', 'Missing', 'schema', 'StdDlgItemBase'],
  ['StdDlgButton', 'Missing', 'schema', 'Group'],
  ['StdDlgButtonArea', 'Missing', 'schema', 'StdDlgAreaBase'],
  ['StdDlgContentArea', 'Missing', 'schema', 'StdDlgAreaBase'],
  ['StdDlgCustomItem', 'Missing', 'schema', 'StdDlgItemBase'],
  ['StdDlgDeterminateProgressItem', 'Missing', 'schema', 'StdDlgItemBase'],
  ['StdDlgGraphicItem', 'Missing', 'schema', 'StdDlgItemBase'],
  ['StdDlgItemGroup', 'Missing', 'schema', 'StdDlgItemBase'],
  ['StdDlgKeyboardItem', 'Missing', 'detached', 'StdDlgItemBase'],
  ['StdDlgMultiStyleTextItem', 'Missing', 'schema', 'StdDlgItemBase'],
  ['StdDlgProgressItem', 'Missing', 'schema', 'StdDlgItemBase'],
  ['StdDlgSideCardArea', 'Missing', 'schema', 'StdDlgAreaBase'],
  ['StdDlgTextItem', 'Missing', 'schema', 'StdDlgItemBase'],
  ['StdDlgTitleArea', 'Missing', 'schema', 'StdDlgAreaBase'],
  ['TargetGroup', 'Partial', 'schema', 'Group'],
  ['TargetList', 'Partial', 'schema', 'TargetGroup'],
  ['Task', 'Partial', 'schema', 'TaskNode'],
  ['TextEditBox', 'Partial', 'schema', 'PaletteGroup'],
  ['TimeGrid', 'Missing', 'schema', 'ArrayGrid'],
  ['TrickPlayBar', 'Missing', 'detached', 'Group'],
  ['Video', 'Missing', 'detached', 'Group'],
  ['VoiceTextEditBox', 'Missing', 'detached', 'TextEditBox'],
  ['ZoomRowList', 'Missing', 'schema', 'ItemScrollerBase'],
];

// These original probes also examine other types. Keep them in the input
// without increasing the 72-node denominator. Never run extra on hardware.
const other = `AnimationBase ArrayGrid BusySpinner Button ButtonGroup CheckList ColorFieldInterpolator ContentNode
  FloatFieldInterpolator Group Label LabelBase LabelList Node ParallelAnimation RadioButtonList
  Rectangle ScrollableText ScrollingLabel SequentialAnimation StdDlgAreaBase StdDlgItemBase TargetSet
  Timer Vector2DFieldInterpolator`.split(/\s+/);
const names = id => inventory.filter(row => row[2] === id).map(row => row[0]);
const compare = (a, b) => a.localeCompare(b, 'en');
const detached = [...names('detached'), 'DynamicKeyboardBase'];
export const packages = {
  schema: {
    nodes: [...names('schema'), ...other].sort(compare),
    sha: '51f1665e5d5365a2aaaaf6196bafb38524dc44c7be70573aa46d83a466a7107a',
  },
  detached: {
    nodes: detached.toSorted(compare),
    sha: '5116f117878b33a111cc6af8367e9e95f3673d72d63d672e62be89da28720033',
  },
  root: { nodes: names('root'), sha: '2a3d672d374e2a850d3cbb5c846b8248e6786d22075ad403911f85495f52761c' },
  extra: {
    nodes: [...detached, 'ChannelStore', 'OverhangPanelSetScene', 'Scene'].sort(compare),
    sha: '95a2f76d09fec2a9b4208da6c64cd2673a75a6a8df66d9fa28d48a141babee65',
  },
};

// Keep our first-party probe source and field order identical to the ZIPs
// captured on Roku, including the extra field reads after each constructor.
const fields = `id visible focusable width height itemsize itemspacing itemfocused itemselected numrows numcolumns
  rowheights rowitemsize rowitemspacing showrowlabel showrowcounter drawfocusfeedback focusxoffset
  horizfocusanimationstyle vertfocusanimationstyle rowfocusanimationstyle rowitemfocused buttonfocused
  buttonselected translation opacity rotation scale scalerotatecenter horizalign vertalign numlines
  linespacing wrap displaypartiallines ellipsizeonboundary loaddisplaymode loadwidth loadheight
  postersize rendertracking enablerendertracking layoutdirection itemspacings layoutspacing
  checkedstate text maxlines control duration repeat state`.split(/\s+/);

export function buildConstructorProbe(id) {
  const { nodes } = packages[id];
  const root = id === 'root';
  const keys =
    id === 'detached' ? fields.filter(key => !['text', 'checkedstate', 'control', 'state'].includes(key)) : fields;
  const start = `sub Main()
  sc = CreateObject("roSGScreen")
  mp = CreateObject("roMessagePort")
  sc.setMessagePort(mp)
`;
  const examine = root
    ? `  x = sc.CreateScene("FieldsScene")
  sc.show()
  kind = "OverhangPanelSetScene"
  print "PROBE|start"
`
    : `  scene = sc.CreateScene("FieldsScene")
  sc.show()
  print "PROBE|start"
  for each kind in [${nodes.map(name => JSON.stringify(name)).join(',\n                        ')}]
    try
      examine(kind)
    catch err
      print "PROBE|" + kind + "|exception"
    end try
  end for
  print "PROBE|done"
  msg = wait(0,mp)
end sub

sub examine(kind as String)
  x = CreateObject("roSGNode", kind)
  if x = invalid
    print "PROBE|" + kind + "|missing"
    return
  end if
`;
  const report = `  print "PROBE|" + kind + "|created|" + ${root ? 'x.parentSubtype(x.subtype())' : 'x.subtype()'} + "|" + x.parentsubtype(kind)
  types = x.getFieldTypes()
  part = {}
  for each key in types
    part[key] = types[key]
    if part.count() >= 11
      print "PROBE|" + kind + "|fields|" + formatJson(part)
      part = {}
    end if
  end for
  print "PROBE|" + kind + "|fields|" + formatJson(part)
  defaults = {}
  for each key in ${JSON.stringify(keys)}
    if x.hasField(key)
      defaults[key] = x.getField(key)
    end if
  end for
  print "PROBE|" + kind + "|defaults|" + formatJson(defaults)
`;
  const end = root ? '\n  print "PROBE|done"\n  msg = wait(0,mp)\n' : '';
  const files = {
    manifest: strToU8(
      `title=${root ? 'Root' : 'SceneGraph'} field observations\nmajor_version=1\nminor_version=0\nbuild_version=001\nui_resolutions=hd\n`
    ),
    'source/main.brs': strToU8(start + examine + report + end + 'end sub\n'),
    'components/FieldsScene.xml': strToU8(
      `<component name="FieldsScene" extends="${root ? 'OverhangPanelSetScene' : 'Scene'}"><children><Label text="SceneGraph field observations" translation="[60,80]" /></children></component>\n`
    ),
  };
  return {
    zip: zipSync(files, { mtime: new Date(2025, 3, 7, 1) }),
    resolution: 'hd',
    steps: [],
    capture: /^(?:PROBE\||Only base SceneGraph behavior is available for )/,
    stop: /^PROBE\|done$/,
    timeout: 12000,
  };
}
