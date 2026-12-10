# Test Utilities

This file contains utility functions to help write tests for the Hosanna UI framework.

## Platform Module Mocking

When writing tests, you may encounter module resolution errors related to platform-specific modules that don't exist in the web test environment. The `mockPlatformModules()` utility function handles this automatically.

### Usage

**IMPORTANT**: This function must be called at the very top of your test file, before any other imports.

```typescript
/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Mock platform modules before any other imports
import { mockPlatformModules } from '../lib/test-utils';
mockPlatformModules();

// Then your regular imports:
import { describe, it, expect, vi } from 'vitest';
import { YourComponent } from './YourComponent';
```

### What It Mocks

The utility automatically mocks these platform modules:

- `@hs-platform/PlatformTaskAppInitializer`
- `@hs-platform/PlatformAppInitializer`
- `../../hosanna-ui/async/AsyncApi.ts` (including `AsyncCommandState`, `IAsyncCommand`, `IAsyncEvent`)

### Why This Is Needed

These modules are imported transitively by various parts of the framework (like `AsyncManager.ts`), but they don't exist in the web test environment. Without mocking them, tests will fail with module resolution errors.

The utility provides complete mocks that include commonly used exports like enums and interfaces, so your tests can import and use them normally.

### Example Test File

```typescript
/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Mock platform modules before any other imports
import { mockPlatformModules } from '../lib/test-utils';
mockPlatformModules();

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { YourComponent } from './YourComponent';

describe('YourComponent', () => {
  beforeEach(() => {
    // Your test setup
  });

  it('should work correctly', () => {
    // Your test
    expect(true).toBe(true);
  });
});
```

### Benefits

- **Cleaner test files**: No need to repeat the same mocking code
- **Easier maintenance**: Centralized mocking logic
- **Consistent behavior**: All tests use the same mocking approach
- **Reduced errors**: Less chance of forgetting to mock required modules

### When to Use

Use this utility in any test file that:
- Imports from `hosanna-ui` modules
- Tests components that use dependency injection
- Encounters platform module resolution errors
- Tests async functionality

### Troubleshooting

If you still get module resolution errors:

1. Make sure `mockPlatformModules()` is called before any other imports
2. Check that the import path to `test-utils` is correct
3. Verify that the function is being called (you can add a console.log to confirm)
4. Check if there are additional platform modules that need mocking
