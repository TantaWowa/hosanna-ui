import { strict as assert } from 'node:assert';
import { strToU8 } from 'fflate';
import sharp from 'sharp';

export async function checkSpecializedGrids(sceneCheck) {
  await sceneCheck(
    'guide-time-and-selection',
    `<TimeGrid id="guide" translation="[40,140]" width="600" height="320" numRows="2"
      itemSize="[940,60]" channelInfoWidth="140" duration="7200" fillProgramGaps="true"/>`,
    `sub init()
      now = createObject("roDateTime")
      start = now.asSeconds()
      start = start - (start mod 1800)
      now.fromISO8601String("2020-02-29T23:59:58.123Z")
      if now.toISOString() <> "2020-02-29T23:59:58Z" then throw "UTC seconds"
      if now.toISOString(true) <> "2020-02-29T23:59:58.123Z" then throw "UTC milliseconds"
      if type(now.asSecondsLong()) <> "LongInteger" or type(now.asMillisecondsLong()) <> "LongInteger" then throw "clock precision"
      if now.asMillisecondsLong() <> 1583020798123 or now.getDayOfMonth() <> 29 then throw "leap day"
      now.fromSeconds(0)
      if now.asSeconds() <> 0 or now.getYear() <> 1970 then throw "epoch"
      m.grid = m.top.findNode("guide")
      if not m.grid.isSubtype("ArrayGrid") then throw "guide inheritance"
      m.grid.contentStartTime = start - 1800
      data = createObject("roSGNode","ContentNode")
      first = data.createChild("ContentNode")
      first.title = "North"
      addSlot(first, "Before", start - 1800, 3600)
      addSlot(first, "Short", start + 1800, 1800)
      addSlot(first, "Return", start + 5400, 3600)
      second = data.createChild("ContentNode")
      second.title = "South"
      addSlot(second, "Long", start, 7200)
      m.grid.observeField("channelFocused","channel")
      m.grid.observeField("programFocused","program")
      m.grid.observeField("programSelected","selection")
      m.grid.content = data
      m.grid.setFocus(true)
      if m.grid.localBoundingRect().height <> 120 or m.grid.localBoundingRect().width <> 940 then throw "slot extent"
      if m.grid.subBoundingRect("item1_1").y <> 60 or m.grid.localSubBoundingRect("item1").y <> 0 then throw "slot origin"
      if m.grid.subBoundingRect("focusItem").width <> 940 then throw "channel bounds"
      spot = m.grid.programFocusedDetails
      if spot.focusDuration <> 3600 or spot.focusStartTime <> start - 1800 or spot.nextIndex <> 1 then throw "program metadata"
    end sub
    sub addSlot(parent, name, start, duration)
      slot = parent.createChild("ContentNode")
      slot.title = name
      slot.playStart = start
      slot.playDuration = duration
    end sub
    sub channel()
      print "guide channel " + m.grid.channelFocused.toStr()
    end sub
    sub program()
      location = m.grid.programFocusedDetails
      print "guide program " + location.focusChannelIndex.toStr() + "/" + location.focusIndex.toStr()
    end sub
    sub selection()
      print "guide selected " + m.grid.channelSelected.toStr() + "/" + m.grid.programSelected.toStr()
    end sub
    function onKeyEvent(key, press)
      if not press then return false
      if key = "fastforward"
        m.top.setFocus(true)
        m.top.removeChild(m.grid)
      else if key = "rewind"
        m.top.appendChild(m.grid)
        m.grid.setFocus(true)
      else if key = "play"
        m.grid.content = createObject("roSGNode","ContentNode")
      else
        return false
      end if
      return true
    end function`,
    async (page, logs) => {
      const current = page.locator('#guide [data-focused]');
      const check = async (title, x, width) => {
        assert.equal(await current.textContent(), title);
        assert.deepEqual(await current.boundingBox(), { x, y: 140, width, height: 60 });
      };
      const press = async key => {
        await page.keyboard.press(key);
        await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished)));
      };
      await check('Before', 180, 200);
      await press('ArrowRight');
      await check('Short', 380, 200);
      await press('ArrowDown');
      await check('Long', 180, 800);
      await press('ArrowDown');
      await check('Short', 380, 200);
      await press('ArrowRight');
      await check('No Data Available', 580, 200);
      await press('Enter');
      await press('ArrowRight');
      await check('Return', 780, 200);
      await press('ArrowRight');
      await check('Return', 580, 400);
      await press('Enter');
      assert.deepEqual(
        logs.filter(line => line.startsWith('guide ')),
        [
          'guide channel 0',
          'guide channel 0',
          'guide program 0/0',
          'guide program 0/1',
          'guide program 1/0',
          'guide channel 1',
          'guide program 0/1',
          'guide channel 0',
          'guide program 0/-1',
          'guide selected 0/-1',
          'guide program 0/2',
          'guide program 0/2',
          'guide selected 0/2',
        ]
      );
      const guide = await page.locator('#guide').elementHandle();
      const clock = () => guide.evaluate(node => node.querySelector('.hs-guide-now').style.left);
      const visible = expected =>
        guide.evaluate(
          (node, expected) =>
            new Promise(resolve => {
              const observer = new IntersectionObserver(([entry]) => {
                observer.disconnect();
                resolve(entry.isIntersecting === expected);
              });
              observer.observe(node);
            }),
          expected
        );
      await press('PageDown');
      assert.ok(await visible(false));
      const frozen = await clock();
      await page.clock.runFor(2100);
      assert.equal(await clock(), frozen);
      await press('PageUp');
      assert.ok(await visible(true));
      const resumed = await clock();
      await page.clock.runFor(2100);
      assert.notEqual(await clock(), resumed);
      await press('Space');
      assert.equal(await current.count(), 0);
      assert.equal(await page.getByText('South').count(), 0);
    },
    { controlClock: true }
  );

  await sceneCheck(
    'zoom-row-slots',
    `<ZoomRowList id="rows" translation="[50,230]" itemComponentName="Tile" wrap="false"
      rowWidth="600" rowHeight="[120]" rowZoomHeight="[200]" rowItemHeight="[80]"
      rowItemZoomHeight="[150]" rowItemAspectRatio="[1]" spacingAfterRow="20" />`,
    `sub init()
      m.list = m.top.findNode("rows")
      cache = createObject("roSGNode","ZoomRowList")
      cache.wrap = false
      cache.rowHeight = [110]
      cache.rowZoomHeight = [160]
      m.data = createObject("roSGNode","ContentNode")
      for i = 0 to 4
        row = m.data.createChild("ContentNode")
        row.title = "R" + i.toStr()
        if i <> 1
          for c = 0 to 2
            row.createChild("ContentNode").title = i.toStr() + "/" + c.toStr()
          end for
        end if
      end for
      cache.content = m.data
      if cache.subBoundingRect("item1").y <> 138 then throw "short pitch"
      cache.rowHeight = [120]
      cache.rowZoomHeight = [170]
      if cache.subBoundingRect("item1").y <> 198 then throw "long pitch"
      m.list.content = m.data
      if m.list.subBoundingRect("item2").y <> 440 then throw "expanded pitch"
      m.list.itemClippingRect = {x:0, y:-160, width:600, height:550}
      if m.list.subBoundingRect("item2").y <> 280 then throw "negative clip"
      m.list.observeField("rowUnfocused","leave")
      m.list.observeField("rowFocused","enter")
      m.list.observeField("rowItemFocused","focus")
      m.list.observeField("rowItemSelected","pick")
      m.list.setFocus(true)
    end sub
    sub leave()
      print "rows leave " + m.list.rowUnfocused.toStr()
    end sub
    sub enter()
      print "rows enter " + m.list.rowFocused.toStr()
    end sub
    sub focus()
      print "rows focus " + formatJson(m.list.rowItemFocused)
    end sub
    sub pick()
      print "rows pick " + formatJson(m.list.rowItemSelected)
    end sub
    function onKeyEvent(key, press)
      if not press then return false
      if key = "fastforward"
        for i = 1 to 12
          row = m.data.createChild("ContentNode")
          row.createChild("ContentNode").title = i.toStr()
        end for
        m.list.jumpToRow = m.data.getChildCount() - 1
        return true
      end if
      if key <> "play" then return false
      m.list.jumpToRowItem = [2,1]
      if m.list.subBoundingRect("item1").y <> 560 then throw "cyclic slot"
      m.data.insertChild(createObject("roSGNode","ContentNode"), 0)
      return true
    end function`,
    async (page, logs) => {
      const events = () => logs.filter(line => line.startsWith('rows '));
      const blue = async y => {
        const png = await page.screenshot({ clip: { x: 105, y, width: 1, height: 1 } });
        const data = await sharp(png).removeAlpha().raw().toBuffer();
        return data[2] > 190 && data[0] < 60;
      };
      await page.getByText('R0', { exact: true }).waitFor();
      assert.equal(await blue(300), true);
      await page.keyboard.press('ArrowDown');
      await page.clock.runFor(128);
      assert.deepEqual(events(), ['rows focus [0,0]', 'rows leave 0']);
      await page.clock.runFor(320);
      assert.equal(await blue(300), false);
      assert.equal(await blue(180), false);
      await page.keyboard.press('ArrowDown');
      await page.clock.runFor(420);
      assert.equal(await blue(300), true);
      await page.keyboard.press('ArrowRight');
      await page.clock.runFor(360);
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      assert.deepEqual(events(), [
        'rows focus [0,0]',
        'rows leave 0',
        'rows enter 1',
        'rows focus [1,0]',
        'rows leave 1',
        'rows enter 2',
        'rows focus [2,0]',
        'rows focus [2,1]',
        'rows pick [2,1]',
        'rows focus [2,1]',
        'rows focus [2,1]',
        'rows leave 2',
        'rows enter 3',
        'rows focus [3,0]',
      ]);
      // A long jump must realize the preceding row in the negative clip,
      // even when that row has never been on screen.
      await page.keyboard.press('PageDown');
      assert.equal(await blue(180), true);
    },
    {
      controlClock: true,
      files: {
        'components/Tile.xml': strToU8(`<component name="Tile" extends="Group">
          <interface>
            <field id="itemContent" type="node"/>
            <field id="width" type="float" alias="box.width"/>
            <field id="height" type="float" alias="box.height"/>
          </interface>
          <children><Rectangle id="box" color="0x1033ffff"/></children>
        </component>`),
      },
    }
  );

  await sceneCheck(
    'zoom-row-slide',
    `<ZoomRowList id="rows" translation="[50,100]" itemComponentName="Cell" rowWidth="600"
      rowItemHeight="[100]" rowItemZoomHeight="[100]" rowItemAspectRatio="[1.6]" spacingAfterRowItem="[20]"
      rowHeight="[150]" rowZoomHeight="[150]" itemClippingRect="[0,0,600,320]" />`,
    `sub init()
      m.rows = m.top.findNode("rows")
      colors = ["0x9077ffff","0x208056ff","0xf03542ff","0x0044e0ff","0xffcc44ff","0x22ccccff"]
      data = createObject("roSGNode","ContentNode")
      for each n in [6,2]
        row = data.createChild("ContentNode")
        for i = 0 to n - 1
          row.createChild("ContentNode").description = colors[i]
        end for
      end for
      m.rows.content = data
      m.rows.setFocus(true)
      for each field in ["scrollingStatus","rowItemFocused","rowItemSelected","rowSelected"]
        m.rows.observeField(field,"changed")
      end for
    end sub
    sub changed(event)
      print "zoom " + lcase(event.getField()) + "=" + formatJson(event.getData())
    end sub`,
    async (page, logs) => {
      const events = () => logs.filter(line => line.startsWith('zoom '));
      const stripe = async () => {
        const png = await page.screenshot({ clip: { x: 0, y: 200, width: 700, height: 1 } });
        const pixels = await sharp(png).removeAlpha().raw().toBuffer();
        return x => pixels.readUIntBE(3 * x, 3);
      };
      await page.getByText('1 of 6', { exact: true }).waitFor();
      assert.equal((await stripe())(90), 0x9077ff);
      // Align key-down to the controlled clock's 16 ms animation frames.
      await page.clock.runFor(await page.evaluate(() => 16 - (performance.now() % 16)));
      await page.keyboard.press('ArrowRight');
      // On Ultra OS 16.0.4 the first step eases out over about 334 ms.
      // Inspect painted edges, including the next cell entering the clip.
      for (const expected of [129, 75, 54, 50]) {
        await page.clock.runFor(80);
        const color = await stripe();
        const green = Array.from({ length: 200 }, (_, i) => i + 50).find(x => color(x) === 0x208056);
        assert.ok(Math.abs(green - expected) <= 2, 'green item starts at ' + green + ', expected ' + expected);
        assert.equal(color(44), 0xeeeeee);
        assert.equal(color(215), 0xeeeeee);
        assert.equal(color(green + 190), 0xf03542);
        assert.equal(color(green + 370), 0x0044e0);
        if (expected <= 75) assert.equal(color(635), 0xffcc44);
        assert.equal(await page.getByText('1 of 6', { exact: true }).count(), 1);
        if (expected === 75) {
          assert.deepEqual(events(), ['zoom scrollingstatus=true']);
          await page.keyboard.press('Enter');
        }
      }
      assert.deepEqual(events(), ['zoom scrollingstatus=true', 'zoom rowitemselected=[0,1]', 'zoom rowselected=0']);
      await page.clock.runFor(32);
      assert.deepEqual(events().slice(-2), ['zoom scrollingstatus=false', 'zoom rowitemfocused=[0,1]']);
      await page.getByText('2 of 6', { exact: true }).waitFor();
      await page.keyboard.press('ArrowLeft');
      await page.clock.runFor(352);
      await page.keyboard.press('ArrowLeft');
      await page.clock.runFor(80);
      const seam = await stripe();
      assert.equal(seam(85), 0x22cccc);
      assert.equal(seam(170), 0x9077ff);
      await page.clock.runFor(272);
      assert.equal(events().at(-1), 'zoom rowitemfocused=[0,5]');
    },
    {
      controlClock: true,
      files: {
        'components/Cell.xml': strToU8(`<component name="Cell" extends="Group">
          <interface>
            <field id="itemContent" type="node" onChange="paint"/>
            <field id="width" type="float" alias="box.width"/>
            <field id="height" type="float" alias="box.height"/>
          </interface>
          <script type="text/brightscript"><![CDATA[
            sub paint()
              m.top.findNode("box").color = m.top.itemContent.description
            end sub
          ]]></script>
          <children><Rectangle id="box"/></children>
        </component>`),
      },
    }
  );
}
