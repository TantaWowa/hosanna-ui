# CollectionView API Completions Reference

This document provides comprehensive JSON schema information for CollectionView configurations and ViewFragment styles used in Hosanna UI. This is intended for IDE extension developers to implement code completion and validation.

## Table of Contents

1. [CollectionView Row Settings](#collectionview-row-settings)
2. [CollectionView Focus Settings](#collectionview-focus-settings)
3. [CollectionView Header Settings](#collectionview-header-settings)
4. [ViewFragment Style (IFragmentStyle)](#viewfragment-style-ifragmentstyle)
5. [SceneGraph Node Fields](#scenegraph-node-fields)
   - [Poster](#poster-isgnposter)
   - [Rectangle](#rectangle-isgnrectangle)
   - [Group](#group-isgngroup)
   - [Label](#label-isgnlabel)
   - [MaskGroup](#maskgroup-isgnmaskgroup)
6. [Mixed cell style keys (per-item)](#mixed-cell-style-keys-per-item)
7. [Updating This Document](#updating-this-document)

---

## CollectionView Row Settings

**Interface:** `ICollectionViewRowSettings`
**Location:** `src/hosanna-list/CollectionViewAPI.ts`

### Complete JSON Structure

```json
{
  "rowType": "string",
  "customViewType": "string",
  "height": 0,
  "contentOffset": [0, 0],
  "spacing": 0,
  "cellSize": [0, 0],
  "screenPosition": [0, 0],
  "cellSettingsKey": "string",
  "loadingCellStyleKey": "string",
  "useMixedCellStyleKeys": false,
  "headerSettings": {
    // See Header Settings section
  },
  "focusSettings": {
    // See Focus Settings section
  },
  "numCols": 0,
  "sectionHeader": false,
  "sectionName": "string",
  "parentSectionName": "string",
  "tabGroupName": "string",
  "parentTabGroupName": "string",
  "tabGroupSelector": false,
  "defaultSelectedTab": "string",
  "selectTriggers": ["string"],
  "supportsDynamicWidth": false,
  "isVariableWidth": false,
  "clippingRect": [0, 0, 0, 0],
  "showSelectedStyles": false,
  "showFocusFootprint": false,
  "focusStrategy": "focusOnPreviousItem" | "focusOnClosestItem" | "focusOnSelectedItem",
  "epgStartTimeInSeconds": 0,
  "viewportWidth": 0,
  "canPeekInto": false,
  "peekAheadHeight": 0
}
```

### Field Descriptions

| Field                   | Type                               | Description                                             | Required |
|-------------------------|------------------------------------|---------------------------------------------------------|----------|
| `rowType`               | `string`                           | Type of the row (e.g., "horizontal", "vertical")        | No       |
| `customViewType`        | `string`                           | Class name of custom view to use                        | No       |
| `height`                | `number`                           | Height of the row in pixels                             | No       |
| `contentOffset`         | `[number, number]`                 | X, Y offset for content within the row                  | No       |
| `spacing`               | `number`                           | Space between items in pixels                           | No       |
| `cellSize`              | `[number, number]`                 | Width, Height of each cell                              | No       |
| `screenPosition`        | `[number, number]`                 | X, Y position on screen for focused row                 | No       |
| `cellSettingsKey`       | `string`                           | Key for cell settings in style config                   | No       |
| `loadingCellStyleKey`   | `string`                           | Key for loading cell style                              | No       |
| `useMixedCellStyleKeys` | `boolean`                          | When `true`, each item may set `cellSettingsKey`; pool key is `item.cellSettingsKey ?? cellSettingsKey` (loading items still use `loadingCellStyleKey`) | No       |
| `headerSettings`        | `ICollectionViewHeaderSettings`    | Header configuration                                    | No       |
| `focusSettings`         | `ICollectionViewFocusSettings`     | Focus indicator configuration                           | No       |
| `numCols`               | `number`                           | Number of columns in the row                            | No       |
| `sectionHeader`         | `boolean`                          | Whether row is a section header                         | No       |
| `sectionName`           | `string`                           | Name of the section                                     | No       |
| `parentSectionName`     | `string`                           | Name of parent section                                  | No       |
| `tabGroupName`          | `string`                           | Name of tab group                                       | No       |
| `parentTabGroupName`    | `string`                           | Name of parent tab group                                | No       |
| `tabGroupSelector`      | `boolean`                          | Whether row is a tab group selector                     | No       |
| `defaultSelectedTab`    | `string`                           | Default selected tab name                               | No       |
| `selectTriggers`        | `string[]`                         | DSL triggers for selection                              | No       |
| `supportsDynamicWidth`  | `boolean`                          | Whether row supports dynamic width                      | No       |
| `isVariableWidth`       | `boolean`                          | Whether cells have variable widths (HorizontalRow only) | No       |
| `clippingRect`          | `[number, number, number, number]` | Clipping rectangle [x, y, width, height]                | No       |
| `showSelectedStyles`    | `boolean`                          | Whether to apply selected styles                        | No       |
| `showFocusFootprint`    | `boolean`                          | Whether to show focus footprint                         | No       |
| `focusStrategy`         | `string`                           | Focus strategy enum value                               | No       |
| `epgStartTimeInSeconds` | `number`                           | EPG start time in seconds                               | No       |
| `viewportWidth`         | `number`                           | Width of viewport for this row                          | No       |
| `canPeekInto`           | `boolean`                          | Whether to peek into the row                            | No       |
| `peekAheadHeight`       | `number`                           | Height to peek ahead in pixels                          | No       |

### Mixed cell style keys (per-item)

When `useMixedCellStyleKeys` is `true`, objects in the row’s `items` array may include an optional string field **`cellSettingsKey`**. That value selects which cell ViewFragment / style bucket `DynamicCell` uses for that index; if omitted, the row-level `cellSettingsKey` applies. Loading placeholder items still use `loadingCellStyleKey`.

End-user guide (row JSON, adapter examples, data-adapter reference): [collection-view-mixed-cell-style-keys.md](./ui/collection-view-mixed-cell-style-keys.md).

### Focus Strategy Values

- `"focusOnPreviousItem"` - Focus on the previously focused item
- `"focusOnClosestItem"` - Focus on the closest item to previous focus
- `"focusOnSelectedItem"` - Focus on the selected item

---

## CollectionView Focus Settings

**Interface:** `ICollectionViewFocusSettings`
**Location:** `src/hosanna-list/CollectionViewAPI.ts`

### Complete JSON Structure

```json
{
  "horizAnimSettings": "floating" | "fixed",
  "canLongPress": false,
  "vertAnimSettings": "fixed",
  "hideFocusIndicator": false,
  "indicatorImageUri": "string",
  "indicatorBlendColor": "string",
  "feedbackOffsets": [0, 0, 0, 0],
  "transitionType": "continuous" | "instant" | "startEnd",
  "focusedScale": 0
}
```

### Field Descriptions

| Field                 | Type                               | Description                                                                        | Required |
|-----------------------|------------------------------------|------------------------------------------------------------------------------------|----------|
| `horizAnimSettings`   | `"floating" \| "fixed"`            | Horizontal animation style                                                         | No       |
| `canLongPress`        | `boolean`                          | Whether long press is enabled                                                      | No       |
| `vertAnimSettings`    | `"fixed"`                          | Vertical animation style                                                           | No       |
| `hideFocusIndicator`  | `boolean`                          | Whether to hide focus indicator                                                    | No       |
| `indicatorImageUri`   | `string`                           | URI for focus indicator image (e.g., `"pkg:/assets/images/input-focusrect.9.png"`) | No       |
| `indicatorBlendColor` | `string`                           | Blend color for focus indicator (hex color)                                        | No       |
| `feedbackOffsets`     | `[number, number, number, number]` | Feedback offsets [left, top, right, bottom]                                        | No       |
| `transitionType`      | `"continuous" \| "instant" \| "startEnd"` | Shared focus-indicator movement. Defaults to the CollectionView setting, then `continuous` | No       |
| `focusedScale`        | `number`                           | Scale factor when focused (e.g., `1.05`)                                           | No       |

### Example Values

```json
{
  "horizAnimSettings": "floating",
  "canLongPress": true,
  "vertAnimSettings": "fixed",
  "hideFocusIndicator": false,
  "indicatorImageUri": "pkg:/assets/images/input-focusrect.9.png",
  "indicatorBlendColor": "#ffffff",
  "feedbackOffsets": [4, 4, -4, -4],
  "transitionType": "instant",
  "focusedScale": 1.05
}
```

---

## CollectionView Header Settings

**Interface:** `ICollectionViewHeaderSettings`
**Location:** `src/hosanna-list/CollectionViewAPI.ts`

### Complete JSON Structure

```json
{
  "headerAppearance": "none" | "onTop" | "underneath",
  "headerClass": "string",
  "positionOffset": [0, 0],
  "height": 0,
  "labelOffset": [0, 0],
  "fontKey": "string",
  "textColor": "string",
  "backgroundColor": "string",
  "backgroundOpacity": 0,
  "backgroundVisible": false,
  "headerComponent": "string"
}
```

### Field Descriptions

| Field               | Type                                | Description                                                 | Required |
|---------------------|-------------------------------------|-------------------------------------------------------------|----------|
| `headerAppearance`  | `"none" \| "onTop" \| "underneath"` | Header appearance style                                     | No       |
| `headerClass`       | `string`                            | Header class name                                           | No       |
| `positionOffset`    | `[number, number]`                  | X, Y position offset                                        | No       |
| `height`            | `number`                            | Header height in pixels                                     | No       |
| `labelOffset`       | `[number, number]`                  | X, Y offset for label within header                         | No       |
| `fontKey`           | `string`                            | Font key reference (e.g., `"~theme.fonts.text-regular-20"`) | No       |
| `textColor`         | `string`                            | Text color (hex or theme reference)                         | No       |
| `backgroundColor`   | `string`                            | Background color (hex or theme reference)                   | No       |
| `backgroundOpacity` | `number`                            | Background opacity (0.0 to 1.0)                             | No       |
| `backgroundVisible` | `boolean`                           | Whether background is visible                               | No       |
| `headerComponent`   | `string`                            | Component key for component-based headers                   | No       |

### Example Values

```json
{
  "headerAppearance": "onTop",
  "headerClass": "",
  "positionOffset": [0, 0],
  "height": 51,
  "labelOffset": [255, 0],
  "fontKey": "~theme.fonts.text-medium-24",
  "textColor": "#FFFFFF",
  "backgroundColor": "#000000",
  "backgroundOpacity": 0.8,
  "backgroundVisible": true,
  "headerComponent": ""
}
```

---

## ViewFragment Style (IFragmentStyle)

**Interface:** `IFragmentStyle` / `IViewFragmentStyle`
**Location:** `src/hosanna-ui/views/lib/AppConfig.ts`

### Complete JSON Structure

```json
{
  "isResolutionApplied": false,
  "$supportsDataMap": false,
  "id": "string",
  "width": 0,
  "height": 0,
  "views": {
    "base": [
      {
        "id": "string",
        "subType": "Poster" | "Rectangle" | "Group" | "Label" | "MaskGroup",
        // ... SceneGraph node fields (see below)
      }
    ],
    "normal": {
      "viewId": {
        // Override fields for normal state
      }
    },
    "focused": {
      "viewId": {
        // Override fields for focused state
      }
    },
    "disabled": {
      "viewId": {
        // Override fields for disabled state
      }
    },
    "selected": {
      "viewId": {
        // Override fields for selected state
      }
    }
  },
  "dataMap": {
    "view": {},
    "data": {},
    "fn": {}
  },
  "callbacks": {
    "onMount": ["string"],
    "onUnmount": ["string"],
    "onApplyViewStatus": ["string"],
    "onDataChange": ["string"],
    "onSpecificViewDataChange": ["string"]
  }
}
```

### Field Descriptions

| Field                 | Type                           | Description                                 | Required |
|-----------------------|--------------------------------|---------------------------------------------|----------|
| `isResolutionApplied` | `boolean`                      | Whether resolution scaling has been applied | No       |
| `$supportsDataMap`    | `boolean`                      | Whether fragment supports data mapping      | No       |
| `id`                  | `string`                       | Unique identifier for the fragment style    | No       |
| `width`               | `number`                       | Fragment width (for IViewFragmentStyle)     | No       |
| `height`              | `number`                       | Fragment height (for IViewFragmentStyle)    | No       |
| `views.base`          | `IFragmentChildViewStyle[]`    | Array of base view definitions              | Yes      |
| `views.normal`        | `IFragmentChildViewStyle`      | Normal state overrides                      | Yes      |
| `views.focused`       | `IFragmentChildViewStyle`      | Focused state overrides                     | No       |
| `views.disabled`      | `IFragmentChildViewStyle`      | Disabled state overrides                    | No       |
| `views.selected`      | `IFragmentChildViewStyle`      | Selected state overrides                    | No       |
| `dataMap`             | `IViewFragmentDataMap`         | Data mapping configuration                  | No       |
| `callbacks`           | `IViewFragmentCallbackNameMap` | Callback handler names                      | No       |

### Base View Structure

Each item in `views.base` must have:
- `id`: Unique identifier (string)
- `subType`: One of `"Poster"`, `"Rectangle"`, `"Group"`, `"Label"`, `"MaskGroup"`
- Additional fields based on the `subType` (see SceneGraph Node Fields below)

### State Overrides

State objects (`normal`, `focused`, `disabled`, `selected`) contain overrides keyed by view `id`. Only fields that differ from base need to be specified.

### Example Fragment Style

```json
{
  "$supportsDataMap": true,
  "width": 384,
  "height": 216,
  "views": {
    "base": [
      {
        "id": "poster",
        "subType": "Poster",
        "loadSync": true,
        "loadDisplayMode": "ScaleToFill",
        "loadWidth": "384",
        "loadHeight": "216",
        "width": "384",
        "height": "216",
        "uri": "${data.imageUrl}",
        "opacity": 0.8
      },
      {
        "id": "label",
        "subType": "Label",
        "text": "${data.title}",
        "fontKey": "~theme.fonts.text-regular-20",
        "color": "~theme.colors.white",
        "width": "384",
        "height": "36",
        "translation": [0, 180]
      }
    ],
    "normal": {
      "poster": {
        "opacity": 0.8
      },
      "label": {
        "fontKey": "~theme.fonts.text-regular-20",
        "color": "~theme.colors.white"
      }
    },
    "focused": {
      "poster": {
        "opacity": 1.0,
        "scale": [1.05, 1.05]
      },
      "label": {
        "fontKey": "~theme.fonts.text-bold-24",
        "color": "~theme.colors.red"
      }
    },
    "selected": {
      "poster": {
        "opacity": 0.9
      },
      "label": {
        "color": "~theme.colors.lightGrey"
      }
    }
  },
  "callbacks": {
    "onMount": ["logMountEvent"],
    "onDataChange": ["logDataChangeEvent"]
  }
}
```

---

## SceneGraph Node Fields

All SceneGraph nodes inherit from `ISGNNode` → `ISGNGroup` (except base nodes). Common fields are listed first, then node-specific fields.

### Common Base Fields (ISGNNode)

| Field       | Type      | Description                       |
|-------------|-----------|-----------------------------------|
| `id`        | `string`  | Unique node identifier (required) |
| `focusable` | `boolean` | Whether node can receive focus    |
| `change`    | `object`  | Change tracking object            |

### Common Group Fields (ISGNGroup)

All nodes below extend `ISGNGroup`, so they inherit these fields:

| Field                    | Type               | Description                              | Required |
|--------------------------|--------------------|------------------------------------------|----------|
| `opacity`                | `number`           | Opacity (0.0 to 1.0)                     | Yes      |
| `visible`                | `boolean`          | Visibility flag                          | Yes      |
| `translation`            | `[number, number]` | X, Y translation                         | Yes      |
| `scale`                  | `[number, number]` | X, Y scale factors                       | Yes      |
| `rotation`               | `number`           | Rotation angle in radians                | Yes      |
| `scaleRotateCenter`      | `[number, number]` | Center point for scale/rotate            | Yes      |
| `clippingRect`           | `number[]`         | Clipping rectangle [x, y, width, height] | No       |
| `childRenderOrder`       | `string`           | Child render order                       | No       |
| `enableRenderTracking`   | `boolean`          | Enable render tracking                   | No       |
| `inheritParentOpacity`   | `boolean`          | Inherit parent opacity                   | No       |
| `inheritParentTransform` | `boolean`          | Inherit parent transform                 | No       |
| `muteAudioGuide`         | `boolean`          | Mute audio guide                         | No       |
| `renderPass`             | `number`           | Render pass number                       | No       |
| `renderTracking`         | `string`           | Render tracking identifier               | No       |

---

### Poster (ISGNPoster)

**Interface:** `ISGNPoster extends ISGNGroup`
**Location:** `src/hosanna-bridge-targets/common/sg-api.ts`

#### Complete Field List

```json
{
  "id": "string",
  "subType": "Poster",
  "opacity": 1.0,
  "visible": true,
  "translation": [0, 0],
  "scale": [1.0, 1.0],
  "rotation": 0,
  "scaleRotateCenter": [0, 0],
  "clippingRect": [0, 0, 0, 0],
  "width": 0,
  "height": 0,
  "uri": "string",
  "loadSync": false,
  "loadDisplayMode": "noScale" | "scaleToFit" | "scaleToFill" | "scaleToZoom" | "limitSize",
  "loadWidth": 0,
  "loadHeight": 0,
  "loadStatus": "none" | "loading" | "ready" | "failed",
  "bitmapWidth": 0,
  "bitmapHeight": 0,
  "bitmapMargins": {
    "left": 0,
    "right": 0,
    "top": 0,
    "bottom": 0
  },
  "blendColor": "string",
  "failedBitmapUri": "string",
  "failedBitmapOpacity": 0,
  "loadingBitmapUri": "string",
  "loadingBitmapOpacity": 0,
  "audioGuideText": "string"
}
```

#### Field Descriptions

| Field                  | Type               | Description                                  | Required |
|------------------------|--------------------|----------------------------------------------|----------|
| `subType`              | `"Poster"`         | Must be `"Poster"`                           | Yes      |
| `width`                | `number \| string` | Poster width in pixels                       | No       |
| `height`               | `number \| string` | Poster height in pixels                      | No       |
| `uri`                  | `string`           | Image URI (supports `${data.field}` binding) | No       |
| `loadSync`             | `boolean`          | Load image synchronously                     | No       |
| `loadDisplayMode`      | `string`           | Image scaling mode                           | No       |
| `loadWidth`            | `number \| string` | Load width hint                              | No       |
| `loadHeight`           | `number \| string` | Load height hint                             | No       |
| `loadStatus`           | `string`           | Read-only load status                        | No       |
| `bitmapWidth`          | `number`           | Read-only bitmap width                       | No       |
| `bitmapHeight`         | `number`           | Read-only bitmap height                      | No       |
| `bitmapMargins`        | `object`           | Read-only bitmap margins                     | No       |
| `blendColor`           | `string`           | Blend color (hex)                            | No       |
| `failedBitmapUri`      | `string`           | URI for failed load bitmap                   | No       |
| `failedBitmapOpacity`  | `number`           | Opacity for failed bitmap                    | No       |
| `loadingBitmapUri`     | `string`           | URI for loading bitmap                       | No       |
| `loadingBitmapOpacity` | `number`           | Opacity for loading bitmap                   | No       |
| `audioGuideText`       | `string`           | Audio guide text                             | No       |

#### Load Display Mode Values

- `"noScale"` - No scaling
- `"scaleToFit"` - Scale to fit container
- `"scaleToFill"` - Scale to fill container
- `"scaleToZoom"` - Scale to zoom
- `"limitSize"` - Limit size

#### Example

```json
{
  "id": "poster",
  "subType": "Poster",
  "loadSync": true,
  "loadDisplayMode": "ScaleToFill",
  "loadWidth": "384",
  "loadHeight": "216",
  "width": "384",
  "height": "216",
  "scaleRotateCenter": [192, 108],
  "uri": "${data.imageUrl}",
  "scale": [1.0, 1.0],
  "opacity": 0.8,
  "translation": [0, 0]
}
```

---

### Rectangle (ISGNRectangle)

**Interface:** `ISGNRectangle extends ISGNGroup`
**Location:** `src/hosanna-bridge-targets/common/sg-api.ts`

#### Complete Field List

```json
{
  "id": "string",
  "subType": "Rectangle",
  "opacity": 1.0,
  "visible": true,
  "translation": [0, 0],
  "scale": [1.0, 1.0],
  "rotation": 0,
  "scaleRotateCenter": [0, 0],
  "clippingRect": [0, 0, 0, 0],
  "width": 0,
  "height": 0,
  "color": "string",
  "blendingEnabled": false
}
```

#### Field Descriptions

| Field             | Type               | Description                         | Required |
|-------------------|--------------------|-------------------------------------|----------|
| `subType`         | `"Rectangle"`      | Must be `"Rectangle"`               | Yes      |
| `width`           | `number \| string` | Rectangle width in pixels           | Yes      |
| `height`          | `number \| string` | Rectangle height in pixels          | Yes      |
| `color`           | `string`           | Fill color (hex or theme reference) | Yes      |
| `blendingEnabled` | `boolean`          | Enable color blending               | Yes      |

#### Example

```json
{
  "id": "background",
  "subType": "Rectangle",
  "width": 384,
  "height": 51,
  "color": "#000000",
  "blendingEnabled": false,
  "opacity": 0.5,
  "translation": [0, 0]
}
```

---

### Group (ISGNGroup)

**Interface:** `ISGNGroup extends ISGNNode`
**Location:** `src/hosanna-bridge-targets/common/sg-api.ts`

#### Complete Field List

```json
{
  "id": "string",
  "subType": "Group",
  "opacity": 1.0,
  "visible": true,
  "translation": [0, 0],
  "scale": [1.0, 1.0],
  "rotation": 0,
  "scaleRotateCenter": [0, 0],
  "clippingRect": [0, 0, 0, 0],
  "childRenderOrder": "string",
  "enableRenderTracking": false,
  "inheritParentOpacity": true,
  "inheritParentTransform": true,
  "muteAudioGuide": false,
  "renderPass": 0,
  "renderTracking": "string"
}
```

#### Field Descriptions

| Field     | Type      | Description       | Required |
|-----------|-----------|-------------------|----------|
| `subType` | `"Group"` | Must be `"Group"` | Yes      |

Groups are containers and inherit all base Group fields. They typically don't have additional fields beyond the common Group fields listed above.

#### Example

```json
{
  "id": "container",
  "subType": "Group",
  "opacity": 1.0,
  "visible": true,
  "translation": [0, 0],
  "scale": [1.0, 1.0],
  "rotation": 0,
  "scaleRotateCenter": [0, 0]
}
```

---

### Label (ISGNLabel)

**Interface:** `ISGNLabel extends ISGNLabelBase extends ISGNGroup`
**Location:** `src/hosanna-bridge-targets/common/sg-api.ts`

#### Complete Field List

```json
{
  "id": "string",
  "subType": "Label",
  "opacity": 1.0,
  "visible": true,
  "translation": [0, 0],
  "scale": [1.0, 1.0],
  "rotation": 0,
  "scaleRotateCenter": [0, 0],
  "clippingRect": [0, 0, 0, 0],
  "width": 0,
  "height": 0,
  "text": "string",
  "color": "string",
  "font": "string",
  "fontKey": "string",
  "horizAlign": "left" | "center" | "right",
  "vertAlign": "top" | "center" | "bottom",
  "wrap": false,
  "maxLines": 0,
  "numLines": 0,
  "ellipsizeOnBoundary": false,
  "ellipsisText": "string",
  "isTextEllipsized": false,
  "displayPartialLines": false,
  "leadingEllipsis": false,
  "lineSpacing": 0,
  "truncateOnDelimiter": "string",
  "wordBreakChars": "string",
  "monospacedDigits": false
}
```

#### Field Descriptions

| Field                 | Type               | Description                                                 | Required |
|-----------------------|--------------------|-------------------------------------------------------------|----------|
| `subType`             | `"Label"`          | Must be `"Label"`                                           | Yes      |
| `width`               | `number \| string` | Label width in pixels                                       | Yes      |
| `height`              | `number \| string` | Label height in pixels                                      | Yes      |
| `text`                | `string`           | Label text (supports `${data.field}` binding)               | Yes      |
| `color`               | `string`           | Text color (hex or theme reference)                         | Yes      |
| `font`                | `string`           | Font specification (deprecated, use `fontKey`)              | No       |
| `fontKey`             | `string`           | Font key reference (e.g., `"~theme.fonts.text-regular-20"`) | No       |
| `horizAlign`          | `string`           | Horizontal alignment                                        | Yes      |
| `vertAlign`           | `string`           | Vertical alignment                                          | Yes      |
| `wrap`                | `boolean`          | Enable text wrapping                                        | Yes      |
| `maxLines`            | `number`           | Maximum number of lines                                     | Yes      |
| `numLines`            | `number`           | Read-only number of lines                                   | No       |
| `ellipsizeOnBoundary` | `boolean`          | Ellipsize on word boundary                                  | Yes      |
| `ellipsisText`        | `string`           | Ellipsis text (e.g., `"..."`)                               | Yes      |
| `isTextEllipsized`    | `boolean`          | Read-only ellipsized flag                                   | No       |
| `displayPartialLines` | `boolean`          | Display partial lines                                       | No       |
| `leadingEllipsis`     | `boolean`          | Show ellipsis at start                                      | No       |
| `lineSpacing`         | `number`           | Line spacing in pixels                                      | No       |
| `truncateOnDelimiter` | `string`           | Delimiter for truncation                                    | No       |
| `wordBreakChars`      | `string`           | Characters that break words                                 | No       |
| `monospacedDigits`    | `boolean`          | Use monospaced digits                                       | No       |

#### Alignment Values

**Horizontal:**
- `"left"`
- `"center"`
- `"right"`

**Vertical:**
- `"top"`
- `"center"`
- `"bottom"`

#### Example

```json
{
  "id": "label",
  "subType": "Label",
  "text": "${data.title}",
  "fontKey": "~theme.fonts.text-regular-20",
  "color": "~theme.colors.white",
  "width": "384",
  "height": "36",
  "translation": [0, 180],
  "wrap": true,
  "maxLines": 2,
  "horizAlign": "left",
  "vertAlign": "top",
  "ellipsizeOnBoundary": true,
  "ellipsisText": "..."
}
```

---

### MaskGroup (ISGNMaskGroup)

**Interface:** `ISGNMaskGroup extends ISGNGroup`
**Location:** `src/hosanna-bridge-targets/common/sg-api.ts`

#### Complete Field List

```json
{
  "id": "string",
  "subType": "MaskGroup",
  "opacity": 1.0,
  "visible": true,
  "translation": [0, 0],
  "scale": [1.0, 1.0],
  "rotation": 0,
  "scaleRotateCenter": [0, 0],
  "clippingRect": [0, 0, 0, 0],
  "maskUri": "string",
  "maskBitmapWidth": 0,
  "maskBitmapHeight": 0,
  "maskOffset": [0, 0],
  "maskSize": [0, 0]
}
```

#### Field Descriptions

| Field              | Type               | Description               | Required |
|--------------------|--------------------|---------------------------|----------|
| `subType`          | `"MaskGroup"`      | Must be `"MaskGroup"`     | Yes      |
| `maskUri`          | `string`           | URI for mask bitmap       | No       |
| `maskBitmapWidth`  | `number`           | Mask bitmap width         | No       |
| `maskBitmapHeight` | `number`           | Mask bitmap height        | No       |
| `maskOffset`       | `[number, number]` | Mask offset [x, y]        | No       |
| `maskSize`         | `[number, number]` | Mask size [width, height] | No       |

#### Example

```json
{
  "id": "maskedGroup",
  "subType": "MaskGroup",
  "maskUri": "pkg:/assets/images/mask.png",
  "maskBitmapWidth": 384,
  "maskBitmapHeight": 216,
  "maskOffset": [0, 0],
  "maskSize": [384, 216],
  "opacity": 1.0,
  "visible": true,
  "translation": [0, 0]
}
```

---

## Data Binding Syntax

ViewFragment styles support dynamic data binding using `${data.field}` syntax:

- `${data.fieldName}` - Binds to data object field
- `${data.fieldName$RES$}` - Binds with resolution suffix substitution
- `~theme.colors.colorName` - References theme color
- `~theme.fonts.fontName` - References theme font

### Example Data Bindings

```json
{
  "uri": "${data.imageUrl}",
  "text": "${data.title}",
  "color": "~theme.colors.white",
  "fontKey": "~theme.fonts.text-regular-20"
}
```

---

## Callback Configuration

ViewFragment styles can define callbacks that are invoked at specific lifecycle events:

```json
{
  "callbacks": {
    "onMount": ["handlerName1", "handlerName2"],
    "onUnmount": ["handlerName"],
    "onApplyViewStatus": ["handlerName"],
    "onDataChange": ["handlerName"],
    "onSpecificViewDataChange": ["handlerName"]
  }
}
```

Callback handler names must be registered with the `ViewFragmentProvider` or `RowCallbacksProvider`.

---

## Updating This Document

This document should be updated whenever:

1. **New fields are added** to CollectionView row settings, focus settings, or header settings
2. **New SceneGraph node types** are added or existing node fields change
3. **IFragmentStyle interface** changes or new state types are added
4. **New data binding syntax** or features are introduced

### How to Update

1. **Locate the source files:**
   - CollectionView APIs: `src/hosanna-list/CollectionViewAPI.ts`
   - Fragment styles: `src/hosanna-ui/views/lib/AppConfig.ts`
   - SceneGraph APIs: `src/hosanna-bridge-targets/common/sg-api.ts`

2. **Check interface definitions:**
   - Look for `export interface ICollectionViewRowSettings`
   - Look for `export interface ICollectionViewFocusSettings`
   - Look for `export interface ICollectionViewHeaderSettings`
   - Look for `export interface IFragmentStyle` / `IViewFragmentStyle`
   - Look for `export interface ISGNPoster`, `ISGNRectangle`, `ISGNGroup`, `ISGNLabel`, `ISGNMaskGroup`

3. **Update the relevant sections:**
   - Add new fields to the JSON structure
   - Add field descriptions to the table
   - Update examples if needed
   - Document new enum values or allowed values

4. **Verify completeness:**
   - Ensure all fields from the TypeScript interfaces are documented
   - Check that field types match (note: some fields accept both `number` and `string` in JSON)
   - Verify examples are valid JSON

5. **Test with real examples:**
   - Check `assets/meta/app.config.json` for real-world examples
   - Review `rigs/src/hosanna-ui-examples/rigs/views/FragmentViewRig.ts` for programmatic examples
   - Check `.vscode/json.code-snippets` for snippet examples

### Key Files to Reference

- **CollectionView API:** `src/hosanna-list/CollectionViewAPI.ts` (lines 668-781)
- **Fragment Styles:** `src/hosanna-ui/views/lib/AppConfig.ts` (lines 85-113)
- **SceneGraph APIs:** `src/hosanna-bridge-targets/common/sg-api.ts`
  - Poster: lines 3703-3738
  - Rectangle: lines 3811-3820
  - Group: lines 3367-3396
  - Label: lines 3441-3486
  - MaskGroup: lines 3561-3572
- **Example Config:** `assets/meta/app.config.json` (lines 4129-4291)
- **Code Snippets:** `.vscode/json.code-snippets`

### Notes for Extension Developers

- **Field Types:** Many fields accept both `number` and `string` types in JSON (e.g., `width: "384"` or `width: 384`)
- **Required vs Optional:** Required fields are marked in tables, but JSON validation should be lenient
- **Theme References:** Fields like `fontKey` and `color` support theme references (`~theme.*`) which should be validated separately
- **Data Bindings:** Fields supporting `${data.field}` syntax should allow any string value
- **State Overrides:** Only fields that differ from base need to be specified in state objects (`normal`, `focused`, etc.)
- **Inheritance:** All SceneGraph nodes inherit from `ISGNGroup`, so common fields are available on all node types

---

## Version History

- **Initial Version:** Created from Hosanna UI codebase analysis
- **Last Updated:** [Update this when making changes]
