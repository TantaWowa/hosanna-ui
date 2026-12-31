import { describe, expect, it } from 'vitest';
import { PreviewCompiler } from './compiler';

function compile(source: string) {
  const compiler = new PreviewCompiler();
  const space = compiler.bind([{ path: 'source/start.brs', source }]);
  return compiler.code + '\nreturn ' + space.code;
}

describe('direct BrightScript generation', () => {
  it('emits JS functions and isolates each script space', () => {
    const code = compile(`function Main(args)
   a = {Value: 3, add: addValue}
   for each item in [1, 2]
     a.Add(item)
   end for
   if invalid = m.count then m.count = 0
   m.count++
   if false and missing() then return invalid
   return [a.VALUE, args.id, m.count, 42.toStr(), "42.toStr()", 5 and 3]
 end function
 sub addValue(n)
   m.value += n
 end sub`);
    const bind = new Function('"use strict"; ' + code)();
    const testRuntime = () => ({
      global: {},
      aa: x => x,
      each: x => x,
      set: (o, k, v) => (o[k] = v),
      method: (o, k, ...args) => (k === 'tostr' ? String(o) : o[k](...args)),
      and: (x, y) => x & y,
      *result(v) {
        if (v?.next) return yield* v;
        return v;
      },
    });
    const { main } = bind(testRuntime());
    expect(main({ id: 'a' }).next().value).toEqual([6, 'a', 1, '42', '42.toStr()', 1]);
    expect(main({ id: 'b' }).next().value[2]).toBe(2);
    const { main: second } = bind(testRuntime());
    expect(second({}).next().value[2]).toBe(1);
  });
  it('reports source context', () => {
    expect(() => compile('sub main()\n a =\nend sub')).toThrow('source/start.brs:2');
    expect(() => compile('sub main()\nend sub\nsub MAIN()\nend sub')).toThrow('source/start.brs:3');
  });
});
