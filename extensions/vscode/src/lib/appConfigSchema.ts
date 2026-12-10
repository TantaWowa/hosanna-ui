export interface FieldDefinition {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  enumValues?: string[];
  required: boolean;
  description: string;
}

export const CollectionViewRowSettingsFields: FieldDefinition[] = [
  {
    name: 'rowType',
    type: 'string',
    required: false,
    description: 'Type of the row (e.g., "horizontal", "vertical")',
  },
  {
    name: 'customViewType',
    type: 'string',
    required: false,
    description: 'Class name of custom view to use',
  },
  {
    name: 'height',
    type: 'number',
    required: false,
    description: 'Height of the row in pixels',
  },
  {
    name: 'contentOffset',
    type: 'array',
    required: false,
    description: 'X, Y offset for content within the row [number, number]',
  },
  {
    name: 'spacing',
    type: 'number',
    required: false,
    description: 'Space between items in pixels',
  },
  {
    name: 'cellSize',
    type: 'array',
    required: false,
    description: 'Width, Height of each cell [number, number]',
  },
  {
    name: 'screenPosition',
    type: 'array',
    required: false,
    description: 'X, Y position on screen for focused row [number, number]',
  },
  {
    name: 'cellSettingsKey',
    type: 'string',
    required: false,
    description: 'Key for cell settings in style config',
  },
  {
    name: 'loadingCellStyleKey',
    type: 'string',
    required: false,
    description: 'Key for loading cell style',
  },
  {
    name: 'headerSettings',
    type: 'object',
    required: false,
    description: 'Header configuration',
  },
  {
    name: 'focusSettings',
    type: 'object',
    required: false,
    description: 'Focus indicator configuration',
  },
  {
    name: 'numCols',
    type: 'number',
    required: false,
    description: 'Number of columns in the row',
  },
  {
    name: 'sectionHeader',
    type: 'boolean',
    required: false,
    description: 'Whether row is a section header',
  },
  {
    name: 'sectionName',
    type: 'string',
    required: false,
    description: 'Name of the section',
  },
  {
    name: 'parentSectionName',
    type: 'string',
    required: false,
    description: 'Name of parent section',
  },
  {
    name: 'tabGroupName',
    type: 'string',
    required: false,
    description: 'Name of tab group',
  },
  {
    name: 'parentTabGroupName',
    type: 'string',
    required: false,
    description: 'Name of parent tab group',
  },
  {
    name: 'tabGroupSelector',
    type: 'boolean',
    required: false,
    description: 'Whether row is a tab group selector',
  },
  {
    name: 'defaultSelectedTab',
    type: 'string',
    required: false,
    description: 'Default selected tab name',
  },
  {
    name: 'selectTriggers',
    type: 'array',
    required: false,
    description: 'DSL triggers for selection',
  },
  {
    name: 'supportsDynamicWidth',
    type: 'boolean',
    required: false,
    description: 'Whether row supports dynamic width',
  },
  {
    name: 'isVariableWidth',
    type: 'boolean',
    required: false,
    description: 'Whether cells have variable widths (HorizontalRow only)',
  },
  {
    name: 'clippingRect',
    type: 'array',
    required: false,
    description: 'Clipping rectangle [x, y, width, height]',
  },
  {
    name: 'showSelectedStyles',
    type: 'boolean',
    required: false,
    description: 'Whether to apply selected styles',
  },
  {
    name: 'showFocusFootprint',
    type: 'boolean',
    required: false,
    description: 'Whether to show focus footprint',
  },
  {
    name: 'focusStrategy',
    type: 'string',
    enumValues: ['focusOnPreviousItem', 'focusOnClosestItem', 'focusOnSelectedItem'],
    required: false,
    description: 'Focus strategy enum value',
  },
  {
    name: 'epgStartTimeInSeconds',
    type: 'number',
    required: false,
    description: 'EPG start time in seconds',
  },
  {
    name: 'viewportWidth',
    type: 'number',
    required: false,
    description: 'Width of viewport for this row',
  },
  {
    name: 'canPeekInto',
    type: 'boolean',
    required: false,
    description: 'Whether to peek into the row',
  },
  {
    name: 'peekAheadHeight',
    type: 'number',
    required: false,
    description: 'Height to peek ahead in pixels',
  },
];

export const CollectionViewFocusSettingsFields: FieldDefinition[] = [
  {
    name: 'horizAnimSettings',
    type: 'string',
    enumValues: ['floating', 'fixed'],
    required: false,
    description: 'Horizontal animation style',
  },
  {
    name: 'canLongPress',
    type: 'boolean',
    required: false,
    description: 'Whether long press is enabled',
  },
  {
    name: 'vertAnimSettings',
    type: 'string',
    enumValues: ['fixed'],
    required: false,
    description: 'Vertical animation style',
  },
  {
    name: 'hideFocusIndicator',
    type: 'boolean',
    required: false,
    description: 'Whether to hide focus indicator',
  },
  {
    name: 'indicatorImageUri',
    type: 'string',
    required: false,
    description: 'URI for focus indicator image (e.g., "pkg:/assets/images/input-focusrect.9.png")',
  },
  {
    name: 'indicatorBlendColor',
    type: 'string',
    required: false,
    description: 'Blend color for focus indicator (hex color)',
  },
  {
    name: 'feedbackOffsets',
    type: 'array',
    required: false,
    description: 'Feedback offsets [left, top, right, bottom]',
  },
  {
    name: 'focusedScale',
    type: 'number',
    required: false,
    description: 'Scale factor when focused (e.g., 1.05)',
  },
];

export const CollectionViewHeaderSettingsFields: FieldDefinition[] = [
  {
    name: 'headerAppearance',
    type: 'string',
    enumValues: ['none', 'onTop', 'underneath'],
    required: false,
    description: 'Header appearance style',
  },
  {
    name: 'headerClass',
    type: 'string',
    required: false,
    description: 'Header class name',
  },
  {
    name: 'positionOffset',
    type: 'array',
    required: false,
    description: 'X, Y position offset [number, number]',
  },
  {
    name: 'height',
    type: 'number',
    required: false,
    description: 'Header height in pixels',
  },
  {
    name: 'labelOffset',
    type: 'array',
    required: false,
    description: 'X, Y offset for label within header [number, number]',
  },
  {
    name: 'fontKey',
    type: 'string',
    required: false,
    description: 'Font key reference (e.g., "~theme.fonts.text-regular-20")',
  },
  {
    name: 'textColor',
    type: 'string',
    required: false,
    description: 'Text color (hex or theme reference)',
  },
  {
    name: 'backgroundColor',
    type: 'string',
    required: false,
    description: 'Background color (hex or theme reference)',
  },
  {
    name: 'backgroundOpacity',
    type: 'number',
    required: false,
    description: 'Background opacity (0.0 to 1.0)',
  },
  {
    name: 'backgroundVisible',
    type: 'boolean',
    required: false,
    description: 'Whether background is visible',
  },
  {
    name: 'headerComponent',
    type: 'string',
    required: false,
    description: 'Component key for component-based headers',
  },
];

// Common SceneGraph Group fields (inherited by all nodes)
export const SceneGraphGroupFields: FieldDefinition[] = [
  {
    name: 'id',
    type: 'string',
    required: true,
    description: 'Unique node identifier',
  },
  {
    name: 'subType',
    type: 'string',
    enumValues: ['Poster', 'Rectangle', 'Group', 'Label', 'MaskGroup'],
    required: true,
    description: 'SceneGraph node type',
  },
  {
    name: 'opacity',
    type: 'number',
    required: true,
    description: 'Opacity (0.0 to 1.0)',
  },
  {
    name: 'visible',
    type: 'boolean',
    required: true,
    description: 'Visibility flag',
  },
  {
    name: 'translation',
    type: 'array',
    required: true,
    description: 'X, Y translation [number, number]',
  },
  {
    name: 'scale',
    type: 'array',
    required: true,
    description: 'X, Y scale factors [number, number]',
  },
  {
    name: 'rotation',
    type: 'number',
    required: true,
    description: 'Rotation angle in radians',
  },
  {
    name: 'scaleRotateCenter',
    type: 'array',
    required: true,
    description: 'Center point for scale/rotate [number, number]',
  },
  {
    name: 'clippingRect',
    type: 'array',
    required: false,
    description: 'Clipping rectangle [x, y, width, height]',
  },
  {
    name: 'childRenderOrder',
    type: 'string',
    required: false,
    description: 'Child render order',
  },
  {
    name: 'enableRenderTracking',
    type: 'boolean',
    required: false,
    description: 'Enable render tracking',
  },
  {
    name: 'inheritParentOpacity',
    type: 'boolean',
    required: false,
    description: 'Inherit parent opacity',
  },
  {
    name: 'inheritParentTransform',
    type: 'boolean',
    required: false,
    description: 'Inherit parent transform',
  },
  {
    name: 'muteAudioGuide',
    type: 'boolean',
    required: false,
    description: 'Mute audio guide',
  },
  {
    name: 'renderPass',
    type: 'number',
    required: false,
    description: 'Render pass number',
  },
  {
    name: 'renderTracking',
    type: 'string',
    required: false,
    description: 'Render tracking identifier',
  },
];

// Poster-specific fields
export const PosterFields: FieldDefinition[] = [
  ...SceneGraphGroupFields,
  {
    name: 'width',
    type: 'string',
    required: false,
    description: 'Poster width in pixels (number or string)',
  },
  {
    name: 'height',
    type: 'string',
    required: false,
    description: 'Poster height in pixels (number or string)',
  },
  {
    name: 'uri',
    type: 'string',
    required: false,
    description: 'Image URI (supports ${data.field} binding)',
  },
  {
    name: 'loadSync',
    type: 'boolean',
    required: false,
    description: 'Load image synchronously',
  },
  {
    name: 'loadDisplayMode',
    type: 'string',
    enumValues: ['noScale', 'scaleToFit', 'scaleToFill', 'scaleToZoom', 'limitSize'],
    required: false,
    description: 'Image scaling mode',
  },
  {
    name: 'loadWidth',
    type: 'string',
    required: false,
    description: 'Load width hint (number or string)',
  },
  {
    name: 'loadHeight',
    type: 'string',
    required: false,
    description: 'Load height hint (number or string)',
  },
  {
    name: 'loadStatus',
    type: 'string',
    enumValues: ['none', 'loading', 'ready', 'failed'],
    required: false,
    description: 'Read-only load status',
  },
  {
    name: 'bitmapWidth',
    type: 'number',
    required: false,
    description: 'Read-only bitmap width',
  },
  {
    name: 'bitmapHeight',
    type: 'number',
    required: false,
    description: 'Read-only bitmap height',
  },
  {
    name: 'bitmapMargins',
    type: 'object',
    required: false,
    description: 'Read-only bitmap margins {left, right, top, bottom}',
  },
  {
    name: 'blendColor',
    type: 'string',
    required: false,
    description: 'Blend color (hex)',
  },
  {
    name: 'failedBitmapUri',
    type: 'string',
    required: false,
    description: 'URI for failed load bitmap',
  },
  {
    name: 'failedBitmapOpacity',
    type: 'number',
    required: false,
    description: 'Opacity for failed bitmap',
  },
  {
    name: 'loadingBitmapUri',
    type: 'string',
    required: false,
    description: 'URI for loading bitmap',
  },
  {
    name: 'loadingBitmapOpacity',
    type: 'number',
    required: false,
    description: 'Opacity for loading bitmap',
  },
  {
    name: 'audioGuideText',
    type: 'string',
    required: false,
    description: 'Audio guide text',
  },
];

// Rectangle-specific fields
export const RectangleFields: FieldDefinition[] = [
  ...SceneGraphGroupFields,
  {
    name: 'width',
    type: 'string',
    required: true,
    description: 'Rectangle width in pixels (number or string)',
  },
  {
    name: 'height',
    type: 'string',
    required: true,
    description: 'Rectangle height in pixels (number or string)',
  },
  {
    name: 'color',
    type: 'string',
    required: true,
    description: 'Fill color (hex or theme reference)',
  },
  {
    name: 'blendingEnabled',
    type: 'boolean',
    required: true,
    description: 'Enable color blending',
  },
];

// Group-specific fields (just the common fields)
export const GroupFields: FieldDefinition[] = [...SceneGraphGroupFields];

// Label-specific fields
export const LabelFields: FieldDefinition[] = [
  ...SceneGraphGroupFields,
  {
    name: 'width',
    type: 'string',
    required: true,
    description: 'Label width in pixels (number or string)',
  },
  {
    name: 'height',
    type: 'string',
    required: true,
    description: 'Label height in pixels (number or string)',
  },
  {
    name: 'text',
    type: 'string',
    required: true,
    description: 'Label text (supports ${data.field} binding)',
  },
  {
    name: 'color',
    type: 'string',
    required: true,
    description: 'Text color (hex or theme reference)',
  },
  {
    name: 'font',
    type: 'string',
    required: false,
    description: 'Font specification (deprecated, use fontKey)',
  },
  {
    name: 'fontKey',
    type: 'string',
    required: false,
    description: 'Font key reference (e.g., "~theme.fonts.text-regular-20")',
  },
  {
    name: 'horizAlign',
    type: 'string',
    enumValues: ['left', 'center', 'right'],
    required: true,
    description: 'Horizontal alignment',
  },
  {
    name: 'vertAlign',
    type: 'string',
    enumValues: ['top', 'center', 'bottom'],
    required: true,
    description: 'Vertical alignment',
  },
  {
    name: 'wrap',
    type: 'boolean',
    required: true,
    description: 'Enable text wrapping',
  },
  {
    name: 'maxLines',
    type: 'number',
    required: true,
    description: 'Maximum number of lines',
  },
  {
    name: 'numLines',
    type: 'number',
    required: false,
    description: 'Read-only number of lines',
  },
  {
    name: 'ellipsizeOnBoundary',
    type: 'boolean',
    required: true,
    description: 'Ellipsize on word boundary',
  },
  {
    name: 'ellipsisText',
    type: 'string',
    required: true,
    description: 'Ellipsis text (e.g., "...")',
  },
  {
    name: 'isTextEllipsized',
    type: 'boolean',
    required: false,
    description: 'Read-only ellipsized flag',
  },
  {
    name: 'displayPartialLines',
    type: 'boolean',
    required: false,
    description: 'Display partial lines',
  },
  {
    name: 'leadingEllipsis',
    type: 'boolean',
    required: false,
    description: 'Show ellipsis at start',
  },
  {
    name: 'lineSpacing',
    type: 'number',
    required: false,
    description: 'Line spacing in pixels',
  },
  {
    name: 'truncateOnDelimiter',
    type: 'string',
    required: false,
    description: 'Delimiter for truncation',
  },
  {
    name: 'wordBreakChars',
    type: 'string',
    required: false,
    description: 'Characters that break words',
  },
  {
    name: 'monospacedDigits',
    type: 'boolean',
    required: false,
    description: 'Use monospaced digits',
  },
];

// MaskGroup-specific fields
export const MaskGroupFields: FieldDefinition[] = [
  ...SceneGraphGroupFields,
  {
    name: 'maskUri',
    type: 'string',
    required: false,
    description: 'URI for mask bitmap',
  },
  {
    name: 'maskBitmapWidth',
    type: 'number',
    required: false,
    description: 'Mask bitmap width',
  },
  {
    name: 'maskBitmapHeight',
    type: 'number',
    required: false,
    description: 'Mask bitmap height',
  },
  {
    name: 'maskOffset',
    type: 'array',
    required: false,
    description: 'Mask offset [x, y]',
  },
  {
    name: 'maskSize',
    type: 'array',
    required: false,
    description: 'Mask size [width, height]',
  },
];

/**
 * Gets field definitions for a specific SceneGraph node type
 */
export function getFieldsForSubType(subType: string): FieldDefinition[] {
  // Normalize subType to handle case-insensitive matching
  // Expected values: Poster, Rectangle, Group, Label, MaskGroup
  // Handle common variations: "label" -> "Label", "poster" -> "Poster", etc.
  const normalized = subType.toLowerCase();

  switch (normalized) {
    case 'poster':
      return PosterFields;
    case 'rectangle':
      return RectangleFields;
    case 'group':
      return GroupFields;
    case 'label':
      return LabelFields;
    case 'maskgroup':
      return MaskGroupFields;
    default:
      return SceneGraphGroupFields;
  }
}
