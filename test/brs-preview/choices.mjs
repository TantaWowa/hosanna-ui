import { strict as assert } from 'node:assert';

// Offline observer and bounds checks on an HD scene, Ultra 4850X OS 16.0.4.
// The stock gallery apps expose the visual state but do not log these fields.
export async function checkChoices(sceneCheck) {
  await sceneCheck(
    'managed-buttons',
    '<ButtonGroup id="actions"/>',
    `sub init()
      m.group = m.top.findNode("actions")
      if m.group.localBoundingRect().width <> 0 then throw "empty group"
      m.group.buttons = ["OK", "Cancel"]
      if m.group.getChildCount() <> 2 then throw "managed children"
      rect = m.group.localBoundingRect()
      if rect.height <> 114 then throw "button pitch"
      if rect.width < 120 or rect.width > 190 then throw "button width"
      m.group.translation = [(1280 - rect.width) / 2, (720 - rect.height) / 2]
      m.first = m.group.getChild(0)
      m.second = m.group.getChild(1)
      if type(m.group.buttonFocused, 3) <> "roInt" then throw "button index type"
      if m.second.hasField("width") or m.second.minWidth <> 250 then throw "initial child width"
      m.second.id = "cancel"
      m.group.observeField("buttonFocused", "focused")
      m.group.observeField("buttonSelected", "selected")
      m.second.observeField("buttonSelected", "selected")
      m.group.setFocus(true)
      if not m.first.hasFocus() then throw "first button"
    end sub
    sub focused(event)
      i = event.getData()
      if not m.group.focusedChild.isSameNode(m.group.getChild(i)) then throw "wrong button"
      print "action focus " + i.toStr()
    end sub
    sub selected(event)
      if event.getNode() = "cancel" and event.getData() <> invalid then throw "child data"
      print "action " + event.getNode() + " " + formatJson(event.getData())
    end sub
    function onKeyEvent(key, press)
      if press and key = "play"
        if m.second.minWidth <> m.group.localBoundingRect().width then throw "measured child"
        m.group.focusButton = 1
        if not m.second.hasFocus() then throw "focusButton"
        m.group.buttons = ["OK", "Cancel"]
        if not m.second.isSameNode(m.group.getChild(1)) then throw "same array"
        m.group.buttons = []
        if m.second.hasFocus() or m.group.isInFocusChain() then throw "removed focus"
        if m.group.getChildCount() <> 0 or m.second.getParent() <> invalid then throw "old children"
        if not m.second.showFocusFootprint then throw "lost footprint"
        m.group.buttons = ["New", "Other"]
        m.group.setFocus(true)
        if m.group.focusedChild.text <> "Other" then throw "restore index"
        m.group.focusButton = 1
        m.group.focusButton = 8
        if m.group.buttonFocused <> 1 then throw "invalid index"
      else if press
        print "action end " + key
      end if
      return true
    end function`,
    async (page, logs) => {
      const current = page.locator('#actions [data-focused=true]');
      await current.waitFor();
      assert.equal(await current.innerText(), 'OK');
      const first = await current.boundingBox();
      assert.equal(first.y, 303);
      assert.equal(first.height, 64);
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowDown');
      assert.equal(await current.innerText(), 'Cancel');
      assert.deepEqual(await current.boundingBox(), { ...first, y: 353 });
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Space');
      assert.equal(await current.innerText(), 'Other');
      assert.deepEqual(
        logs.filter(line => line.startsWith('action ')),
        [
          'action end up',
          'action focus 1',
          'action end down',
          'action actions 1',
          'action cancel null',
          'action actions 1',
          'action cancel null',
          'action focus 0',
          'action focus 1',
          'action focus 1',
        ]
      );
    }
  );

  await sceneCheck(
    'choice-at-interrupt',
    '<CheckList id="todo"><ContentNode role="content"><ContentNode title="One"/><ContentNode title="Two"/></ContentNode></CheckList>',
    `sub init()
      m.todo = m.top.findNode("todo")
      for each name in ["itemFocused", "checkedState", "itemSelected", "scrollingStatus"]
        m.todo.observeField(name, "reported")
      end for
      m.todo.setFocus(true)
      if m.todo.checkedState.count() <> 0 then throw "premature checks"
    end sub
    sub reported(event)
      print "report " + event.getField() + " " + formatJson(event.getData())
    end sub`,
    async (page, logs) => {
      const current = page.locator('#todo [data-focused=true]');
      await current.waitFor();
      await page.keyboard.press('ArrowDown');
      await page.clock.runFor(32);
      await page.keyboard.press('Enter');
      await page.clock.runFor(300);
      assert.equal(await current.innerText(), 'Two');
      assert.equal(await current.getAttribute('aria-checked'), 'true');
      assert.deepEqual(
        logs.filter(line => line.startsWith('report ')),
        [
          'report itemFocused 0',
          'report checkedState [false]',
          'report checkedState [false,false]',
          'report scrollingStatus true',
          'report itemFocused 1',
          'report scrollingStatus false',
          'report itemFocused 1',
          'report checkedState [false,true]',
          'report itemSelected 1',
        ]
      );
    },
    { controlClock: true }
  );

  for (const type of ['CheckList', 'RadioButtonList']) {
    const radio = type === 'RadioButtonList';
    const checked = radio ? 'checkedItem' : 'checkedState';
    await sceneCheck(
      type + '-wrap',
      `<${type} id="choices"><ContentNode role="content">
        <ContentNode title="One"/><ContentNode title="Two"/>
        <ContentNode title="Three"/><ContentNode title="Four"/>
      </ContentNode></${type}>`,
      `sub init()
        m.menu = m.top.findNode("choices")
        if not m.menu.isSubtype("LabelList") then throw "inheritance"
        if m.menu.itemFocused <> -1 then throw "premature focus"
        m.menu.${checked} = ${radio ? '2' : '[true,false,true,false]'}
        r = m.menu.boundingRect()
        if r.x <> -24 or r.y <> -6 or r.width <> 388 or r.height <> 228 then throw "list rectangle"
        m.menu.translation = [(1280 - r.width) / 2, (720 - r.height) / 2]
        for each name in ["itemFocused","scrollingStatus","itemUnfocused","vertFocusDirection","itemSelected","${checked}"]
          m.menu.observeField(name, "reported")
        end for
        m.menu.setFocus(true)
      end sub
      sub reported(event)
        name = event.getField()
        if name = "${checked}" then print "choice prior " + m.menu.itemSelected.toStr()
        print "choice " + name + " " + formatJson(event.getData())
      end sub
      function onKeyEvent(key, press)
        if press and key = "right"
          m.menu.checkOnSelect = false
          m.menu.vertFocusAnimationStyle = "floatingFocus"
          if m.menu.vertFocusAnimationStyle <> "floatingfocus" then throw "focus style"
        else if press and key = "play"
          m.menu.content = createObject("roSGNode", "ContentNode")
          if m.menu.localBoundingRect().height <> 0 then throw "empty bounds"
        else if press
          print "choice unhandled " + key
        end if
        return true
      end function`,
      async (page, logs) => {
        const ring = page.locator('#choices > .hs-list-indicator');
        const selected = page.locator('#choices [aria-checked=true]');
        const focused = page.locator('#choices [data-focused=true]');
        const events = () => logs.filter(line => line.startsWith('choice '));
        const slot = { x: 426, y: 244, width: 380, height: 52 };
        await focused.waitFor();
        assert.equal(await focused.getAttribute('role'), radio ? 'radio' : 'checkbox');
        assert.deepEqual(await selected.allInnerTexts(), radio ? ['Three'] : ['One', 'Three']);
        assert.deepEqual(await ring.boundingBox(), slot);
        // Inspect row motion independently of the baseline of its glyphs.
        const item = name => page.locator('#choices .hs-choice-item').filter({ hasText: name });
        const second = item('Two');
        await page.keyboard.press('ArrowDown');
        await page.clock.runFor(96);
        const moving = (await second.boundingBox()).y;
        assert.ok(moving > 246 && moving < 294);
        assert.deepEqual(await ring.boundingBox(), slot);
        await page.clock.runFor(160);
        assert.equal(await focused.innerText(), 'Two');
        assert.equal((await second.boundingBox()).y, 246);
        assert.equal((await item('One').boundingBox()).y, 414);
        await page.keyboard.press('Enter');
        assert.deepEqual(await selected.allInnerTexts(), radio ? ['Two'] : ['One', 'Two', 'Three']);
        await page.keyboard.press('Enter');
        assert.deepEqual(await selected.allInnerTexts(), radio ? ['Two'] : ['One', 'Three']);
        assert.deepEqual(events(), [
          'choice itemFocused 0',
          'choice scrollingStatus true',
          'choice itemUnfocused 0',
          'choice vertFocusDirection "down"',
          'choice itemFocused 1',
          'choice scrollingStatus false',
          'choice vertFocusDirection "none"',
          'choice prior -1',
          radio ? 'choice checkedItem 1' : 'choice checkedState [true,true,true,false]',
          'choice itemSelected 1',
          ...(radio ? [] : ['choice prior 1', 'choice checkedState [true,false,true,false]']),
          'choice itemSelected 1',
        ]);
        for (const [key, label] of [
          ['ArrowUp', 'One'],
          ['ArrowUp', 'Four'],
          ['ArrowDown', 'One'],
        ]) {
          await page.keyboard.press(key);
          await page.clock.runFor(260);
          assert.equal(await focused.innerText(), label);
          assert.deepEqual(await ring.boundingBox(), slot);
        }
        const n = events().length;
        for (const key of ['ArrowRight', 'Enter', 'ArrowUp', 'Space', 'Enter', 'ArrowDown']) {
          await page.keyboard.press(key);
        }
        assert.deepEqual(events().slice(n), [
          'choice itemFocused 0',
          'choice itemSelected 0',
          'choice unhandled OK',
          'choice unhandled up',
          'choice itemUnfocused 0',
          'choice itemFocused -1',
          'choice unhandled OK',
          'choice unhandled down',
        ]);
        assert.equal(await focused.count(), 0);
      },
      { controlClock: true }
    );
  }
}
