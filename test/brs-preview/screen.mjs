import { strict as assert } from 'node:assert';
import { strToU8, zipSync } from 'fflate';

// Ultra 4850X, OS 16.0.4. Child init, scene init and queued edits run in
// that order inside show(). An observer attached by Main misses init.
export async function checkScreen(check) {
  const components = {
    'components/Child.xml': strToU8(`<component name="Child" extends="Group">
      <script><![CDATA[sub init()
        print "child"
      end sub]]></script>
    </component>`),
    'components/Board.xml': strToU8(`<component name="Board" extends="Scene">
      <interface>
        <field id="phase" type="string" value="default"/>
        <field id="ready" type="boolean"/>
        <field id="payload" type="assocarray"/>
        <field id="caption" type="string" alias="label.text"/>
      </interface>
      <children><Child/><Label id="label"/></children>
      <script><![CDATA[
        sub init()
          print "init " + m.top.phase
          m.top.observeField("phase", "changed")
          m.top.ready = true
        end sub
        sub changed(event)
          if not event.getRoSGNode().isSameNode(m.top) then throw "wrong scene"
          print "change " + event.getData()
        end sub
      ]]></script>
    </component>`),
  };
  for (const delayed of [true, false]) {
    await check(
      delayed ? 'queued-scene.zip' : 'immediate-scene.zip',
      zipSync({
        ...components,
        'source/main.brs': strToU8(`sub Main(args)
          p = CreateObject("roMessagePort")
          s = CreateObject("roSGScreen")
          s.setMessagePort(p)
          scene = s.createScene("Board")
          print "created"
          if ${delayed}
            sleep(400)
            scene.observeField("ready", p)
            item = CreateObject("roSGNode", "Node")
            data = {values: [42], item: item}
            scene.observeField("payload", p)
            scene.unobserveField("payload")
            scene.payload = data
            data.values[0] = 0
            scene.phase = "red"
            scene.observeField("phase", p)
            scene.setField("phase", "blue")
            scene.phase = "blue"
            scene.setFields({phase: "green", caption: args.id})
            print "queued"
          end if
          print "show"
          s.show()
          print "returned"
          if not scene.ready or not scene.getScene().isSameNode(scene) then throw "wrong handle"
          s.show()
          if ${delayed}
            if scene.payload.values[0] <> 42 or not scene.payload.item.isSameNode(item) then throw "payload"
          end if
          scene.phase = "after"
          scene.ready = false
          while p.peekMessage() <> invalid
            e = p.getMessage()
            print "port " + e.getField() + " " + e.getData().toStr()
          end while
          print "done"
        end sub`),
      }),
      async (page, logs) => {
        await page.waitForLoadState('networkidle');
        if (delayed) {
          assert.deepEqual(logs, ['created']);
          assert.equal(await page.locator('#label').count(), 0);
          await page.clock.runFor(450);
          assert.equal(await page.locator('#label').innerText(), 'Edge');
        }
        assert.deepEqual(logs, [
          'created',
          ...(delayed ? ['queued'] : []),
          'show',
          'child',
          'init default',
          ...(delayed ? ['change red', 'change blue', 'change green'] : []),
          'returned',
          'change after',
          ...(delayed ? ['port phase blue', 'port phase green', 'port phase after', 'port ready false'] : []),
          'done',
        ]);
      },
      true
    );
  }

  await check(
    'close-before-show.zip',
    zipSync({
      ...components,
      'source/main.brs': strToU8(`sub Main()
        p = CreateObject("roMessagePort")
        old = CreateObject("roSGScreen")
        old.setMessagePort(p)
        first = old.createScene("Board")
        first.phase = "discard"
        old.close()
        old.close()
        old.show()
        if not p.getMessage().isScreenClosed() or p.peekMessage() <> invalid then throw "close event"
        print "closed"
        fresh = CreateObject("roSGScreen")
        second = fresh.createScene("Board")
        if second.isSameNode(first) then throw "stale scene"
        print "restart"
        fresh.show()
        second.phase = "fresh"
      end sub`),
    }),
    async (page, logs) => {
      await page.waitForLoadState('networkidle');
      assert.deepEqual(logs, ['closed', 'restart', 'child', 'init default', 'change fresh']);
    }
  );
}
