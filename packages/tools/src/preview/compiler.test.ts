import { describe, expect, it } from 'vitest';
import { PreviewCompiler } from './compiler';
import { PreviewSourceMap } from './source-map';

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
  it('accepts Roku multiline argument lists while retaining ordinary call binding and diagnostics', () => {
    const source = `function Main()
      return describeShape(
        [1, 2],
        {label: "corners"}
      )
    end function
    function describeShape(radii, options)
      return [radii, options]
    end function`;
    const bind = new Function('"use strict"; ' + compile(source))();
    const { main } = bind({
      aa: x => x,
      *result(value) {
        if (value?.next) return yield* value;
        return value;
      },
    });
    expect(main().next().value).toEqual([[1, 2], { label: 'corners' }]);
    expect(() => compile(source.replace('{label: "corners"}', ']'))).toThrow('pkg:/source/start.brs:4:9');
  });
  it('selects a built-in only for a bare call, keeping local and script function values intact', () => {
    const code = compile(`function Main(len)
      alias = len
      helper = function(s)
        return 63
      end function
      return [LeN("abc"), alias("abc"), (len)("abc"), helper("abc"), fromScript()]
    end function
    function helper(s)
      return 72
    end function
    function fromScript()
      return len("abcd")
    end function
    function len(s)
      return 95
    end function`);
    const { main } = new Function('"use strict"; ' + code)()({
      len: (s: string) => s.length,
      *result(value) {
        if (value?.next) return yield* value;
        return value;
      },
    });
    // Ultra 4850X, OS 16.0.4. Grouping the callee explicitly reads the local.
    expect(main(() => 85).next().value).toEqual([3, 85, 85, 63, 4]);
  });
  it('binds Run in each script space without capturing a bare call to the built-in', () => {
    const code = compile(`function Main()
      return Run("pkg:/missing.brs")
    end function
    #if true
      function rUn()
        return m.label
      end function
    #else
      sub exit()
      end sub
    #end if`);
    const bind = new Function('"use strict"; ' + code)();
    const space = (label: string) =>
      bind({
        global: { label },
        runScript: () => undefined,
        *result(value) {
          return value;
        },
      });
    const first = space('first');
    const second = space('second');
    expect(first.main().next()).toEqual({ done: true, value: undefined });
    expect(first.run.call({ label: 'callback' }).next().value).toBe('callback');
    expect([first.run, second.run].map(run => run().next().value)).toEqual(['first', 'second']);
  });
  it('retains diagnostics outside the Run declaration, including uses as a value', () => {
    const prelude = 'sub Run()\nend sub\n';
    expect(() => compile(prelude + 'sub RUN()\nend sub')).toThrow('Duplicate function run');
    expect(() => compile(prelude + 'sub exit()\nend sub')).toThrow("reserved word 'exit'");
    expect(() => compile('sub ruN()\n  value = )\nend sub')).toThrow('at ruN (pkg:/source/start.brs:2:11)');
    expect(() => compile('sub run()\n  run = 42\nend sub')).toThrow('source/start.brs:2:3');
    expect(() => compile('sub Main()\n  Run "pkg:/missing.brs"\nend sub')).toThrow('source/start.brs:2:');
    for (const expression of ['run', '(Run)()', 'rUn?()', 'type(run)']) {
      expect(() => compile(prelude + 'sub Main()\n  value = ' + expression + '\nend sub')).toThrow(
        /Builtin function call expected[\s\S]*source\/start.brs:4:/
      );
    }
    expect(() => compile('sub Main(run)\n  print run\nend sub')).toThrow('source/start.brs:2:9');
  });
  it('keeps optional library names as local calls or imported script functions', () => {
    const compiler = new PreviewCompiler();
    const binding = compiler.bind([
      {
        path: 'source/Main.brs',
        source: `function Main(HexToInteger)
          return [HexToInteger("f"), imported()]
        end function
        function imported()
          return HexToInteger("f")
        end function`,
      },
      { path: 'source/Library.brs', source: 'function HexToInteger(text)\n return 15\nend function' },
    ]);
    const { main } = new Function('"use strict"; ' + compiler.code + '\nreturn ' + binding.code)()({
      *result(value) {
        if (value?.next) return yield* value;
        return value;
      },
    });
    expect(main(() => 95).next().value).toEqual([95, 15]);
  });
  it('keeps the BrightScript receiver separate from a local named self', () => {
    const code = compile('function Main()\n  self = 12\n  return [m.total, self]\nend function');
    const { main } = new Function('"use strict"; ' + code)()({ global: { total: 30 } });
    expect(main().next().value).toEqual([30, 12]);
  });
  it('keeps ordinary numeric loops on primitive JavaScript arithmetic in a component', () => {
    const compiler = new PreviewCompiler('', true);
    const scope = compiler.bind([
      {
        path: 'components/Counter.brs',
        source: `function Total()
      sum = 0
      for i = 1 to 10000
        sum += i mod 3
      end for
      return sum
    end function`,
      },
    ]);
    expect(compiler.code).not.toMatch(/_type_|R\.(?:numericType|invoke|readField)/);
    const { total } = new Function('"use strict"; ' + compiler.code + '\nreturn ' + scope.code)()({
      frame: () => undefined,
      finish: (_frame, _type, value) => value,
    });
    expect(total().next().value).toBe(10000);
  });
  it('keeps ownership readers off ordinary calls and resolves a transfer imported after the caller', () => {
    const compiler = new PreviewCompiler('', true);
    compiler.bind([
      {
        path: 'components/Moves.brs',
        source: `function sendData(n, bag)
  return helper(n, bag)
end function
function size(n)
  return n.getChildCount()
end function`,
      },
      {
        path: 'components/Extra.brs',
        source: 'function helper(n, bag)\n  return n.moveIntoField("data", bag)\nend function',
      },
    ]);
    expect(compiler.code).toContain('R.moveCall');
    expect(compiler.code).toContain('R.withOwners');
    expect(compiler.code.split('function* F_size')[1].split('F_senddata.brs')[0]).not.toMatch(/owners|moveCall|withOwners/);
    const ordinary = new PreviewCompiler('', true);
    ordinary.bind([{ path: 'main.brs', source: 'sub Main()\n  m.n.findNode("a")\nend sub' }]);
    expect(ordinary.code).not.toMatch(/owners|moveCall|withOwners/);
  });
  it.each([false, true])('emits a shared move caller once in both import orders (move first: %s)', moveFirst => {
    const map = new PreviewSourceMap(true);
    const compiler = new PreviewCompiler('', true, map);
    const shared = {
      path: 'source/Shared.brs',
      source: 'function sendData(n, payload)\n  return helper(n, payload)\nend function',
    };
    const move = {
      path: 'components/Move.brs',
      source: 'function helper(n, payload)\n  return n.moveIntoField("data", payload)\nend function',
    };
    const plain = { path: 'components/Plain.brs', source: 'function helper(n, payload)\n  return 2\nend function' };
    for (const variant of moveFirst ? [move, plain] : [plain, move]) compiler.bind([shared, variant]);
    expect(compiler.functions).toBe(3);
    const code = map.entry(compiler.code);
    expect(code.match(/function\* F_senddata\(/g)).toHaveLength(1);
    expect(code).toContain('R.moveCall');
    expect(code).toContain('R.withOwners');
  });
  it('guards each optional index before entering a yielding key expression', () => {
    const compiler = new PreviewCompiler('', true);
    const binding = compiler.bind([
      {
        path: 'source/main.brs',
        source: 'function Main(owner, key)\n return owner()?[key()]\nend function',
      },
    ]);
    const { main } = new Function('"use strict"; ' + compiler.code + '\nreturn ' + binding.code)()({
      *invoke(fn) {
        return [yield* fn()];
      },
      readField: (owner, key) => [owner[key], 'roString'],
      finish: (_frame, _declared, ...pair) => pair,
    });
    function* key() {
      yield 'key';
      return 0;
    }
    for (const owner of [undefined, ['value']]) {
      const call = main(function* () {
        yield 'owner';
        return owner;
      }, key);
      expect(call.next()).toEqual({ value: 'owner', done: false });
      if (owner) expect(call.next()).toEqual({ value: 'key', done: false });
      expect(call.next()).toEqual({ value: owner ? ['value', 'roString'] : [undefined], done: true });
    }
  });
  it('evaluates receivers and indexes once when querying a field type', () => {
    const code = compile(`function Main()
      return [type(nextNode().Value), type(nextNode()[key()])]
    end function`);
    let calls = 0,
      indexes = 0;
    const runtime = {
      nextnode: () => ({ value: ++calls }),
      key: () => {
        indexes++;
        return 'value';
      },
      type: value => typeof value,
      readField: (owner, field) => [owner[field]],
      typed: (type, value) => [type(value), value],
      *result(value) {
        return value;
      },
    };
    const { main } = new Function('"use strict"; ' + code)()(runtime);
    expect(main().next().value).toEqual([
      ['number', 1],
      ['number', 2],
    ]);
    expect([calls, indexes]).toEqual([2, 1]);
  });
  it('tracks only queried locals and forgets the old tag when the value changes', () => {
    const code = compile(`function Main(branch)
      if branch
        current = source().amount
      else
        current = source()[key()]
      end if
      first = type(current)
      current++
      second = type(current)
      current = source().amount
      current = "plain"
      third = type(current)
      current = source().amount
      for each current in ["item"]
        fourth = type(current)
      end for
      return [first, second, third, fourth]
    end function`);
    const bind = new Function('"use strict"; ' + code)();
    let reads = 0,
      indexes = 0;
    const runtime = {
      source: () => ({
        get amount() {
          reads++;
          return 5;
        },
      }),
      key: () => {
        indexes++;
        return 'amount';
      },
      type: value => typeof value,
      each: values => values,
      readField: (owner, key) => [owner[key], 'roFloat'],
      typed: (fn, value, tag) => (fn === runtime.type && tag ? tag : fn(value)),
      *result(value) {
        return value;
      },
    };
    const functions = bind(runtime);
    for (const branch of [true, false])
      expect(functions.main(branch).next().value).toEqual(['roFloat', 'number', 'string', 'string']);
    expect([reads, indexes]).toEqual([6, 1]);
    functions.type = () => 'override';
    expect(functions.main(false).next().value).toEqual(Array(4).fill('override'));
    const direct = compile('function Main(o)\n x = o.a\n y = o[0]\n return [x,y]\nend function');
    expect(direct).not.toMatch(/_type_|R\.readField/);
  });
  it('rejects invalid constants, undeclared flags and unbalanced directives with source context', () => {
    expect(() => new PreviewCompiler('bs_const=Debug=maybe')).toThrow(/bs_const.*Debug/i);
    expect(() => compile('sub Main()\n#if absent\n#end if\nend sub')).toThrow('source/start.brs:2:');
    expect(() => compile('sub Main()\n#if true\nend sub')).toThrow(/#if[\s\S]*source\/start.brs:3:8/);
    expect(() => compile('#if false\nsub Main()\nend sub\n#end if\n#else\n')).toThrow('source/start.brs:5:');
  });
  it('reports source context', () => {
    expect(() => compile('sub main()\n a =\nend sub')).toThrow('source/start.brs:2');
    expect(() => compile('sub main()\nend sub\nsub MAIN()\nend sub')).toThrow('source/start.brs:3');
  });
});

function loadSpace(code: string, inspect: (value: object) => object = () => ({})) {
  return new Function('_inspect', '_register', '"use strict";' + code)(inspect, () => undefined);
}

it.each([false, true])('preserves receiver identity, typed names and yielding defaults with debug=%s', debug => {
  const map = new PreviewSourceMap(debug);
  const compiler = new PreviewCompiler('', false, map);
  const script = compiler.bind([
    {
      path: 'source/Main.brs',
      source: `function Main(launchArgs)
      R = launchargs.value
      F = 0
      count% = 1
      for step0 = 1 to 2
        F += 1
      end for
      m.total = R + F + count%
      stop
      return [m = GetGlobalAA(), GetTotal()]
    end function
    function GetTotal(amount = offset())
      return m.total + amount
    end function
    function offset()
      return YieldOnce()
    end function`,
    },
  ]);
  const code = map.entry(compiler.code + '\nreturn ' + script.code);
  expect(code).toContain('debugger;');
  expect(code.includes('_inspect(')).toBe(debug);
  const global = {};
  const { main } = loadSpace(code)({
    global,
    getglobalaa: () => global,
    set: (o, k, v) => (o[k] = v),
    *yieldonce() {
      yield 'pause';
      return 4;
    },
    *result(value) {
      if (value?.next) return yield* value;
      return value;
    },
  });
  const program = main({ value: 35 });
  expect(program.next()).toEqual({ done: false, value: 'pause' });
  expect(program.next()).toEqual({ done: true, value: [true, 42] });
});

it.each([false, true])('keeps original frame names separate from JS bindings with debug=%s', debug => {
  const names = ['Main', 'm', 'R', 'F', 'Object', 'yield', 'F_main', '_inspect', '_register', 'MixedCase'];
  const source = names.map((name, i) => `function ${name}()\n return ${i}\nend function`).join('\n');
  const map = new PreviewSourceMap(debug);
  const compiler = new PreviewCompiler('', false, map);
  const script = compiler.bind([{ path: 'source/Main.brs', source }]);
  const code = map.entry(compiler.code + '\nreturn ' + script.code);
  expect(code.includes('Object.defineProperty(')).toBe(debug);
  const functions = loadSpace(code, value => value)({ global: {} });
  names.forEach((name, i) => expect(functions[name.toLowerCase()]().next().value).toBe(i));
});

it.each([false, true])('keeps callbacks distinct with dynamic receivers and local defaults with debug=%s', debug => {
  const source = `function Main()
    items = ["outer"]
    obj = {
      Caption: function(items)
        return [m, items]
      end function
    }
    obj.Other = function(items = ["default"])
      return [m, items]
    end function
    return obj
  end function`;
  const map = new PreviewSourceMap(debug);
  const compiler = new PreviewCompiler('', false, map);
  const script = compiler.bind([{ path: 'source/Main.brs', source }]);
  const code = map.entry(compiler.code + '\nreturn ' + script.code);
  const { main } = loadSpace(code)({
    global: {},
    aa: value => value,
    set: (obj, key, value) => (obj[key] = value),
  });
  const first = main().next().value;
  const second = main().next().value;
  expect(first.caption).not.toBe(second.caption);
  expect(first.other).not.toBe(second.other);
  expect(first.caption(['hello']).next().value).toEqual([first, ['hello']]);
  expect(first.other.call(second).next().value).toEqual([second, ['default']]);
});

it.each([false, true])('keeps reassignment of m local to a suspended method with debug=%s', debug => {
  const source = `function Main()
    owner = {name:"first", callMe: changeOwner}
    owner.read = function()
      if false then m = invalid
      return m.name
    end function
    swapped = owner.callMe(m)
    return [owner.read(), swapped, m = GetGlobalAA()]
  end function
  function changeOwner(target, original = m)
    before = m.read()
    M = pauseOnce(target)
    return [before, original.read(), m.name, m = target]
  end function`;
  const map = new PreviewSourceMap(debug);
  const compiler = new PreviewCompiler('', false, map);
  const script = compiler.bind([{ path: 'source/Main.brs', source }]);
  const code = map.entry(compiler.code + '\nreturn ' + script.code);
  const global = { name: 'second' };
  const { main } = loadSpace(code, value => ({ ...value }))({
    global,
    aa: value => value,
    getglobalaa: () => global,
    method: (owner, key, ...args) => owner[key](...args),
    set: (owner, key, value) => (owner[key] = value),
    *pauseonce(target) {
      yield 'waiting';
      return target;
    },
    *result(value) {
      if (value?.next) return yield* value;
      return value;
    },
  });
  const program = main();
  expect(program.next()).toEqual({ value: 'waiting', done: false });
  expect(program.next()).toEqual({ value: ['first', ['first', 'first', 'second', true], true], done: true });
});
