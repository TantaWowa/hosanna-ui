// Keep type identity independent of renderer imports. VirtualSGNode needs this
// information even for directly constructed nodes. A host supplies only the
// owners it can run (see WebSGNativeRegistry). Names without owners describe
// ancestry, not permission to silently construct a generic Group.
//
// [canonical name, Roku parent, renderer slot, optional construction policy]
// Source: group-subtype-hierarchy-probe on OS 16 and the 4850X constructor
// observations in test/brs-preview/conformance/constructors.mjs.
const definitions = [
  ['Node', '', 'WebSGNode', { focusable: false }],
  ['Group', 'Node', 'WebSGGroup', { focusable: false }],
  ['RenderableNode', 'Node', 'WebSGRenderableNode', { focusable: false, subtype: 'Group' }],
  ['ContentNode', 'Node', 'WebSGContentNode', { focusable: false }],
  ['ComponentLibrary', 'Node', 'WebSGComponentLibrary'],
  ['TaskNode', 'Node'],
  ['Task', 'TaskNode', 'WebSGTask'],
  ['PaletteGroup', 'Group'],
  ['Scene', 'PaletteGroup', 'WebSGScene'],
  ['LayoutGroup', 'Group', 'WebSGLayoutGroup'],
  ['MaskGroup', 'Group', 'WebSGMaskGroup'],
  ['Rectangle', 'Group', 'WebSGRectangle'],
  ['Poster', 'Group', 'WebSGPoster'],
  ['BusySpinner', 'Group', 'WebSGBusySpinner'],
  ['ProgressBar', 'Group', 'WebSGProgressBar', { focusable: false }],
  ['AnimatedImage', 'Group', 'WebSGAnimatedImage', { focusable: false }],
  ['Effect', 'Node', 'WebSGEffect', { focusable: false }],
  ['RSGPalette', 'ContextualNode', 'WebSGRSGPalette', { focusable: false }],
  ['Audio', 'Node', 'WebSGAudio'],
  ['Video', 'Group', 'PlatformSGVideo'],
  ['BifDisplay', 'Group'],
  ['TrickPlayBar', 'Group', 'WebSGTrickPlayBar', { focusable: false }],
  ['VideoBackground', 'Group'],
  ['RetrievingBar', 'Group'],
  ['ClosedCaptionLabel', 'Group'],
  ['BottomHudButtonBar', 'Group'],
  ['Clock', 'Group'],
  ['SoundEffect', 'Node', 'WebSGSoundEffect'],
  ['ChannelStore', 'SceneGraph::Node', 'WebSGChannelStore', { focusable: false }],

  ['Font', 'Node', 'WebSGFont'],
  ['LabelBase', 'Group'],
  ['Label', 'LabelBase', 'WebSGLabel'],
  ['MultiStyleLabel', 'LabelBase', 'WebSGMultiStyleLabel'],
  ['MonospaceLabel', 'Group', 'WebSGMonoSpaceLabel'],
  ['ScrollingLabel', 'Group', 'WebSGScrollingLabel'],
  ['SimpleLabel', 'Group', 'WebSGSimpleLabel'],
  ['ScrollableText', 'Group', 'WebSGScrollableText'],
  ['InfoLabel', 'Group', 'WebSGInfoPane'],
  ['InfoPane', 'Group', 'WebSGInfoPane', { subtype: 'InfoLabel' }],

  ['ArrayGrid', 'Group', undefined, { abstract: true }],
  ['MarkupGrid', 'ArrayGrid', 'WebSGCollection'],
  ['MarkupList', 'ArrayGrid', 'WebSGCollection'],
  ['PosterGrid', 'ArrayGrid', 'WebSGCollection'],
  ['RowList', 'ArrayGrid', 'WebSGRowList'],
  ['LabelList', 'ArrayGrid', 'WebSGLabelList'],
  ['TimeGrid', 'ArrayGrid', 'WebSGTimeGrid'],
  ['ItemScrollerBase', 'Group'],
  ['ZoomRowList', 'ItemScrollerBase', 'WebSGZoomRowList'],
  ['CheckList', 'LabelList', 'WebSGChoiceList'],
  ['RadioButtonList', 'LabelList', 'WebSGChoiceList'],
  ['TargetSet', 'Node', 'WebSGTargetSet'],
  ['TargetGroup', 'Group', 'WebSGTargetGroup'],
  ['TargetList', 'TargetGroup', 'WebSGTargetList'],
  ['PanelSet', 'Group', 'WebSGPanelSet'],
  ['Overhang', 'Group', 'WebSGOverhang'],
  ['OverhangPanelSetScene', 'Scene', 'WebSGOverhangPanelSetScene'],
  ['Panel', 'MaskGroup', 'WebSGPanel'],
  ['ArrayGridPanel', 'Panel'],
  ['GridPanel', 'ArrayGridPanel', 'WebSGPanel'],
  ['ListPanel', 'ArrayGridPanel', 'WebSGPanel'],

  ['Button', 'Group', 'WebSGButton'],
  ['ButtonGroup', 'LayoutGroup', 'WebSGButtonGroup'],
  ['Keyboard', 'Group', 'WebSGEntry'],
  ['MiniKeyboard', 'Group', 'WebSGEntry'],
  ['PinPad', 'Group', 'WebSGEntry'],
  ['TextEditBox', 'PaletteGroup', 'WebSGTextEditBox'],
  ['VoiceTextEditBox', 'TextEditBox', 'WebSGVoiceEntry'],
  ['DynamicKeyGrid', 'PaletteGroup', 'WebSGDynamicKeyGrid'],
  ['DynamicKeyboardBase', 'PaletteGroup', undefined, { base: true }],
  ['DynamicCustomKeyboard', 'DynamicKeyboardBase', 'WebSGDynamicEntry'],
  ['DynamicKeyboard', 'DynamicKeyboardBase', 'WebSGDynamicEntry'],
  ['DynamicMiniKeyboard', 'DynamicKeyboardBase', 'WebSGDynamicEntry'],
  ['DynamicPinPad', 'DynamicKeyboardBase', 'WebSGDynamicEntry'],
  ['ParentalControlPinPad', 'SceneGraph::RenderableNode', 'WebSGParentalControlPinPad'],

  ['DialogBase', 'Group', undefined, { abstract: true }],
  ['Dialog', 'DialogBase', 'WebSGDialog'],
  ['KeyboardDialog', 'Dialog', 'WebSGDialog'],
  ['PinDialog', 'Dialog', 'WebSGDialog'],
  ['ProgressDialog', 'Dialog', 'WebSGDialog'],
  ['StandardDialog', 'DialogBase', 'WebSGStandardModal'],
  ['StandardMessageDialog', 'StandardDialog', 'WebSGStandardModal'],
  ['StandardKeyboardDialog', 'StandardDialog', 'WebSGStandardKeyboardDialog'],
  ['StandardPinPadDialog', 'StandardDialog', 'WebSGStandardModal'],
  ['StandardProgressDialog', 'StandardDialog', 'WebSGStandardModal'],
  ['StdDlgButton', 'Group', 'WebSGDialogPart'],
  ['StdDlgBackground', 'Group'],
  ['StdDlgButtonArea', 'StdDlgAreaBase', 'WebSGDialogPart'],
  ['StdDlgAreaBase', 'Group'],
  ['StdDlgItemBase', 'Group'],
  ['StdDlgActionCardItem', 'StdDlgItemBase', 'WebSGDialogPart'],
  ['StdDlgBulletTextItem', 'StdDlgItemBase', 'WebSGDialogPart'],
  ['StdDlgContentArea', 'StdDlgAreaBase', 'WebSGDialogPart'],
  ['StdDlgCustomItem', 'StdDlgItemBase', 'WebSGDialogPart'],
  ['StdDlgDeterminateProgressItem', 'StdDlgItemBase', 'WebSGDialogPart'],
  ['StdDlgGraphicItem', 'StdDlgItemBase', 'WebSGDialogPart'],
  ['StdDlgItemGroup', 'StdDlgItemBase', 'WebSGDialogPart'],
  ['StdDlgKeyboardItem', 'StdDlgItemBase', 'WebSGDialogPart'],
  ['StdDlgMultiStyleTextItem', 'StdDlgItemBase', 'WebSGDialogPart'],
  ['StdDlgProgressItem', 'StdDlgItemBase', 'WebSGDialogPart'],
  ['StdDlgSideCardArea', 'StdDlgAreaBase', 'WebSGDialogPart'],
  ['StdDlgTextItem', 'StdDlgItemBase', 'WebSGDialogPart'],
  ['StdDlgTitleArea', 'StdDlgAreaBase', 'WebSGDialogPart'],

  ['AnimationBase', 'Node'],
  ['Animation', 'AnimationBase', 'motion'],
  ['ParallelAnimation', 'AnimationBase', 'motion'],
  ['SequentialAnimation', 'AnimationBase', 'motion'],
  ['Timer', 'Node', 'WebSGTimer'],
  ['ColorFieldInterpolator', 'Node', 'WebSGColorFieldInterpolator'],
  ['FloatFieldInterpolator', 'Node', 'motion'],
  ['BaseFieldInterpolator', 'Node'],
  ['FloatArrayFieldInterpolator', 'BaseFieldInterpolator', 'WebSGFloatArrayFieldInterpolator', { focusable: false }],
  ['Vector2DFieldInterpolator', 'Node', 'motion'],
] as const;

export type NativeOwner = NonNullable<(typeof definitions)[number][2]>;

interface NativeType {
  name: string;
  parent: string;
  owner?: NativeOwner;
  focusable?: boolean;
  subtype?: string;
  abstract?: boolean;
  base?: boolean;
}

export const nativeTypes: ReadonlyMap<string, NativeType> = new Map(
  definitions.map(([name, parent, owner, options]) => [name.toLowerCase(), { name, parent, owner, ...options }])
);

export const SGComponentHierarchy: Record<string, string> = Object.fromEntries(
  [...nativeTypes].map(([key, type]) => [key, type.parent])
);

export function nativeParent(name: string): string {
  return nativeTypes.get(name.toLowerCase())?.parent ?? '';
}

export function nativeSubtype(name: string): string {
  const type = nativeTypes.get(name.toLowerCase());
  return type?.subtype ?? type?.name ?? name;
}

// The legacy RenderableNode reports Group but does not inherit Group.
// InfoPane, in contrast, behaves as InfoLabel even for isSubtype().
export function isSGSubtype(
  type: string,
  name: string,
  component?: (key: string) => { name: string; base: string } | undefined
): boolean {
  const expected = name.toLowerCase();
  const seen = component && new Set<string>();
  for (let key = type.toLowerCase(); key && !seen?.has(key);) {
    seen?.add(key);
    const spec = component?.(key);
    if (!spec && key === 'infopane') key = 'infolabel';
    const declared = spec?.name.toLowerCase() ?? key;
    // These Roku input nodes inherit Group without its legacy RenderableNode alias.
    if (expected === 'renderablenode' && !spec &&
        (key === 'dynamickeyboardbase' || key === 'dynamickeygrid' || key === 'voicetexteditbox')) return false;
    if (declared === expected || (key === 'group' && expected === 'renderablenode')) return true;
    key = (spec?.base ?? nativeTypes.get(key)?.parent ?? '').toLowerCase();
  }
  return false;
}
