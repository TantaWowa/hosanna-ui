import { Emitter } from './Emitter';
import { ViewIR, GenerationMode } from '../struct-generator';
import { OutputLocator } from '../OutputLocator';
import { getHosannaSrcAlias } from '../generation-utils';
import { renderImports } from '../import-utils';
import { generateSourceMapMappings } from '../source-map-generator';

export class TypesEmitter implements Emitter {
  emit(ir: ViewIR, locator: OutputLocator, options: { mode: GenerationMode }): Array<{ path: string; contents: string }> {
    const rootProjectPath = locator.getConfig().namespaces.app;
    const stateFields = ir.stateFields.map(f => `    ${f.name}?: ${f.type};`).join('\n');
    const setters = ir.stateFields.map(f => `  ${f.name}(${f.name}: ${f.type}): this;`).join('\n');

    const usesGenericsInState = ir.typeParams.length > 0 && ir.stateFields.some(f => {
      return ir.typeParams.some(tp => f.type.includes(tp));
    });

    const baseStateInterfaceName = ir.parent?.baseStateInterfaceName || 'ViewState';
    // Only apply parent type args to base state interface for known generic state interfaces
    const shouldApplyParentTypeArgs = !usesGenericsInState && ir.parent?.parentTypeArgs?.length &&
      baseStateInterfaceName.includes('MultiStateControl');
    const baseStateInterface = shouldApplyParentTypeArgs && ir.parent?.parentTypeArgs
      ? `${baseStateInterfaceName}<${ir.parent.parentTypeArgs.join(', ')}>`
      : baseStateInterfaceName;

    // Extract parameter names for use in return types (e.g., 'T', 'R' from 'T extends Foo', 'R extends Bar')
    const typeParamNames = ir.typeParams.map(tp => tp.split(' ')[0]);

    // Get alias for ViewStruct import
    const viewStructAlias = getHosannaSrcAlias(rootProjectPath, './src/hosanna-ui/views/lib/view-api');

    // Generate import statements using the new system, filtering out ViewStruct and ViewState since they're imported above
    const filteredImports = new Map(ir.usedImports);
    filteredImports.delete('ViewStruct');
    filteredImports.delete('ViewState');
    const importLines = renderImports(filteredImports, rootProjectPath, ir.sourceAbsPath, ir.exportedTypes);

    const interfaceName = `${ir.viewName}State${usesGenericsInState ? `<${ir.typeParams.join(', ')}>` : ''}`;

    const dts = `/* eslint-disable */
/* AUTO-GENERATED TYPES ONLY for editor UX */
import { ViewStruct, ViewState } from "${viewStructAlias}";
${importLines.join('\n')}

export interface ${interfaceName} extends ${baseStateInterface} {
${stateFields}
}

export class ${ir.viewName}ViewStruct${ir.typeParams.length ? `<${ir.typeParams.join(', ')}>` : `<T extends ${interfaceName} = ${interfaceName}>`} extends ${ir.parent ? ir.parent.baseStructClassName + '<T>' : 'ViewStruct<' + (ir.typeParams.length ? interfaceName : 'T') + '>'} {
  __viewClassName: "${ir.className}";
${setters}
  createHosannaView(): any;
}

export function ${ir.viewName}${ir.typeParams.length ? `<${ir.typeParams.join(', ')}>` : ''}(${ir.isAggregate ? `children: ViewStruct<ViewState>[]` : `state?: ${interfaceName}`}): ${ir.viewName}ViewStruct${ir.parent?.parentTypeArgs?.length ? `<${ir.parent.parentTypeArgs.join(', ')}>` : ir.typeParams.length ? `<${typeParamNames.join(', ')}>` : `<${interfaceName}>`};

export { ${ir.viewName}ViewStruct as ${ir.viewName}Struct };
`;

    const sourceMapResult = generateSourceMapMappings(ir, dts);
    const map = JSON.stringify({
      version: 3,
      file: `${ir.viewName}-generated-struct.d.ts`,
      sourceRoot: '',
      sources: [ir.sourceAbsPath],
      names: sourceMapResult.names,
      mappings: sourceMapResult.mappings
    }, null, 2);

    return [
      { path: locator.getTypesPath(ir), contents: dts },
      { path: locator.getMapPath(ir), contents: map }
    ];
  }
}
