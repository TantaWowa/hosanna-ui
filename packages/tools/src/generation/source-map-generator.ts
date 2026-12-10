import { SourceMapGenerator } from 'source-map';
import { ViewIR } from './struct-generator';

export interface SourceMapResult {
  mappings: string;
  names: string[];
}

export function generateSourceMapMappings(ir: ViewIR, generatedContent: string): SourceMapResult {
  const mappings: Array<{
    generated: { line: number; column: number };
    original: { line: number; column: number };
    source: string;
    name: string;
  }> = [];

  const lines = generatedContent.split('\n');

  // See docs/source-map-mappings.md for the rationale behind these mappings.
  // In short: map the export function token to the class declaration so IDEs jump to class from ViewName(...).
  // Fields and struct methods still map to their respective original property locations.

  // Do not add export function mapping; keep a single mapping for the view name to the class declaration

  // Add class declaration mapping so class jumps resolve to source (no name to avoid interfering with function name mapping)
  if (ir.classDeclarationLocation) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.includes(`export class ${ir.viewName}ViewStruct`)) {
        const generatedColumn = line.indexOf(`export class ${ir.viewName}ViewStruct`);
        mappings.push({
          generated: { line: i + 1, column: generatedColumn },
          original: {
            line: ir.classDeclarationLocation.line,
            column: ir.classDeclarationLocation.column
          },
          source: ir.sourceAbsPath,
          name: ir.viewName
        });
        break;
      }
    }
  }

  // Add export function mapping → point to class declaration; generated column should be at the function identifier
  if (ir.classDeclarationLocation) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.includes(`export function ${ir.viewName}(`)) {
        let generatedColumn = line.indexOf(`${ir.viewName}(`);
        if (generatedColumn < 0) {
          // Fallback: find the identifier alone
          generatedColumn = line.indexOf(ir.viewName);
        }
        mappings.push({
          generated: { line: i + 1, column: generatedColumn },
          original: { line: ir.classDeclarationLocation.line, column: ir.classDeclarationLocation.column },
          source: ir.sourceAbsPath,
          name: ir.viewName
        });
        break;
      }
    }
  }

  // Find and collect state interface field mappings
  let inStateInterface = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.includes(`export interface ${ir.viewName}State`)) {
      inStateInterface = true;
      continue;
    }

    if (inStateInterface && line.includes('}')) {
      inStateInterface = false;
      continue;
    }

    if (inStateInterface) {
      const trimmedLine = line.trim();
      if (trimmedLine.match(/^\w+\?:/)) {
        const fieldName = trimmedLine.split('?:')[0];
        const stateField = ir.stateFields.find(f => f.name === fieldName);
        if (stateField) {
          const generatedColumn = line.indexOf(fieldName);
          mappings.push({
            generated: { line: i + 1, column: generatedColumn },
            original: {
              line: stateField.sourceLocation.line,
              column: stateField.sourceLocation.column
            },
            source: ir.sourceAbsPath,
            name: fieldName
          });
        }
      }
    }
  }

  // Find and collect struct class method mappings
  let inStructClass = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.includes(`export class ${ir.viewName}ViewStruct`)) {
      inStructClass = true;
      continue;
    }

    if (inStructClass && line.includes('}')) {
      inStructClass = false;
      continue;
    }

    if (inStructClass) {
      const trimmedLine = line.trim();
      if (trimmedLine.match(/^\w+\(/)) {
        const methodName = trimmedLine.split('(')[0];
        const stateField = ir.stateFields.find(f => f.name === methodName);
        if (stateField) {
          const generatedColumn = line.indexOf(methodName);
          mappings.push({
            generated: { line: i + 1, column: generatedColumn },
            original: {
              line: stateField.sourceLocation.line,
              column: stateField.sourceLocation.column
            },
            source: ir.sourceAbsPath,
            name: methodName
          });
        }
      }
    }
  }

  // Sort mappings by generated position, but keep the view name mapping first
  mappings.sort((a, b) => {
    if (a.name === ir.viewName && b.name !== ir.viewName) return -1;
    if (b.name === ir.viewName && a.name !== ir.viewName) return 1;
    if (a.generated.line !== b.generated.line) {
      return a.generated.line - b.generated.line;
    }
    return a.generated.column - b.generated.column;
  });

  const generator = new SourceMapGenerator({
    file: `${ir.viewName}-generated-struct.d.ts`,
    sourceRoot: ''
  });

  for (const mapping of mappings) {
    generator.addMapping(mapping);
  }

  const map = generator.toJSON();
  return {
    mappings: map.mappings,
    names: map.names
  };
}
