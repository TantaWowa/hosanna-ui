import { strict as assert } from 'node:assert';
import { strToU8 } from 'fflate';
import sharp from 'sharp';
import { checkSpecializedGrids } from './specialized-grids.mjs';

export async function checkGrids(sceneCheck) {
  await checkSpecializedGrids(sceneCheck);
  for (const kind of ['MarkupGrid', 'MarkupList', 'RowList']) await checkReturn(sceneCheck, kind);

  // Ultra 4850X, Roku OS 16.0.4, HD. Empty and cleared lists have
  // different extents. The sentinel must never enter the parent's union.
  await sceneCheck(
    'label-list-bounds',
    `<Group id="container" translation="[363,75]" scale="[1.5,1.5]">
       <LabelList id="list" translation="[37,57]" scale="[1.25,0.75]"/>
       <Rectangle translation="[13,17]" width="113" height="23"/>
     </Group>
     <Label id="status"/>`,
    `sub init()
      list = m.top.findNode("list")
      group = m.top.findNode("container")
      r = list.sceneBoundingRect()
      if type(r.x) <> "Float" or r.x - 2147483648.0# <> 0 or r.width <> 0 then throw "empty list"
      if group.localBoundingRect().width <> 113 then throw "empty list enlarged its parent"
      data = createObject("roSGNode", "ContentNode")
      data.createChildren(4, "ContentNode")
      list.content = data
      r = list.localBoundingRect()
      if r.x <> -24 or r.y <> -6 or r.width <> 388 or r.height <> 228 then throw "local outsets"
      r = list.boundingRect()
      if r.x <> 7 or r.y <> 52.5 or r.width <> 485 or r.height <> 171 then throw "parent transform"
      if list.ancestorBoundingRect(group).x <> r.x then throw "direct ancestor"
      if type(list.subBoundingRect("item1").width) <> "Float" then throw "slot member"
      list.content = createObject("roSGNode", "ContentNode")
      r = list.sceneBoundingRect()
      if r.x <> 373.5 or r.y <> 153.75 or r.width <> 727.5 or r.height <> 256.5 then throw "cleared scene"
      group.scale = [1,1]
      list.scale = [1,1]
      if list.sceneBoundingRect().height <> 228 then throw "retained stale transform"
      list.content = data
      list.vertFocusAnimationStyle = "floatingFocus"
      if list.boundingRect().height <> 204 then throw "floating wrap divider"
      m.top.findNode("status").text = "List measured"
    end sub`,
    page => page.getByText('List measured').waitFor()
  );

  await sceneCheck(
    'grid-coordinates',
    `<Group id="outer" translation="[100,50]">
       <Group translation="[50,60]" scale="[0.5,0.5]">
         <MarkupGrid id="grid" itemSize="[200,50]" itemSpacing="[10,10]" translation="[40,60]"
           itemComponentName="Small" numColumns="2" numRows="2" visible="false"/>
       </Group>
     </Group>
     <Label id="status"/>`,
    `sub init()
      grid = m.top.findNode("grid")
      parent = m.top.findNode("outer")
      label = m.top.findNode("status")
      rows = createObject("roSGNode", "RowList")
      if rows.numRows <> 1 or rows.itemFocused <> -1 or rows.rowItemFocused.count() <> 0 then throw "empty RowList"
      if rows.vertFocusAnimationStyle <> "fixedfocus" then throw "RowList default"
      list = createObject("roSGNode", "MarkupList")
      if list.numRows <> 12 or list.itemSize[0] <> 340 or list.itemSize[1] <> 48 then throw "HD list slot"
      zoom = createObject("roSGNode", "ZoomRowList")
      if zoom.focusable or zoom.rowItemFocused.count() <> 0 then throw "empty zoom list"
      if zoom.isSubtype("ArrayGrid") or not zoom.isSubtype("ItemScrollerBase") then throw "zoom inheritance"
      posters = createObject("roSGNode", "PosterGrid")
      posters.setFields({basePosterSize:[512,288], caption1NumLines:1, itemSpacing:[20,20], numRows:5, numColumns:2})
      data = createObject("roSGNode","ContentNode")
      data.createChildren(12, "ContentNode")
      posters.content = data
      if posters.subBoundingRect("item2").y <> 352 then throw "HD poster caption"
      posters.jumpToItem = 3
      frame = posters.subBoundingRect("focusItem")
      if frame.x <> 532 or frame.y <> 0 or frame.height <> 332 then throw "scrolled caption"
      posters.caption1NumLines = 2
      if posters.subBoundingRect("focusItem").height <> 353 then throw "two caption lines"
      posters.caption1NumLines = 0
      if posters.subBoundingRect("focusItem").height <> 288 then throw "no caption"
      grid.content = data
      if grid.localBoundingRect().width <> 464 or grid.boundingRect().x <> 18 then throw "grid extent"
      if grid.subBoundingRect("item1").x <> 210 then throw "slot"
      if grid.localSubBoundingRect("item1").width <> 200 then throw "component replaced slot"
      if grid.ancestorSubBoundingRect("item1",parent).x <> 175 then throw "ancestor"
      if grid.sceneSubBoundingRect("item1").x <> 275 then throw "scene"
      if grid.ancestorSubBoundingRect("item1",label).x <> 210 then throw "unrelated ancestor"
      if grid.ancestorBoundingRect(parent).x <> 59 then throw "parent extent"
      if grid.sceneBoundingRect().x <> 159 then throw "scene extent"
      grid.jumpToItem = 10
      if grid.subBoundingRect("item0").y <> -300 then throw "offscreen"
      if grid.subBoundingRect("focusItem").y <> 0 then throw "focus slot"
      grid.columnWidths = [150, 180]
      if grid.subBoundingRect("item1").x <> 160 then throw "cached width"
      group = m.top.createChild("LayoutGroup")
      group.layoutDirection = "vert"
      group.itemSpacings = [10]
      a = createObject("roSGNode", "Rectangle")
      a.setFields({width: 300, height: 40})
      group.appendChild(a)
      b = createObject("roSGNode", "Rectangle")
      b.setFields({width: 300, height: 40})
      group.appendChild(b)
      if a.translation[0].toStr() <> "0" or b.translation[0].toStr() <> "-0" then throw "leading alignment"
      zero = 0.0
      negative = -zero
      if negative.toStr() <> "-0" or zero.toStr() <> "0" then throw "signed float"
      value = createObject("roSGNode","Node")
      value.addField("index","integer",false)
      value.addField("large","longinteger",false)
      value.index = "-0x10"
      value.large = -0.4
      if value.index.toStr() <> "0" or value.large.toStr() <> "0" then throw "signed integer zero"
      if negative.toStr("%d") <> "0" or b.translation[1].toStr() <> "50" then throw "formatted number"
      label.text = "measured"
    end sub
    function onKeyEvent(key, press)
      if key = "play" and press
        m.top.findNode("grid").visible = true
        return true
      end if
      return false
    end function`,
    async page => {
      await page.getByText('measured').waitFor();
      const cells = page.locator('#grid [id="tile"]');
      assert.equal(await cells.count(), 0);
      await page.keyboard.press('Space');
      await cells.first().waitFor();
      assert.equal(await cells.count(), 4);
    },
    {
      files: {
        'components/Small.xml': strToU8(`<component name="Small" extends="Group">
          <interface><field id="itemContent" type="node"/></interface>
          <children><Rectangle id="tile" width="100" height="100"/></children>
        </component>`),
      },
    }
  );

  await sceneCheck(
    'list-motion',
    `<LabelList id="menu" translation="[120,90]" numRows="3" itemSize="[260,50]"
       vertFocusAnimationStyle="floatingFocus"/>`,
    `sub init()
      m.menu = m.top.findNode("menu")
      m.menu.focusedFont = "font:MediumSystemFont"
      m.menu.focusedFont.size = m.menu.font.size + 4
      if m.menu.focusedFont.size <> 28 or m.menu.font.size <> 24 then throw "font alias"
      items = createObject("roSGNode", "ContentNode")
      for i = 0 to 11
        items.createChild("ContentNode").title = "Entry " + i.toStr()
      end for
      m.menu.content = items
      m.menu.setFocus(true)
      for each field in ["itemFocused", "itemUnfocused", "scrollingStatus", "itemSelected", "vertFocusDirection"]
        m.menu.observeField(field, "report")
      end for
    end sub
    sub report(event)
      print "menu " + event.getField() + "=" + event.getData().toStr()
    end sub`,
    async (page, logs) => {
      const focused = page.locator('#menu > [data-focused=true]');
      const top = () => page.locator('#menu > .hs-list-indicator').evaluate(el => el.getBoundingClientRect().top);
      await page.getByText('Entry 0', { exact: true }).waitFor();
      assert.equal(await top(), 88);
      await page.keyboard.press('ArrowDown');
      await page.clock.runFor(96);
      const y = await top();
      assert.ok(y > 118 && y < 138);
      await page.keyboard.press('ArrowUp');
      await page.clock.runFor(240);
      assert.equal(await top(), 88);
      assert.equal(await focused.innerText(), 'Entry 0');
      assert.deepEqual(
        logs.filter(s => s.startsWith('menu ')),
        [
          // On the Ultra the observer misses setFocus, then sees screen.show.
          'menu itemFocused=0',
          'menu scrollingStatus=true',
          'menu itemUnfocused=0',
          'menu vertFocusDirection=down',
          'menu vertFocusDirection=up',
          'menu itemFocused=0',
          'menu scrollingStatus=false',
          'menu vertFocusDirection=none',
        ]
      );
      await page.keyboard.down('ArrowDown');
      await page.clock.runFor(600);
      // Browser autorepeat must not create a second input clock.
      await page.keyboard.down('ArrowDown');
      await page.clock.runFor(600);
      await page.keyboard.up('ArrowDown');
      await page.clock.runFor(300);
      assert.equal(await focused.innerText(), 'Entry 5');
      await page.keyboard.press('ArrowUp');
      await page.clock.runFor(64);
      await page.keyboard.press('Enter');
      await page.clock.runFor(600);
      assert.equal(await focused.innerText(), 'Entry 4');
      assert.equal(logs.filter(s => s.startsWith('menu ')).at(-1), 'menu itemSelected=4');
    },
    { controlClock: true }
  );

  // A default row stretches the complete image. A custom element keeps
  // its explicit crop or letterbox, even when it uses the same asset.
  const portrait = await sharp({
    create: { width: 100, height: 200, channels: 3, background: '#00ff00' },
  })
    .composite([{ input: { create: { width: 100, height: 30, channels: 3, background: '#ff0000' } }, top: 0, left: 0 }])
    .png()
    .toBuffer();
  await sceneCheck(
    'row-poster-sizing',
    `<RowList id="standard" translation="[100,100]" itemSize="[200,200]" rowItemSize="[[200,200]]"/>
     <RowList id="custom" translation="[320,100]" itemSize="[440,200]" rowItemSize="[[440,200]]" itemComponentName="Photos"/>
     <PosterGrid id="grid" translation="[780,100]" basePosterSize="[200,200]" numColumns="1" numRows="1"/>`,
    `sub init()
      m.top.backgroundUri = ""
      m.top.backgroundColor = "0x000000ff"
      data = CreateObject("roSGNode","ContentNode")
      row = data.createChild("ContentNode")
      row.createChild("ContentNode").hdPosterUrl = "pkg:/portrait.png"
      m.top.findNode("standard").content = data
      m.top.findNode("custom").content = data
      m.top.findNode("grid").content = row
    end sub`,
    async page => {
      await page.locator('[style*="background-image"]').nth(3).waitFor();
      const line = await sharp(await page.screenshot({ clip: { x: 0, y: 112, width: 1000, height: 1 } }))
        .removeAlpha()
        .raw()
        .toBuffer();
      const colors = [105, 420, 545, 640, 785].map(x => line.readUIntBE(x * 3, 3));
      assert.deepEqual(colors, [0xff0000, 0x00ff00, 0, 0xff0000, 0xff0000]);
    },
    {
      files: {
        'portrait.png': portrait,
        'components/Photos.xml': strToU8(`<component name="Photos" extends="Group">
          <interface><field id="itemContent" type="node"/></interface>
          <children>
            <Poster width="200" height="200" loadDisplayMode="scaleToZoom" uri="pkg:/portrait.png"/>
            <Poster width="200" height="200" translation="[220,0]" loadDisplayMode="scaleToFit" uri="pkg:/portrait.png"/>
          </children>
        </component>`),
      },
    }
  );

  await sceneCheck(
    'poster-outline',
    `<PosterGrid id="posters" translation="[130,160]" basePosterSize="[512,288]"
       caption1NumLines="1" itemSpacing="[20,20]" numRows="2" numColumns="2"/>`,
    `sub init()
      m.top.backgroundColor = "0x000000ff"
      posters = m.top.findNode("posters")
      data = createObject("roSGNode","ContentNode")
      data.createChildren(12, "ContentNode")
      posters.content = data
      posters.setFocus(true)
    end sub`,
    async page => {
      // Scan actual pixels on both sides of the tile. DOM bounds alone
      // miss a stale, clipped or double-width focus stroke.
      async function outline(x, tolerance = 0) {
        const png = await page.screenshot({ clip: { x: 0, y: 200, width: 1280, height: 1 } });
        const row = await sharp(png).greyscale().raw().toBuffer();
        const lit = [...row.keys()].filter(i => row[i] > 174);
        assert.ok(Math.abs(lit[0] - x) <= tolerance, 'left edge at ' + lit[0] + ', expected ' + x);
        assert.deepEqual([lit.at(-1) + 1 - lit[0], lit.length], [526, 10]);
      }
      await page.locator('#posters').waitFor();
      await outline(123);
      // Start on a Playwright frame so each 80 ms checkpoint includes five full frames.
      await page.clock.runFor(await page.evaluate(() => 16 - (performance.now() % 16)));
      await page.keyboard.press('ArrowRight');
      await page.clock.runFor(80);
      await outline(422, 4);
      await page.clock.runFor(80);
      await outline(580, 2);
      await page.keyboard.press('ArrowLeft');
      await page.clock.runFor(400);
      await outline(123);
      await page.keyboard.press('ArrowRight');
      await page.clock.runFor(400);
      await outline(655);
      await page.keyboard.press('ArrowDown');
      await page.clock.runFor(128);
      await outline(655);
    },
    { controlClock: true }
  );

  await sceneCheck(
    'row-edit',
    `<RowList id="rows" translation="[100,100]" numRows="2" itemSize="[300,120]"
       rowItemSize="[[120,80],[80,60]]" rowItemSpacing="[[10,0]]" itemComponentName="Card"/>
     <Label id="status"/>`,
    `sub init()
      m.top.backgroundURI = ""
      m.top.backgroundColor = "0x000000ff"
      m.rows = m.top.findNode("rows")
      m.global.addField("saved", "node", false)
      content = createObject("roSGNode", "ContentNode")
      for i = 0 to 2
        row = content.createChild("ContentNode")
        row.createChildren(4, "ContentNode")
        if i = 1 then row.getChild(0).title = "stored"
      end for
      m.rows.content = content
      m.rows.setFocus(true)
      m.rows.jumpToRowItem = [1,0]
      if m.global.saved.width <> 80 then throw "initial width"
      m.top.findNode("status").text = "ready"
    end sub
    function onKeyEvent(key, down)
      if not down then return false
      if key = "play"
        m.rows.content.removeChildIndex(0)
        return true
      else if key = "options"
        cell = m.global.saved
        if not cell.itemHasFocus or cell.rowIndex <> 0 or cell.width <> 120 then throw "stale component"
        if m.rows.itemFocused <> 0 or m.rows.rowItemFocused[0] <> 0 then throw "stale focus"
        m.top.findNode("status").text = "moved"
        return true
      end if
      return false
    end function`,
    async page => {
      await page.getByText('ready').waitFor();
      await page.keyboard.press('Space');
      await page.keyboard.press('*');
      await page.getByText('moved').waitFor();
      // The third tile clips at x=400. The focused tile's outline can
      // extend past the viewport in the opposite direction.
      const png = await page.screenshot({ clip: { x: 80, y: 130, width: 340, height: 1 } });
      const pixels = await sharp(png).removeAlpha().raw().toBuffer();
      const rgb = x => [...pixels.subarray((x - 80) * 3, (x - 79) * 3)];
      assert.deepEqual(rgb(84), [0, 0, 0]);
      assert.deepEqual(rgb(85), [228, 228, 228]);
      assert.deepEqual(rgb(89), [228, 228, 228]);
      assert.deepEqual(rgb(90), [0, 0, 0]);
      assert.deepEqual(rgb(399), [255, 0, 0]);
      assert.deepEqual(rgb(400), [0, 0, 0]);
    },
    {
      files: {
        'components/Card.xml': strToU8(`<component name="Card" extends="Group">
          <interface>
            <field id="width" type="float" onChange="sizeChanged"/>
            <field id="height" type="float" onChange="sizeChanged"/>
            <field id="rowIndex" type="integer"/>
            <field id="itemHasFocus" type="boolean"/>
            <field id="itemContent" type="node" onChange="loaded"/>
          </interface>
          <children><Rectangle id="tile" color="0xff0000ff"/></children>
          <script type="text/brightscript"><![CDATA[
            sub loaded()
              if m.top.itemContent.title = "stored" and m.global.saved = invalid then m.global.saved = m.top
            end sub
            sub sizeChanged()
              tile = m.top.findNode("tile")
              tile.width = m.top.width
              tile.height = m.top.height
            end sub
          ]]></script>
        </component>`),
      },
    }
  );
}

// Ultra 4850X, OS 16.0.4. Replace the first page synchronously during an
// excursion, then verify both the original component and its painted state.
async function checkReturn(sceneCheck, kind) {
  const rows = kind === 'RowList';
  const cols = kind === 'MarkupGrid' ? 2 : 1;
  const jump = i => (rows ? 'm.list.jumpToRowItem = [' + i + ',0]' : 'm.list.jumpToItem = ' + i + ' * ' + cols);
  await sceneCheck(
    'return-' + kind,
    `<${kind} id="list" itemComponentName="Badge" numRows="3" numColumns="${cols}" itemSize="[280,90]"
      vertFocusAnimationStyle="floatingFocus" ${rows ? 'rowItemSize="[[160,90]]" showRowLabel="[true]"' : ''}/>`,
    `sub init()
       m.list = m.top.findNode("list")
       m.global.addField("first", "node", false)
       m.global.addField("distant", "node", false)
       data = createObject("roSGNode", "ContentNode")
       for i = 0 to 63
         data.appendChild(entry(i.toStr()))
       end for
       for each name in ["itemFocused","itemUnfocused","itemSelected"${rows ? ',"rowItemFocused","rowItemSelected"' : ''}]
         m.list.observeField(name, "report")
       end for
       m.list.content = data
       m.list.setFocus(true)
       print "order ready"
     end sub
     function entry(title)
       item = createObject("roSGNode", "ContentNode")
       item.title = title
       ${rows ? 'row = createObject("roSGNode", "ContentNode") : row.title = "Section " + title : row.appendChild(item) : return row' : 'return item'}
     end function
     sub report(event)
       field = event.getField()
       if field = "rowItemFocused" or field = "rowItemSelected"
         for each index in event.getData()
           if type(index) <> "roInt" then throw "wrong RowList event member " + type(index)
         end for
         if m.list.getFieldTypes()[field] <> "integerarray" then throw "wrong RowList field type"
         if type(m.list.getField(field)[0]) <> "roInt" then throw "wrong RowList field member"
       end if
       print "order " + field + "=" + formatJson(event.getData())
     end sub
     function onKeyEvent(key, down)
       if not down then return false
       if key = "play"
         ${jump(24)}
       else if key = "options"
         cell = m.global.first
         if cell.itemHasFocus then throw "still focused"
         old = m.list.content.getChild(0)
         m.list.content.replaceChildren([entry("replacement"),entry("next")],0)
         old.title = "stale"
         if cell.itemContent.title <> "replacement" then throw "did not update offscreen"
         print "order replaced"
         ${jump(0)}
         if not cell.itemHasFocus or cell.index <> 0 or cell.rowIndex <> ${rows ? 0 : -1} then throw "wrong cell"
       else if key = "fastforward"
         ${jump(27)}
         ${jump(30)}
         ${jump(31)}
         ${jump(21)}
         ${jump(24)}
         if not m.global.distant.itemHasFocus then throw "lost distant focus"
         for i = 1 to 31
           ${jump('i')}
         end for
         ${jump(0)}
       else if key = "rewind"
         m.list.content = createObject("roSGNode","ContentNode")
       else
         return false
       end if
       return true
     end function`,
    async (page, logs) => {
      await page.getByText('0:1', { exact: true }).waitFor();
      await page.keyboard.press('Space');
      await page.keyboard.press('ArrowDown');
      await page.clock.runFor(400);
      await page.keyboard.press('Enter');
      await page.keyboard.press('*');
      await page.getByText('replacement:2', { exact: true }).waitFor();
      if (rows) await page.getByText('Section replacement').waitFor();
      const order = logs.filter(line => line.startsWith('order ')).map(line => line.slice(6));
      assert.deepEqual(order, [
        'itemFocused=0',
        'ready',
        ...(rows ? ['rowItemFocused=[0,0]'] : []),
        'itemFocused=0',
        ...(rows
          ? ['rowItemFocused=[24,0]', 'itemUnfocused=0']
          : ['itemUnfocused=0', 'itemFocused=' + 24 * cols, 'itemUnfocused=' + 24 * cols]),
        'itemFocused=' + 25 * cols,
        ...(rows ? ['rowItemFocused=[25,0]', 'rowItemSelected=[25,0]'] : []),
        'itemSelected=' + 25 * cols,
        'replaced',
        ...(rows
          ? ['rowItemFocused=[0,0]', 'replacement focused']
          : ['itemUnfocused=' + 25 * cols, 'replacement focused', 'itemFocused=0']),
      ]);
      assert.deepEqual(
        logs.filter(line => line.startsWith('bind ')),
        ['bind 0 ' + !rows, 'bind replacement false']
      );
      // Revisit the distant item under pressure. Then visit enough pages
      // to evict the first item and return through its restored lazy slot.
      await page.keyboard.press('PageDown');
      const names = page.locator('#list [id="name"]');
      assert.ok((await names.count()) <= cols * 3 * 5);
      await page.getByText(/^replacement:\d+$/).filter({ visible: true }).waitFor();
      await page.keyboard.press('PageUp');
      assert.equal(await names.count(), 0);
    },
    {
      controlClock: true,
      files: {
        'components/Badge.xml': strToU8(`<component name="Badge" extends="Group">
          <interface>
            <field id="index" type="integer" value="-1"/>
            <field id="rowIndex" type="integer" value="-1"/>
            <field id="itemHasFocus" type="boolean" onChange="focus"/>
            <field id="itemContent" type="node" onChange="bind"/>
          </interface>
          <children><Label id="name"/></children>
          <script type="text/brightscript"><![CDATA[
            sub init()
              m.binds = 0
            end sub
            sub focus()
              if m.top.itemHasFocus and m.top.itemContent <> invalid
                if m.top.itemContent.title = "replacement" then print "order replacement focused"
              end if
            end sub
            sub bind()
              m.binds++
              title = m.top.itemContent.title
              if title = "0" then m.global.first = m.top
              if title = "${24 * cols}" and m.global.distant = invalid then m.global.distant = m.top
              if m.top.isSameNode(m.global.first) then print "bind " + title + " " + m.top.itemHasFocus.toStr()
              m.top.findNode("name").text = title + ":" + m.binds.toStr()
            end sub
          ]]></script>
        </component>`),
      },
    }
  );
}
