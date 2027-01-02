import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';
import { compileWatch } from '../../packages/tools/dist/preview/compiler.js';
import { debug } from './breakpoints.mjs';

// Ultra 4850X, Roku OS 16.0.4. Compare both versions of Type in the same
// expression frame as the result. Keep the cases usable for paused watches.
const expressions = [
  ['wOrD', 'String String UP'],
  ['word + word', 'String roString UPUP'],
  ['bag.word + word', 'String roString UPUP'],
  ['left(word,1)', 'String roString U'],
  ['bag.countValue.toStr()', 'String roString 21'],
  // ifStringOps returns a String whose version 3 type is roString.
  ['"A/B+C".eNcodeUriComponent()', 'String roString A%2FB%2BC'],
  ['box("£βぁ 😁").encodeURIComponent()', 'String roString %C2%A3%CE%B2%E3%81%81%20%F0%9F%98%81'],
  [`"AZaz09-_.!~*'()".encodeURIComponent()`, "String roString AZaz09-_.!~*'()"],
  ['"%2B".encodeURIComponent()', 'String roString %252B'],
  ['box("%2b+%20%F0%9F%98%81").DECODEuriComponent()', 'String roString ++ 😁'],
  ['"%252F".decodeURIComponent()', 'String roString %2F'],
  ['"a%00b".decodeURIComponent()', 'String roString a'],
  ['"x%ed%a0%80y%ED%BF%BF".decodeURIComponent().encodeURIComponent()', 'String roString x%ED%A0%80y%ED%BF%BF'],
  ['"a%00%FF".decodeURIComponent()', 'String roString a'],
  ...['', '%', 'ab%2', 'ab%GZ', '%00x', 'a%00%', '%E2%82', '%FF'].map(value => [
    `"${value}".decodeURIComponent() + "end"`,
    'String roString end',
  ]),
  ['type(FindMemberFunction(word,"EnCoDeURIComponent"))', 'String String ifStringOps'],
  ['type(FindMemberFunction(box(word),"decodeURIcomponent"))', 'String String ifStringOps'],
  // Str takes a Float and reserves a sign column. Keep both spaces after
  // the type when the positive value follows describe()'s own separator.
  ['Str(Int(1169.7 * 10 + 0.5) / 10)', 'String roString  1169.7'],
  ['Str(1 / 7)', 'String roString  0.1428571'],
  ['(1 / 7).toStr()', 'String roString 0.142857'],
  ['Str(-0.0)', 'String roString -0'],
  ['Str(1234566.5#)', 'String roString  1234566'],
  ['Str(-1234567.5#)', 'String roString -1234568'],
  ['Str(1000000.5000001#)', 'String roString  1000000'],
  ['Str(9999999.5#)', 'String roString  1e+07'],
  ['Str(0.000099999995#)', 'String roString  0.0001'],
  ['Str(0.00001234)', 'String roString  1.234e-05'],
  ['Str(12345665&)', 'String roString  1.234566e+07'],
  ['Str(wide)', 'String roString  9.007199e+15'],
  ['Str(box(1725.1))', 'String roString  1725.1'],
  ['Str("12")', 'caught'],
  ['Str(invalid)', 'caught'],
  ['Str(1.0e+38 * 10)', 'String roString  inf'],
  ['Str(-(1.0e+38 * 10))', 'String roString -inf'],
  ['Str(0 * (1.0e+38 * 10)) <> Str(-(0 * (1.0e+38 * 10)))', 'Boolean Boolean true'],
  ['type(1)', 'String String Integer'],
  ['m.word', 'roString String UP'],
  ['m.lookupCI("WoRd")', 'roString String UP'],
  ['m.top.id', 'roString roString ready'],
  ['m.top.getField("ID")', 'roString roString ready'],
  ['m.top.visible', 'roBoolean Boolean true'],
  ['m.top.wide', 'LongInteger LongInteger 9007199254740993'],
  ['m.top.getField("wide") = wide', 'Boolean Boolean true'],
  ['bag["WORD"]', 'roString String UP'],
  ['bag.countValue', 'roInteger Integer 21'],
  ['bag.ready', 'roBoolean Boolean true'],
  ['bag.absent', 'Invalid Invalid'],
  ['bag.empty', 'Invalid Invalid'],
  ['bag.doesExist("empty")', 'Boolean Boolean true'],
  ['bag.explicit', 'roInvalid roInvalid'],
  ['items[0]', 'roString String UP'],
  ['items[1]', 'roInvalid Invalid'],
  ['items[2]', 'Invalid Invalid'],
  ['items[3]', 'String String UP'],
  ['items[4]', 'Double Double 3'],
  ['items[6]', 'Invalid Invalid'],
  ['m.counter', 'roFloat Float 2'],
  ['overflow', 'Integer Integer -2147483648'],
  ['box(invalid)', 'roInvalid roInvalid'],
  ['box(21)', 'roInt roInt 21'],
  ['box(bag.countValue)', 'roInt roInt 21'],
  ['box(21.5)', 'roFloat roFloat 21.5'],
  ['box(21#)', 'Double Double 21'],
  ['box(21&)', 'LongInteger LongInteger 21'],
  ['identity(bag.word)', 'roString String UP'],
  ['identity(box("UP"))', 'roString roString UP'],
  ['asText(bag.word)', 'String String UP'],
  ['asObject(21)', 'roInt roInt 21'],
  ['exact["FLAG"]', 'roString String present'],
  ['exact["flag"]', 'Invalid Invalid'],
  ['exact.fLaG', 'roString String present'],
  ['exact.lookupCI("flag")', 'roString String present'],
  ['exact.lookup("flag")', 'Invalid Invalid'],
  ['exact.fLaG = "present"', 'Boolean Boolean true'],
  ['exact["flag"] = invalid', 'Boolean Boolean true'],
  ['exact.one', 'roString String upper'],
  ['exact.lookupCI("one")', 'roString String upper'],
  ['exact["One"]', 'roString String updated'],
  ['word[1]', 'caught'],
  ['missing.key', 'caught'],
  ['missingIncrement()', 'caught'],
  ['invalidIncrement()', 'caught'],
  ['box(invalid) = invalid', 'Boolean Boolean true'],
  ['invalid = bag', 'Boolean Boolean false'],
  ['aliasValue = bag', 'caught'],
  ['aliasValue <> bag', 'caught'],
  ['m.top = m.top', 'caught'],
  ['items = items', 'caught'],
  ['box(true) = 1', 'Boolean Boolean true'],
  ['false <> 0', 'Boolean Boolean false'],
  ['2 = true', 'Boolean Boolean true'],
  ['box("UP") = word', 'Boolean Boolean true'],
  ['word = "up"', 'Boolean Boolean false'],
  ['"7" = 7', 'caught'],
  ['7 <> "7"', 'caught'],
  ['3.0 = 3&', 'Boolean Boolean true'],
  ['true = 0.99', 'Boolean Boolean false'],
  ['1 and false', 'Boolean Boolean false'],
  ['not invalid', 'caught'],
  ['not 1&', 'LongInteger LongInteger -2'],
  ['0.1 + 0.2 = 0.3', 'Boolean Boolean true'],
  ['16777216.0 + 1.0 = 16777216.0', 'Boolean Boolean true'],
  ['1.1 > 1.1#', 'Boolean Boolean true'],
  ['5& / 2', 'LongInteger LongInteger 2'],
  ['5& / 2.0', 'Float Float 2.5'],
  ['5.9 mod 2', 'Float Float 1'],
  ['sumWithStep(1.5)', 'Integer Integer 6'],
  ['sumWithStep(0.5)', 'Integer Integer 0'],
  // Safety control for a converted zero step in a descending loop.
  ['descendingStep(-0.5)', 'Integer Integer 0'],
  ['-true', 'caught'],
  ['"2" + 1', 'caught'],
  ['2147483647 + 1', 'Double Double 2.14748e+09'],
  ['2147483647% + 1', 'Integer Integer -2147483648'],
  ['2147483647& + 1', 'LongInteger LongInteger 2147483648'],
  ['wide = 9007199254740992&', 'Boolean Boolean false'],
  ['wide and 1&', 'LongInteger LongInteger 1'],
  ['asInteger(wide)', 'Integer Integer 1'],
  ['asDouble(wide)', 'Double Double 9.0072e+15'],
  ['formatJson([wide])', 'String roString [9007199254740993]'],
  ['9223372036854775807& + 1&', 'LongInteger LongInteger -9223372036854775808'],
  ['wide - 9007199254740992&', 'LongInteger LongInteger 1'],
  ['9007199254740992& + 1', 'LongInteger LongInteger 9007199254740993'],
  ['-7 \\ 2', 'Integer Integer -3'],
  ['-7 mod 2', 'Integer Integer -1'],
  ['3 / zero()', 'caught'],
  ['3 \\ 0', 'caught'],
  ['3 mod 0', 'caught'],
  ['m.calls', 'roInteger Integer 1'],
];

export async function checkValues(sceneCheck, check) {
  await checkIntrinsicCalls(sceneCheck, check);
  await checkRecordKeys(sceneCheck, check);
  const checks = expressions.map(
    ([expr], index) =>
      'try\n value = ' +
      expr +
      '\n print "check' +
      index +
      ' " + describe(value)\ncatch err\n print "check' +
      index +
      ' caught"\nend try'
  );
  const setup = [
    ' m.calls = 0',
    ' word = "UP"',
    ' m.word = word',
    ' bag = {word:word, countValue:21, ready:true, empty:invalid, explicit:box(invalid)}',
    ' items = [word, invalid]',
    ' items[3] = word',
    ' items[4] = 2#',
    ' items[4]++',
    ' items[7] = 1',
    ' m.counter = 1.0',
    ' m.counter++',
    ' overflow = 2147483647%',
    ' overflow++',
    ' aliasValue = bag',
    ' exact = {}',
    ' exact.setModeCaseSensitive()',
    ' exact["FLAG"] = "present"',
    ' exact["One"] = "title"',
    ' exact["ONE"] = "upper"',
    ' exact["One"] = "updated"',
    ' exact["one"] = "lower"',
    ' exact.delete("one")',
    ' missing = invalid',
    ' wide = 9007199254740993&',
  ];
  const functions = [
    'end sub',
    'function describe(x)',
    ' result = type(x) + " " + type(x, 3)',
    ' if x <> invalid then result += " " + x.toStr()',
    ' return result',
    'end function',
    'function asInteger(x as Integer)\n return x\nend function',
    'function asDouble(x as Double)\n return x\nend function',
    'function identity(x)\n return x\nend function',
    'function asText(x as String) as String\n return x\nend function',
    'function asObject(x as Object)\n return x\nend function',
    'function missingIncrement()\n m.noSuchCounter++\n return m.noSuchCounter\nend function',
    'function invalidIncrement()\n m.noSuchCounter = invalid\n m.noSuchCounter++\n return m.noSuchCounter\nend function',
    'function sumWithStep(amount)\n total = 0\n for i = 0 to 3 step amount\n total += i\n end for\n return total\nend function',
    'function descendingStep(amount)\n for i = 3 to 0 step amount\n return -1\n end for\n return 0\nend function',
    'function zero()\n m.calls++\n return 0\nend function',
  ];
  const script = [
    'sub init()',
    ...setup,
    ' m.top.id = "ready"',
    ' m.top.addField("wide", "longinteger", false)',
    ' m.top.wide = wide',
    ' print "formats ["; 1 / 7; "] ["; StrI(12345678); "]"',
    ...checks,
    ' m.top.findNode("status").text = exact.flag',
    ...functions,
  ].join('\n');
  const expectedLines = expressions.map(([, expected], i) => 'check' + i + ' ' + expected);
  const withoutScene = (_, i) => !expressions[i][0].includes('m.top');
  const verify = async (page, logs, expected) => {
    await page.waitForLoadState('networkidle');
    assert.deepEqual(
      logs.filter(s => s.startsWith('check')),
      expected
    );
  };
  for (const screen of ['', 'screen = CreateObject("roScreen",true,1280,720)']) {
    const source = ['sub Main()', screen, ...setup, ...checks.filter(withoutScene), ...functions].join('\n');
    await check('values.brs', source, (page, logs) => verify(page, logs, expectedLines.filter(withoutScene)));
  }
  for (const debug of [false, true]) {
    await sceneCheck(
      'values',
      '<Label id="status"/>',
      script,
      async (page, logs) => {
        await verify(page, logs, expectedLines);
        assert.ok(logs.includes('formats [ 0.142857 ] [ 12345678]'));
        await page.getByText('present').waitFor();
      },
      { debug }
    );
  }
}

// Ultra 4850X, OS 16.0.4. Keys() orders by the lookup key. The device's
// for-each order differs, so verify its contents without assuming an order.
async function checkRecordKeys(sceneCheck, check) {
  const body = `
  spec = {"clippingRect":[1,2,3,4], "Label":4, mixedKey:7}
  config = ParseJson("{""clippingRect"":[1,2,3,4],""Label"":4,""mixedKey"":7}")
  print spec.keys().join(" ")
  print config.keys().join(" ")
  fresh = {}
  fresh.setModeCaseSensitive()
  for each k in config
    fresh[k] = config[k]
  end for
  found = []
  for each k in spec
    if fresh[k] <> invalid then found.push(k)
  end for
  found.sort()
  print found.join(" ")
  print spec.MIXEDKEY;spec["LaBeL"];" ";type(spec.Label)
  parsed = ParseJson("{""Nested"":[{""aB"":8}],""Case"":7,""case"":8}")
  print parsed.nested[0]["AB"];parsed.nested[0].ab;parsed["Case"];parsed["case"];parsed.CASE
  spec.setModeCaseSensitive()
  print spec["label"];spec["Label"];spec.lookupCI("LABEL");" ";type(spec.label)
  spec.label++
  print spec.Label;spec["Label"];spec["label"]
  spec["loadRecord"] = function()
    return m["Label"]
  end function
  print spec?.LOADRECORD?()
  copied = {}
  copied.append(config)
  copied["LaBeL"] = 19
  print copied.keys().join(" ");copied.label;config.Label
  m.n = 0
  d = {"Next":bump(), "NEXT":bump(), "Next":bump()}
  print d.count();d.next;" ";d.keys()[0]
  owner(d).Next += bump()
  print d.keys()[0];d.next
  d[indexKey()] += bump()
  print d.keys()[0];d.next
  d.addReplace("EmptyKey", invalid)
  print d.doesExist("EMPTYKEY");" ";type(d.emptyKey);" ";d.delete("emptykey");" ";d.delete("EmptyKey")
  d.addReplace("EMPTYKEY", 3#)
  print d.keys().join(" ");" ";type(d.emptyKey,3)
  danger = {"__proto__":7,"constructor":8,"toString":9}
  danger["__PROTO__"] = 10
  print danger.count();danger["__proto__"];danger.constructor;danger["tostring"]
  print parseJson(formatJson({"Label":0,"a""B":1})).keys().join(" ")
  print parseJson("{""__proto__"":4}")["__proto__"]`;
  const functions = `
end sub
function bump()
  m.n++
  print "value";m.n
  return m.n
end function
function owner(d)
  print "map"
  return d
end function
function indexKey()
  print "index"
  return "NEXT"
end function`;
  const expected = [
    'clippingRect Label mixedkey',
    'Label clippingRect mixedKey',
    'Label clippingRect',
    '7 4 roInteger',
    'invalid 8 7 8 8',
    'invalid 4 4 roInteger',
    '5 4 5',
    '4',
    'clippingRect LaBeL mixedKey 19 4',
    'value 1', 'value 2', 'value 3', '1 3 Next',
    'map', 'value 4', 'map', 'next 7',
    'index', 'value 5', 'index', 'NEXT 12',
    'true Invalid true false',
    'EMPTYKEY NEXT Double',
    '3 10 8 9',
    'Label a"B',
    '4',
  ];
  const verify = async (page, logs, extra = []) => {
    await page.waitForLoadState('networkidle');
    assert.deepEqual(logs.map(s => s.trim()), [...expected, ...extra]);
  };
  await check('records.brs', 'sub Main()' + body + functions, (page, logs) => verify(page, logs));
  await sceneCheck(
    'record-keys',
    '',
    'sub init()' + body + `
  m.top.addField("data","assocarray",false)
  m.top.data = config
  print m.top.data.keys().join(" ")
  print m.top.data["label"];" ";type(m.top.data.Label)` + functions,
    (page, logs) => verify(page, logs, ['clippingRect Label mixedKey', '4 roInt']),
    { debug: true }
  );
}

// Ultra 4850X, OS 16.0.4. Only a bare call selects the intrinsic.
// The same name can hold a value, including a callable, at that statement.
async function checkIntrinsicCalls(sceneCheck, check) {
  const body = `
  m.calls = 0
  len = 17
  n = LeN(tick())
  print n;len;m.calls;" ";type(n)
  instr = InStr(1, "East Bay", "B")
  ucase = UCase("venue")
  print instr;" ";ucase;" ";ucase("again")
  m.order = ""
  index = InStr(mark(1), mark("East Bay"), mark("B"))
  print m.order;index
  add = function(x)
    return 96
  end function
  print add(3)
  len = function(s)
    return 85
  end function
  alias = len
  print len("abc");alias("abc");len?("abc");(len)("abc")
  record = {len: function(s)
    return 90
  end function}
  print record.len("abc");record["len"]("abc")
  checkArg(23)
  checkArg(alias)
  for each word in ["", "North", "שבת"]
    shape(word)
  end for
end sub
function tick()
  m.calls++
  return "film"
end function
function mark(value)
  m.order += value.toStr()
  return value
end function
sub checkArg(len)
  print type(len);Len("north")
end sub
sub shape(text as String)
  len = len(text)
  print len;len("mm")
end sub`;
  const verify = async (page, logs) => {
    await page.waitForLoadState('networkidle');
    assert.deepEqual(logs.map(s => s.trim()), [
      '4 17 1 Integer', '6 VENUE AGAIN', '1East BayB 6', '96', '3 85 85 85', '90 90',
      'Integer 5', 'Function 5', '0 2', '5 2', '3 2',
    ]);
  };
  await sceneCheck('intrinsics', '', 'sub init()' + body, verify);
  await check('intrinsics.brs', 'sub Main()' + body, async (page, logs, file) => {
    await verify(page, logs);
    await debug(page, async (send, bind, paused) => {
      const source = pathToFileURL(file).href;
      const id = await bind(source, 4);
      assert.ok(id);
      const watches = ['len', 'Len("abc")', 'InStr(1, "East Bay", "B")', 'len?("abc")'].map(compileWatch);
      const hit = await paused(
        () => page.reload({ waitUntil: 'commit' }),
        source, 4, 'Main',
        '[' + ['len', 'm.calls', ...watches].join(',') + ']',
        [17, 0, '@Integer:17', '@Integer:3', '@Integer:6', '@Error:Unsupported Watch call: len'], 3
      );
      assert.deepEqual(hit.hits, [id]);
      await send('resume');
      await hit.done;
    });
  }, false, undefined, true);
}
