### **Node Pooling in Hosanna**

Node pooling in Hosanna is a key mechanism for efficient resource management, particularly for SceneGraph (SG) nodes. By reusing nodes, we avoid the overhead of frequent instantiation and destruction, reducing allocation work on Roku and in its browser emulator.

* * *

**Overview**
------------

The `NodePool` is a utility class that manages reusable SG nodes. Nodes are acquired from the pool when needed and returned to the pool when no longer in use. This approach:

*   Reduces memory allocation overhead.
*   Improves performance by minimizing expensive object creation.
*   Ensures smooth animations and user interactions by preallocating resources.

* * *

**Core Features**
-----------------

1.  **Dynamic Allocation**: Automatically creates nodes when the pool is empty.
2.  **Prepopulation**: Allows preloading the pool with a set number of nodes to avoid runtime delays.
3.  **Efficient Reuse**: Nodes are recycled and reused to minimize resource waste.
4.  **Integration with Views**: The `BaseView` class seamlessly integrates with the `NodePool` to manage the lifecycle of SG nodes.

* * *

**How to Use NodePool**
-----------------------

### 1\. **Prepopulate the Pool**

Preloading the pool with frequently used nodes during the app's launch sequence ensures they are available when needed.

#### Example: Prepopulating Nodes

```typescript
nodePool.prepopulate('Group', 20);      // Preload 20 Group nodes
nodePool.prepopulate('Rectangle', 15); // Preload 15 Rectangle nodes
nodePool.prepopulate('Label', 10);     // Preload 10 Label nodes
```

* * *

### 2\. **Reserve a Node**

To render a view or component, reserve a node from the pool. If the pool is empty, the `NodePool` automatically creates a new node.

#### Example: Reserving a Node

```typescript
const groupNode = nodePool.get('Group');
groupNode.translation = [100, 200]; // Set properties on the reserved node
```

* * *

### 3\. **Release a Node**

Once a node is no longer needed, return it to the pool for reuse.

#### Example: Releasing a Node

```typescript
nodePool.release(groupNode);
```

* * *

**Integrating NodePool with BaseView**
--------------------------------------

The `BaseView` class, which all Hosanna views extend, integrates seamlessly with `NodePool`. It reserves SG nodes for rendering and releases them back to the pool when no longer needed.

### Key Methods in `BaseView`

#### **Reserve Renderer**

This method reserves a renderer (an SG node) from the pool.

```typescript
protected reserveRenderer(subType: string): INativeRenderer {
  return this.nodePool.get<ISGNNode>(subType);
}
```

#### **Release primary renderer**

Releases `this.renderer` (the view’s primary SG node) back to the pool. Runs `onReleaseRenderer(renderer)` first for teardown (e.g. unobserve), then `nodePool.release`, then clears `this.renderer`. `onReleaseRenderer` is only invoked when `this.renderer` is defined.

```typescript
protected releaseRenderer(): void {
  const renderer = this.renderer;
  if (renderer === undefined) {
    return;
  }
  this.onReleaseRenderer(renderer);
  this.nodePool.release(renderer as ISGNNode);
  this.renderer = undefined;
}
```

#### **Release an extra pooled node**

For additional nodes reserved in `createRenderer` that are not `this.renderer` (e.g. wrapper groups), return each with:

```typescript
protected releasePooledNode(node: INativeRenderer): void {
  this.nodePool.release(node as ISGNNode);
}
```

* * *

### Example: Using NodePool in a View

```typescript
export class MyCustomView extends BaseView<any> {
  protected override createRenderer(): ISGNGroup {
    return this.reserveRenderer('Group') as ISGNGroup; // Primary node becomes this.renderer
  }

  protected override onReleaseRenderer(renderer: ISGNGroup): void {
    // Optional: unobserve / detach on `renderer` before pool release
  }

  // When unmounting, BaseView calls releaseRenderer() — do not pass the node in.
}
```

* * *

**Benefits of Node Pooling**
----------------------------

1.  **Improved Performance**:

    *   Reusing SG nodes reduces object creation overhead.
    *   Ensures smooth runtime performance, even with dynamic views or animations.
2.  **Memory Efficiency**:

    *   Recycling nodes helps prevent memory fragmentation and excessive garbage collection.
3.  **Reduced Latency**:

    *   Prepopulating nodes eliminates runtime delays caused by on-demand creation.
4.  **Streamlined Integration**:

    *   Views automatically manage node lifecycle through `BaseView`, reducing developer effort.

* * *

**App Launch Sequence**
-----------------------

Setting up the `NodePool` during the app's initialization ensures resources are ready for use when the application starts.

### Example: App Initialization with NodePool

```typescript
export class AppInitializer {
  public static initialize(): void {
    // Prepopulate frequently used nodes
    nodePool.prepopulate('Group', 30);
    nodePool.prepopulate('Rectangle', 20);
    nodePool.prepopulate('Label', 10);
  }
}
```

This setup ensures:

*   Smooth animations and transitions as resources are preloaded.
*   Dynamic views can quickly acquire nodes without delays.

* * *

**Conclusion**
--------------

Node pooling in Hosanna is a vital optimization strategy that:

*   Ensures efficient resource usage.
*   Reduces node creation on Roku and in its browser emulator.
*   Simplifies view management through seamless integration with `BaseView`.

Use the same pooling lifecycle in native Roku execution and browser emulation.
