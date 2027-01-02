import { strict as assert } from 'node:assert';
import { strToU8, zipSync } from 'fflate';

function library(name, step) {
  return zipSync({
    manifest: strToU8('sg_component_libs_provided=' + name + '\nbs_const=IsLibrary=true'),
    'components/Counter.xml': strToU8(`<component name="Counter" extends="Base">
      <script uri="pkg:/components/shared.brs"/>
      <script uri="shared.brs"/>
      <children><Marker id="nested"/></children>
    </component>`),
    'components/Base.xml': strToU8(`<component name="Base" extends="Group">
      <interface>
        <field id="caption" type="string" alias="label.text" value="initial" onChange="changed"/>
        <function name="advance"/>
        <function name="measure"/>
      </interface>
      <children><Label id="label"/></children>
      <script><![CDATA[
        sub init()
          m.value = 0
          m.events = 0
          m.step = configure()
        end sub
        function configure()
          throw "base implementation"
        end function
        sub changed()
          ' A fresh script scope can receive an alias change before init.
          if m.events = invalid then m.events = 0
          m.events++
        end sub
        function measure(n) as float
          return n
        end function
        function advance()
          m.value += m.step
          m.global.total += m.step
          m.top.caption = m.value.toStr()
          return [m.value, GetGlobalAA().events]
        end function
      ]]></script>
    </component>`),
    'components/shared.brs': strToU8(`function configure()
      #if IsLibrary
        return ${step}
      #else
        #error expected library flags
      #end if
    end function
    sub init()
      if m.top.caption <> "initial" then throw "missing alias default"
      marker = CreateObject("roSGNode", "Marker")
      if marker.value <> "${name}" or m.top.findNode("nested").value <> "${name}" then throw "wrong library"
      if m.top.createChild("Marker").value <> "${name}" then throw "wrong child"
    end sub`),
    'components/Marker.xml': strToU8(`<component name="Marker" extends="Node">
      <interface><field id="value" type="string" value="${name}"/></interface>
    </component>`),
  });
}

export async function checkLibraries(sceneCheck, check) {
  await sceneCheck(
    'library-scope',
    `<ComponentLibrary id="Alpha" uri="pkg:/A.zip"/>
     <ComponentLibrary id="Beta"/>
     <Label id="status"/>`,
    `sub init()
      m.a = m.top.findNode("Alpha")
      m.b = m.top.findNode("Beta")
      if not m.a.isSubtype("Node") or m.a.subtype() <> "ComponentLibrary" then throw "library hierarchy"
      if m.a.loadStatus <> "loading" or m.b.loadStatus <> "none" then throw "initial state"
      m.a.observeField("loadStatus", "loaded")
      m.b.observeField("loadStatus", "loaded")
      m.b.uri = "https://unit.invalid/B.zip"
    end sub
    sub loaded(event)
      print event.getNode() + "=" + event.getData()
      if m.a.loadStatus <> "ready" or m.b.loadStatus <> "ready" then return
      x = CreateObject("roSGNode", "alpha:counter")
      y = CreateObject("roSGNode", "Alpha:Counter")
      z = CreateObject("roSGNode", "Beta:Counter")
      if x.subtype() <> "Counter" or not x.isSubtype("Base") or x.parentSubtype("Alpha:Counter") <> "Base" then throw "ancestry"
      if x.isSameNode(y) or x.callFunc("configure") <> invalid then throw "private method"
      if type(x.callFunc("measure", 3)) <> "roFloat" then throw "typed result"
      result = y.callFunc("measure", 2)
      if type(result, 3) <> "Float" or result <> 2 then throw "typed assignment"
      result = 8
      if type(result) <> "Integer" then throw "stale result type"
      if CreateObject("roSGNode", "Marker").value <> "host" then throw "host shadowed"
      if x.callFunc("advance")[0] <> 2 or x.callFunc("advance")[0] <> 4 then throw "override"
      if y.callFunc("advance")[0] <> 2 or z.callFunc("advance")[0] <> 5 then throw "instance leak"
      if m.global.total <> 11 then throw "shared global"
      if x.findNode("label").text <> "4" or y.getField("caption") <> "2" then throw "alias read"
      x.findNode("label").text = "child"
      if x.caption <> "child" or x.callFunc("advance")[1] <> 4 then throw "alias propagation"
      copy = x.clone(true)
      if copy.caption <> "6" then throw "cloned alias"
      copy.caption = "copy"
      if copy.findNode("label").text <> "copy" or x.caption <> "6" then throw "alias leak"
      m.top.findNode("status").text = "scopes passed"
    end sub`,
    async (page, logs) => {
      await page.getByText('scopes passed').waitFor();
      assert.deepEqual(logs, ['Beta=loading', 'Alpha=ready', 'Beta=ready']);
      assert.deepEqual(
        await page.evaluate(() =>
          performance
            .getEntriesByType('resource')
            .filter(entry => !entry.name.startsWith(location.origin + '/'))
            .map(entry => entry.name)
        ),
        []
      );
    },
    {
      files: {
        'A.zip': library('Alpha', 2),
        'components/Marker.xml': strToU8(`<component name="Marker" extends="Node">
          <interface><field id="value" type="string" value="host"/></interface>
        </component>`),
        'components/shared.brs': strToU8('function configure()\n return 100\nend function'),
      },
      resources: { 'https/unit.invalid/B.zip': library('Beta', 5) },
    }
  );

  await sceneCheck(
    'library-errors',
    '<ComponentLibrary id="first" uri="pkg:/lib.zip"/><Label id="status"/>',
    `sub init()
      m.original = m.top.findNode("first")
      m.original.observeField("loadStatus", "loaded")
      m.retry = CreateObject("roSGNode", "ComponentLibrary")
      m.retry.id = "retry"
      m.retry.observeField("loadStatus", "failed")
      m.retry.uri = "pkg:/lib.zip"
      m.retry.uri = "https://unit.invalid/missing.zip"
    end sub
    sub loaded()
      if m.original.loadStatus <> "ready" then throw "original load"
    end sub
    sub failed()
      if m.retry.loadStatus = "loading" then return
      if m.retry.loadStatus <> "failed" then throw "unexpected status"
      if m.retry.uri = "https://unit.invalid/missing.zip"
        m.retry.uri = "pkg:/invalid.zip"
      else if m.retry.uri = "pkg:/invalid.zip"
        m.retry.uri = "pkg:/duplicate.zip"
      else
        if CreateObject("roSGNode","Alpha:Marker").value <> "Alpha" then throw "overwritten"
        m.top.findNode("status").text = "errors passed"
      end if
    end sub`,
    async (page, logs) => {
      await page.getByText('errors passed').waitFor();
      assert.equal(logs.length, 3);
      assert.match(logs[0], /retry: .*--resources/);
      assert.match(logs[1], /retry: .*components\/Bad.xml: Missing script components\/missing.brs/);
      assert.match(logs[2], /retry: Duplicate component alpha:/);
    },
    {
      files: {
        'lib.zip': library('Alpha', 2),
        'duplicate.zip': library('ALPHA', 4),
        'invalid.zip': zipSync({
          manifest: strToU8('sg_component_libs_provided=Wrong'),
          'components/Bad.xml': strToU8('<component name="Bad" extends="Node"><script uri="missing.brs"/></component>'),
        }),
      },
    }
  );

  const shared = library('Alpha', 2);
  await check(
    'library-lifetime.zip',
    zipSync({
      'source/main.brs': strToU8(`sub Main()
        for cycle = 1 to 3
          s = CreateObject("roSGScreen")
          scene = s.createScene("Host")
          s.show()
          a = scene.findNode("alias")
          b = scene.findNode("copy")
          p = CreateObject("roMessagePort")
          a.observeField("loadStatus", p)
          b.observeField("loadStatus", p)
          if CreateObject("roSGNode", "Alpha:Counter") <> invalid then throw "leaked provider"
          a.uri = "pkg:/first.zip"
          expectReady(p)
          if CreateObject("roSGNode", "alias:Counter") <> invalid then throw "id as namespace"
          if CreateObject("roSGNode", "Counter") <> invalid then throw "unqualified import"
          first = CreateObject("roSGNode", "Alpha:Counter")
          if first.isSubtype("Alpha:Counter") or not first.isSubtype("Counter") then throw "qualified type"
          if first.parentSubtype("Counter") <> "" or not first.isSubtype("Group") then throw "qualified parent"
          a.uri = "pkg:/missing.zip"
          if wait(500,p).getData() <> "failed" then throw "expected failure without loading"
          if CreateObject("roSGNode", "Alpha:Counter") <> invalid or first.isSubtype("Group") then throw "stale registration"
          b.uri = "pkg:/first.zip"
          expectReady(p)
          if first.isSubtype("Group") then throw "reattached old instance"
          a.uri = "pkg:/second.zip"
          expectReady(p)
          b.uri = "pkg:/missing.zip"
          if wait(500,p).getData() <> "failed" then throw "missing package"
          if not CreateObject("roSGNode", "Alpha:Counter").isSubtype("Group") then throw "removed other provider"
          b.uri = "pkg:/first.zip"
          if p.getMessage().getData() <> "loading" then throw "missing start"
          s.close()
          sleep(20)
          if p.getMessage() <> invalid or b.loadStatus = "ready" then throw "late registration"
        end for
        print "lifetime passed"
      end sub
      sub expectReady(p)
        if wait(500,p).getData() <> "loading" then throw "loading"
        if wait(500,p).getData() <> "ready" then throw "ready"
      end sub`),
      'components/Host.xml': strToU8(`<component name="Host" extends="Scene">
        <children><ComponentLibrary id="alias"/><ComponentLibrary id="copy"/></children>
      </component>`),
      'first.zip': shared,
      'second.zip': shared,
    }),
    async (page, logs) => {
      await page.waitForEvent('console', { predicate: message => message.text() === 'lifetime passed' });
      assert.equal(logs.filter(message => message.includes('Supply a local ZIP')).length, 6);
    }
  );

  await sceneCheck(
    'detached-label',
    '<Label id="status"/>',
    `sub init()
      for each mode in ["normal", "empty", "hidden", "explicit"]
        label = CreateObject("roSGNode", "Label")
        label.font = "font:SmallBoldSystemFont"
        if mode <> "empty" then label.text = "Sample"
        if mode = "hidden" then label.visible = false
        if mode = "explicit"
          label.width = 179
          label.height = 57
        end if
        before = label.localBoundingRect()
        m.top.appendChild(label)
        after = label.localBoundingRect()
        if before.width <> after.width or before.height <> after.height then throw "detached " + mode
        if mode = "normal" and (after.height <> 24 or after.width = 0) then throw "SmallBoldSystemFont"
        if mode = "explicit" and (after.width <> 179 or after.height <> 57) then throw "explicit size"
      end for
      m.top.findNode("status").text = "bounds passed"
    end sub`,
    page => page.getByText('bounds passed').waitFor()
  );
}
