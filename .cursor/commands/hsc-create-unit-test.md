Create Unit Test
Analyze selected TypeScript code and generate minimal Hosanna transpiler unit test setup for external testing environments. Extract types, class hierarchies, annotations, and dependencies to create HsTestFile configurations that emulate the code scenario with minimum required files.

**IMPORTANT:** The generated test code uses testing functions that do NOT exist in this project and will NOT run locally. The output is designed to be copied into external test environments (like Tantawowa Ltd) that have the full Hosanna testing infrastructure.

Focus on:
- TypeScript types, interfaces, classes, and their relationships
- Import/export dependencies and module structure
- Annotations, decorators, and special comments
- Function signatures and parameter types
- Class inheritance and method overrides
- Enum definitions and usage
- BrightScript constraint considerations (no native async/await, closures, etc.)

Generate output as inline text containing:
- Complete `it()` test block with descriptive name
- Array of `HsTestFile` objects with minimal but complete code
- Appropriate test runner call (see function signatures below)
- Expected output or diagnostic patterns
- Proper module setup with `// hs:no-module` in main.ts
- `ht_return([ht_testResult(...)]);` assertions

**Test Function Signatures (for reference):**
```typescript
// Test runner functions (NOT available in this project)
export async function transpileAndRunBrs(
  testFiles: HsTestFile[],
  expectedOutput?: string | Record<string, any>,
  verify = true,
  expectedDiagnosticRegex?: RegExp | RegExp[],
  generateReflectionData = false,
  configOverrides: Partial<HsConfig> = {},
  ignoreRuntimeErrors = false
): Promise<void>;

export async function transpileAndExpectBrsErrors(
  testFiles: HsTestFile[],
  expectedDiagnosticRegex?: RegExp | RegExp[],
  generateReflectionData = false,
  configOverrides: Partial<HsConfig> = {}
): Promise<void>;

// Test file class
export class HsTestFile {
  constructor(
    public path: string,
    contents: string,
    isRealFile: boolean = false,
    destinationPkgPath?: string
  );
}
```

Test Structure Template:
```
it('description of what the code does', async () => {
  await transpileAndRunBrs([
    new HsTestFile('source/main.ts',
      \`// hs:no-module
[minimal code to test the scenario]
function _main(){
  ht_return([
    ht_testResult(expression, expected_value)
  ]);
}\`),
    // Additional HsTestFile entries for dependencies
    new HsTestFile('source/dependency.ts',
      \`[minimal dependency code]\`)
  ], expected_output);
});
```

Include all necessary imports, type definitions, and supporting code Inside the virtual HsTestFiles. Prioritize minimal reproduction while maintaining type safety and BrightScript compatibility. Output should be directly copyable into external test environments.

@Grok: Use advanced code analysis to extract semantic meaning and generate comprehensive test scenarios for external testing environments.
