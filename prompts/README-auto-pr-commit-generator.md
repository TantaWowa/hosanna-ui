### Hosanna UI Commit & PR Generators – Usage Guide

## Two Generator Options

### 1. Auto Commit Generator

- **Template**: `auto-commit-generator.mdc`
- **Purpose**: Automatically analyze git status and generate commit messages
- **When to use**: For quick, automatic commit message generation

#### Auto Usage:

```
Use prompts/auto-commit-generator.mdc
```

**That's it!** No additional input needed. The template automatically:

- Analyzes `git status` to determine staged vs unstaged files
- If staged files exist: generates message based ONLY on staged files
- If no staged files: generates message based on ALL modified files
- Analyzes file paths and changes to infer type, scope, and description

### 2. Auto PR Generator

- **Template**: `auto-pr-generator.mdc`
- **Purpose**: Generate PR titles and descriptions automatically
- **When to use**: When creating PRs or updating PR descriptions

#### PR Usage:

```
Use prompts/auto-pr-generator.mdc
```

**Automatic analysis includes:**

- Compares current branch against main
- Analyzes all commits in the branch
- Generates appropriate PR title and comprehensive description
- Includes file change statistics and technical analysis

## Examples

#### Auto Commit Example:

```
Use prompts/auto-commit-generator.mdc
```

**Output:**

1. **Primary Message**: `refactor(BaseView): simplify isInFocusChain to return _isInFocusChain directly`
2. **Alternatives**: 2-3 alternative phrasings with rationale
3. **File Analysis**: Summary of considered files

#### Auto PR Example:

```
Use prompts/auto-pr-generator.mdc
```

**Output:**

1. **PR Title**: `refactor(BaseView): enhance focus chain handling`
2. **PR Description**: Comprehensive description with changes, impact, and testing notes
3. **Technical Analysis**: Files changed, components affected, review focus areas

## Conventional Commit Format:

- **Format**: `type(scope): description`
- **Types**: feat, fix, refactor, test, docs, style, chore, perf, ci, revert
- **Scopes**: components, core, tools, docs, web, roku, sg, ioc, debug, tests
- **Description**: imperative mood, concise (<72 chars)

## Hosanna UI Patterns:

- Component changes: `refactor(BaseView): ...`
- Test additions: `test(components): ...`
- Documentation: `docs(core): ...`
- Bug fixes: `fix(CollectionView): ...`
- Features: `feat(FocusManager): ...`

The auto templates provide the most streamlined experience - just run the template and get high-quality, conventional commit messages and PR content instantly!
