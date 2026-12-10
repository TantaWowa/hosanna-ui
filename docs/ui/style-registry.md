### **StyleRegistry.md**

**Style Registry Overview**
===========================

The `StyleRegistry` in `hosanna-ui` provides a centralized mechanism for managing and applying styles to views. It ensures that UI components can dynamically adapt their appearance based on state, configuration, or context. This document explains its purpose, structure, and usage.

* * *

**What is the Style Registry?**
-------------------------------

The `StyleRegistry`:

1.  **Centralizes Styling**: Consolidates style definitions and makes them accessible throughout the app.
2.  **Dynamic Styling**: Supports state-dependent styles such as `normal`, `focused`, `selected`, and `error`.
3.  **Efficient Application**: Optimizes styling by resolving and applying styles only when necessary.

* * *

**Core Concepts**
-----------------

### 1\. **Style Configuration**

A style configuration defines styles for various states of a component:

*   **`normal`**: Default styles for the component.
*   **`focused`**: Styles applied when the component is in focus.
*   **`selected`**: Styles applied when the component is selected.
*   **`error`**: Styles applied in error states.

#### Example Interface

```typescript
export interface IStatusConfigurableStyle {
  normal: IStyle[];
  focused?: { [overriddenComponentId: string]: any };
  selected?: { [overriddenComponentId: string]: any };
  error?: { [overriddenComponentId: string]: any };
  disabled?: { [overriddenComponentId: string]: any };
}
```

### 2\. **Style Resolution**

The `StyleRegistry` resolves styles by merging base styles with state-specific overrides.

* * *

**How It Works**
----------------

### 1\. **Initialization**

The `StyleRegistry` is initialized with a predefined style configuration, typically loaded from a JSON file. This configuration maps view IDs or types to their associated styles.

#### Example Configuration

```json
{
  "Button": {
    "normal": [
      { "backgroundColor": "#ffffff", "textColor": "#000000" }
    ],
    "focused": {
      "backgroundColor": "#ff0000"
    },
    "selected": {
      "backgroundColor": "#00ff00"
    }
  }
}
```

### 2\. **Style Retrieval**

Styles are retrieved based on the component's state (`normal`, `focused`, etc.) and its configuration.

#### Example Usage

```typescript
const styles = styleRegistry.getStylesForComponent('Button', 'focused');
```

### 3\. **Dynamic Updates**

The `StyleRegistry` integrates with the app's lifecycle to dynamically apply styles based on changes in state or focus.

* * *

**Key Components**
------------------

### **`StyleRegistry` Class**

#### **Purpose**

Manages the registration, resolution, and application of styles.

#### **Key Methods**

*   **`getStylesForComponent`**: Retrieves styles for a specific component and state.

    ```typescript
    getStylesForComponent(componentId: string, state: string): IStyle[] | undefined;
    ```

*   **`registerStyle`**: Registers a new style configuration for a component.

    ```typescript
    registerStyle(componentId: string, styleConfig: IStatusConfigurableStyle): void;
    ```

*   **`resolveStyles`**: Combines base styles with state-specific overrides.

    ```typescript
    resolveStyles(
      componentId: string,
      state: keyof IStatusConfigurableStyle
    ): IStyle[];
    ```


* * *

**How to Use the Style Registry**
---------------------------------

### 1\. **Setup**

Load a style configuration file during app initialization:

```typescript
const styleConfig = JSON.parse(fs.readFileSync('./styles.json', 'utf-8'));
styleRegistry.loadConfig(styleConfig);
```

### 2\. **Register Styles**

Register additional styles programmatically if needed:

```typescript
styleRegistry.registerStyle('CustomButton', {
  normal: [{ backgroundColor: '#dddddd' }],
  focused: { backgroundColor: '#0000ff' },
});
```

### 3\. **Apply Styles**

Retrieve styles dynamically based on state and apply them to a view:

```typescript
const styles = styleRegistry.getStylesForComponent('Button', 'focused');
applyStylesToView(view, styles);
```

* * *

**Testing**
-----------

The provided test file demonstrates how the `StyleRegistry` ensures correct behavior. Key test scenarios include:

### 1\. **Initialization and Retrieval**

Verifies that the registry correctly initializes with a configuration and retrieves the appropriate styles.

```typescript
it('should retrieve focused styles for Button', () => {
  const styles = styleRegistry.getStylesForComponent('Button', 'focused');
  expect(styles.backgroundColor).toBe('#ff0000');
});
```

### 2\. **Style Overrides**

Ensures state-specific overrides are correctly applied.

```typescript
it('should override normal styles with focused styles', () => {
  const resolvedStyles = styleRegistry.resolveStyles('Button', 'focused');
  expect(resolvedStyles.backgroundColor).toBe('#ff0000');
});
```

### 3\. **Dynamic Registration**

Tests dynamic style registration.

```typescript
it('should allow dynamic registration of new styles', () => {
  styleRegistry.registerStyle('NewButton', {
    normal: [{ backgroundColor: '#aaaaaa' }],
  });
  const styles = styleRegistry.getStylesForComponent('NewButton', 'normal');
  expect(styles.backgroundColor).toBe('#aaaaaa');
});
```

* * *

**Performance and Optimization**
--------------------------------

*   **Batch Resolution**: The `StyleRegistry` resolves styles in batches when possible, reducing redundant calculations.
*   **Memoization**: Frequently accessed styles are cached for faster retrieval.
*   **Integration with ViewManager**: Automatically updates styles for views when their state changes.

* * *

**Conclusion**
--------------

The `StyleRegistry` is a powerful tool for managing dynamic, state-based styles in `hosanna-ui`. It centralizes style definitions, simplifies retrieval, and ensures efficient application, enabling developers to focus on building high-quality UI components without worrying about manual styling complexities. ​​