import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { build, transform } from 'esbuild';
import { type Unzipped, strFromU8, unzipSync, zipSync } from 'fflate';
import { channelSnapshot, isChannelSource, isDebugFile } from './channel';
import { compileComponents } from './components';
import { compileLibraries } from './libraries';
import { PreviewCompiler } from './compiler';
import { PreviewSourceMap } from './source-map';
import { respondToPreview } from './http';
import { PreviewInputError, readStagedChannel, resolvePreviewInput } from './input';
import { hasPreviewSessionOptions, PreviewSession, type PreviewSessionOptions } from './session';

function errorPanel(id: string) {
  return `<style>
#brs-error{position:fixed;z-index:2147483647;inset:5vh 4vw auto;max-height:90vh;overflow:auto;box-sizing:border-box;
 padding:24px 30px;background:#10161f;color:#d3e1f3;border:1px solid #354459;border-top:4px solid #ff806c;
 border-radius:8px;box-shadow:0 12px 36px #0008;font:16px/1.5 ui-monospace,monospace}
#brs-error h1{font:600 15px system-ui;letter-spacing:.04em;color:#ff9282;margin:0 0 10px}
#brs-error output,#brs-error pre{display:block;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}
#brs-error output::first-line{font-size:21px;font-weight:600;color:white}
#brs-error details{margin-top:24px;padding-top:14px;border-top:1px solid #354459;color:#adbed4;font-size:14px}
#brs-error summary{cursor:pointer;width:fit-content}
</style>
<aside hidden id="brs-error" role="alert" data-preview="${id}"><h1>BrightScript runtime error</h1>
<output></output><details><summary>JavaScript stack</summary><pre></pre></details></aside>`;
}

function sdkSource() {
  const entry = 'hosanna-bridge-targets/web/preview/start.js';
  // Resolve the runtime from the tool installation, never from the selected
  // channel. The monorepo runs Tools from packages/tools or its packed copy.
  for (const root of ['../../../..', '../../../../..']) {
    const src = resolve(__dirname, root, 'src');
    const pkg = join(src, '../package.json');
    if (
      existsSync(join(src, entry)) &&
      existsSync(pkg) &&
      JSON.parse(readFileSync(pkg, 'utf8')).name === '@tantawowa/hosanna-ui'
    )
      return src;
  }
  try {
    const src = join(dirname(require.resolve('@tantawowa/hosanna-ui/package.json')), 'src');
    if (existsSync(join(src, entry))) return src;
  } catch {
    // Report the same actionable error for a missing or incompatible SDK.
  }
  throw new PreviewInputError('Run preview with the matching Hosanna UI SDK installed alongside Hosanna Tools.');
}

export function previewAssets(files: Unzipped, resources?: string) {
  const data = Object.fromEntries(
    Object.entries(files).filter(([path]) => !path.endsWith('/') && !isChannelSource(path) && !isDebugFile(path))
  );
  // Only explicitly supplied responses are available. No requests leave loopback.
  if (resources) {
    for (const [path, bytes] of Object.entries(unzipSync(readFileSync(resources)))) {
      if (path.endsWith('/')) continue;
      if (!/^https?\/[^/]+\//.test(path))
        throw Error('Expected http/host/path or https/host/path in resources: ' + path);
      if (!/\.map(?:[?#].*)?$/i.test(path)) data[path.replace('/', '://')] = bytes;
    }
  }
  const libraries = compileLibraries(data);
  function pack(sources: Iterable<string> = [], workspace?: ReadonlyMap<string, string>) {
    const urls = sources instanceof Set ? sources : new Set(sources);
    for (const path of Object.keys(data)) {
      if (Object.hasOwn(files, path) && isDebugFile(path, urls, workspace)) delete data[path];
    }
    // The snapshot must not change just because the editor launched it later.
    return zipSync(data, { level: 0, mtime: new Date(2000, 0, 1) });
  }
  return { pack, libraries };
}

type PreviewTiming = 'fast' | 'native';

export async function previewFiles(
  request = '.',
  resources?: string,
  debug = false,
  launch: Record<string, string> = {},
  timing: PreviewTiming = 'fast',
  simulator = false,
  sessionOptions?: PreviewSessionOptions
) {
  const query = new URLSearchParams(launch).toString();
  // Keep spaces unambiguous in both the ECP launch and browser URL.
  const search = query ? '?' + query.replaceAll('+', '%20') : '';
  const selected = resolvePreviewInput(request);
  const input = selected.path;
  const js = selected.kind === 'JavaScript';
  const standalone = selected.kind === 'BrightScript';
  const responses = resources && resolve(resources);
  const project =
    selected.kind === 'BrighterScript' || selected.kind === 'Roku project'
      ? await (await import('./project')).buildProject(input, responses)
      : undefined;
  const staged =
    selected.kind === 'staged' || selected.kind === 'generated BrightScript'
      ? readStagedChannel(input, responses)
      : project;
  if (js && resources) throw Error('Offline resources require BrightScript input');
  const archive = selected.kind === 'ZIP' ? readFileSync(input) : undefined;
  const files: Unzipped = js
    ? {}
    : standalone
      ? { 'source/main.brs': readFileSync(input) }
      : (staged?.files ?? unzipSync(archive!));
  // Only an explicitly selected standalone script can have a host sidecar.
  // Nothing inside a package or map can select another local file.
  if (standalone) {
    const sidecar = input + '.map';
    try {
      if (lstatSync(sidecar, { throwIfNoEntry: false })?.isFile()) files[basename(sidecar)] = readFileSync(sidecar);
    } catch {
      // An unreadable or disappearing map must not prevent the selected script from running.
    }
  }
  const scripts = Object.entries(files)
    .filter(([path]) => /^source\/.*\.brs$/i.test(path))
    .map(([path, data]) => ({
      path: standalone ? input : path,
      url: standalone ? pathToFileURL(input).href : staged?.workspace.get(path),
      source: strFromU8(data),
    }));
  // Type and operator rules belong to BrightScript. They don't depend on
  // whether a channel happens to open an roScreen or a SceneGraph screen.
  const sourceMap = js ? undefined : new PreviewSourceMap(debug);
  const compiler = new PreviewCompiler(files.manifest && strFromU8(files.manifest), true, sourceMap);
  const program = compiler.bind(scripts);
  const components = compileComponents(files, compiler, undefined, staged?.workspace, project?.originalXml);
  const { pack, libraries } = previewAssets(files, resources);
  const hasUI = program.names.has('runuserinterface');
  if (!js && !hasUI && !program.names.has('main'))
    throw new PreviewInputError('Expected RunUserInterface or Main in source/*.brs in ' + basename(input));
  // Only adapt the launch binding. Calls to Main from RunUserInterface still resolve to the declared Main.
  const bind = hasUI ? `R=>({main:(${program.code})(R).runuserinterface})` : program.code;
  const src = js ? undefined : sdkSource();
  const launchTiming = js || standalone ? 'fast' : timing;
  const app = `{debug:${debug},timing:${JSON.stringify(launchTiming)},bind:${bind},components:${components.code},libraries:${libraries.code}}`;
  // esbuild renames even nested parameters that shadow a bundled helper.
  // Transform the debug channel separately and put it first in the same
  // module. Its map starts at line one and ignores the following runtime.
  const channelCode = sourceMap?.debug
    ? await transform(
        sourceMap.entry(`function _channel(_inspect,_prepare,_watch,_register){\n${compiler.code}\nreturn ${app};}`),
        {
          sourcemap: 'external',
          sourcesContent: false,
        }
      )
    : undefined;
  const session = hasPreviewSessionOptions(sessionOptions)
    ? new PreviewSession({
        ...sessionOptions,
        resources: !js ? (sessionOptions?.resources ?? responses) : undefined,
      })
    : undefined;
  // A tab left open across a restart must not use a newer build's map.
  const previewId = js && !session ? undefined : randomUUID();
  const bridgeModule = join(__dirname, 'client-bridge');
  const bridgeConfig = session
    ? JSON.stringify({
        sessionId: session.sessionId,
        previewId,
        basePath: simulator ? '.' : '',
        reuseSession: session.reuseEnabled,
      })
    : undefined;
  const entry = js
    ? session
      ? `import {installJsSessionBridge} from ${JSON.stringify(bridgeModule)};
   import * as app from ${JSON.stringify(input)};
   const _hstSession = await installJsSessionBridge(${bridgeConfig});
   const exports={...app}; const main=exports.main??exports.default;
   if(typeof main==="function") await main(Object.fromEntries(new URLSearchParams(location.search)),document.querySelector("canvas"),_hstSession);`
      : `import * as app from ${JSON.stringify(input)};
   const exports={...app}; const main=exports.main??exports.default;
   if(typeof main==="function") await main(Object.fromEntries(new URLSearchParams(location.search)),document.querySelector("canvas"));`
    : `import {start} from "@hs-src/hosanna-bridge-targets/web/preview/start.js";
   ${session ? `import {createPreviewSessionClient,installBrsSessionBridge} from ${JSON.stringify(bridgeModule)};` : ''}
   ${session ? 'import {aa,nativeList,ro} from "@hs-src/hosanna-bridge-targets/web/preview/values.js";' : ''}
   ${session ? 'import {portBinding} from "@hs-src/hosanna-bridge-targets/web/preview/draw.js";' : ''}
   ${channelCode ? 'import {inspectionView,prepareCall} from "@hs-src/hosanna-bridge-targets/web/preview/values.js";' : ''}
   ${channelCode ? 'import {watch} from "@hs-src/hosanna-bridge-targets/web/preview/watch.js";' : ''}
   ${channelCode ? 'import {registerSpace} from "@hs-src/hosanna-bridge-targets/web/preview/scopes.js";' : ''}
   import {installDiagnostics} from "@hs-src/hosanna-bridge-targets/web/preview/diagnostics.js";
   ${channelCode ? '' : compiler.code}
   ${simulator ? 'import {mountSimulator} from "@hs-src/hosanna-bridge-targets/web/lib/device-preview/WebDevelopmentPreviewController";' : ''}
   const report = installDiagnostics();
   ${
     session
       ? `const _hstClient = await createPreviewSessionClient(${bridgeConfig});
   const _rawApp = ${channelCode ? '_channel(inspectionView(),prepareCall,watch,registerSpace)' : app};
   const _origBind = _rawApp.bind;
   const _wrappedApp = { ..._rawApp, bind(R) { installBrsSessionBridge(R, _hstClient, { aa, nativeList, ro, portBinding }); return _origBind(R); } };
   start(_wrappedApp${simulator ? ',mountSimulator' : ''}).catch(report);`
       : `start(${channelCode ? '_channel(inspectionView(),prepareCall,watch,registerSpace)' : app}${simulator ? ',mountSimulator' : ''}).catch(report);`
   }`;
  const inlineMap = channelCode ? undefined : sourceMap;
  const bundle = await build({
    absWorkingDir: src ?? process.cwd(),
    stdin: { contents: inlineMap?.entry(entry) ?? entry, resolveDir: src ?? process.cwd() },
    sourcemap: inlineMap ? 'linked' : false,
    sourcesContent: false,
    // Package assets come from the channel. There is no Vite project asset glob here.
    banner: js ? undefined : { js: (channelCode?.code ?? '') + 'import.meta.glob=()=>({});' },
    footer: channelCode ? { js: '//# sourceMappingURL=app.js.map' } : undefined,
    write: false,
    outfile: 'app.js',
    bundle: true,
    format: 'esm',
    metafile: true,

    alias: src ? { '@hs-src': src } : undefined,
    define: { __ROKU__: 'false', __DEV__: 'true', __PROD__: 'false', __TELEMETRY__: 'false' },
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } },
  });
  const code = bundle.outputFiles.find(file => file.path.endsWith('.js'))!;
  const css = bundle.outputFiles.find(file => file.path.endsWith('.css'));
  const map = channelCode?.map ?? bundle.outputFiles.find(file => file.path.endsWith('app.js.map'))?.text;
  const localMap =
    sourceMap && map ? await sourceMap.bundle(map, files, staged?.workspace, project?.maps) : undefined;
  // Keep the line index compact for large generated channels. Base64
  // also prevents a package path from being interpreted as markup.
  const frames = sourceMap?.backtrace
    ? '<script type="application/octet-stream" id="brs-frames">' +
      deflateRawSync(JSON.stringify(sourceMap.backtrace), { level: 1 }).toString('base64') +
      '</script>'
    : '';
  const html = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>Hosanna UI Roku preview</title>
${css ? `<link rel="stylesheet" href="${simulator ? '.' : ''}/app.css">` : ''}
<style>body{margin:0;background:black;color:white}canvas{display:block;width:min(100vw,177.7778vh);margin:auto}body>output{position:absolute;left:1em;top:1em;font:20px monospace;white-space:pre-wrap}</style>
<canvas width="1280" height="720"></canvas>${js ? '<output></output>' : errorPanel(previewId)}${frames}<script type="module" src="${simulator ? '.' : ''}/app.js"></script>`;
  const routes = new Map<string, [string, string | Uint8Array]>([
    ...(js ? [] : ['Regular', 'Bold']).map((weight): [string, [string, Uint8Array]] => {
      const path = '/assets/fonts/NotoSans_Condensed-' + weight + '.ttf';
      return [path, ['font/ttf', readFileSync(join(src, 'hosanna-bridge-targets/web', path))]];
    }),
    ['/', ['text/html', html]],
    ['/app.js', ['text/javascript', code.contents]],
  ]);
  if (css) routes.set('/app.css', ['text/css', css.contents]);
  if (localMap) routes.set('/app.js.map', ['application/json', localMap]);
  const originals = new Set(sourceMap?.scopes.keys());
  routes.set('/assets.zip', ['application/zip', pack(originals, staged?.workspace)]);
  const channel =
    staged || archive
      ? channelSnapshot({
          selected,
          files,
          archive,
          originals,
          search,
          workspace: staged?.workspace,
          maps: project?.maps,
          sourceMap: localMap,
          diagnostics: [...(project?.diagnostics ?? []), ...bundle.warnings.map(issue => issue.text)],
        })
      : undefined;
  return {
    selected,
    channel,
    timing: launchTiming,
    search,
    workspaceFiles: standalone
      ? [pathToFileURL(input).href]
      : [...(staged?.workspace.values() ?? []), ...Array.from(project?.maps.values() ?? [], item => item.source.url)],
    scripts: Object.keys(files).filter(k => /\.brs$/i.test(k)).length,
    functions: compiler.functions + libraries.functions,
    inputs: Object.keys(bundle.metafile.inputs),
    previewId,
    scopes: sourceMap?.scopes,
    routes,
    session,
  };
}

export async function servePreview(
  input: string,
  port: number,
  resources?: string,
  debug = false,
  timing: PreviewTiming = 'fast',
  sessionOptions?: PreviewSessionOptions
) {
  return listenPreview(await previewFiles(input, resources, debug, {}, timing, false, sessionOptions), port);
}

export async function listenPreview(preview: Awaited<ReturnType<typeof previewFiles>>, port: number) {
  const server = createServer((req, res) => {
    if (req.headers.host !== '127.0.0.1:' + req.socket.localPort) {
      res.writeHead(404).end();
      return;
    }
    return respondToPreview(req, res, preview);
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (typeof address === 'object') {
    console.log(`Input: ${preview.selected.kind} ${JSON.stringify(preview.selected.path)}`);
    if (preview.selected.kind === 'generated BrightScript')
      console.log('Using existing HSC output. Rebuild the Roku channel after editing your project.');
    if (preview.channel) {
      console.log('Channel ZIP SHA-256: ' + preview.channel.sha256);
      console.log('Launch timing: ' + preview.timing);
    }
    if (preview.session) {
      console.log(
        `Preview session: ${preview.session.sessionId} (preset: ${preview.session.presetName}, reused: ${preview.session.reused ? 'yes' : 'no'})`
      );
    }
    console.log(
      `Hosanna preview http://127.0.0.1:${address.port}/ (${preview.scripts} BRS files, ${preview.functions} functions)`
    );
  }
  return server;
}
