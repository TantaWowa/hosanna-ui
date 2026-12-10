import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const rigPackageRoot = resolve(import.meta.dirname, '../../rigs');
const rigPackageRequire = createRequire(resolve(rigPackageRoot, 'package.json'));
const toolsPackageRoot = dirname(rigPackageRequire.resolve('@tantawowa/hosanna-tools/package.json'));
const toolsRoot = resolve(toolsPackageRoot, 'dist/support-tools/mcp-server');
const clientModule = await import(pathToFileURL(resolve(toolsRoot, 'client.js')).href);
const typesModule = await import(pathToFileURL(resolve(toolsRoot, 'types.js')).href);

export const { HosannaDebuggerClient } = clientModule;
export const { RemoteDebugCommand } = typesModule;
