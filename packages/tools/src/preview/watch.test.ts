import { describe, expect, it } from 'vitest';
import { compileWatch, PreviewCompiler } from './compiler';
import { PreviewSourceMap } from './source-map';

describe('BrightScript Watch compilation', () => {
  it('uses the direct emitter for mixed-case BRS names and operators', () => {
    const code = compileWatch('not (ScOrE = 7) and m.top.roster[1].label <> "left"');
    expect(code).toContain('_lookup("score")');
    expect(code).toContain('_lookup("m")');
    expect(code).toContain('R.not(');
    expect(code).toContain('R.equal(');
    expect(code).toContain('R.logical("and"');
    expect(code).toContain('R.dot(');
    expect(code).not.toContain('ScOrE');
    expect(compileWatch('9 \\ 2')).toContain('R.quotient(');
    expect(compileWatch('Type(10#, 3)')).toContain('R.typedPair(F.type');
    expect(compileWatch('Type(aa["FLAG"])')).toContain('R.readField(');
    expect(compileWatch('Str(1 / 7)')).toContain('R.invoke(R["str"]');
    expect(compileWatch('(1 / 7).toStr()')).toContain('R.readMethod(');
  });

  it('keeps host-looking names and string contents as data', () => {
    const code = compileWatch('window.location = """);alert(0);//"');
    expect(code).toContain('_lookup("window")');
    expect(code).not.toContain('window.location');
    expect(code).toContain(JSON.stringify('");alert(0);//'));
    expect(compileWatch('R + F')).toContain('_lookup("r")');
    expect(compileWatch('count%')).toContain('_lookup("count")');
  });

  it.each([
    '',
    'a + )',
    'a = 4: print a',
    '42): x = 0 : print (2',
    'x++',
    'value\nstop',
    'Type(\n m.top\n)',
    'm.top.setFocus(true)',
    'm.top.findNode("title").setField("text", "changed")',
    'readUserData()',
    'sleep(1)',
    'type()',
    'm.top["getField"]("id")',
    'type(window.alert(1))',
    'f(1)()',
    '({fn:function():end function})',
    '[1,2][1,0]',
    'a?.mutate?()',
    'm.top?.setFocus?(true)',
    'window["constructor"]["constructor"]("return this")()',
  ])('rejects unsupported or malformed input: %s', input => {
    expect(() => compileWatch(input)).toThrow();
  });

  it('keeps frame access out of ordinary preview and retains receiver and type tags in debug', () => {
    for (const debug of [false, true]) {
      const map = new PreviewSourceMap(debug);
      const compiler = new PreviewCompiler('', true, map);
      const binding = compiler.bind([
        { path: 'source/main.brs', source: 'sub Main(x)\n R=4.0\n m=x\n print m.name\nend sub' },
      ]);
      const code = map.entry(compiler.code);
      expect(code.includes('_hstFrame')).toBe(debug);
      expect(binding.code.includes('_register')).toBe(debug);
      if (debug) {
        expect(code).toContain('["r",$r,_type_r]');
        expect(code).toContain('["m",$m,_type_m]');
      }
    }
  });

  it('records original names and separate owners when one script is shared between components', () => {
    const map = new PreviewSourceMap(true);
    const compiler = new PreviewCompiler('', true, map);
    const script = {
      path: 'components/shared.brs',
      source: '\nsub CountUp(Param)\n Count% = Param\n m.privateName = Count%\nend sub',
    };
    for (const name of ['Board', 'Card']) {
      const binding = compiler.bind([script], { name, fields: ['itemIndex'] });
      expect(binding.code).toContain(JSON.stringify({ name, fields: ['itemIndex'] }));
      expect(binding.code).toContain('"functions":[["CountUp",2]],"members":["privateName"]');
    }
    expect(compiler.functions).toBe(1);
    expect(map.entry(compiler.code)).toContain('_run,["Param","Count%"],1)');
    const derived = compiler.bind([], { name: 'DerivedBoard', fields: [] });
    expect(derived.code).toContain('"component":{"name":"DerivedBoard","fields":[]},"sources":[]');
  });
});
