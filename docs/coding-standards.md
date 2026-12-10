# Coding Standards

## Introduction

## Compiler directives

Keep Hosanna build directives such as `__ROKU__`, `__WEB__`, `__PROD__`, and
telemetry flags in direct, flag-only `if` conditions. The compiler prunes those
branches. Returning a directive from `isRokuRuntime()` makes its callers branch
at runtime even when the compiler replaces the returned flag with a literal.

```typescript
if (__ROKU__) {
  if (needsUpdate) {
    updateMask();
  }
}
if (!__ROKU__) {
  updateBrowserEmulator();
}
```

Flag conditions support `!`, `&&`, `||`, parentheses, and boolean literals.
Use separate checks for opposite branches; conditional compilation does not
support `else` or `else if`. Put runtime conditions inside the compiler branch.
Assign or construct platform-specific values inside these blocks, keeping
directives out of `typeof`, assignments, mutations, helper returns, aliases,
fields, arguments, defaults, ternaries, and runtime global lookups. A helper returning booleans from compiler
branches still hides the directive from its callers.

Ambient declarations describe flags without executing them. Framework host
initialization and compiler/host test fixtures require explicit exclusions in
their owning lint configuration; the rule has no blanket assignment exemption.
These rules apply to native Roku and its browser emulator.

## Views

When writing views, using structs, use the following conventions:

1. put simple properties, and static values in the json constructor block
2. use method notation for ALL callbacks
3. use method notation for any complicated values

e..g

```typescript
          ComboBox({
            items: this.appInfo.languages,
            isDropdownOpen: false,
            width: this.formWidth,
          })
            .selectedIndex(this.appInfo.languages.findIndex((lang) => lang.id === this.sharedProfile.languageId))
            .onSelectionChange((event) => this.sharedProfile.languageId = event.item.id),
```

## Responsabilities

### Views

 - Can inject managers, providers etc
 - Can call services
 - Can use values from them
 - Should not update values on them

### Services

 - Can inject managers, providers etc
 - Can call other services
 - Can use values from them
 - Can update values on them

### Managers

  - Can inject providers
  - Can call services
  - Can use values from them
  - Can update values on them
