Here is a detailed developer overview of the `hosanna-ui` framework, based on the provided code files and their relationships:

* * *

**Hosanna-UI Developer Overview**
=================================

`hosanna-ui` is a modern, declarative UI framework inspired by concepts from SwiftUI. It is designed to create responsive, dynamic applications with minimal manual updates, focusing on performance and developer productivity. The framework manages UI updates efficiently by bundling changes and only creating or updating views when necessary.

* * *

**Core Concepts**
-----------------

### 1\. **View State**

At the heart of a `hosanna-ui` app is the **View State**, which defines the data and properties required for rendering a view. Each view is tied to a specific state, and any changes to the state trigger updates to the corresponding view or its children.

*   **Example from `SimpleViewState`:**

    ```typescript
    export interface SimpleViewState extends ViewState {
      name?: string;
      isActive?: boolean;
      count?: number;
    }
    ```

    Here, `SimpleViewState` extends the base `ViewState`, inheriting core functionality while adding specific properties like `name` and `isActive`.

### 2\. **View Structs**

Views in `hosanna-ui` are either **structural** or **rendered**:

*   **Structural Views** describe the hierarchy and relationships between components. These views override `getViews()` to define their structure.
*   **Rendered Views** are tied directly to the platform's native renderer, overriding `getRenderer()` to return a platform-specific implementation.

* * *

### 3\. **View Lifecycle**

The lifecycle of views is managed centrally by the `BaseApp` and the `ViewManager`, ensuring efficient updates and consistency:

*   **Creation**: Views are created when the app initializes or when explicitly defined.
*   **Updates**: Only necessary updates are applied, bundling state changes to minimize redundant operations.
*   **Destruction**: Views are released when no longer needed, conserving resources.

* * *

### 4\. **How Hosanna-UI Works**

`hosanna-ui` operates like a game engine:

*   The **`BaseApp`** manages the app's main loop, ticking at a specified FPS (frames per second).
*   The **`ViewManager`** processes updates for dirty views and invalidated layouts.
*   The **Focus Manager** handles focus changes and ensures the correct view receives user input.

* * *

### 5\. **Key Components**

#### **BaseApp**

The `BaseApp` orchestrates the application's lifecycle. It initializes dependencies, sets up the scene, and manages the main loop:

*   **Key Methods:**

    *   `begin()`: Starts the app and initializes the scene.
    *   `startLoop()`: Begins the main update loop.
    *   `tick()`: Processes system services, timers, and view updates.

    **Example**:

    ```typescript
    this.viewManager._tick(this.framesThisSecond);
    this.focusManager._tick();
    ```


#### **ViewManager**

The `ViewManager` tracks dirty views (state changes) and invalid layouts, processing them during each tick:

*   **Key Responsibilities**:
    *   `invalidateViewState(view)`: Marks a view as dirty.
    *   `invalidateViewLayout(view)`: Marks a view's layout as invalid.
    *   `_tick()`: Processes all invalid views.

* * *

**Types of Views**
------------------

### 1\. **Structural Views**

These define the hierarchical structure of UI elements. They override the `getViews()` method to describe child views dynamically.

#### Example: `Button.ts`

The `Button` component uses a `ViewStruct` to describe its structure, enabling efficient rendering and updates.

```typescript
protected override getViews(): ViewStruct<any>[] {
  return [
    Label()
      .text(this.text)
      .size(200, 50)
      .color(this.isActive ? '#00ff00' : '#ff0000'),
  ];
}
```

### 2\. **Rendered Views**

Rendered views directly interact with the platform's native renderer. They override `getRenderer()` to return an instance of `ISGNode` or similar platform-specific objects.

#### Example: `Label.ts`

The `Label` component uses `getRenderer()` to return a platform-native renderer.

```typescript
protected override getRenderer(): ISGNode {
  const labelNode = CreateObject("roSGNode", "Label");
  labelNode.text = this.text;
  return labelNode;
}
```

* * *

**Focus Management**
--------------------

The focus system ensures that user input is directed to the correct view:

*   **Focus Resolution**: Views can respond to focus requests and determine the next focusable child.
*   **Key Events**: The focus manager processes key events, delegating them to the appropriate views.

* * *

**Performance Optimization**
----------------------------

`hosanna-ui` minimizes overhead by:

1.  **Bundling Updates**: State changes are processed in batches, reducing redundant updates.
2.  **Efficient Rendering**: Views are only created or updated when necessary, and destroyed views are recycled for reuse.
3.  **Declarative State Management**: Developers declare the desired state, and `hosanna-ui` handles the rendering.

* * *

**Examples**
------------

### **Button Component**

The `Button` is a structural view, defined using a `ViewStruct`:

```typescript
export class Button extends BaseView<ButtonState> {
  protected override getViews(): ViewStruct<any>[] {
    return [
      Label().text(this.text).size(200, 50).color(this.isActive ? '#00ff00' : '#ff0000'),
    ];
  }
}
```

### **Label Component**

The `Label` is a rendered view, interacting directly with the platform renderer:

```typescript
protected override getRenderer(): ISGNode {
  const labelNode = CreateObject("roSGNode", "Label");
  labelNode.text = this.text;
  return labelNode;
}
```

* * *

**Developer Workflow**
----------------------

1.  **Define State**: Create a state interface for your view, extending `ViewState`.

2.  **Implement the View**:

    *   Use `getViews()` for structural views.
    *   Use `getRenderer()` for rendered views.
3.  **Manage Updates**: Let `BaseApp` and `ViewManager` handle state changes and focus events automatically.

4.  **Optimize Performance**: Ensure views are structured efficiently and avoid unnecessary updates.


* * *

This documentation should give your developer a comprehensive understanding of how `hosanna-ui` works and how to create, manage, and optimize views effectively. For further exploration, refer to the provided files like `Button.ts`, `Label.ts`, and `BaseApp.ts` for practical examples. ​​

## View lifecycle

The lifecycle of views in `hosanna-ui` is managed centrally by the `BaseApp` and the `ViewManager`. This ensures that views are created, updated, and destroyed efficiently, minimizing redundant operations and conserving resources.

Mount/Unmount:
	•	These are for views entering or leaving the live view hierarchy.
	•	onMount initializes everything needed to render the view and integrate it into its parent.
	•	onUnmount fully cleans up the view and its relationships but doesn’t destroy reusable resources like its internal state or renderer if they are to be hibernated.
	2.	Hibernate/Wake:
	•	These are for temporarily deactivating or reactivating views (e.g., tab controllers or hidden views).
	•	hibernateView releases heavy resources (like native renderers) but preserves enough state to quickly reinitialize.
	•	wakeView restores these resources without rebuilding the entire view structure.
	3.	Dynamic Updates:
	•	For dynamically changing child views (e.g., adding/removing rows in a list), ensure you have a robust reconciliation process that tracks what’s already rendered vs. what’s new.


  ## notes on addchild/addSubview



    /**
     * this.addSubView(currentView);
     * getViews() GROUP
     *   VRGOUP(id: menuGroup)
     *
     * SUbviews: currentView
     *     /**
     * this.addSubView(currentView, this);
     * getViews() GROUP([
     *     VRGOUP(id: menuGroup)
     *   ]),
     *   currentView
     *
     * SUbviews: currentView
     * this.addSubView(currentView, menuGroup);
     *
     * getViews() GROUP([
     *     VRGOUP(id: menuGroup)([
     *       currentView
     *     ])
     *   ]),
     *
     * SUbviews: currentView
     *
     * menuGroup.addSubView(currentView, menuGroup);
     *
     * getViews() GROUP([
     *     VRGOUP(id: menuGroup)([
     *       currentView
     *     ] {subviews: [currentView]})
     *   ]),
     *
     * SUbviews: []

     */