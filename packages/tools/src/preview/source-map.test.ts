import { build } from 'esbuild';
import { strToU8 } from 'fflate';
import { SourceMapConsumer } from 'source-map';
import { expect, it } from 'vitest';
import { PreviewCompiler } from './compiler';
import { compileComponents } from './components';
import { PreviewSourceMap } from './source-map';

it.each([true, false])('maps only active BrightScript through esbuild with Ui=%s', async enabled => {
  const main = `sub Main(Launch)
    amount = Launch.id.toInt()
    total = 2 + amount
    print total
    options = {"clippingRect": total, mixedKey: 7}
    callMe(
      amount,
      total
    )
end sub`.replaceAll('\n', '\r\n');
  const inline = `<component name="Card" extends="Group">
  <script uri="Helpers/Shared.brs"/>
  <script><![CDATA[sub Init() : label = "📺" : Display(label) : end sub]]></script>
  <script><![CDATA[sub OnKey()
    Display("after")
  end sub]]></script>
</component>`.replaceAll('\n', '\r');
  const shared = `sub Display(value)
#if Ui
    print value
#else
    print "other"
#end if
end sub`;
  const map = new PreviewSourceMap();
  const compiler = new PreviewCompiler('bs_const=Ui=' + enabled, true, map);
  const program = compiler.bind([{ path: 'source/main.brs', source: main }]);
  const components = compileComponents(
    {
      'components/Card.XML': strToU8(inline),
      'components/Helpers/Shared.brs': strToU8(shared),
      'components/Other/Shared.brs': strToU8('sub Display()\n  print "other component"\nend sub'),
      'components/Other/Card.xml': strToU8(
        '<component name="OtherCard" extends="Node"><script uri="Shared.brs"/></component>'
      ),
      'components/Second.xml': strToU8(
        '<component name="Second" extends="Node"><script uri="pkg:/components/helpers/SHARED.brs"/></component>'
      ),
    },
    compiler
  );
  const entry = compiler.code + '\nexport default {bind:' + program.code + ',components:' + components.code + '}';
  const result = await build({
    stdin: { contents: map.entry(entry) },
    banner: { js: '// generated wrapper' },
    logLevel: 'silent',
    write: false,
    outfile: 'app.js',
    bundle: true,
    format: 'esm',
    sourcemap: 'linked',
    sourcesContent: false,
  });
  const js = result.outputFiles.find(f => f.path.endsWith('.js'))!.text;
  const raw = JSON.parse(await map.bundle(result.outputFiles.find(f => f.path.endsWith('.map'))!.text));
  const file = 'pkg:/source/main.brs';
  const xml = 'pkg:/components/Card.XML';
  const imported = 'pkg:/components/Helpers/Shared.brs';
  const other = 'pkg:/components/Other/Shared.brs';
  expect(js).toContain('//# sourceMappingURL=app.js.map');
  expect(js).not.toContain('\0');
  expect(raw.version).toBe(3);
  expect([...raw.sources].sort()).toEqual([xml, imported, other, file]);
  await SourceMapConsumer.with(raw, undefined, consumer => {
    expect(consumer.sourceContentFor(file)).toBe(main);
    expect(consumer.sourceContentFor(xml)).toBe(inline);
    expect(consumer.sourceContentFor(imported)).toBe(shared);
    const roundTrip = (source: string, line: number, column: number, text: string, name?: string) => {
      const target = { source, line, column };
      const pos = consumer.generatedPositionFor(target);
      expect(pos.line).toBeGreaterThan(1);
      expect(js.split('\n')[pos.line! - 1].slice(pos.column!).trimStart().startsWith(text)).toBe(true);
      expect(consumer.originalPositionFor(pos)).toMatchObject({ ...target, ...(name && { name }) });
      // Repeated positions on the closing tokens of a call used to advance
      // a breakpoint into the next statement with some reverse lookup biases.
      expect(consumer.generatedPositionFor({ ...target, bias: SourceMapConsumer.LEAST_UPPER_BOUND })).toEqual(pos);
      expect(consumer.allGeneratedPositionsFor(target)).toHaveLength(1);
    };
    roundTrip(file, 1, 4, 'F_main', 'Main');
    roundTrip(file, 2, 20, '"id"', 'id');
    roundTrip(file, 2, 23, '"toint"', 'toInt');
    roundTrip(file, 3, 4, '$total', 'total');
    roundTrip(file, 3, 16, '$amount', 'amount');
    roundTrip(file, 5, 15, '"clippingRect"');
    roundTrip(file, 5, 31, '$total', 'total');
    roundTrip(file, 5, 38, '"mixedkey"');
    roundTrip(file, 7, 6, '$amount', 'amount');
    roundTrip(file, 8, 6, '$total', 'total');
    const first = inline.split('\r')[2];
    roundTrip(xml, 3, first.indexOf('Init'), 'F_init', 'Init');
    roundTrip(xml, 3, first.indexOf('Display'), 'yield* R.result', 'Display');
    roundTrip(xml, 5, 4, 'yield* R.result', 'Display');
    roundTrip(imported, enabled ? 3 : 5, 4, 'R.printValues');
    roundTrip(other, 2, 2, 'R.printValues');
    const active = new Set<number>();
    consumer.eachMapping(m => {
      if (m.source === imported) active.add(m.originalLine);
    });
    expect(active).toEqual(new Set([1, enabled ? 3 : 5]));
    expect(consumer.originalPositionFor({ line: 1, column: 0 }).source).toBeNull();
    expect(consumer.generatedPositionFor({ source: 'pkg:/elsewhere.brs', line: 1, column: 0 }).line).toBeNull();
  });
});

it('binds a debug call to dispatch and keeps nested calls and adjacent statements separate', async () => {
  const source = 'pkg:/source/main.brs';
  const text = `sub Main()
    Paint("Focus") : Paint(Label())
end sub
sub Paint(action)
    print action
end sub
function Label()
    return "Back"
end function`;
  const map = new PreviewSourceMap(true);
  const compiler = new PreviewCompiler('', false, map);
  const program = compiler.bind([{ path: 'source/main.brs', source: text }]);
  const { outputFiles } = await build({
    stdin: { contents: map.entry(compiler.code + '\nexport default ' + program.code) },
    write: false,
    outfile: 'app.js',
    format: 'esm',
    sourcemap: 'linked',
  });
  const js = outputFiles.find(f => f.path.endsWith('.js'))!.text.split('\n');
  const raw = await map.bundle(outputFiles.find(f => f.path.endsWith('.map'))!.text);
  await SourceMapConsumer.with(raw, undefined, consumer => {
    const line = text.split('\n')[1];
    const positions = [line.indexOf('Paint'), line.lastIndexOf('Paint'), line.indexOf('Label')].map(column => {
      const location = { source, line: 2, column };
      const [point, ...others] = consumer.allGeneratedPositionsFor(location);
      expect(others).toHaveLength(0);
      expect(consumer.originalPositionFor(point)).toMatchObject(location);
      return point;
    });
    const [call, next, nested] = positions;
    expect(js[call.line - 1].trim()).toMatch(/^yield\* \w+;$/);
    const prepare = js[call.line - 2].indexOf('const ');
    expect(prepare).toBeGreaterThanOrEqual(0);
    expect(consumer.originalPositionFor({ line: call.line - 1, column: prepare }).source).toBeNull();
    expect(next.line).toBeGreaterThan(call.line);
    expect(nested).not.toEqual(next);
  });
});

it('rejects ambiguous package paths before they can alias another source', () => {
  const compiler = new PreviewCompiler('', false, new PreviewSourceMap());
  expect(() => compiler.bind([{ path: 'source/../source/main.brs', source: 'sub Main()\nend sub' }])).toThrow(
    'Invalid package path'
  );
});
