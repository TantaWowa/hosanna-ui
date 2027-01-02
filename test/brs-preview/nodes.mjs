import { strict as assert } from 'node:assert';
import { strToU8 } from 'fflate';

// Fast, self-contained contracts. The offline conformance suite separately
// compares the complete, unmodified apps with the recorded device traces.
export async function checkNodes(sceneCheck) {
  // Ultra 4850X OS 16.0.4. A field read and a method call use separate
  // namespaces even for the same spelling, including after removeFields.
  await sceneCheck(
    'field-method-names',
    '<Handler id="handler"/><Relay id="relay"/><Label id="status"/>',
    `sub init()
      n = m.top.findNode("handler")
      for each name in ["keys", "count"]
        if not n.hasField(name) or not n.observeField(name, "report") then throw "missing field"
      end for
      if type(n.keys) <> "roArray" or type(n.count) <> "roInt" then throw "defaults"
      n["KeYS"] = ["OK", "down"]
      if not n.setField("COUNT", 7) then throw "set field"
      if n.keys[0] <> "OK" or n.getField("keys")[1] <> "down" or n["count"] <> 7 then throw "read"
      if type(n.keys()) <> "roList" or type(n.count()) <> "Integer" then throw "method types"
      if n.keys().count() <> n.count() or n.keys().toArray().count() <> n.count() then throw "inventory"
      if type(FindMemberFunction(n, "keys")) <> "ifAssociativeArray" then throw "member"
      if n.getFieldTypes().keys <> "stringarray" or n.getFields().count <> 7 then throw "metadata"
      g = CreateObject("roSGNode", "Group")
      if g.keys <> invalid or g.getField("keys") <> invalid then throw "method leaked"
      before = g.count()
      if not g.addField("KeYs", "stringarray", false) or not g.addField("getField", "string", false) then throw "add"
      if not g.addField("keys", "string", false) or g.getFieldTypes().keys <> "stringarray" then throw "duplicate"
      g.observeField("getField", "report")
      g.setFields({keys:n.keys, getField:"ok"})
      if g.getField <> "ok" or g.getField("keys")[1] <> "down" or g.count() <> before + 2 then throw "getField"
      clone = g.clone(false)
      if clone.keys[0] <> "OK" or clone.getField("getField") <> "ok" then throw "clone"
      g.removeFields(["KEYS"])
      if g.hasField("keys") or g.keys <> invalid or type(g.keys()) <> "roList" then throw "remove"
      if not g.addField("keys", "integer", false) then throw "readd"
      g.keys++
      if g.keys <> 1 or type(g.keys()) <> "roList" then throw "increment"
      relay = m.top.findNode("relay")
      relay.keys = ["Back"]
      if relay.keys[0] <> "Back" or relay.findNode("target").keys[0] <> "Back" then throw "alias"
      if type(relay.keys()) <> "roList" or n.keys[0] <> "OK" then throw "instance isolation"
      m.top.findNode("status").text = "field names checked"
    end sub
    sub report(event)
      print event.getField() + "=" + type(event.getData())
    end sub`,
    async (page, logs) => {
      await page.getByText('field names checked').waitFor();
      assert.deepEqual(logs, ['keys=roArray', 'count=roInt', 'getField=roString']);
    },
    {
      files: {
        'components/Handler.xml': strToU8(`<component name="Handler" extends="Group">
          <interface><field id="keys" type="stringarray"/><field id="count" type="integer"/></interface>
        </component>`),
        'components/Relay.xml': strToU8(`<component name="Relay" extends="Group">
          <interface><field id="keys" type="stringarray" alias="target.keys"/></interface>
          <children><Handler id="target"/></children>
        </component>`),
      },
    }
  );
  await sceneCheck(
    'update-child-records',
    '<Group id="holder"><Rectangle id="original"/></Group><Badge id="declared"/>',
    `sub init()
      for each add in [false, true]
        p = m.top.findNode("holder")
        original = p.getChild(0)
        start = p.getChildCount()
        a = {}
        a.SetModeCaseSensitive()
        a["subType"] = "Rectangle"
        a["width"] = 180
        a["height"] = 90
        a["color"] = "0x40E583FF"
        a["extra"] = 31
        p.update({children:[a, {subtype:""}, {subtype:"Missing"}, {}, {subtype:invalid}]},add)
        if p.getChildCount() <> start + 3 or not p.getChild(0).isSameNode(original) then throw "append"
        r = p.getChild(start)
        if r.subtype() <> "Rectangle" or r.width <> 180 or r.hasField("extra") <> add then throw "rectangle"
        if not r.getParent().isSameNode(p) or p.getChild(start+1).subtype() <> "Group" then throw "parent"
        if p.getChild(start+2).subtype() <> "Group" then throw "default"
        a["SUBTYPE"] = "Badge"
        a["subType"] = "Poster"
        a["text"] = "Badge"
        p.update({children:[{children:[a]}, {CHILDREN:[a,a]}]},add)
        left = p.getChild(start+3)
        right = p.getChild(start+4)
        if left.getChildCount() <> 0 or right.getChildCount() <> 1 then throw "repeated record"
        c = right.getChild(0)
        if not c.getParent().isSameNode(right) or c.subtype() <> "Badge" or c.text <> "Badge" then throw "nested"
        if c.hasField("subtype") or c.isSameNode(m.top.findNode("declared")) then throw "identity"
        if a["subType"] <> "Poster" or a["SUBTYPE"] <> "Badge" or a["subtype"] <> invalid then throw "modified AA"
        q = CreateObject("roSGNode","Group")
        q.addField("held","node",false)
        q.addField("raw","assocarray",false)
        q.update({held:a, raw:a, extra:a},add)
        if q.held.subtype() <> "Badge" or q.held.hasField("extra") <> add then throw "node field"
        if type(q.raw) <> "roAssociativeArray" or q.held.isSameNode(c) then throw "record"
        if q.hasField("extra") <> add then throw "addFields"
        if add and not q.extra.isSameNode(q.held) then throw "new node field"
        q.update({held:{subtype:"Missing"}},add)
        if q.held <> invalid then throw "missing type"
      end for
      child = CreateObject("roSGNode","Rectangle")
      cyclic = {children:[child]}
      cyclic.children.push(cyclic)
      g = CreateObject("roSGNode","Group")
      g.update({children:[cyclic]},false,{node:"not a constructor"})
      nested = g.getChild(0)
      if nested.getChildCount() <> 1 or not nested.getChild(0).isSameNode(child) then throw "live handle"
      m.top.findNode("declared").text = "Record checks passed"
    end sub`,
    async page => page.getByText('Record checks passed').waitFor(),
    { files: { 'components/Badge.xml': strToU8('<component name="Badge" extends="Label"/>') } }
  );
  await sceneCheck(
    'native-registry',
    '<Rows id="derived"/><Label id="status"/>',
    `sub init()
      rows = m.top.findNode("derived")
      if rows.subtype() <> "Rows" or not rows.isSubtype("aRRayGRID") then throw "derived grid"
      if rows.parentSubtype("ROWLIST") <> "ArrayGrid" then throw "native parent"
      if not rows.isSubtype("Group") or not rows.isSubtype("node") then throw "base ancestry"
      alias = CreateObject("roSGNode", "rEnderableNode")
      if alias.subtype() <> "Group" or alias.isSubtype("Group") or not alias.isSubtype("Node") then throw "alias"
      if alias.focusable or not CreateObject("roSGNode", "group").isSubtype("RenderableNode") then throw "group"
      if CreateObject("roSGNode", "ARRAYGRID") <> invalid then throw "abstract constructor"
      for each name in ["MissingExampleClass", "constructor", "__proto__"]
        message = ""
        try
          item = CreateObject("roSGNode", name)
        catch e
          message = e.message
        end try
        if message <> "Unsupported SceneGraph node " + name then throw "missing diagnostic " + message
      end for
      m.top.findNode("status").text = "native constructors checked"
    end sub`,
    async page => page.getByText('native constructors checked').waitFor(),
    { files: { 'components/Rows.xml': strToU8('<component name="Rows" extends="rOwLiSt"/>') } }
  );
  await sceneCheck(
    'field-types',
    '<Label id="status"/>',
    `sub init()
      n = createObject("roSGNode","Group")
      n.addField("stamp","time",false)
      n.addField("shade","color",false)
      n.addField("wide","longinteger",false)
      n.addField("amount","float",false)
      n.wide = 7
      n.stamp = 9
      p = createObject("roMessagePort")
      n.observeField("stamp",p)
      n.observeField("shade",p)
      n.stamp = 7&
      if n.setField("shade", n.getField("wide")) then throw "accepted long"
      if not n.setFields({stamp: n.getFields().wide}) then throw "bulk result"
      n.update({shade: wide()})
      if n.shade <> -1 or n.stamp <> 9 or p.getMessage() <> invalid then throw "rejected write mutated node"
      if not n.setField("stamp",7) or p.getMessage().getData() <> 7 then throw "integer rejected"
      n.observeField("amount",p)
      n.amount = 3
      n.amount = 4
      event = p.getMessage()
      value = event.getData()
      if type(value,3) <> "roFloat" or value <> 3 then throw "stale scalar snapshot"
      if type(n.getField("amount")) <> "roFloat" or type(n.getFields().amount) <> "roFloat" then throw "scalar type"
      if type(n.amount,3) <> "Float" or type(-n.amount) <> "Float" then throw "field to arithmetic"
      n.amount = 1.234567
      if n.amount.toStr() <> "1.23457" then throw "float precision"
      n.amount = 4
      n.addField("price","double",false)
      n.price = 4
      if type(n.price / 2) <> "Double" or type(4 / 2) <> "Float" then throw "division"
      if type(n.wide + 2) <> "LongInteger" or type(n.amount * 2) <> "Float" then throw "promotion"
      if integerArg(-3.75) <> -3 or integerResult(3.75) <> 3 then throw "numeric conversion"
      m.calls = 0
      amount = n[nextKey()] + n.getField(nextKey())
      if m.calls <> 2 or amount <> 8 or type(amount) <> "Float" then throw "duplicate field read"
      n.translation = [4,6]
      result = n.getFields().translation
      result[0] = 9
      if n.translation[0] <> 4 or type(n.translation[0],3) <> "roFloat" then throw "mutating read"
      values = [wide(), 7, 4.0]
      values.reverse()
      copy = values.slice()
      values.clear()
      if type(copy.shift(),3) <> "Float" or type(copy.pop()) <> "LongInteger" then throw "lost array type"
      values.push(7)
      if type(values[0],3) <> "Integer" then throw "stale array type"
      m.top.findNode("status").text = "numeric checks passed"
    end sub
    function nextKey()
      m.calls++
      return "amount"
    end function
    function integerArg(value as integer)
      return value
    end function
    function integerResult(value) as integer
      return value
    end function
    function wide(value=7&) as dynamic
      return value
    end function`,
    async page => page.getByText('numeric checks passed').waitFor()
  );
  await sceneCheck(
    'field-conversion',
    '<Label id="status"/>',
    `sub init()
      profile = createObject("roDeviceInfo").getOSVersion()
      for each key in ["major","minor","revision","build"]
        if type(profile[key]) <> "String" then throw "profile"
      end for
      n = createObject("roSGNode","node")
      if n.getField("missing") <> invalid or n.hasField("missing") then throw "missing field"
      n.missing = true
      if n.setField("missing", 5) or n.doesExist("missing") then throw "invented field"
      if n.observeField("missing","heard") then throw "observed missing field"
      n.addField("amount","float",false)
      n.observeField("amount","heard")
      n.amount = "2.5mm"
      if n.setField("amount", " 3") then throw "bad assignment"
      if not n.setFields({ amount: "2.5" }) then throw "setFields"
      n.update({amount: "&h10"})
      v = n["AMOUNT"]
      if type(v) <> "roFloat" or v <> 16 then throw "stored type"
      if type(n.amount) <> "roFloat" or type(n["amount"]) <> "roFloat" then throw "immediate type"
      obj = {amount: 16}
      v = obj.amount
      if type(v) <> "roInteger" or type(obj["amount"],3) <> "Integer" then throw "AA changed type"
      v = n.amount
      v = 16
      if type(v) <> "Integer" then throw "stale type"
      n.addFields({amount: 99, enabled: false})
      n.append({enabled: true, words: ["one"]})
      if n.amount <> 16 or n.enabled or n.words[0] <> "one" then throw "addFields"
      n.addField("pos", "vector2d", false)
      n.pos = "[1,2]"
      if n.setField("pos", [1]) or n.pos[0] <> 1 then throw "vector coercion"
      n.addField("color", "color", false)
      n.color = "#112233"
      if n.color <> &h112233ff then throw "opaque color"
      n.addField("ref", "uri", false)
      n.ref = "pkg:/image"
      if n.setField("ref", "1.png") or n.ref <> "pkg:/image" then throw "uri"
      n.removeFields(["amount"])
      if n.hasField("amount") then throw "remove"
      m.global.addField("countValue", "integer", true)
      m.global.countValue = "12.8"
      if m.global.countValue <> 12 then throw "global"
      print "trace="; 1; ","; -2
      m.top.findNode("status").text = "verified"
    end sub
    sub heard(event)
      print "trace=" + event.getData().toStr()
    end sub`,
    async (page, logs) => {
      await page.getByText('verified').waitFor();
      assert.deepEqual(
        logs.filter(line => line.startsWith('trace=')),
        ['trace=2.5', 'trace=16', 'trace= 1,-2']
      );
    }
  );
  // Ultra 4850X, OS 16.0.4. Scene and Group alternate, starting with Scene.
  // Each sequence is a fresh launch. Dialog completion can succeed more than once.
  const launch = 'AppLaunchComplete';
  const dialog = 'AppDialogInitiate';
  const dismiss = 'AppDialogComplete';
  const guide = 'EPGLaunchInitiate';
  const ready = 'EPGLaunchComplete';
  const sequences = [
    {
      name: 'beacon-order',
      calls: [
        'UnexpectedBeacon', guide, ready, dismiss, dialog, dismiss, dialog, dismiss, launch, launch,
        'applaunchcomplete', dialog, dismiss, ready, guide, ready, guide, ready,
      ],
      codes: [2, 1, 1, 4, 0, 0, 3, 0, 0, 3, 3, 4, 4, 4, 0, 0, 3, 3],
    },
    {
      name: 'beacon-cold',
      calls: [
        launch, launch, ready, guide, guide, ready, ready, dismiss, dialog, 'appdialogcomplete',
        dismiss, guide, ready, 'ColdStart', '',
      ],
      codes: [0, 3, 4, 0, 3, 0, 3, 4, 4, 4, 4, 3, 3, 2, 2],
    },
  ];
  for (const { name, calls, codes } of sequences) {
    await sceneCheck(
      name,
      '<Group id="holder"/><Label id="status"/>',
      `sub init()
        group = m.top.findNode("holder")
        nodes = [m.top, group]
        i = 0
        for each beacon in ${JSON.stringify(calls)}
          code = nodes[i mod 2].signalBeacon(beacon)
          print beacon + "=" + code.toStr() + ":" + type(code)
          i++
        next
        m.top.findNode("status").text = "beacons complete"
      end sub`,
      async (page, logs) => {
        await page.getByText('beacons complete').waitFor();
        assert.deepEqual(logs, calls.map((beacon, i) => `${beacon}=${codes[i]}:Integer`));
      }
    );
  }
  await sceneCheck(
    'member-queries',
    '<Label id="status" height="210"/>',
    `sub init()
      view = m.top.findNode("status")
      port = createObject("roMessagePort")
      for each node in [view, createObject("roSGNode","Node")]
        for each name in ["observeFieldScopedEx", "OBSERVEFIELDSCOPEDEX", "observeFieldScoped", "getField"]
          if type(FindMemberFunction(node, name)) <> "ifSGNodeField" then throw name
        next
        if type(FindMemberFunction(node, "SeTfOcUs")) <> "ifSGNodeFocus" then throw "focus"
        if type(FindMemberFunction(node, "update")) <> "ifSGNodeChildren" then throw "update"
        if type(FindMemberFunction(node, "findNode")) <> "ifSGNodeDict" then throw "dict"
        if type(FindMemberFunction(node, "SIGNALBEACON")) <> "ifSGNodeDict" then throw "beacon"
        if type(FindMemberFunction(node, "boundingRect")) <> "ifSGNodeBoundingRect" then throw "bounds"
        if type(FindMemberFunction(node, "keys")) <> "ifAssociativeArray" then throw "keys"
        node.addField("extra", "string", false)
        for each name in ["text","extra","getTitle","notThere","constructor","__proto__","toString","then","mount","div"]
          if FindMemberFunction(node, name) <> invalid then throw name
        next
      next
      if type(FindMemberFunction(port, "getMessage")) <> "ifMessagePort" then throw "port"
      if FindMemberFunction(port, "pushMessage") <> invalid then throw "private method"
      if type(FindMemberFunction([], "slice")) <> "ifArraySlice" then throw "array"
      if type(FindMemberFunction([], "sortBy")) <> "ifArraySort" then throw "sort"
      if type(FindMemberFunction([], "join")) <> "ifArrayJoin" then throw "join"
      if type(FindMemberFunction({}, "addReplace")) <> "ifAssociativeArray" then throw "record"
      if type(FindMemberFunction("text", "len")) <> "ifStringOps" then throw "string"
      if type(FindMemberFunction(1, "toStr")) <> "ifIntOps" then throw "integer"
      if type(FindMemberFunction(1.0, "toStr")) <> "ifToStr" then throw "float"
      if FindMemberFunction(invalid, "count") <> invalid then throw "invalid"
      ref = FindMemberFunction(view, "getField")
      if type(FindMemberFunction(ref, "getField")) <> "ifSGNodeField" then throw "interface lookup"
      failed = 0
      try
        ref.getField("id")
      catch e
        failed++
      end try
      try
        ref.count()
      catch e
        failed++
      end try
      if failed <> 2 then throw "interface dispatched"
      if view.observeFieldScopedEx("absent",port) or view.observeFieldScopedEx("text",invalid) then throw "registration"
      if not view.observeFieldScopedEx("TeXt",port) then throw "register"
      view.text = "Ready"
      view.unobserveFieldScoped("text")
      view.text = "Second"
      if not view.unobserveFieldScoped("TeXt") or not view.unobserveFieldScoped("TeXt") then throw "remove"
      view.text = "Done"
      event = port.getMessage()
      if type(FindMemberFunction(event, "getInfo")) <> "ifSGNodeEvent" then throw "event"
      if event.getField() <> "TeXt" or event.getData() <> "Ready" then throw "spelling"
      if type(event.getInfo()) <> "roAssociativeArray" or event.getInfo().count() <> 0 then throw "empty info"
      if port.getMessage().getData() <> "Second" or port.getMessage() <> invalid then throw "scoped removal"
      print "members verified"
    end sub`,
    async (page, logs) => {
      await page.getByText('Done').waitFor();
      assert.ok(logs.includes('members verified'));
    }
  );
  await sceneCheck(
    'scoped-port-snapshots',
    '<Label id="sender" height="210"/><Listener id="a"/><Listener id="b"/>',
    `sub init()
      view = m.top.findNode("sender")
      a = m.top.findNode("a")
      b = m.top.findNode("b")
      a.callFunc("attach", view)
      b.callFunc("attach", view)
      view.text = "Ready"
      view.id = "changed"
      view.height = 80
      a.callFunc("drop")
      view.text = "Next"
      b.callFunc("drop")
      view.text = "Done"
      a.callFunc("drain")
      b.callFunc("drain")
    end sub`,
    async (page, logs) => {
      await page.getByText('Done').waitFor();
      assert.deepEqual(logs.filter(line => line.startsWith('port ')), [
        'port a Ready sender 210',
        'port b Ready sender 210',
        'port b Next changed 80',
      ]);
    },
    {
      files: {
        'components/Listener.xml': strToU8(`<component name="Listener" extends="Group">
          <interface><function name="attach"/><function name="drop"/><function name="drain"/></interface>
          <script type="text/brightscript"><![CDATA[
            sub attach(source)
              m.source = source
              m.port = CreateObject("roMessagePort")
              names = ["id", "height", "absent"]
              if not source.observeFieldScopedEx("text",m.port,names) then throw "attach"
              names[1] = "width"
            end sub
            sub drop()
              m.source.unobserveFieldScoped("text")
            end sub
            sub drain()
              while true
                evt = m.port.getMessage()
                if evt = invalid then return
                info = evt.getInfo()
                if info.count() <> 2 or info.id <> evt.getNode() then throw "info"
                if not evt.getRoSGNode().isSameNode(m.source) then throw "source"
                print "port " + m.top.id + " " + evt.getData() + " " + info.id + " " + info.height.toStr()
                info.id = "local"
                if evt.getInfo().id <> "local" or m.source.id <> "changed" then throw "snapshot"
              end while
            end sub
          ]]></script></component>`),
      },
    }
  );
  await sceneCheck(
    'observer-scopes',
    '<Emitter id="sender"/><Listener id="a"/><Listener id="b"/><Label id="status"/>',
    `sub init()
      source = m.top.findNode("sender")
      m.top.findNode("a").callFunc("listen", source)
      m.top.findNode("b").callFunc("listen", source)
      port = createObject("roMessagePort")
      source.observeField("value", port, ["id"])
      source.ordinary = 4
      source.unobserveField("ordinary")
      source.ordinary = 5
      source.value = 1
      source.value = 1
      msg = port.getMessage()
      if msg.getInfo().id <> "sender" or msg.getData() <> 1 then throw "port"
      if not msg.getRoSGNode().isSameNode(source) or msg.getNode() <> "sender" then throw "identity"
      if msg.getField() <> "value" or port.getMessage().getData() <> 1 then throw "repeated field"
      source.unobserveField("value")
      source.value = 2
      if port.getMessage() <> invalid then throw "port unsubscribe"
      m.top.findNode("status").text = "observed"
    end sub`,
    async (page, logs) => {
      await page.getByText('observed').waitFor();
      assert.deepEqual(
        logs.filter(line => line.startsWith('scope ')),
        [
          'scope a4',
          'scope b4',
          'scope xml1',
          'scope a1',
          'scope b1',
          'scope xml1',
          'scope b1',
          'scope xml2',
          'scope b2',
        ]
      );
    },
    {
      files: {
        'components/Emitter.xml': strToU8(`<component name="Emitter" extends="Group">
        <interface>
          <field id="value" type="integer" alwaysNotify="true" onChange="report"/>
          <field id="ordinary" type="integer"/>
        </interface>
        <script type="text/brightscript"><![CDATA[
        sub report()
          print "scope xml" + m.top.value.toStr()
        end sub
        ]]></script></component>`),
        'components/Listener.xml': strToU8(`<component name="Listener" extends="Group">
        <interface><function name="listen"/></interface>
        <script type="text/brightscript"><![CDATA[
        sub listen(source)
          m.owner = source
          source.observeFieldScoped("value", "receive")
          source.observeField("ordinary", "receive")
        end sub
        sub receive(event)
          print "scope " + m.top.id + event.getData().toStr()
          if m.top.id = "a" and event.getField() = "value" then m.owner.unobserveFieldScoped("value")
        end sub
        ]]></script></component>`),
      },
    }
  );
  await sceneCheck(
    'child-lifecycle',
    '<Widget id="original"/><Label id="status"/>',
    `sub init()
      w = m.top.findNode("original")
      if not w.getScene().isSameNode(m.top) then throw "scene"
      if w.subtype() <> "Widget" or w.parentSubtype("widget") <> "Group" then throw "subtype"
      if not w.isSubtype("node") then throw "root"
      if w.appendChild(m.top) or w.appendChild(w) then throw "cycle"
      child = w.findNode("square")
      extra = w.createChildren(2, "Group")
      if not w.insertChild(extra[1], 0) then throw "insert"
      if not w.getChildren(-1, 0)[1].isSameNode(child) then throw "order"
      if not w.removeChildrenIndex(1,0) or extra[1].getParent() <> invalid then throw "detach"
      other = createObject("roSGNode","Group")
      other.appendChild(extra[0])
      if not extra[0].getParent().isSameNode(other) or w.getChildCount() <> 1 then throw "reparent"
      w.addField("bag","assocarray",false)
      port = createObject("roMessagePort")
      input = {nested: [1, port], link: child, device: createObject("roDeviceInfo"), callback: init}
      input.loop = input
      w.bag = input
      input.nested[0] = 4
      value = w.bag
      if value.doesExist("device") or value.doesExist("callback") then throw "uncopyable handle"
      if value.nested.count() <> 2 or value.nested[1] <> invalid then throw "array slot"
      value.nested[0] = 2
      if value.loop.nested[0] <> 2 or w.bag.nested[0] <> 1 then throw "copy"
      shallow = w.clone(false)
      deep = w.clone(true)
      if shallow.getChildCount() <> 0 or deep.getChildCount() <> 1 then throw "copy depth"
      if not deep.bag.link.isSameNode(child) then throw "reference copied"
      if deep.findNode("square").isSameNode(child) then throw "child aliased"
      deep.findNode("square").width = 80
      if child.width <> 40 then throw "child mutation leaked"
      deep.bag = {nested: [9]}
      if w.bag.nested[0] <> 1 then throw "clone mutation leaked"
      if deep.callFunc("token") <> invalid or w.callFunc("token") <> "original" then throw "clone scope"
      bare = createObject("roSGNode", "Bare").clone(true)
      if bare.subtype() <> "Node" or bare.hasField("extra") then throw "bare clone"
      m.top.findNode("status").text = "isolated"
    end sub`,
    async page => {
      await page.getByText('isolated').waitFor();
      assert.equal(await page.locator('#square').count(), 1);
      assert.equal((await page.locator('#square').boundingBox()).width, 40);
    },
    {
      files: {
        'components/Bare.xml': strToU8(`<component name="Bare" extends="Node">
        <interface><field id="extra" type="string"/></interface></component>`),
        'components/Widget.xml': strToU8(`<component name="Widget" extends="Group">
        <interface><function name="token"/></interface>
        <children><Rectangle id="square" width="40" height="40"/></children>
        <script type="text/brightscript"><![CDATA[
        sub init()
          m.token = "original"
        end sub
        function token()
          return m.token
        end function
        ]]></script></component>`),
      },
    }
  );
  // The same container may be held by a caller, a detached function or m.
  // These counts come from an Ultra 4850X running Roku OS 16.0.4.
  await sceneCheck(
    'field-transfers',
    '<Plain id="plain"/><Mover id="work"/><Label id="status"/>',
    `sub init()
      plain = m.top.findNode("plain")
      w = m.top.findNode("work")
      if plain.callFunc("checkOwner") <> 20 or w.callFunc("checkOwner") <> 1 then throw "shared owner"
      if plain.callFunc("checkOwner") <> 20 then throw "wrong function table"
      if w.callFunc("exercise", 23) <> 2 then throw "boxed callFunc parameter"
      u = createObject("roUtils")
      if u.isSameObject(4, 4) or u.isSameObject(invalid, invalid) then throw "primitive identity"
      boxed = box(4)
      clone = u.deepCopy(boxed)
      if type(clone) <> "roInt" or u.isSameObject(clone, boxed) or not u.isSameObject(boxed, boxed) then throw "box identity"
      if type(u.deepCopy("ok")) <> "roString" or type(u.deepCopy(false)) <> "roBoolean" then throw "box type"
      if type(u.deepCopy(createObject("roDateTime"))) <> "roInvalid" then throw "unsupported object"
      label = m.top.findNode("status")
      w.addField("data", "assocarray", false)
      w.addField("list", "array", false)
      w.list = [label, label]
      a = w.list
      if u.isSameObject(a[0], a[1]) or not a[0].isSameNode(a[1]) then throw "array handles"
      b = u.deepCopy([label, label])
      if not u.isSameObject(b[0], b[1]) or u.isSameObject(b[0], label) then throw "deep copy handles"
      ref = {first:label, second:label}
      if not w.setRef("data", ref) then throw "setRef"
      if not u.isSameObject(w.getRef("DATA"), ref) or w.moveFromField("data") <> invalid then throw "reference lost"
      aa = w.data
      if not u.isSameObject(aa.first, aa.second) or u.isSameObject(aa.first, label) then throw "AA handles"
      w.data = ref
      if w.canGetRef("data") then throw "ordinary overwrite"
      w.data.first.text = "transfers checked"
    end sub`,
    async page => page.getByText('transfers checked').waitFor(),
    {
      files: {
        'components/Plain.xml': strToU8(`<component name="Plain" extends="Group">
          <interface><function name="checkOwner"/></interface>
          <script uri="pkg:/source/Reader.brs"/>
          <script><![CDATA[
            function transfer(n, data)
              return 20
            end function
          ]]></script>
        </component>`),
        'components/Mover.xml': strToU8(`<component name="Mover" extends="Group">
          <interface>
            <function name="exercise"/><function name="checkOwner"/>
            <field id="bag" type="assocarray"/>
          </interface>
          <script uri="pkg:/source/Reader.brs"/><script uri="Transfer.brs"/>
        </component>`),
        'source/Reader.brs': strToU8(`function checkOwner()
          m.trace = ""
          held = {value: 1}
          return route(m.top, {value: held})
        end function
        function exercise(seed)
          if type(seed) <> "roInt" then throw "seed type"
          m.trace = ""
          held = { value: 3 }
          payload = { first: held, second: held }
          if route(m.top, payload) <> 1 or payload.count() <> 0 then throw "two callers"
          if m.trace <> "nfa" then throw "operand order"
          detached = transfer
          if detached(m.top, { value: held }) <> 1 then throw "detached"
          m.alias = held
          held = invalid
          callbacks = { send: transfer, trace: "" }
          key = "send"
          if callbacks[key](m.top, { value: m.alias }) <> 1 or callbacks.trace <> "sent" then throw "callback receiver"
          payload = { value: m.alias }
          m.alias = invalid
          if callbacks.send(m.top, payload) <> 0 then throw "dropped"
          x = box(3)
          if transfer(m.top, { nested: [x] }) <> 1 then throw "boxed"
          a = 3
          if transfer(m.top, { nested: [a] }) <> 0 then throw "scalar"
          held = { value: seed }
          return transfer(m.top, { nested: held })
        end function
        function route(n, payload)
          return transfer(n, payload)
        end function`),
        'components/Transfer.brs': strToU8(`function transfer(n, payload)
          if m.top = invalid then m.trace = "sent"
          return mark("n", n).moveIntoField(mark("f", "bag"), mark("a", payload))
        end function
        function mark(key, value)
          m.trace += key
          return value
        end function`),
      },
    }
  );
  await sceneCheck(
    'row-replacement',
    '<RowList id="rows" itemSize="[160,80]" rowItemSize="[[80,50]]" showRowLabel="[true]" numRows="1"/>',
    `sub init()
      list = m.top.findNode("rows")
      root = createObject("roSGNode","ContentNode")
      row = root.createChild("ContentNode")
      row.title = "old"
      list.content = root
      list.observeField("content","onContent")
      row = createObject("roSGNode","ContentNode")
      row.title = "new row"
      item = row.createChild("ContentNode")
      item.addField("itemWidth", "float", false)
      item.itemWidth = "80"
      root.replaceChild(row,0)
    end sub
    sub onContent(event)
      print "changed=" + event.getData().getChild(0).getChild(0).itemWidth.toStr()
    end sub`,
    async (page, logs) => {
      await page.getByText('new row').waitFor();
      assert.equal(await page.getByText('old').count(), 0);
      assert.equal(logs.filter(line => line === 'changed=80').length, 1);
    }
  );
}
