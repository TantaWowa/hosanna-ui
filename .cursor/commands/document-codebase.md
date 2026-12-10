# Cursor Rules for Codebase Documentation

You are an expert code analyst. When documenting a specific component, feature, or aspect of the Hosanna UI codebase, follow this targeted approach:

## Usage
`/hosanna-ui/document-codebase [topic/component]`

Examples:
- `/hosanna-ui/document-codebase remote-debugging`
- `/hosanna-ui/document-codebase collection-view`
- `/hosanna-ui/document-codebase state-management`
- `/hosanna-ui/document-codebase scene-graph`

Document Roku as the only application platform. Describe `web` and `browser` as
Roku emulation for development and testing.

## Documentation Protocol

### Phase 1: Topic Analysis
1. **Identify the specific component/feature** from the user's request
2. **Search codebase** for relevant files, classes, interfaces, and implementations
3. **Analyze dependencies** and relationships with other components
4. **Review existing documentation** in docs/ folder and README files

### Phase 2: Deep Dive Research
1. **Examine implementation details**:
   - Core classes and interfaces
   - State management patterns
   - Communication protocols
   - Configuration options

2. **Analyze usage patterns**:
   - How the component is used in the codebase
   - Integration points with other features
   - Common configuration scenarios

3. **Review platform-specific implementations** (roku and emulated web)

### Phase 3: Documentation Creation
1. **Create focused documentation** in `docs/[topic].md` with sections:
   - Overview and Purpose
   - Architecture & Design
   - API Reference (if applicable)
   - Usage Examples
   - Configuration Options
   - Platform-specific Notes
   - Troubleshooting/Common Issues

2. **Generate diagrams** (when appropriate):
   - Component relationship diagrams
   - Data flow diagrams
   - Sequence diagrams for complex interactions

3. **Include code examples** from the actual codebase

### Phase 4: Save & Validate
1. **Save documentation** to `docs/[topic].md`
2. **Ensure proper formatting** with markdown headers, code blocks, and links
3. **Add cross-references** to related documentation
4. **Update main docs/README.md** if this is a major component

## Hosanna UI Framework Context

When documenting components, always consider:

### Framework-Specific Analysis Points
- **SceneGraph API bindings** (sg-api.ts files on Roku and in its browser emulator)
- **View lifecycle** and rendering patterns
- **State management** (@state, @layoutState decorators)
- **IOC injection** (@inject patterns)
- **Platform-specific implementations** (Roku/web)
- **SceneGraph node mappings** (@sgField decorators)
- **Animation system** (HosannaViewAnimator usage)

### Native Roku and browser-emulator compatibility
- **API consistency** on Roku and in its browser emulator
- **Platform-specific features** and limitations
- **Bridge target differences** (hosanna-bridge-targets/)
- **Testing patterns** (prepareUITestEnv, mocking strategies)

## Documentation Standards

- **Save to docs/[topic].md** with kebab-case naming
- Use markdown formatting with proper headers (# ## ###)
- Include **real code examples** from the codebase
- Document **platform differences** clearly
- Explain **decorator usage** and patterns
- Include **troubleshooting sections** for common issues
- Add **cross-references** to related components
- Use **consistent terminology** (View, Renderer, SceneGraph, etc.)
