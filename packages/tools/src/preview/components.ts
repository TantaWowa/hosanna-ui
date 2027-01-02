import { posix } from 'node:path';
import SGParser from 'brighterscript/dist/parser/SGParser';
import type { SGNode, SGToken } from 'brighterscript/dist/parser/SGTypes';
import { strFromU8, type Unzipped } from 'fflate';
import { type PreviewCompiler, type Script } from './compiler';
import { PreviewCompileError } from './diagnostics';

export interface ComponentSource {
  text: string;
  bodies: SGToken[];
}

interface ElementSpec {
  type: string;
  attributes: Record<string, string>;
  children: ElementSpec[];
}

// The Roku XML reader preserves literal line breaks as well as &#xA;.
function attribute(value: string): string {
  const entities = new Map([
    ['amp', '&'],
    ['lt', '<'],
    ['gt', '>'],
    ['quot', '"'],
    ['apos', "'"],
  ]);
  return value.replace(/&(amp|lt|gt|quot|apos|#(?:x[\da-fA-F]+|\d+));/g, (match, name: string) => {
    if (!name.startsWith('#')) return entities.get(name)!;
    const code = Number(name.slice(1).replace(/^x/, '0x'));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : match;
  });
}

function element(node: SGNode, qualify: (name: string) => string): ElementSpec {
  return {
    type: qualify(node.tag.text),
    attributes: Object.fromEntries(node.attributes.map(a => [a.key.text.toLowerCase(), attribute(a.value.text)])),
    children: node.children.map(child => element(child, qualify)),
  };
}

export function compileComponents(
  files: Unzipped,
  compiler: PreviewCompiler,
  namespace?: string,
  workspace?: ReadonlyMap<string, string>,
  originalXml?: ReadonlyMap<string, ComponentSource>
) {
  const components = new Map<string, string>();
  const paths = new Map<string, string | undefined>();
  for (const path of Object.keys(files)) {
    const lower = path.toLowerCase();
    paths.set(lower, paths.has(lower) ? undefined : path);
  }

  const declarations = new Map<string, { path: string; original: string; component: SGParser['ast']['component'] }>();
  for (const [path, data] of Object.entries(files)) {
    if (!/^components\/.*\.xml$/i.test(path)) continue;
    const parser = new SGParser();
    // Normalize before parsing so CR-only CDATA is recognized and XML line numbers stay intact.
    const original = strFromU8(data);
    parser.parse(path, original.replace(/\r\n?/g, '\n'));
    const c = parser.ast.component;
    if (!c?.name || parser.diagnostics.length) {
      const issue = parser.diagnostics[0];
      throw new PreviewCompileError(
        { path, source: original, url: workspace?.get(path) },
        issue?.message ?? 'Missing component',
        issue?.range
      );
    }
    const name = c.name.toLowerCase();
    if (declarations.has(name)) throw Error(path + ': Duplicate component ' + name);
    declarations.set(name, { path, original, component: c });
  }
  const qualify = (name: string) => (namespace && declarations.has(name.toLowerCase()) ? namespace + ':' + name : name);
  const bases = new Map<string, string>();
  for (const { path, original, component: c } of declarations.values()) {
    const name = qualify(c.name).toLowerCase();
    const scripts: Script[] = [];
    const imports = new Set<string>();
    const saved = originalXml?.get(path);
    let bodyIndex = 0;
    for (const script of c.scripts) {
      if (script.uri) {
        const key = /^pkg:\//i.test(script.uri)
          ? script.uri.replace(/^pkg:\/+/i, '')
          : posix.join(posix.dirname(path), script.uri);
        const resolved = Object.hasOwn(files, key) ? key : paths.get(key.toLowerCase());
        if (!resolved) {
          const issue = paths.has(key.toLowerCase()) ? 'Ambiguous script ' : 'Missing script ';
          throw Error(path + ': ' + issue + key);
        }
        // Only external scripts share a file identity. Each CDATA block still contributes its own declarations.
        if (!imports.has(resolved)) {
          imports.add(resolved);
          scripts.push({ path: resolved, source: strFromU8(files[resolved]), url: workspace?.get(resolved) });
        }
      }
      if (script.cdata) {
        const source = script.cdata.text.replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '');
        const body = saved?.bodies[bodyIndex++];
        const unchanged = !saved || body?.text.replace(/\r\n?/g, '\n') === script.cdata.text;
        const { line, character } = (body && unchanged ? body : script.cdata).range.start;
        const prefix = '\n'.repeat(line) + ' '.repeat(character + '<![CDATA['.length);
        scripts.push({
          path,
          original: unchanged && saved ? saved.text : original,
          source: prefix + source,
          url: unchanged ? workspace?.get(path) : undefined,
        });
      }
    }
    const space = compiler.bind(scripts, { name: c.name, fields: c.api?.fields.map(f => f.id) ?? [] });
    const spec = {
      name: c.name,
      base: qualify(c.extends),
      namespace,
      initialFocus: c.getAttributeValue('initialFocus'),
      children: c.children?.children.map(child => element(child, qualify)) ?? [],
      fields:
        c.api?.fields.map(f => ({
          name: f.id.toLowerCase(),
          type: f.type,
          alias: f.alias,
          value: f.value === undefined ? undefined : attribute(f.value),
          onChange: f.onChange,
          alwaysNotify: f.alwaysNotify?.toLowerCase() === 'true',
        })) ?? [],
      methods: c.api?.functions.map(f => f.name.toLowerCase()) ?? [],
    };
    bases.set(name, spec.base.toLowerCase());
    components.set(name, '{spec:' + JSON.stringify(spec) + ',bind:' + space.code + '}');
  }
  for (const name of bases.keys()) {
    const visited = new Set<string>();
    for (let current = name; bases.has(current); current = bases.get(current)!) {
      if (visited.has(current)) throw Error('Cyclic component inheritance: ' + current);
      visited.add(current);
    }
  }
  return {
    count: components.size,
    code: '{' + Array.from(components, ([k, v]) => '[' + JSON.stringify(k) + ']:' + v).join(',') + '}',
  };
}
