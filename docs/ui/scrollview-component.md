# ScrollView Component Documentation (New Version)

## Overview

This document describes the enhanced ScrollView component in the Hosanna UI framework. The ScrollView has been significantly improved with a new architecture that provides better performance and more reliable behavior. This document highlights the key architectural changes from the previous version.

## Component Purpose

The enhanced ScrollView is a composite view for displaying scrollable content with the following capabilities:

- **Vertical and horizontal scrolling** with customizable alignment
- **Animated scrolling** to bring focused elements into view
- **Focus navigation** and position restoration
- **Custom positioning** via callbacks and predefined positions
- **Viewport management** with configurable dimensions

## Key Architectural Changes

### 1. Renderer Translation Logic - The Core Difference

The most significant architectural change in the enhanced ScrollView is **which renderer changes its translation during scrolling**. This change fundamentally alters how the scrolling behavior works:

#### Original ScrollView (External Renderer Translation)

```typescript
// In ScrollView.ts
protected override createRenderer(): ISGNGroup {
  this.contentGroup = this.reserveRenderer('Group') as ISGNGroup;
  const group = this.reserveRenderer('Group') as ISGNGroup;
  this.contentGroup.appendChild(group);
  this.animator = new ViewAnimator(group); // Animates the EXTERNAL renderer
  return group;
}

animateToPosition(translation: [number, number], duration: number): void {
  // Animates the EXTERNAL renderer (this.renderer)
  this.animator.animateTo({ translation: translation }, duration);
  this._rendereredTranslation = translation;
}
```

#### Enhanced ScrollView (Internal Renderer Translation)

```typescript
// In ScrollView.ts (new version)
protected override createRenderer(): ISGNGroup {
  this.scrollableGroup = this.reserveRenderer('Group') as ISGNGroup;
  const group = this.reserveRenderer('Group') as ISGNGroup;
  this.scrollableGroup.appendChild(group);
  this.animator = new ViewAnimator(this.scrollableGroup); // Animates the INTERNAL renderer
  return group;
}

scrollTo(position: [number, number], duration: number): void {
  // Animates the INTERNAL renderer (this.scrollableGroup)
  this.animator.animateTo({ translation: position }, duration);
  this.currentScrollPosition = position;
}
```

### 2. Renderer Hierarchy Structure

#### Original ScrollView Structure

```
Parent View Renderer
└── contentGroup (external container)
    └── group (internal container - children are added here)
```

#### Enhanced ScrollView Structure

```
Parent View Renderer
└── scrollableGroup (internal container - animated during scrolling)
    └── group (external container - children are added here)
```

### 3. Position Calculation Differences

#### Original ScrollView

- Uses `this.renderer.translation` for position tracking
- Includes `viewportOriginPosition` in calculations
- Position calculations are relative to the external renderer

#### Enhanced ScrollView

- Uses `this.scrollableGroup.translation` for position tracking
- Removes `viewportOriginPosition` dependency
- Position calculations are relative to the internal renderer
- Introduces `currentScrollPosition` for tracking

### 4. Animation Method Changes

#### Original ScrollView

```typescript
animateToPosition(translation: [number, number], duration: number): void {
  // Absolute positioning relative to current renderer translation
  const rendererTranslation = this.renderer.translation;
  if (rendererTranslation[0] === translation[0] && rendererTranslation[1] === translation[1]) {
    // Already at target position
    return;
  }
  this.animator.animateTo({ translation: translation }, duration);
  this._rendereredTranslation = translation;
}
```

#### Enhanced ScrollView

```typescript
// New method with relative positioning
scrollTo(position: [number, number], duration: number): void {
  // Relative positioning - position is relative to current scroll position
  if (this.currentScrollPosition[0] === position[0] && this.currentScrollPosition[1] === position[1]) {
    return;
  }
  this.animator.animateTo({ translation: position }, duration);
  this.currentScrollPosition = position;
}

// Deprecated method for backward compatibility
animateToPosition(position: [number, number], duration: number): void {
  const renderedTranslation = this._rendereredTranslation;
  this.scrollTo([position[0] - renderedTranslation[0], position[1] - renderedTranslation[1]], duration);
}
```

## Benefits of Enhanced ScrollView Architecture

### 1. **Improved Performance**

- Internal renderer animation reduces the number of renderer updates
- More efficient SceneGraph node manipulation

### 2. **Better Position Tracking**

- `currentScrollPosition` provides more reliable position state
- Eliminates synchronization issues between `_rendereredTranslation` and actual renderer position

### 3. **Simplified Calculations**

- Removes `viewportOriginPosition` complexity
- More intuitive relative positioning with `scrollTo()` method

### 4. **Enhanced Maintainability**

- Clearer separation between external and internal renderer responsibilities
- More predictable animation behavior

## Component Properties

### Core Properties

- `autoScroll`: Enables/disables auto-scrolling to focused child
- `verticalAlignment`: Vertical alignment strategy (Top, Center, Bottom, Floating, None, Predefined, CustomPosition, CustomCallback)
- `horizontalAlignment`: Horizontal alignment strategy (Left, Center, Right, Floating, None, Predefined, CustomPosition, CustomCallback)
- `viewportWidth`/`viewportHeight`: Dimensions of the scrollable viewport
- `animationDuration`: Duration of scroll animations in milliseconds

### Custom Positioning

- `customPositionX`/`customPositionY`: Custom positions for all children
- `customVerticalPositionCallback`/`customHorizontalPositionCallback`: Callback functions for dynamic positioning
- `scrollToChild`: Specific child to scroll to

## Usage Examples

### Basic ScrollView Usage

```typescript
ScrollView([
  VGroup(items.map((item, index) => ProductCard(item)))
    .id('itemList')
    .itemSpacing(20),
])
  .viewportHeight(400)
  .verticalAlignment(ScrollVerticalAlignment.Center)
  .autoScroll(true);
```

### Custom Positioning

```typescript
ScrollView([content])
  .customVerticalPositionCallback((event) => {
    // Custom logic to calculate vertical position
    return event.focusTarget.calculatedHeight * 0.5;
  })
  .viewportWidth(800)
  .viewportHeight(600);
```

## Migration from Previous ScrollView Version

### Key Changes Required

1. **Animation Methods**: Use `scrollTo()` instead of `animateToPosition()` for relative positioning
2. **Position Tracking**: Use `currentScrollPosition` instead of `renderer.translation`
3. **Viewport Origin**: Remove `viewportOriginPosition` handling

### Backward Compatibility

The enhanced ScrollView maintains backward compatibility through:

- Deprecated `animateToPosition()` method that converts absolute positioning to relative
- Same public API structure as original ScrollView
- Identical alignment strategies and callback mechanisms

## Technical Implementation Details

### Renderer Lifecycle

1. **Creation**: Two renderers are created - external (`group`) and internal (`scrollableGroup`)
2. **Mounting**: Internal renderer is added to parent, external renderer contains children
3. **Animation**: Internal renderer's translation is animated during scrolling
4. **Cleanup**: Both renderers are properly released

### Focus Management

- Automatic scrolling to focused children when `autoScroll` is enabled
- Position restoration when navigating back to previously focused elements
- Pending focus event handling for deferred scrolling

### Position Calculation Strategies

Each alignment strategy (Top, Center, Bottom, etc.) has its own handler method that calculates the appropriate translation based on:

- Focused child bounds
- Viewport dimensions
- Current scroll position
- Custom positioning requirements

## Conclusion

The enhanced ScrollView represents a significant architectural improvement over the previous version. The key change from external to internal renderer translation provides better performance, more reliable position tracking, and simplified calculations while maintaining full backward compatibility.
This new architecture is more aligned with modern UI framework best practices and provides a more robust foundation for scrollable content management in the Hosanna UI framework.
