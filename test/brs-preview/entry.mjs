import assert from 'node:assert/strict';
import { strToU8 } from 'fflate';

const inputs = {
  U: 'ArrowUp',
  D: 'ArrowDown',
  L: 'ArrowLeft',
  R: 'ArrowRight',
  O: 'Enter',
  F: 'PageDown',
  B: 'PageUp',
};

async function press(page, keys) {
  for (const key of keys) await page.keyboard.press(inputs[key] ?? key);
}

// The unmodified Roku examples center each control using boundingRect().
// The observer expectations come from a separate HD probe on Ultra OS 16.0.4.
export async function checkEntries(sceneCheck) {
  for (const [kind, width, height, first] of [
    ['Keyboard', 942, 302, 'shift'],
    ['MiniKeyboard', 390, 470, 'a'],
    ['PinPad', 272, 300, '1'],
  ]) {
    const pin = kind === 'PinPad';
    const mini = kind === 'MiniKeyboard';
    const display = pin ? 'showPinDisplay' : 'showTextEditBox';
    await sceneCheck(
      kind,
      `<${kind} id="entry" ${pin ? 'pinLength="6"' : ''}/>`,
      `sub init()
        m.entry = m.top.findNode("entry")
        r = m.entry.boundingRect()
        if r.width <> ${width} or r.height <> ${height} then throw "initial bounds"
        m.entry.translation = [(1280 - r.width) / 2, (720 - r.height) / 2]
        m.entry.${display} = false
        if m.entry.boundingRect().height <> r.height - 48 then throw "hidden strip"
        m.entry.${display} = true
        if m.entry.hasField("pin")
          m.entry.observeField("pin", "changed")
          m.entry.observeField("itemFocused", "changed")
        else
          m.entry.observeField("text", "changed")
          m.entry.textEditBox.id = "edit"
          m.entry.textEditBox.observeField("text", "changed")
          m.entry.textEditBox.observeField("cursorPosition", "changed")
        end if
        m.top.setFocus(true)
      end sub
      sub changed(e)
        if e.getField() = "pin"
          print "entry-length-" + len(e.getData()).toStr()
        else
          print "entry-" + e.getNode() + "-" + e.getField() + "-" + formatJson(e.getData())
        end if
      end sub
      function onKeyEvent(key, press)
        if press and key = "play"
          m.entry.${display} = not m.entry.${display}
        else
          print "bubble-" + key + "-" + formatJson(press)
        end if
        return true
      end function`,
      async (page, logs) => {
        const field = page.getByRole('textbox');
        const current = page.locator('#entry [data-focused]');
        const events = () => logs.filter(s => s.startsWith('entry-'));
        const bubble = () => logs.filter(s => s.startsWith('bubble-'));
        const focus = () => current.getAttribute('aria-label');
        await current.waitFor();
        assert.equal(await focus(), first);
        const box = await page.locator('#entry').boundingBox();
        assert.deepEqual(box, { x: (1280 - width) / 2, y: (720 - height) / 2, width, height });
        assert.equal((await field.boundingBox()).height, 48);
        const indicator = await page.locator('.hs-entry-focus').boundingBox();
        assert.deepEqual(
          [indicator.x, indicator.y, indicator.width, indicator.height],
          pin ? [509, 263, 102, 76] : mini ? [449, 177, 80, 76] : [173, 261, 144, 78]
        );
        if (pin) {
          await press(page, 'LUOROOOOROO');
          assert.equal(await field.textContent(), '••••••');
          assert.equal(await field.locator('span').count(), 6);
          assert.deepEqual(events(), [
            'entry-entry-itemFocused-0',
            'entry-length-1',
            'entry-entry-itemFocused-1',
            'entry-length-2',
            'entry-length-3',
            'entry-length-4',
            'entry-length-5',
            'entry-entry-itemFocused-2',
            'entry-length-6',
          ]);
          assert.ok(!bubble().includes('bubble-OK-true'));
          await press(page, 'RDDDDO');
          assert.equal(await focus(), 'backspace');
          assert.equal(await field.textContent(), '•••••');
          await press(page, 'LOLOO');
          assert.equal(await focus(), 'clear');
          assert.equal(await field.textContent(), '');
          await press(page, 'UOFB');
          assert.deepEqual(events().slice(9), [
            'entry-entry-itemFocused-5',
            'entry-entry-itemFocused-8',
            'entry-entry-itemFocused-11',
            'entry-length-5',
            'entry-entry-itemFocused-10',
            'entry-length-6',
            'entry-entry-itemFocused-9',
            'entry-length-0',
            'entry-entry-itemFocused-6',
            'entry-length-1',
            'entry-entry-itemFocused-9',
            'entry-entry-itemFocused-0',
          ]);
        } else {
          const path = mini
            ? ['b', 'h', 'h', 'g', 'g', 'h', 'b', 'b']
            : ['a', 'h', 'h', 'space', 'space', 'h', 'a', 'a'];
          for (const [i, key] of [...'RDOLORUO'].entries()) {
            if (mini && i === 0) {
              // Inspect the first Right on one browser frame. A delayed timer
              // could miss the whole movement under CI load.
              const positions = await page.locator('.hs-entry-focus').evaluate(tile => {
                for (const type of ['keydown', 'keyup'])
                  window.dispatchEvent(new KeyboardEvent(type, { key: 'ArrowRight' }));
                const move = tile.getAnimations().find(a => a.transitionProperty === 'transform');
                move.pause();
                const points = [0, 33, 67].map(ms => {
                  move.currentTime = ms;
                  return tile.getBoundingClientRect().x;
                });
                move.finish();
                return [...points, tile.getBoundingClientRect().x];
              });
              const [start, early, late, end] = positions;
              assert.equal(start, 449);
              assert.ok(early > start && early < late && late < end);
              assert.equal(end, 509);
            } else await press(page, key);
            assert.equal(await focus(), path[i]);
          }
          const values = mini ? ['h', 'hg', 'hgb'] : ['h', 'h ', 'h a'];
          assert.equal(await field.textContent(), values[2]);
          assert.deepEqual(
            events(),
            values.flatMap((text, i) => {
              const cursor = 'entry-edit-cursorPosition-' + (i + 1);
              const change = ['entry-entry-text-', 'entry-edit-text-'].map(prefix => prefix + JSON.stringify(text));
              return mini ? [cursor, ...change] : [...change, cursor];
            })
          );
          assert.deepEqual(bubble(), Array(3).fill('bubble-OK-false'));
          if (mini) {
            await press(page, 'DDDDDDRO');
            assert.equal(await field.textContent(), 'hgb ');
            await press(page, 'RO');
            assert.equal(await field.textContent(), 'hgb');
            await press(page, 'LLOLU');
            assert.equal(await field.textContent(), '');
            assert.equal(await focus(), '5');
            assert.ok(bubble().includes('bubble-left-true'));
            await press(page, 'RRRRRODDRUO');
            assert.equal(await focus(), '0');
            assert.equal(await field.textContent(), '00');
          } else {
            await press(page, 'LUL');
            assert.equal(await focus(), 'caps');
            await press(page, 'ROROO');
            assert.equal(await field.textContent(), 'h aAa');
            await press(page, 'LDDO');
            assert.deepEqual(events().slice(-3), [
              'entry-edit-cursorPosition-4',
              'entry-entry-text-"h aA"',
              'entry-edit-text-"h aA"',
            ]);
            await press(page, 'DORORO');
            assert.equal(await field.textContent(), 'h aAv');
            await press(page, 'ULLORRO');
            assert.equal(await field.textContent(), 'h aAv(');
            assert.ok(bubble().includes('bubble-up-true'));
          }
        }
        await press(page, ' ');
        assert.equal(await field.count(), 0);
        await press(page, ' ');
        assert.equal(await field.count(), 1);
      },
      { initialFocus: 'entry' }
    );
  }
  await sceneCheck(
    'EntryFields',
    '<Keyboard id="full"/><MiniKeyboard id="mini"/><PinPad id="pad"/><TextEditBox id="edit"/>',
    `sub init()
       for each spec in [["full",1416,452], ["mini",584,704], ["pad",408,450], ["edit",555,72]]
         entry = m.top.findNode(spec[0])
         r = entry.boundingRect()
         if r.width <> spec[1] or r.height <> spec[2] then throw "FHD bounds " + spec[0]
       end for
       pad = m.top.findNode("pad")
       pad.itemFocused = 7
       pad.setFocus(true)
       if pad.itemFocused <> 7 or not pad.secureMode then throw "PIN initial focus"
       for each id in ["full", "mini"]
         entry = m.top.findNode(id)
         height = entry.boundingRect().height
         strip = entry.textEditBox
         strip.id = id + "-edit"
         entry.observeField("text", "changed")
         strip.observeField("text", "changed")
         strip.observeField("cursorPosition", "changed")
         entry.text = "ab"
         strip.text = "xy"
         if entry.text <> "xy" then throw "edit propagation"
         entry.setFocus(true)
         if not strip.active then throw "active strip"
         entry.showTextEditBox = false
         if entry.boundingRect().height <> height - 72 then throw "hidden strip FHD"
       end for
     end sub
     sub changed(e)
       print "edit-" + e.getNode() + "-" + e.getData().toStr()
     end sub`,
    async (page, logs) => {
      await page.locator('#mini [data-focused]').waitFor();
      assert.deepEqual(
        logs.filter(s => s.startsWith('edit-')),
        [
          'edit-full-edit-ab',
          'edit-full-ab',
          'edit-full-xy',
          'edit-full-edit-xy',
          'edit-mini-edit-2',
          'edit-mini-edit-ab',
          'edit-mini-ab',
          'edit-mini-xy',
          'edit-mini-edit-xy',
        ]
      );
    },
    { files: { manifest: strToU8('title=Entry fields\nui_resolutions=fhd\n') } }
  );
  await sceneCheck(
    'TextEditBox',
    '<TextEditBox id="edit" width="780" hintText="A hint" />',
    `sub init()
       m.edit = m.top.findNode("edit")
       if m.edit.active or m.edit.focusable then throw "passive edit"
       if m.edit.boundingRect().height <> 48 then throw "edit height"
       m.top.setFocus(true)
     end sub
     function onKeyEvent(key, press)
       if key = "OK" and press
         m.edit.secureMode = true
         m.edit.text = "abc"
       end if
       return true
     end function`,
    async page => {
      const field = page.getByRole('textbox');
      await field.waitFor();
      assert.equal(await field.getAttribute('aria-placeholder'), 'A hint');
      assert.equal(await field.textContent(), '');
      await press(page, 'O');
      assert.equal(await field.textContent(), '•••');
      assert.equal(await page.locator('input,textarea').count(), 0);
    },
    { initialFocus: 'edit' }
  );
}
