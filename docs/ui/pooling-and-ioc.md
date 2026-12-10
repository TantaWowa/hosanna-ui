### **Pooling and IoC in Hosanna**

Hosanna provides a robust infrastructure for managing reusable resources and services efficiently. Two core mechanisms enable this functionality:

1.  **Instance Pool**: A pool for managing reusable objects like views, components, and other resources.
2.  **IoC Container (Inversion of Control)**: A dependency injection framework for registering and resolving services in a decoupled and platform-agnostic manner.

Additionally, Hosanna supports platform-specific app initialization sequences for populating the IoC container with services, managers, and components tailored to the target platform (e.g., Roku or Web).

* * *

**Instance Pool**
-----------------

The `InstancePool` is a central mechanism for managing reusable instances of objects. It ensures:

*   Objects are reused where possible to minimize memory allocation overhead.
*   Released objects are returned to the pool for future use.

### **Key Features**

*   **Acquire and Release**: Manage object lifecycle efficiently.
*   **Prepopulation**: Initialize the pool with a set number of instances.
*   **Monitoring**: Inspect the pool's current state.

### **Core Methods**

#### 1\. **`get(className, clazz)`**

Acquires an instance of the specified class from the pool or creates a new one if none are available.

```typescript
const instance = instancePool.get('Button', Button);
```

#### 2\. **`release(item)`**

Releases an instance back into the pool for reuse.

```typescript
instancePool.release(buttonInstance);
```

#### 3\. **`prepopulate(className, clazz, count)`**

Prepopulates the pool with a specified number of instances.

```typescript
instancePool.prepopulate('Button', Button, 5);
```

#### 4\. **`getPoolCounts()`**

Returns the number of free and total instances for each class in the pool.

```typescript
const counts = instancePool.getPoolCounts();
console.log(counts);
```

### **Example Workflow**

```typescript
// Prepopulate the pool
instancePool.prepopulate('Button', Button, 10);

// Acquire a button instance
const button = instancePool.get('Button', Button);

// Release the button instance
instancePool.release(button);
```

### **Tests**

*   **Acquisition**: Verifies that instances are acquired correctly.
*   **Release**: Ensures instances are returned to the pool.
*   **Prepopulation**: Validates that the pool can be prepopulated with a specific number of instances.

* * *

**IoC Container**
-----------------

The `IoCContainer` facilitates dependency injection by allowing you to register and resolve services. This promotes decoupled, testable, and maintainable code.

### **Key Features**

*   **Service Registration**: Define services and their implementations.
*   **Service Resolution**: Retrieve services on demand.
*   **Platform Independence**: Populate the container with platform-specific services during initialization.

### **Core Methods**

#### 1\. **`register(key, service)`**

Registers a service in the container.

```typescript
iocContainer.register('logger', LoggerService);
```

#### 2\. **`resolve(key)`**

Resolves a service by its key.

```typescript
const logger = iocContainer.resolve<LoggerService>('logger');
logger.log('Message');
```

* * *

**App Initialization**
----------------------

Hosanna uses platform-specific initializers to populate the IoC container with components, views, and managers specific to the target platform.

### **Example: WebAppInitializer**

The `WebAppInitializer` extends `BaseAppInitializer` and registers platform-specific services like `WebSystemService`, `RokuLogger`, and `WebFileSystem`.

#### Code Example:

```typescript
export class WebAppInitializer extends BaseAppInitializer {
  protected override getPlatformSpecificServices(): IOCServiceMap {
    return [
      { key: 'systemService', clazz: WebSystemService },
      { key: 'logger', clazz: RokuLogger },
      { key: 'fileSystem', clazz: WebFileSystem },
      { key: 'persistentStore', clazz: WebPersistentStore },
    ];
  }
}
```

### **Example: BaseApp**

The `BaseApp` class initializes the app, configures the IoC container, and starts the main loop.

#### Key Steps in Initialization:

1.  **Prepare the Scene**: Sets up the main scene for rendering.

    ```typescript
    this.prepareScene();
    ```

2.  **Configure IoC**: Calls the appropriate initializer (`WebAppInitializer` or `RokuAppInitializer`) based on the platform.

    ```typescript
    appInitializer.createIOCContainer();
    ```

3.  **Resolve Dependencies**: Resolves services like `viewManager`, `systemService`, and `focusManager`.

    ```typescript
    this.resolveIOCDependencies();
    ```

4.  **Launch the App**: Executes the app launch sequence and starts the main loop.

    ```typescript
    this.runAppLaunchSequence().then(() => this.startLoop());
    ```


* * *

**Pooling and IoC in Practice**
-------------------------------

### **Example Workflow**

#### 1\. **Prepopulate Instance Pools**

Before launching the app, prepopulate pools for frequently used components:

```typescript
instancePool.prepopulate('Button', Button, 20);
instancePool.prepopulate('Label', Label, 10);
```

#### 2\. **Initialize the IoC Container**

Use platform-specific initializers to register services:

```typescript
const appInitializer = new WebAppInitializer();
appInitializer.createIOCContainer();
```

#### 3\. **Resolve Dependencies**

Resolve required services during app launch:

```typescript
const systemService = iocContainer.resolve<ISystemService>('systemService');
```

#### 4\. **Manage Components**

Acquire and release reusable components as needed:

```typescript
const button = instancePool.get('Button', Button);
// Use the button
instancePool.release(button);
```

* * *

**Benefits**
------------

1.  **Efficiency**:

    *   Reuses resources to minimize memory and CPU usage.
    *   Ensures fast allocation and deallocation.
2.  **Flexibility**:

    *   Supports platform-specific customization through IoC.
    *   Easily integrates with various components and services.
3.  **Maintainability**:

    *   Promotes decoupled, testable code.
    *   Centralizes service and resource management.

* * *

Pooling reuses resources on Roku and in its browser emulator. IoC supplies the
appropriate device or emulation implementation through the same application API.
