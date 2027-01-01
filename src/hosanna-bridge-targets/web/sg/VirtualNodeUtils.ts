/**
 * `SGComponentHierarchy` is a mapping of SG component types to their respective parent types.
 * This hierarchy defines the relationship between various SG components and their base types,
 * providing a structure for understanding component inheritance and grouping.
 */
export const SGComponentHierarchy: Record<string, string> = {
  /**
   * Animation components and their base types.
   */
  'animation': 'AnimationBase',
  'animationbase': 'Node',
  'animatedimage': 'Group',

  /**
   * Grid and layout components.
   */
  'arraygrid': 'Group',
  'gridpanel': 'Panel',
  'listpanel': 'Panel',
  'labellist': 'ArrayGrid',
  'layoutgroup': 'Group',
  'markupgrid': 'ArrayGrid',
  'markuplist': 'ArrayGrid',
  'rowlist': 'ArrayGrid',
  'zoomrowlist': 'ArrayGrid',

  /**
   * Audio and video components.
   */
  'audio': 'Node',
  'video': 'Group',

  /**
   * Button and input components.
   */
  'button': 'Group',
  'buttongroup': 'LayoutGroup',
  'keyboard': 'Group',
  'dynamiccustomkeyboard': 'DynamicKeyboardBase',
  'dynamickeyboard': 'DynamicKeyboardBase',
  'dynamickeyboardbase': 'Group',
  'dynamickeygrid': 'Group',
  'dynamicminikeyboard': 'DynamicKeyboardBase',
  'dynamicpinpad': 'DynamicKeyboardBase',
  'minikeyboard': 'Group',
  'pinpad': 'Group',
  'texteditbox': 'Group',
  'voicetexteditbox': 'TextEditBox',

  /**
   * Dialog components.
   */
  'dialog': 'Group',
  'keyboarddialog': 'Dialog',
  'pindialog': 'Dialog',
  'progressdialog': 'Dialog',
  'standardkeyboarddialog': 'StandardDialog',
  'standardmessagedialog': 'StandardDialog',
  'standardpinpaddialog': 'StandardDialog',
  'standardprogressdialog': 'StandardDialog',

  /**
   * Label and text components.
   */
  'label': 'LabelBase',
  'labelbase': 'Group',
  'monospacelabel': 'LabelBase',
  'multistylelabel': 'LabelBase',
  'scrollabletext': 'Group',
  'scrollinglabel': 'Group',
  'simplelabel': 'Group',

  /**
   * Animation components.
   */
  'parallelanimation': 'AnimationBase',
  'sequentialanimation': 'AnimationBase',

  /**
   * Group and panel components.
   */
  'group': 'Node',
  'maskgroup': 'Group',
  'panel': 'Group',
  'panelset': 'Group',
  'overhang': 'Group',
  'overhangpanelsetscene': 'Scene',
  'targetgroup': 'Group',
  'targetlist': 'TargetGroup',
  'targetset': 'Node',

  /**
   * Miscellaneous components.
   */
  'busyspinner': 'Group',
  'channelstore': 'Node',
  'checklist': 'LabelList',
  'colorfieldinterpolator': 'Node',
  'componentlibrary': 'Node',
  'contentnode': 'Node',
  'effect': 'Group',
  'floatfieldinterpolator': 'Node',
  'font': 'Node',
  'poster': 'Group',
  'postergrid': 'ArrayGrid',
  'rectangle': 'Group',
  'rsgpalette': 'Node',
  'scene': 'Group',
  'soundeffect': 'Node',
  'stddlgactioncarditem': 'StdDlgItemBase',
  'stddlgareabase': 'Group',
  'stddlgbullettextitem': 'StdDlgItemBase',
  'stddlgbutton': 'Group',
  'stddlgbuttonarea': 'StdDlgAreaBase',
  'stddlgcontentarea': 'StdDlgAreaBase',
  'stddlgcustomitem': 'StdDlgItemBase',
  'stddlgdeterminateprogressitem': 'StdDlgItemBase',
  'stddlggraphicitem': 'StdDlgItemBase',
  'stddlgitembase': 'Group',
  'stddlgitemgroup': 'StdDlgItemBase',
  'stddlgkeyboarditem': 'StdDlgItemBase',
  'stddlgmultistyletextitem': 'StdDlgItemBase',
  'stddlgprogressitem': 'StdDlgItemBase',
  'stddlgsidecardarea': 'StdDlgAreaBase',
  'stddlgtextitem': 'StdDlgItemBase',
  'stddlgtitlearea': 'StdDlgAreaBase',
  'task': 'Node',
  'timer': 'Node',
  'vector2dfieldinterpolator': 'Node',
};
