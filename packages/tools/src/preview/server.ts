import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { build } from 'esbuild';
import { type Unzipped, strFromU8, unzipSync, zipSync } from 'fflate';
import { compileComponents } from './components';
import { compileLibraries } from './libraries';
import { PreviewCompiler } from './compiler';
import { PreviewSourceMap } from './source-map';

function sdkSource() {
  const entry = 'hosanna-bridge-targets/web/preview/start.js';
  for (const root of ['.', 'hosanna-ui', 'node_modules/@tantawowa/hosanna-ui']) {
    const src = resolve(root, 'src');
    if (existsSync(join(src, entry))) return src;
  }
  const installed = dirname(
    require.resolve('@tantawowa/hosanna-ui/package.json', { paths: [process.cwd()] })
  );
  return join(installed, 'src');
}

export function previewAssets(files: Unzipped, resources?: string) {
  const data = Object.fromEntries(
    Object.entries(files).filter(
      ([path]) => !path.endsWith('/') && !/\.(?:brs|map)$/i.test(path) && !/^components\/.*\.xml$/i.test(path)
    )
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
  return { assets: zipSync(data, { level: 0 }), libraries };
}

export async function previewFiles(input: string, resources?: string, debug = false) {
  const js = /\.m?js$/i.test(input);
  const standalone = /\.brs$/i.test(input);
  if (js && resources) throw Error('Offline resources require BrightScript input');
  const files: Unzipped = js
    ? {}
    : standalone
      ? { 'source/main.brs': readFileSync(input) }
      : unzipSync(readFileSync(input));
  const scripts = Object.entries(files)
    .filter(([path]) => /^source\/.*\.brs$/i.test(path))
    .map(([path, data]) => ({
      path: standalone ? resolve(input) : path,
      url: standalone ? pathToFileURL(input).href : undefined,
      source: strFromU8(data),
    }));
  // SceneGraph fields and component interfaces carry numeric type metadata.
  // Plain roScreen scripts need only direct JS values in their frame loops.
  const sceneGraph =
    Object.keys(files).some(path => /^components\/.*\.xml$/i.test(path)) ||
    scripts.some(script => /\broSG(Node|Screen)\b/i.test(script.source));
  const sourceMap = js ? undefined : new PreviewSourceMap(debug);
  const compiler = new PreviewCompiler(files.manifest && strFromU8(files.manifest), sceneGraph, sourceMap);
  const program = compiler.bind(scripts);
  const components = compileComponents(files, compiler);
  const { assets, libraries } = previewAssets(files, resources);
  const hasUI = program.names.has('runuserinterface');
  if (!js && !hasUI && !program.names.has('main'))
    throw Error('Expected RunUserInterface or Main in source/*.brs in ' + basename(input));
  // Only adapt the launch binding. Calls to Main from RunUserInterface still resolve to the declared Main.
  const bind = hasUI ? `R=>({main:(${program.code})(R).runuserinterface})` : program.code;
  const src = js ? undefined : sdkSource();
  const entry = js
    ? `import * as app from ${JSON.stringify(resolve(input))};
   const exports={...app}; const main=exports.main??exports.default;
   if(typeof main==="function") await main(Object.fromEntries(new URLSearchParams(location.search)),document.querySelector("canvas"));`
    : `import {start} from "@hs-src/hosanna-bridge-targets/web/preview/start.js";
   ${debug ? 'import {inspectionView} from "@hs-src/hosanna-bridge-targets/web/preview/values.js"; const _inspect=inspectionView();' : ''}
   ${compiler.code}
   start({debug:${debug},bind:${bind},components:${components.code},libraries:${libraries.code}}).catch(error=>{
     document.querySelector("output").textContent=error.message;
     console.error(error);
   });`;
  const bundle = await build({
    stdin: { contents: sourceMap ? sourceMap.entry(entry) : entry, resolveDir: process.cwd() },
    sourcemap: sourceMap ? 'linked' : false,
    sourcesContent: false,
    // Package assets come from the ZIP. There is no Vite project asset glob here.
    banner: js ? undefined : { js: 'import.meta.glob=()=>({});' },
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
  const html = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>Hosanna UI Roku preview</title>
${css ? '<link rel="stylesheet" href="/app.css">' : ''}
<style>body{margin:0;background:black;color:white}canvas{display:block;width:min(100vw,177.7778vh);margin:auto}output{position:absolute;left:1em;top:1em;font:20px monospace;white-space:pre-wrap}</style>
<canvas width="1280" height="720"></canvas><output></output><script type="module" src="/app.js"></script>`;
  const routes = new Map<string, [string, string | Uint8Array]>([
    ...(js ? [] : ['Regular', 'Bold']).map((weight): [string, [string, Uint8Array]] => {
      const path = '/assets/fonts/NotoSans_Condensed-' + weight + '.ttf';
      return [path, ['font/ttf', readFileSync(join(src, 'hosanna-bridge-targets/web', path))]];
    }),
    ['/', ['text/html', html]],
    ['/app.js', ['text/javascript', code.contents]],
    ['/assets.zip', ['application/zip', assets]],
  ]);
  if (css) routes.set('/app.css', ['text/css', css.contents]);
  if (sourceMap) {
    const map = bundle.outputFiles.find(file => file.path.endsWith('app.js.map'))!;
    routes.set('/app.js.map', ['application/json', await sourceMap.bundle(map.text)]);
  }
  return {
    scripts: Object.keys(files).filter(k => /\.brs$/i.test(k)).length,
    functions: compiler.functions + libraries.functions,
    inputs: Object.keys(bundle.metafile.inputs),
    routes,
  };
}

export async function servePreview(input: string, port: number, resources?: string, debug = false) {
  const preview = await previewFiles(input, resources, debug);
  const server = createServer((req, res) => {
    const route = preview.routes.get(req.url.split('?')[0]);
    if (!route || req.headers.host !== '127.0.0.1:' + req.socket.localPort) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': route[0],
      'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' blob: data:; media-src blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    });
    res.end(route[1]);
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (typeof address === 'object')
    console.log(
      `Hosanna preview http://127.0.0.1:${address.port}/ (${preview.scripts} BRS files, ${preview.functions} functions)`
    );
  return server;
}
