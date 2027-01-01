import { strict as assert } from 'node:assert';
import { strToU8 } from 'fflate';

export async function checkTargets(sceneCheck) {
  await sceneCheck(
    'target-lists',
    `<TargetList id="first" defaultTargetSetFocusIndex="1" advanceKey="right" reverseKey="left"/>
     <TargetList id="second" defaultTargetSetFocusIndex="1" translation="[0,200]" advanceKey="right" reverseKey="left"/>
     <Label id="progress" translation="[500,50]"/>`,
    `sub init()
       m.a = m.top.findNode("first")
       m.b = m.top.findNode("second")
       print m.a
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
       m.a.observeField("itemSelected", "selection")
       m.a.observeField("itemFocused", "arrived")
       m.a.observeField("currFocusItemIndex", "progress")
       m.a.setFocus(true)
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
      const color = el => el.evaluate(node => getComputedStyle(node).backgroundColor);
      const at = (row, title) => cell(row, title).boundingBox();
      const progress = () => page.locator('#progress').textContent();
      const key = async (name, time = 240) => {
        await page.keyboard.press(name);
        await page.clock.runFor(time);
      };
      const focused = { x: 90, y: 0, width: 120, height: 120 };
      assert.deepEqual(await at('first', 'Alpha'), focused);
      assert.equal(await color(cell('first', 'Alpha')), 'rgb(255, 0, 0)');
      assert.ok(logs.some(line => line.includes('roSGNode')));
      await key('ArrowLeft');
      assert.ok(logs.includes('boundary left'));
      await key('ArrowRight', 96);
      assert.ok(!logs.includes('arrived 1'));
      const midway = Number(await progress());
      assert.ok(midway > 0.3 && midway < 0.7);
      const moving = await at('first', 'Beta');
      assert.ok(moving.x > 90 && moving.x < 250 && moving.width > 50 && moving.width < 120);
      assert.match(await color(cell('first', 'Beta')), /^rgb\(1\d\d, 0, 0\)$/);
      await key('ArrowLeft');
      assert.deepEqual(await at('first', 'Alpha'), focused);
      await key('ArrowRight');
      assert.equal(await progress(), '1');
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
