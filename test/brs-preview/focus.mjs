import { strict as assert } from 'node:assert';

export async function checkFocus(sceneCheck) {
  // Ultra 4850X, OS 16.0.4. A transfer flushes the initial list event
  // before the new one. Without a transfer, startup finishes first.
  for (const transfer of [true, false]) {
    await sceneCheck(
      transfer ? 'list-show-transfer' : 'list-show-still',
      `<LabelList id="first">
         <ContentNode role="content"><ContentNode title="First"/></ContentNode>
       </LabelList>
       <LabelList id="second" translation="[400,0]">
         <ContentNode role="content"><ContentNode title="Second"/></ContentNode>
       </LabelList>`,
      `sub init()
        print "list init"
        first = m.top.findNode("first")
        first.setFocus(true)
        first.observeField("itemFocused", "report")
        m.top.findNode("second").observeField("itemFocused", "report")
      end sub
      sub report(event)
        print "list " + event.getNode() + " " + event.getData().toStr()
      end sub`,
      async (page, logs) => {
        await page.getByText('Second').waitFor();
        await page.clock.runFor(100);
        assert.equal(await page.locator('[data-focused=true]').innerText(), transfer ? 'Second' : 'First');
        assert.deepEqual(
          logs.filter(line => line.startsWith('list ')),
          transfer
            ? [
                'list show',
                'list init',
                'list returned',
                'list first 0',
                'list second 0',
                'list started',
                'list focus false true',
              ]
            : ['list show', 'list init', 'list returned', 'list started', 'list first 0', 'list focus true false']
        );
      },
      {
        controlClock: true,
        main: `sub Main()
          screen = CreateObject("roSGScreen")
          port = CreateObject("roMessagePort")
          screen.setMessagePort(port)
          scene = screen.CreateScene("ScopeScene")
          print "list show"
          screen.show()
          print "list returned"
          ${transfer ? 'scene.findNode("second").setFocus(true)' : ''}
          screen.show()
          print "list started"
          sleep(50)
          print "list focus " + scene.findNode("first").hasFocus().toStr() + " " + scene.findNode("second").hasFocus().toStr()
          wait(0, port)
        end sub`,
      }
    );
  }

  await sceneCheck(
    'list-show-empty',
    '<LabelList id="empty"/>',
    `sub init()
      menu = m.top.findNode("empty")
      menu.setFocus(true)
      menu.observeField("itemFocused", "report")
    end sub
    sub report()
      throw "empty list published an item"
    end sub`,
    async page => {
      await page.waitForLoadState('networkidle');
      assert.equal(await page.locator('#empty > [data-focused=true]').count(), 0);
      await page.keyboard.press('Escape');
      await page.waitForSelector('canvas');
    }
  );

  await sceneCheck(
    'dialog-transfer',
    '<ButtonGroup id="actions"/><LabelList id="menu"/>',
    `sub init()
      m.actions = m.top.findNode("actions")
      m.actions.buttons = ["First", "Second"]
      m.actions.setFocus(true)
      m.first = m.actions.focusedChild
      m.menu = m.top.findNode("menu")
      model = createObject("roSGNode", "ContentNode")
      for each name in ["One", "Two"]
        item = model.createChild("ContentNode")
        item.title = name
      end for
      m.menu.content = model
    end sub
    function onKeyEvent(key, press)
      if key = "back" and press then throw "modal key escaped"
      if key = "back" then print "Back release"
      if press and key = "play"
        if m.first.hasFocus() or m.actions.focusedChild.text <> "Second" then throw "stale button"
        m.popup = createObject("roSGNode", "StandardMessageDialog")
        m.popup.title = "First notice"
        m.popup.buttons = ["OK"]
        m.popup.observeField("wasClosed", "replace")
        m.top.dialog = m.popup
        m.menu.setFocus(true)
        if not m.popup.isInFocusChain() or not m.menu.hasFocus() then throw "missing chain"
      end if
      return true
    end function
    sub replace()
      if not m.popup.isInFocusChain() or not m.menu.hasFocus() then throw "lost menu"
      if m.popup.focusedChild.subtype() <> "StdDlgButtonArea" then throw "lost focus links"
      nextPopup = createObject("roSGNode", "Dialog")
      nextPopup.title = "Second notice"
      m.next = nextPopup
      m.top.dialog = nextPopup
      m.later = createObject("roSGNode", "Timer")
      m.later.duration = 0.2
      m.later.observeField("fire", "settled")
      m.later.control = "start"
    end sub
    sub settled()
      if m.top.dialog <> invalid then throw "stale scene dialog"
      if not m.popup.isInFocusChain() or not m.next.isInFocusChain() then throw "missing detached focus"
      print "Cleared after wasClosed"
      m.top.dialog = m.next
    end sub`,
    async (page, logs) => {
      const focused = page.locator('[data-focused=true]');
      await page.getByText('First').waitFor();
      await page.keyboard.press('ArrowDown');
      assert.equal(await focused.innerText(), 'Second');
      await page.keyboard.press('Space');
      // 4850X OS 16.0.4 releases Back to the Scene. A synchronous
      // replacement is cleared, but a later assignment can present it.
      for (const name of ['First notice', 'Second notice']) {
        await page.getByRole('dialog', { name }).waitFor();
        await page.keyboard.press('ArrowDown');
        assert.equal(await focused.innerText(), 'One');
        await page.keyboard.press('Escape');
        if (name === 'First notice') {
          assert.equal(await page.getByRole('dialog').count(), 0);
          await page.clock.runFor(250);
          assert.deepEqual(logs.filter(line => line === 'Back release' || line === 'Cleared after wasClosed'),
            ['Back release', 'Cleared after wasClosed']);
        }
      }
      assert.equal(await page.getByRole('dialog').count(), 0);
      await page.keyboard.press('ArrowDown');
      await page.clock.runFor(240);
      assert.equal(await focused.innerText(), 'Two');
    },
    { controlClock: true }
  );

  await sceneCheck(
    'panel-geometry-and-routing',
    `<PanelSet id="panels">
       <ListPanel id="master" panelSize="medium"><LabelList id="menu" role="list"/></ListPanel>
       <GridPanel id="detail"><PosterGrid role="grid" id="grid" numColumns="2" itemSize="[110,60]"/></GridPanel>
       <GridPanel id="last"/>
     </PanelSet>
     <ListPanel panelSize="wide"><LabelList id="custom" role="list" itemSize="[310,63]" focusRow="1"/></ListPanel>`,
    `sub init()
      m.master = m.top.findNode("master")
      m.grid = m.top.findNode("grid")
      model = createObject("roSGNode", "ContentNode")
      for each name in ["One", "Two", "Three", "Four"]
        item = model.createChild("ContentNode")
        item.title = name
      end for
      m.grid.content = model
      m.grid.observeField("itemFocused", "moved")
      m.master.list.content = model
      m.custom = m.top.findNode("custom")
      m.custom.content = model
      m.custom.observeField("itemSelected", "standalone")
      m.master.setFocus(true)
    end sub
    sub standalone()
      print "custom ok"
    end sub
    sub moved(event)
      print "grid " + event.getData().toStr()
    end sub
    function onKeyEvent(key, press)
      if press and key = "play" then m.master.panelSize = "wide"
      if press and key = "options" then m.custom.setFocus(true)
      return true
    end function`,
    async (page, logs) => {
      const slot = page.locator('#menu > [data-focused=true]');
      await slot.waitFor();
      assert.deepEqual(await slot.boundingBox(), { x: 105, y: 161, width: 520, height: 48 });
      assert.equal((await page.locator('#grid').boundingBox()).y, 159);
      const custom = page.locator('#custom > div').first();
      assert.equal(await custom.innerText(), 'Four');
      assert.equal((await custom.boundingBox()).width, 310);
      assert.equal((await custom.boundingBox()).height, 63);
      await page.keyboard.press('ArrowDown');
      await page.clock.runFor(240);
      assert.equal((await slot.boundingBox()).y, 161);
      await page.keyboard.press('Enter');
      await page.clock.runFor(400);
      assert.equal(await slot.count(), 0);
      await page.keyboard.press('ArrowLeft');
      await page.clock.runFor(400);
      assert.equal(await slot.count(), 1);
      for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft']) {
        await page.keyboard.press(key);
        await page.clock.runFor(400);
      }
      assert.equal(await slot.count(), 0);
      assert.deepEqual(logs.filter(line => line.startsWith('grid ')).slice(-2), ['grid 1', 'grid 0']);
      await page.keyboard.press('ArrowLeft');
      assert.equal(await slot.innerText(), 'Two');
      await page.keyboard.press('Space');
      assert.equal((await slot.boundingBox()).width, 645);
      await page.keyboard.press('*');
      await page.keyboard.press('Enter');
      assert.ok(logs.includes('custom ok'));
    },
    { controlClock: true }
  );

  await sceneCheck(
    'panel-reversal-and-replacement',
    '<PanelSet id="stack"><Panel id="a"/><Panel id="b" panelSize="wide"/></PanelSet>',
    `sub init()
      m.stack = m.top.findNode("stack")
      m.first = m.top.findNode("a")
      m.second = m.top.findNode("b")
      m.second.observeField("focusedChild", "appendDetail")
      m.first.setFocus(true)
    end sub
    sub appendDetail()
      if m.second.hasFocus() and m.third = invalid
        m.third = createObject("roSGNode", "Panel")
        m.third.id = "c"
        m.stack.appendChild(m.third)
      end if
    end sub
    function onKeyEvent(key, press)
      if press and key = "play"
        if m.stack.numPanels = 3
          x = m.third.translation[0]
          if x <= 797 or x >= 1280 then throw "no intermediate motion"
          if x <> m.third.boundingRect().x then throw "stale bounds"
        end if
        print "stack " + m.stack.numPanels.toStr() + "/" + m.stack.getChildCount().toStr() + " " + m.stack.slidingStatus.toStr()
      else if press and key = "OK"
        if m.third.getParent() <> invalid then throw "trailing child retained"
        if not m.second.hasFocus() then throw "expected active B"
        fresh = createObject("roSGNode", "Panel")
        fresh.id = "replacement"
        if not m.stack.replaceChild(fresh, 1) then throw "replace"
        if m.second.isInFocusChain() or m.second.getParent() <> invalid then throw "stale child"
        if not m.stack.focusedChild.isSameNode(fresh) or not fresh.hasFocus() then throw "lost replacement"
        if fresh.translation[0] <> 532 then throw "wrong slot"
        print "replaced"
      end if
      return true
    end function`,
    async (page, logs) => {
      await page.clock.runFor(800);
      await page.keyboard.press('ArrowRight');
      await page.clock.runFor(225);
      await page.keyboard.press('Space');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('Space');
      await page.clock.runFor(800);
      await page.keyboard.press('Space');
      assert.deepEqual(
        logs.filter(line => line.startsWith('stack ')),
        ['stack 3/5 true', 'stack 2/5 true', 'stack 2/4 false']
      );
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('#b').count(), 0);
      assert.ok(logs.includes('replaced'));
    },
    { controlClock: true }
  );
}
