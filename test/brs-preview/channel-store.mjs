import { strict as assert } from 'node:assert';
import { strToU8 } from 'fflate';

// Offline ChannelStore regressions for BrightScript preview.
// Metadata verified on an Ultra 4850X running Roku OS 16.0.4 (34 fields,
// parentSubtype SceneGraph::Node, focusable = false). All responses are
// synthetic local simulations with zero external requests or hardware commands.
export async function checkChannelStore(sceneCheck) {
  await sceneCheck(
    'channelstore-metadata',
    '<ChannelStore id="xmlStore" /><Label id="status" />',
    `sub init()
      s = CreateObject("roSGNode", "ChannelStore")
      if s = invalid then throw "constructor returned invalid"
      if s.subtype() <> "ChannelStore" then throw "subtype " + s.subtype()
      if s.parentSubtype("ChannelStore") <> "SceneGraph::Node" then throw "parent " + s.parentSubtype("ChannelStore")
      if s.isSubtype("Node") then throw "ChannelStore should not report isSubtype(Node)"
      if not s.isSubtype("SceneGraph::Node") then throw "missing SceneGraph::Node ancestry"
      if s.focusable then throw "focusable should default false"
      if m.top.findNode("xmlStore").subtype() <> "ChannelStore" then throw "xml element"

      types = s.getFieldTypes()
      if types.count() <> 34 then throw "field count " + types.count().toStr()

      for each key in ["id", "appContext", "channelCredData", "command", "nonce", "requestedUserData"]
        if types[key] <> "string" then throw "string field " + key + "=" + types[key]
      end for
      if types["appLogEvent"] <> "integer" then throw "appLogEvent type " + types["appLogEvent"]
      for each key in ["fakeServer", "focusable"]
        if types[key] <> "boolean" then throw "bool field " + key + "=" + types[key]
      end for
      for each key in ["change", "deltaOrder", "request", "requestStatus"]
        if types[key] <> "assocarray" then throw "aa field " + key + "=" + types[key]
      end for
      nodeKeys = [
        "focusedChild", "appContextEx", "catalog", "channelCred", "confirmPartnerOrder",
        "confirmPartnerOrderStatus", "deviceAttestationToken", "methodOfPaymentStatus",
        "order", "orderStatus", "purchases", "requestedUserDataInfo", "requestPartnerOrder",
        "requestPartnerOrderStatus", "storeCatalog", "storeChannelCredDataStatus",
        "upgrade", "userData", "userPaymentConsent", "userRegionData", "validatePinStatus"
      ]
      for each key in nodeKeys
        if types[key] <> "node" then throw "node field " + key + "=" + types[key]
      end for

      if s.requestedUserData <> "all" then throw "requestedUserData default"
      if s.fakeServer <> false or s.appLogEvent <> 0 then throw "scalar defaults"
      if s.deltaOrder <> invalid or s.request <> invalid or s.requestStatus <> invalid then throw "aa defaults"
      if s.catalog <> invalid or s.orderStatus <> invalid or s.storeChannelCredDataStatus <> invalid then throw "node defaults"

      ' Node fields reject non-node values and clear non-ContentNode SG nodes
      if s.setField("order", "not-a-node") then throw "accepted string for node field"
      g = CreateObject("roSGNode", "Group")
      s.order = g
      if s.order <> invalid then throw "accepted non-ContentNode"

      m.top.findNode("status").text = "channelstore metadata ok"
    end sub`,
    async page => {
      await page.getByText('channelstore metadata ok').waitFor();
    }
  );

  await sceneCheck(
    'channelstore-offline-flows',
    '<ChannelStore id="store" /><Label id="status" />',
    `sub init()
      m.store = m.top.findNode("store")
      m.step = 0
      m.store.observeField("command", "onCommand")
      m.store.observeField("catalog", "onCatalog")
      m.store.observeField("orderStatus", "onOrderStatus")
      m.store.observeField("requestStatus", "onRequestStatus")
      m.store.observeField("userData", "onUserData")
      m.store.observeField("userRegionData", "onRegion")
      m.store.observeField("storeChannelCredDataStatus", "onCredStored")
      m.store.observeField("channelCred", "onCredRead")
      m.store.observeField("requestPartnerOrderStatus", "onPartnerReq")
      m.store.observeField("confirmPartnerOrderStatus", "onPartnerConfirm")

      ' Step 0: unavailable when fakeServer = false
      m.store.command = "getCatalog"
    end sub

    sub onCommand(event)
      print "cmd:" + event.getData()
    end sub

    sub onCatalog(event)
      c = event.getData()
      print "cat:" + c.status.toStr() + ":" + c.simulated.toStr() + ":" + c.getChildCount().toStr()
      if m.step = 0
        if c.status <> -4 or not c.simulated then throw "expected unavailable catalog"
        m.step = 1
        m.store.fakeServer = true
        m.store.command = "getCatalog"
      else if m.step = 1
        if c.status <> 1 or not c.simulated or c.getChildCount() <> 1 then throw "expected fixture catalog"
        if c.getChild(0).code <> "sub_hd" then throw "catalog code"
        m.step = 2
        ' Invalid product error (-3) via deltaOrder
        m.store.deltaOrder = { code: "bad_sku", qty: 1 }
        m.store.command = "doOrder"
      end if
    end sub

    sub onOrderStatus(event)
      o = event.getData()
      print "ord:" + o.status.toStr() + ":" + o.simulated.toStr() + ":" + o.getChildCount().toStr()
      if m.step = 2
        if o.status <> -3 or not o.simulated then throw "expected invalid product error"
        m.step = 3
        ' Remove bad_sku, add valid sub_hd, retry doOrder
        m.store.deltaOrder = { code: "bad_sku", qty: -1 }
        m.store.deltaOrder = { code: "sub_hd", qty: 1 }
        if m.store.order.getChildCount() <> 1 then throw "deltaOrder count"
        m.store.command = "doOrder"
      else if m.step = 3
        if o.status <> 1 or not o.simulated or o.getChildCount() <> 1 then throw "expected order success"
        if o.getChild(0).purchaseId <> "sim-p-2" then throw "purchaseId"
        m.step = 4
        m.store.requestedUserData = "email,firstname"
        info = CreateObject("roSGNode", "ContentNode")
        info.addFields({ context: "signin" })
        m.store.requestedUserDataInfo = info
        m.store.command = "getUserData"
      end if
    end sub

    sub onUserData(event)
      u = event.getData()
      if u = invalid or not u.simulated then throw "userData"
      if u.email <> "simulated.user@example.invalid" or u.hasField("firstName") then throw "signin filter"
      print "user:ok"
      m.store.command = "getUserRegionData"
    end sub

    sub onRegion(event)
      r = event.getData()
      if r = invalid or r.country <> "US" or not r.simulated then throw "region"
      print "region:ok"
      m.store.channelCredData = "local-token"
      m.store.command = "storeChannelCredData"
    end sub

    sub onCredStored(event)
      st = event.getData()
      if st = invalid or st.subtype() <> "ContentNode" or st.status <> 0 or not st.simulated then throw "credStore"
      print "credStore:ok"
      m.store.command = "getChannelCred"
    end sub

    sub onCredRead(event)
      cr = event.getData()
      if cr = invalid or cr.status <> 0 or not cr.simulated then throw "credRead"
      parsed = ParseJson(cr.json)
      if parsed.channel_data <> "local-token" or not parsed.simulated then throw "credData"
      print "credRead:ok"
      req = CreateObject("roSGNode", "ContentNode")
      req.addFields({ code: "rent_1", price: "2.99" })
      m.store.requestPartnerOrder = req
      m.store.command = "requestPartnerOrder"
    end sub

    sub onPartnerReq(event)
      st = event.getData()
      if st = invalid or st.status <> "Success" or not st.simulated then throw "partnerReq"
      m.partnerOrderId = st.orderId
      confirm = CreateObject("roSGNode", "ContentNode")
      confirm.addFields({ orderId: m.partnerOrderId })
      m.store.confirmPartnerOrder = confirm
      m.partnerDone = false
      m.store.command = "confirmPartnerOrder"
    end sub

    sub onPartnerConfirm(event)
      st = event.getData()
      if not m.partnerDone
        if st.status <> "Success" or not st.simulated then throw "partnerConfirm"
        m.partnerDone = true
        print "partner:ok"
        ' Replay single-use orderId -> failure -3
        m.store.command = "confirmPartnerOrder"
      else
        if st.status <> "Failure" or st.errorCode <> "-3" then throw "partnerReplay"
        print "partnerReplay:err"
        m.reqStep = 0
        m.store.request = { command: "GetRokuCustomerId", context: { id: "c1", n: 7 } }
      end if
    end sub

    sub onRequestStatus(event)
      rs = event.getData()
      if m.reqStep = 0
        if rs.status <> 1 or rs.requestid <> 0 or not rs.simulated then throw "custId status"
        if rs.context.id <> "c1" or rs.context.n <> 7 then throw "custId context"
        if len(rs.result.rokucustomerid) <> 32 then throw "custId length"
        print "req:custid"
        m.reqStep = 1
        m.store.request = { command: "getrokucustomerid", context: { id: "bad" } }
      else if m.reqStep = 1
        if rs.status <> -4 or rs.statusmessage <> "Invalid request" or rs.requestid <> 1 then throw "bad cmd"
        if rs.context.id <> "bad" then throw "bad cmd context"
        print "req:invalid"
        m.top.findNode("status").text = "channelstore flows ok"
      end if
    end sub`,
    async (page, logs) => {
      await page.getByText('channelstore flows ok').waitFor();
      assert.deepEqual(
        logs.filter(line => line !== 'created content node'),
        [
        'cmd:getCatalog',
        'cat:-4:true:0',
        'cmd:getCatalog',
        'cat:1:true:1',
        'cmd:doOrder',
        'ord:-3:true:0',
        'cmd:doOrder',
        'ord:1:true:1',
        'cmd:getUserData',
        'user:ok',
        'cmd:getUserRegionData',
        'region:ok',
        'cmd:storeChannelCredData',
        'credStore:ok',
        'cmd:getChannelCred',
        'credRead:ok',
        'cmd:requestPartnerOrder',
        'cmd:confirmPartnerOrder',
        'partner:ok',
        'cmd:confirmPartnerOrder',
        'partnerReplay:err',
        'req:custid',
        'req:invalid',
      ]);
    },
    {
      files: {
        'csfake/GetCatalog.xml': strToU8(
          '<result><products><product><code>sub_hd</code><name>HD Monthly</name><cost>$5.99</cost></product></products></result>'
        ),
        'csfake/GetPurchases.xml': strToU8(
          '<result><products><product><code>sub_hd</code><qty>1</qty><purchaseId>sim-p-1</purchaseId></product></products></result>'
        ),
        'csfake/PlaceOrder.xml': strToU8(
          '<result><id>ord-100</id><order><item><code>sub_hd</code><qty>1</qty><purchaseId>sim-p-2</purchaseId></item></order></result>'
        ),
        'csfake/CheckOrder.xml': strToU8('<result><id>ord-100</id></result>'),
      },
    }
  );

  await sceneCheck(
    'channelstore-cancel-error-retry',
    '<ChannelStore id="store" /><Label id="status" />',
    `sub init()
      m.store = m.top.findNode("store")
      m.attempts = 0
      m.store.observeField("orderStatus", "onOrder")
      m.store.observeField("requestStatus", "onReq")
      m.store.deltaOrder = { code: "plan_1", qty: 1 }
      m.store.command = "doOrder"
    end sub

    sub onOrder(event)
      o = event.getData()
      m.attempts++
      print "order:" + m.attempts.toStr() + ":" + o.status.toStr() + ":" + o.simulated.toStr()
      if m.attempts < 4
        m.store.command = "doOrder"
      else
        m.v2Attempts = 0
        m.store.request = { command: "GetCatalog", params: {}, context: { attempt: 1 } }
      end if
    end sub

    sub onReq(event)
      r = event.getData()
      m.v2Attempts++
      print "v2:" + m.v2Attempts.toStr() + ":" + r.status.toStr() + ":" + r.simulated.toStr()
      if m.v2Attempts = 1
        m.store.request = { command: "GetCatalog", params: {}, context: { attempt: 2 } }
      else
        m.top.findNode("status").text = "channelstore retry ok"
      end if
    end sub`,
    async (page, logs) => {
      await page.getByText('channelstore retry ok').waitFor();
      assert.deepEqual(
        logs.filter(line => line !== 'created content node'),
        [
        'order:1:-1:true',
        'order:2:2:true',
        'order:3:-9:true',
        'order:4:1:true',
        'v2:1:-1:true',
        'v2:2:1:true',
      ]);
    },
    {
      files: {
        'csfake/fixtures.json': strToU8(
          JSON.stringify({
            order: [
              { outcome: 'unavailable' },
              { outcome: 'cancelled' },
              { outcome: 'error', status: -9, statusMessage: 'Simulated payment gateway error' },
              { outcome: 'success' },
            ],
            catalog: [
              { outcome: 'unavailable' },
              { outcome: 'success', items: [{ code: 'plan_1', name: 'Simulated Plan' }] },
            ],
          })
        ),
      },
    }
  );

  await sceneCheck(
    'channelstore-teardown',
    '<Label id="status" text="teardown ready" />',
    `sub init()
      m.store = CreateObject("roSGNode", "ChannelStore")
      m.store.fakeServer = true
      m.store.observeField("catalog", "onLate")
      m.store.observeField("requestStatus", "onLate")
      m.store.command = "getCatalog"
      m.store.request = { command: "GetRokuCustomerId" }
    end sub

    sub onLate()
      print "LATE_CALLBACK"
    end sub`,
    async (page, logs) => {
      await page.getByText('teardown ready').waitFor();
      await page.keyboard.press('Escape');
      await page.clock.runFor(200);
      assert.ok(logs.includes('closed'), 'expected screen close log');
      assert.ok(!logs.includes('LATE_CALLBACK'), 'teardown leaked late ChannelStore callback');
    },
    {
      controlClock: true,
      files: {
        'csfake/GetCatalog.xml': strToU8(
          '<result><products><product><code>p1</code><name>Simulated</name></product></products></result>'
        ),
      },
    }
  );
}
