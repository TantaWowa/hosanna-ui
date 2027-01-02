import assert from 'node:assert/strict';
import { strToU8 } from 'fflate';

// Derived from the Ultra OS 16.0.4 HD traces. Exercise XML, createChild,
// custom component callbacks and the same keyboard children used in dialogs.
export async function checkDynamicEntries(sceneCheck) {
  const definition = {
    keyboardWidthHD: 400,
    keyboardHeightHD: 180,
    sections: [
      {
        grids: [
          {
            rows: [
              {
                keys: [
                  { label: 'cat', strOut: 't' },
                  { label: 'dog', strOut: 'd' },
                  { label: 'bird', strOut: 'b' },
                ],
              },
              { keys: [{ label: 'left' }, { label: 'space' }, { label: 'back', strOut: 'backspace' }] },
            ],
          },
        ],
      },
    ],
  };
  await sceneCheck(
    'dynamic-entries',
    '<Selector id="custom"/><DynamicMiniKeyboard id="mini" visible="false"/><VoiceTextEditBox id="note" width="395" visible="false"/>',
    `sub init()
      m.custom = m.top.findNode("custom")
      m.custom.keyGrid.keyDefinitionUri = "pkg:/keys.json"
      m.custom.keyGrid.disableKey = "d"
      if m.custom.boundingRect().height <> 248 then throw "definition height"
      if m.custom.keyGrid.boundingRect().width <> 400 then throw "definition width"
      m.entries = [m.custom, m.top.findNode("mini")]
      for each name in ["DynamicKeyboard", "DynamicPinPad", "ParentalControlPinPad"]
        entry = m.top.createChild(name)
        entry.visible = false
        m.entries.push(entry)
      end for
      m.index = 0
      for each k in m.entries
        if k.hasField("keyGrid")
          if not k.isSubtype("DynamicKeyboardBase") then throw "keyboard base"
          if not k.keyGrid.isSameNode(k.getChild(0)) then throw "grid identity"
          if not k.textEditBox.isSameNode(k.getChild(1)) then throw "box identity"
          if not k.textEditBox.isSubtype("TextEditBox") or k.textEditBox.voiceEnabled then throw "voice"
          if not k.textEditBox.secureMode then k.textEditBox.maxTextLength = 2
        else
          if k.isSubtype("Group") or not k.isSubtype("SceneGraph::RenderableNode") then throw "parental ancestry"
        end if
      end for
      note = m.top.findNode("note")
      note.text = "Local"
      note.cursorPosition = 2
      if note.isDictating or note.boundingRect().height <> 54 then throw "note"
      m.entries.push(note)
      selectEntry()
    end sub
    sub selectEntry()
      entry = m.entries[m.index]
      entry.visible = true
      entry.setFocus(true)
      if entry.hasField("keyGrid")
        if entry.hasFocus() or not entry.keyGrid.hasFocus() then throw "delegated focus"
        if not entry.focusedChild.isSameNode(entry.keyGrid) then throw "focus link"
      end if
    end sub
    function onKeyEvent(key, press)
      if key = "play" and press
        m.entries[m.index].visible = false
        m.index = (m.index + 1) mod m.entries.count()
        selectEntry()
        return true
      end if
      return false
    end function`,
    async (page, logs) => {
      const current = page.locator('[data-focused]:visible');
      const box = page.locator('[role=textbox]:visible');
      async function press(...keys) {
        for (const key of keys) await page.keyboard.press(key);
      }
      await current.waitFor();
      await press('Enter', 'ArrowRight', 'Enter');
      assert.equal(await current.getAttribute('aria-label'), 'b');
      assert.equal(await box.textContent(), 't');
      assert.deepEqual(
        logs.filter(s => s.startsWith('custom-')),
        ['custom-t', 'custom-b']
      );
      await press('Space', 'ArrowRight', 'ArrowDown', 'Enter', 'Enter', 'Enter');
      assert.equal(await box.textContent(), 'hh');
      await press('Space', 'Enter', 'ArrowRight', 'Enter', 'Enter');
      assert.equal(await box.textContent(), 'Aa');
      await press('ArrowLeft', 'ArrowDown', 'ArrowDown', 'Enter');
      assert.equal(await box.textContent(), 'A');
      await press('Space', 'Enter', 'Enter');
      assert.equal(await box.textContent(), '••');
      assert.equal(await page.locator('input,textarea').count(), 0);
      await press('Space', 'ArrowRight', 'ArrowDown', 'Enter');
      assert.equal(await page.locator('.hs-entry-pin:visible').textContent(), '•');
      await press('Space');
      assert.equal(await box.textContent(), 'Local');
      await press('Space');
      assert.equal(await current.getAttribute('aria-label'), 'b');
      assert.equal(await box.textContent(), 't');
    },
    {
      files: {
        'keys.json': strToU8(JSON.stringify(definition)),
        'components/Selector.xml': strToU8(`<component name="Selector" extends="DynamicCustomKeyboard">
          <interface><function name="keySelected"/></interface>
          <script type="text/brightscript"><![CDATA[
            function keySelected(value)
              print "custom-" + value
              return value = "b"
            end function
          ]]></script>
        </component>`),
      },
    }
  );
}
