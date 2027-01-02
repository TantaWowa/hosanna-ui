import { strict as assert } from 'node:assert';
import { strToU8 } from 'fflate';

// Ultra 4850X, OS 16.0.4. The generated app checks $extendFile before
// resolving the parent. Parsed strings and literal AA members box differently.
const configuration = `function parentFile(config)
  item = config["$extendFile"]
  if item = invalid or getInterface(item, "ifStringOps") = invalid then return "missing"
  return item
end function`;

const queries = [
  ['"x"', 'IFSTRINGOPS', 'ifStringOps'],
  ['box("x")', 'ifString', 'ifString'],
  ['data["$extendFile"]', 'ifStringOps', 'ifStringOps'],
  ['data.list[0]', 'ifStringOps', 'ifStringOps'],
  ['data', 'ifAssociativeArray', 'ifAssociativeArray'],
  ['data.list', 'ifArray', 'ifArray'],
  ['data.list', 'ifArraySlice', 'ifArraySlice'],
  ['data.list', 'ifStringOps', 'Invalid'],
  ['14', 'ifInt', 'ifInt'],
  ['14', 'ifStringOps', 'Invalid'],
  ['14', 'ifInteger', 'Invalid'],
  ['14.0', 'ifInt', 'Invalid'],
  ['14.0', 'ifFloat', 'ifFloat'],
  ['box(14.0)', 'ifFloat', 'ifFloat'],
  ['14#', 'ifDouble', 'ifDouble'],
  ['14&', 'ifLongInt', 'ifLongInt'],
  ['false', 'ifBoolean', 'ifBoolean'],
  ['CreateObject("roMessagePort")', 'ifMessagePort', 'ifMessagePort'],
  ['CreateObject("roAppInfo")', 'IFAPPINFO', 'ifAppInfo'],
  ['CreateObject("roTimespan")', 'ifTimeSpan', 'ifTimespan'],
  ['CreateObject("roUtils")', 'ifUtils', 'ifUtils'],
  ['CreateObject("roDateTime")', 'ifDateTime', 'ifDateTime'],
  ['CreateObject("roDeviceInfo")', 'ifSetMessagePort', 'Invalid'],
  ['CreateObject("roAppMemoryMonitor")', 'ifSetMessagePort', 'ifSetMessagePort'],
  ['invalid', 'ifStringOps', 'Invalid'],
  ['invalid', 'ifToStr', 'ifToStr'],
  ['"text"', 'ifAssociativeArray', 'Invalid'],
  ['"text"', ' ifStringOps ', 'Invalid'],
  ['"text"', 'len', 'Invalid'],
  ['data', 'constructor', 'Invalid'],
  ['data', '__proto__', 'Invalid'],
  ['data', 'ifBogus', 'Invalid'],
];

const rejected = [
  ['viaQuery.getField("id")', 237],
  ['viaMethod.getField("id")', 237],
  ['alias.getFields()', 237],
  ['bag.item.setField("id", "replaced")', 237],
  ['viaQuery.getField(view, "id")', 244],
  ['viaQuery.getField()', 244],
  ['viaMethod.getField(0)', 24],
  ['viaMethod.getChildCount()', 244],
  ['viaQuery.count()', 244],
  ['viaQuery.id', 2],
  ['viaQuery["id"]', 231],
  ['viaQuery = alias', 24],
  ['viaQuery = view', 24],
  ['GetInterface("a", invalid)', 24],
  ['GetInterface("a", 42)', 24],
  ['textOps.len()', 237],
  ['textOps.decodeURIComponent()', 237],
  ['textOps.encodeURIComponent(0)', 244],
  ['view.id.encodeURIComponent(1)', 244],
  ['box("x").decodeURIComponent(true)', 244],
  ['bag.decodeURIComponent()', 244],
  ['textOps.len("x")', 244],
  ['textOps.mid(1, 2)', 237],
  ['textOps.mid("abcd", 1, 2)', 244],
  ['textOps.toStr()', 244],
  ['arrayRef.count()', 237],
  ['arrayRef.count([1])', 244],
  ['recordRef.count()', 237],
  ['recordRef.addReplace("key", 2)', 237],
  ['recordRef.lookupCI("key")', 237],
  ['recordRef.constructor()', 244],
];

export async function checkInterfaces(sceneCheck, check) {
  await check(
    'interfaces.brs',
    `sub Main()
      bitmap = createObject("roBitmap", {width: 2, height: 2})
      png = bitmap.getPng(0, 0, 2, 2)
      if FindMemberFunction(png, "push") <> invalid then throw "unavailable PNG method"
      if GetInterface(png, "ifArraySlice") <> invalid then throw "unavailable PNG interface"
      data = parseJson("{""$extendFile"":""base.json"",""list"":[""text"",4,true,2.5,null]}")
      print parentFile(data);" ";parentFile({"$extendFile":14})
      print type(data["$extendFile"]);" ";type(data.list[0], 3)
      print type(data.list[1]);" ";type(data.list[2]);" ";type(data.list[3]);" ";type(data.list[4])
      data["$extendFile"] = "changed"
      print type(data["$extendFile"]);" ";type(data["$extendFile"], 3)
      ${queries.map(([value, name]) => `print "interface ";type(getInterface(${value}, "${name}"))`).join('\n')}
    end sub
    ${configuration}`,
    async (page, logs) => {
      await page.waitForLoadState('networkidle');
      assert.deepEqual(logs, [
        'base.json missing',
        'String roString',
        'Integer Boolean Float Invalid',
        'roString String',
        ...queries.map(([, , expected]) => 'interface ' + expected),
      ]);
    }
  );
  await sceneCheck(
    'interface-handles',
    '<Label id="status" />',
    `sub init()
      view = m.top.findNode("status")
      viaQuery = GetInterface(view, "IFSGNODEFIELD")
      viaMethod = FindMemberFunction(view, "getField")
      alias = viaQuery
      bag = {item: viaMethod}
      util = CreateObject("roUtils")
      if type(alias, 3) <> "ifSGNodeField" or type(bag.item) <> "ifSGNodeField" then throw "lost type"
      if util.isSameObject(alias, viaQuery) or util.isSameObject(view, viaQuery) then throw "identity"
      if util.isSameObject(viaMethod, viaQuery) or util.isSameObject(view, viaMethod) then throw "method"
      if GetInterface(view, "getField") <> invalid or FindMemberFunction(view, "ifSGNodeField") <> invalid then throw "wrong lookup"
      if GetInterface(viaMethod, "ifSGNodeDict") <> invalid then throw "foreign interface"
      if type(GetInterface(viaMethod, "ifSGNodeField")) <> "ifSGNodeField" then throw "same interface"
      if type(FindMemberFunction(viaQuery, "setField")) <> "ifSGNodeField" then throw "sibling"
      if FindMemberFunction(viaMethod, "subtype") <> invalid then throw "foreign method"
      if FindMemberFunction(viaMethod, "constructor") <> invalid then throw "host method"
      textOps = GetInterface(view.id, "ifStringOps")
      arrayRef = GetInterface([1], "ifArray")
      recordRef = GetInterface(bag, "ifAssociativeArray")
      ${rejected
        .map(
          ([expr], i) => `try
        result = ${expr}
      catch e
        print "case${i} ";e.number
      end try`
        )
        .join('\n')}
      if view.id <> "status" or bag.doesExist("key") then throw "receiver mutated"
      file = parentFile(ParseJson(ReadAsciiFile("pkg:/config.json")))
      view.text = ReadAsciiFile("pkg:/" + file)
    end sub
    ${configuration}`,
    async (page, logs) => {
      await page.getByText('parent loaded').waitFor();
      assert.deepEqual(
        logs.filter(line => line.startsWith('case')),
        rejected.map(([, number], i) => 'case' + i + '  ' + number)
      );
    },
    { files: { 'config.json': strToU8('{"$extendFile":"base.txt"}'), 'base.txt': strToU8('parent loaded') } }
  );
}
