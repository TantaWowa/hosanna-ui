# Add Maintenance Documentation

Generate and maintain living documentation files that help AI agents understand the codebase architecture and available features. These documents are critical for:

- **Feature discovery**: Identify if features already exist before implementing new ones
- **Architecture reuse**: Identify existing patterns and abstractions to leverage
- **Refactoring guidance**: Understand system boundaries and dependencies
- **Code maintenance**: Keep documentation in sync with implementation changes

## Usage

```
/add-maintenance-docs
/add-maintenance-docs update
/add-maintenance-docs architecture
/add-maintenance-docs features
```

## Protocol

### Phase 1: Locate or Create Documents

1. **Check for existing documents**:
   - `.cursor/rules/architecture.mdc`
   - `.cursor/rules/features.mdc`
   - `.cursor/rules/maintenance.mdc`

2. **If documents don't exist**, create them following the templates below.

3. **If documents exist**, review and update them based on current codebase state.

### Phase 2: Analyze Codebase

For **architecture.mdc**, analyze:
- Core modules and their responsibilities
- Key abstractions (base classes, interfaces, patterns)
- Dependency flow and module boundaries
- Platform-specific architecture splits
- State management patterns
- IOC/DI container structure
- Build and transpilation pipeline

For **features.mdc**, analyze:
- User-facing features and capabilities
- Framework APIs and their purposes
- Component library inventory
- Utility functions and services
- Configuration options
- Debug/development tools

### Phase 3: Document Creation/Update

#### architecture.mdc Template

```markdown
---
description: |
  Living architecture documentation for AI agents. Describes system structure,
  key abstractions, and architectural decisions. Consult before adding new
  patterns or modifying system boundaries.
globs:
  - "**/*"
alwaysApply: false
---

# Architecture Overview

## System Layers
<!-- High-level description of architectural layers -->

## Core Modules
<!-- List each major module with 1-2 line description -->
- `module-name/`: Purpose and responsibility

## Key Abstractions
<!-- Base classes, interfaces, patterns that should be reused -->
- **AbstractionName**: What it does, when to use/extend it

## Data Flow
<!-- How data moves through the system -->

## Platform Architecture
<!-- Platform-specific concerns, bridge patterns -->

## State Management
<!-- How state is managed, key patterns -->

## Dependency Injection
<!-- IOC patterns, key services -->

## Build Pipeline
<!-- Transpilation, bundling, platform targets -->

## Extension Points
<!-- Where and how to add new functionality -->

## Anti-patterns
<!-- What NOT to do, common mistakes to avoid -->
```

#### features.mdc Template

```markdown
---
description: |
  Living feature inventory for AI agents. Lists available features, APIs,
  and capabilities. Check here before implementing to avoid duplication.
globs:
  - "**/*"
alwaysApply: false
---

# Feature Inventory

## Core Features
<!-- Primary features the framework provides -->
- **FeatureName**: Brief description, key files/classes

## View Components
<!-- Available UI components -->
| Component | Location | Purpose |
|-----------|----------|---------|
| ComponentName | `path/to/file` | What it does |

## Services
<!-- Available services and utilities -->
- **ServiceName**: What it provides, how to use

## APIs
<!-- Public APIs and their purposes -->

## Configuration
<!-- Configurable options and where they live -->

## Debug Tools
<!-- Development and debugging features -->

## Planned/In-Progress
<!-- Features being worked on to avoid conflicts -->

## Deprecated
<!-- Features being phased out, what to use instead -->
```

### Phase 4: Create/Update maintenance.mdc

Ensure `.cursor/rules/maintenance.mdc` exists with `alwaysApply: true`. This rule instructs all agents to:
1. Check architecture.mdc and features.mdc before development work
2. Update these documents when making significant changes
3. Use existing patterns and features rather than creating duplicates

### Phase 5: Validate

1. Ensure all three files exist and are properly formatted
2. Verify frontmatter YAML is valid
3. Confirm maintenance.mdc has `alwaysApply: true`
4. Check that architecture and features docs reflect current codebase state

## Output

After running this command, the agent should have:
- Created or updated `.cursor/rules/architecture.mdc`
- Created or updated `.cursor/rules/features.mdc`
- Created or updated `.cursor/rules/maintenance.mdc`
- Provided a summary of what was documented

## Maintenance Cadence

These documents should be updated:
- **Immediately**: When adding new features, components, or architectural changes
- **Periodically**: Review for accuracy during major refactoring
- **On discovery**: When finding undocumented features or patterns
