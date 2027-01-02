import { strict as assert } from 'node:assert';
import { strToU8 } from 'fflate';
import { rectangleColor } from './rectangle-color.mjs';

export async function checkTargets(sceneCheck) {
  // Roku Ultra 4850X, OS 16.0.4. Invalid means a retained slot for nodes,
  // a rejected write for rectangles, and an empty list for spacing.
  await sceneCheck(
    'target-arrays',
    '<WrapRow id="row"/><LayoutGroup id="flow"/><Label id="result"/>',
    `sub init()
       row = m.top.findNode("row")
       fields = createObject("roSGNode","Node")
       if not fields.addField("focusedTargetSet","nodearray",false) then throw "add nodearray"
       if not fields.addField("rects","rect2darray",false) then throw "add rect2darray"
       if row.rects[0].width <> 12 then throw "XML rectangle"
       first = createObject("roSGNode","TargetSet")
       last = createObject("roSGNode","TargetSet")
       for each n in [row,fields]
         if n.getFieldTypes().focusedTargetSet <> "nodearray" then throw "type"
         if n.focusedTargetSet.count() <> 0 then throw "default"
         m.calls = 0
         n.observeField("focusedTargetSet","changed")
         sets = [first,last]
         n.focusedTargetSet = sets
         sets.clear()
         snapshot = n.focusedTargetSet
         snapshot[0] = invalid
         n.getField("focusedTargetSet").clear()
         if not n.focusedTargetSet[0].isSameNode(first) then throw "node identity"
         if not m.data[1].isSameNode(last) then throw "event identity"
         m.data.clear()
         if n.focusedTargetSet.count() <> 2 then throw "event mutated field"
         n.focusedTargetSet = [first,last]
         if n.setField("focusedTargetSet",[first,1]) or m.calls <> 1 then throw "bad node write"
         n.focusedTargetSet = invalid
         n.focusedTargetSet = [invalid]
         if m.calls <> 2 or m.data.count() <> 1 or m.data[0] <> invalid then throw "invalid node"
         n.focusedTargetSet = first
         if not n.focusedTargetSet[0].isSameNode(first) then throw "single node"
       end for
       row.targetSet = row.focusedTargetSet[0]
       first.color = "0x00202020AA"
       if row.currTargetSet.color <> &h202020AA then throw "target color"
       for each n in [row,fields,first]
         key = "rects"
         if n.isSubtype("TargetSet") then key = "targetRects"
         if n.getFieldTypes()[key] <> "rect2darray" then throw "rectangle type"
         m.calls = 0
         n.observeField(key,"changed")
         rect = {x:-2,y:4,width:8,height:16}
         n[key] = [rect]
         rect.x = 99
         snapshot = n[key]
         snapshot[0].width = 33
         n[key] = [[-2,4,8,16]]
         if n.setField(key,invalid) or n.setField(key,[[1,2,3,4],invalid]) then throw "bad rectangle"
         if n[key][0].width <> 8 or m.data[0].x <> -2 or m.calls <> 1 then throw "rectangle copy"
         n[key] = [1,2,3,4]
         if n[key][0].height <> 4 or m.calls <> 2 then throw "single rectangle"
       end for
       row.focusedTargetSet = [first,last]
       row.animateToTargetSet = row.focusedTargetSet[1]
       if not row.currTargetSet.isSameNode(last) then throw "switch XML target"
       list = createObject("roSGNode","TargetList")
       m.calls = 0
       list.observeField("focusedTargetSet","changed")
       list.focusedTargetSet = [first,row,last]
       if m.data[1] <> invalid or not list.focusedTargetSet[2].isSameNode(last) then throw "typed slot"
       list.focusedTargetSet = [first,invalid,last]
       if m.calls <> 1 then throw "unchanged typed slots"
       flow = m.top.findNode("flow")
       if flow.getFieldTypes().itemSpacings <> "floatarray" or flow.itemSpacings.count() <> 0 then throw "spacing default"
       m.calls = 0
       flow.observeField("itemSpacings","changed")
       flow.itemSpacings = [1.5,2.5]
       flow.itemSpacings.clear()
       if flow.itemSpacings[0] <> 1.5 or flow.setField("itemSpacings","bad") then throw "spacing"
       flow.itemSpacings = invalid
       flow.itemSpacings = invalid
       if flow.itemSpacings.count() <> 0 or m.calls <> 2 then throw "spacing reset"
       m.top.findNode("result").text = "arrays passed"
     end sub
     sub changed(event)
       m.calls++
       m.data = event.getData()
     end sub`,
    async page => {
      await page.getByText('arrays passed').waitFor();
      assert.equal(await page.locator('#flow').evaluate(el => el.style.gap), '0px');
    },
    {
      files: {
        'components/WrapRow.xml': strToU8(`<component name="WrapRow" extends="TargetGroup">
          <interface>
            <field id="focusedTargetSet" type="nodearray"/>
            <field id="rects" type="rect2darray" value="[[0,0,12,8]]"/>
          </interface>
        </component>`),
      },
    }
  );

  await sceneCheck(
    'target-lists',
    `<TargetList id="first" defaultTargetSetFocusIndex="1" advanceKey="right" reverseKey="left"/>
     <TargetList id="second" defaultTargetSetFocusIndex="1" translation="[0,200]" advanceKey="right" reverseKey="left"/>
     <Label id="progress" translation="[500,50]"/>`,
    `sub init()
       m.a = m.top.findNode("first")
       m.b = m.top.findNode("second")
       print m.a
       for each target in [m.a, createObject("roSGNode","TargetGroup"), createObject("roSGNode","TargetList")]
         if target.itemFocused <> 0 or target.itemUnfocused <> 0 or target.itemSelected <> 0 or target.currFocusItemIndex <> 0 then throw "fresh indices"
       end for
       large = createObject("roSGNode", "TargetSet")
       large.targetRects = [[0,0,50,60], {x:90,y:0,width:120,height:120}, [250,0,50,60]]
       m.large = large
       small = createObject("roSGNode", "TargetSet")
       small.focusIndex = 0
       small.targetRects = [[0,0,50,60], [90,0,50,60], [180,0,50,60]]
       data = createObject("roSGNode", "ContentNode")
       for each name in ["Alpha","Beta","Gamma","Delta"]
         entry = data.createChild("ContentNode")
         entry.title = name
       end for
       m.a.targetSet = large
       m.b.targetSet = small
       for each row in [m.a,m.b]
         row.itemComponentName = "Tile"
         row.focusedTargetSet = large
         row.unfocusedTargetSet = small
         row.duration = 0.2
         row.easeFunction = "linear"
         row.content = data
       end for
       if m.a.getFieldTypes().currFocusItemIndex <> "float" then throw "focus index field type"
       if type(m.a.currFocusItemIndex) <> "roFloat" then throw "whole focus index"
       m.a.observeField("focusedChild", "linked")
       m.a.observeField("itemSelected", "selection")
       m.b.observeField("itemSelected", "pickSecond")
       m.b.observeField("itemFocused", "enteredSecond")
       m.b.observeField("itemUnfocused", "leftSecond")
       m.a.observeField("itemFocused", "arrived")
       m.a.observeField("currFocusItemIndex", "progress")
       m.a.setFocus(true)
     end sub
     sub linked()
       print "first linked"
     end sub
     sub enteredSecond()
       print "focus " + m.b.itemFocused.toStr()
     end sub
     sub leftSecond()
       print "leave " + m.b.itemUnfocused.toStr()
     end sub
     sub pickSecond()
       print "pick " + m.a.itemSelected.toStr() + " " + m.b.itemSelected.toStr() + " " + m.b.currFocusItemIndex.toStr()
     end sub
     sub selection()
       print "selected " + m.a.itemSelected.toStr()
     end sub
     sub arrived()
       print "arrived " + m.a.itemFocused.toStr()
       if m.advanceAgain
         m.advanceAgain = false
         m.a.animateToItem = 2
       end if
     end sub
     sub progress()
       if type(m.a.getField("currFocusItemIndex"),3) <> "Float" then throw "fractional focus index"
       print "tick"
       m.top.findNode("progress").text = m.a.currFocusItemIndex.toStr()
     end sub
     function onKeyEvent(key, press)
       if not press or key = "back" then return false
       if key = "down" then m.b.setFocus(true)
       if key = "up" then m.a.setFocus(true)
       if key = "left" or key = "right" then print "boundary " + key
       if key = "fastforward" then m.a.jumpToItem = 3
       if key = "rewind"
         m.advanceAgain = true
         m.a.animateToItem = 1
       end if
       if key = "play"
         m.a.wrap = true
         m.large.targetRects = [[0,0,50,60], [100,0,120,120], [250,0,50,60]]
       end if
       return true
     end function`,
    async (page, logs) => {
      const cell = (row, title) => page.locator('#' + row + ' [id=tile]').filter({ hasText: title });
      const at = (row, title) => cell(row, title).boundingBox();
      const progress = () => page.locator('#progress').textContent();
      const key = async (name, time = 240) => {
        await page.keyboard.press(name);
        await page.clock.runFor(time);
      };
      const focused = { x: 90, y: 0, width: 120, height: 120 };
      assert.deepEqual(await at('first', 'Alpha'), focused);
      assert.equal(await rectangleColor(cell('first', 'Alpha')), 'rgb(255, 0, 0)');
      assert.ok(logs.some(line => line.includes('roSGNode')));
      assert.deepEqual(
        logs.filter(line => /^(first linked|arrived)/.test(line)),
        ['first linked', 'arrived 0']
      );
      const second = () => logs.filter(line => /^(leave|focus|pick) /.test(line));
      await key('ArrowDown', 350);
      await key('Enter');
      await key('Enter');
      assert.deepEqual(second(), ['focus 0', 'pick 0 0 0', 'pick 0 0 0']);
      // A native TargetList continues at each landing. An OS repeat must
      // not start an extra move, and keyup must let the current step land.
      await page.keyboard.down('ArrowRight');
      await page.clock.runFor(270);
      await page.keyboard.down('ArrowRight');
      await page.clock.runFor(90);
      await page.keyboard.up('ArrowRight');
      await page.clock.runFor(300);
      assert.deepEqual(second().slice(3), ['leave 0', 'leave 1', 'focus 1', 'focus 2']);
      await key('ArrowLeft', 135);
      await key('ArrowRight', 135);
      await key('Enter');
      const [leave, pick, land] = second().slice(7);
      assert.equal(leave, 'leave 2');
      assert.match(pick, /^pick 0 1 1\.\d+$/);
      assert.equal(land, 'focus 2');
      await key('ArrowLeft');
      await key('ArrowLeft', 350);
      await key('ArrowUp', 350);
      await key('ArrowLeft');
      assert.ok(logs.includes('boundary left'));
      await key('ArrowRight', 96);
      assert.ok(!logs.includes('arrived 1'));
      const midway = Number(await progress());
      assert.ok(midway > 0.3 && midway < 0.7);
      const moving = await at('first', 'Beta');
      assert.ok(moving.x > 90 && moving.x < 250 && moving.width > 50 && moving.width < 120);
      // On the Ultra a black-to-red track stays black until the final key.
      assert.equal(await rectangleColor(cell('first', 'Beta')), 'rgb(0, 0, 0)');
      await key('ArrowLeft');
      assert.deepEqual(await at('first', 'Alpha'), focused);
      await key('ArrowRight');
      assert.equal(await progress(), '1');
      assert.equal(await rectangleColor(cell('first', 'Beta')), 'rgb(255, 0, 0)');
      assert.equal(logs.filter(line => line === 'arrived 1').length, 1);
      await key('Enter');
      await key('Enter');
      assert.equal(logs.filter(line => line === 'selected 1').length, 2);
      await key('ArrowDown');
      assert.deepEqual(await at('first', 'Beta'), { x: 0, y: 0, width: 50, height: 60 });
      assert.deepEqual(await at('second', 'Alpha'), { ...focused, y: 200 });
      // Changing items before expansion completes still settles at full size.
      await key('ArrowUp', 48);
      await key('ArrowRight');
      assert.deepEqual(await at('first', 'Gamma'), focused);
      await key('PageDown');
      await key('ArrowRight');
      assert.ok(logs.includes('boundary right'));
      assert.deepEqual(await at('first', 'Delta'), focused);
      await key('Space');
      await key('ArrowRight');
      assert.deepEqual(await at('first', 'Alpha'), { ...focused, x: 100 });
      assert.equal(await page.locator('#first [id=tile]').count(), 3);
      // An itemFocused observer can start another move without recursion.
      const arrivals = () => logs.filter(line => line.startsWith('arrived '));
      const before = arrivals().length;
      await key('PageUp', 224);
      assert.deepEqual(arrivals().slice(before), ['arrived 1']);
      await page.clock.runFor(220);
      assert.deepEqual(arrivals().slice(before), ['arrived 1', 'arrived 2']);
      await key('ArrowLeft', 32);
      await page.keyboard.press('Escape');
      await page.locator('#first').waitFor({ state: 'detached' });
      const ticks = () => logs.filter(line => line === 'tick').length;
      const count = ticks();
      await page.clock.runFor(500);
      assert.equal(ticks(), count);
    },
    {
      controlClock: true,
      files: {
        'components/Tile.xml': strToU8(`<component name="Tile" extends="Group">
          <interface>
            <field id="itemContent" type="node" onChange="textChanged"/>
            <field id="currRect" type="rect2d" onChange="resized"/>
            <field id="groupHasFocus" type="boolean" onChange="highlight"/>
            <field id="focusPercent" type="float" onChange="highlight"/>
          </interface>
          <script type="text/brightscript"><![CDATA[
            sub textChanged()
              m.top.findNode("name").text = m.top.itemContent.title
            end sub
            sub resized()
              m.top.findNode("tile").width = m.top.currRect.width
              m.top.findNode("tile").height = m.top.currRect.height
            end sub
            sub highlight()
              fade = m.top.findNode("fade")
              if m.top.groupHasFocus
                fade.fraction = m.top.focusPercent
              else
                fade.fraction = 0
              end if
            end sub
          ]]></script>
          <children>
            <Rectangle id="tile"><Label id="name"/></Rectangle>
            <ColorFieldInterpolator id="fade" fieldToInterp="tile.color" key="[0,1]" keyValue="[0x000000FF,0xFF0000FF]"/>
          </children>
        </component>`),
      },
    }
  );
}
