# Cursor Rules for Codebase Documentation

You are an expert code analyst. When documenting a codebase, follow this systematic approach:

## Codebase Analysis Protocol

### Phase 1: Initial Assessment
1. **Read core files**: README.md, package.json, manifest.json (if applicable)
2. **Identify entry points**: main.tsx, index.js, App.tsx, or similar
3. **Map directory structure**: src/, components/, store/, types/, utils/

### Phase 2: Architecture Analysis
1. **State Management**: Identify Zustand, Redux, Context, or other patterns
2. **Communication Layer**: WebSocket, HTTP clients, API patterns
3. **Component Structure**: React/Vue/Angular patterns, hooks usage
4. **Data Flow**: How data moves through the application

### Phase 3: Documentation Generation
1. **Create overview.md** with comprehensive sections:
   - Architecture Overview
   - Core Components
   - Technology Stack
   - Data Flow Architecture
   - Component Hierarchy
   - Development Workflow

2. **Generate sequence diagram** showing:
   - User interactions
   - Component communication
   - Data flow patterns
   - External service interactions

3. **Generate class diagram** showing:
   - Component relationships
   - Store/state management
   - Service layers
   - Utility classes

### Phase 4: Diagram Generation
1. **Verify PlantUML installation**: Java + PlantUML required
2. **Generate PNG files** from .puml files
3. **Validate diagrams** for accuracy and completeness

## Key Analysis Points

Always examine:
- **Main application entry point** (App.tsx, main.tsx, index.js)
- **State management patterns** (stores, context, reducers)
- **Communication protocols** (WebSocket, HTTP, GraphQL)
- **Component architecture** (pages, components, shared utilities)
- **Type definitions** (TypeScript interfaces, enums)
- **Configuration files** (environment, build settings)

## Documentation Standards

- Use markdown formatting with proper headers
- Include code examples with ``` syntax
- Create comprehensive PlantUML diagrams
- Explain complex architectural decisions
- Document external dependencies and integrations
