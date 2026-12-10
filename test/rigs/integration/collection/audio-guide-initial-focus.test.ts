import { RemoteDebugCommand } from '@tantawowa/hosanna-tools/testing';
import { test, expect } from '../fixture';
import { openRig } from '../support/rig';

const COLLECTION_ID = 'audioGuideInitialFocusCollection';
const BUTTON_ID = 'audioGuideInitialFocusButton';
const RIG = 'Collection Audio Guide Initial Focus';

interface SpeechState {
  isEnabled: boolean;
  lastSpokenText: string;
}

for (const enabled of [false, true]) {
  test(`hands pending collection focus to custom-row controls with Audio Guide ${enabled ? 'on' : 'off'}`, async ({ hs }) => {
    await openRig(hs, RIG, 'audioGuideCustomFirstAction', {
      audioGuideEnabled: String(enabled),
      audioGuideFocusMode: 'mount',
      audioGuideRowKind: 'custom',
    });
    await hs.wait.forFocus(hs.control.byId('audioGuideCustomFirstAction'));
    const collection = await hs.collection.byId(COLLECTION_ID).state();
    expect(collection.totalRowCount).toBe(1);
    expect(collection.focusedRowIndex).toBe(0);
    const speech = await hs.debug.command<SpeechState>(RemoteDebugCommand.GetTextToSpeech);
    expect(speech.isEnabled).toBe(enabled);
    if (enabled) {
      await hs.wait.forData(
        () => hs.debug.command<SpeechState>(RemoteDebugCommand.GetTextToSpeech),
        state => state.lastSpokenText.includes('First hero action'),
        { description: 'the custom-row child to own its initial announcement' },
      );
    }
    await hs.remote.press('Right');
    await hs.wait.forFocus(hs.control.byId('audioGuideCustomSecondAction'));
    if (enabled) {
      await hs.wait.forData(
        () => hs.debug.command<SpeechState>(RemoteDebugCommand.GetTextToSpeech),
        state => state.lastSpokenText.includes('Second hero action'),
        { description: 'the next custom-row child to announce its own action' },
      );
    }
    expect(await hs.logs.find({
      since: 'test-start',
      message: /Error applying state changes|getFocusedDataSourceItem|getDataSourceItemForIndex|Interface not a member|Function Call Operator/i,
    })).toEqual([]);
    await hs.proof.capture(`collection-audio-guide-custom-${enabled ? 'on' : 'off'}`, {
      controls: { collection: hs.control.byId(COLLECTION_ID), action: hs.control.byId('audioGuideCustomSecondAction') },
      includeHierarchy: true,
      includeLogs: true,
    });
  });
}

for (const enabled of [false, true]) {
  for (const mode of ['navigation', 'late', 'mount']) {
    test(`mounts and announces a public collection with Audio Guide ${enabled ? 'on' : 'off'} and ${mode} focus`, async ({ hs }) => {
      await openRig(hs, RIG, COLLECTION_ID, {
        audioGuideEnabled: String(enabled),
        audioGuideFocusMode: mode,
      });
      if (mode === 'late') {
        await hs.wait.forFocus(hs.control.byId(BUTTON_ID));
        await hs.remote.press('Down');
      }
      await hs.wait.forFocus(hs.control.byId(COLLECTION_ID));
      const collection = await hs.collection.byId(COLLECTION_ID).state();
      expect(collection.totalRowCount).toBe(1);
      expect(collection.focusedItemIndex).toBe(0);

      const errors = await hs.logs.find({
        since: 'test-start',
        message: /Error applying state changes|getFocusedDataSourceItem|getDataSourceItemForIndex|Interface not a member|Function Call Operator/i,
      });
      expect(errors).toEqual([]);
      const panel = await hs.control.byId('audioGuideInitialFocusPanel').state();
      expect(panel.x).toBe(64);
      expect(panel.y).toBe(96);

      const speech = await hs.debug.command<SpeechState>(RemoteDebugCommand.GetTextToSpeech);
      expect(speech.isEnabled).toBe(enabled);
      if (enabled) {
        await hs.wait.forData(
          () => hs.debug.command<SpeechState>(RemoteDebugCommand.GetTextToSpeech),
          state => state.lastSpokenText.includes('First film. 1939. 1 hour 42 minutes. Item 1 of 2.'),
          { description: 'initial focused item to announce its custom label after collection binding' },
        );
      }
      await hs.remote.press('Right');
      await hs.wait.forData(
        () => hs.collection.byId(COLLECTION_ID).state(),
        state => state.focusedItemIndex === 1,
        { description: 'collection to focus its second item' },
      );
      if (enabled) {
        await hs.wait.forData(
          () => hs.debug.command<SpeechState>(RemoteDebugCommand.GetTextToSpeech),
          state => state.lastSpokenText.includes('Second film Item 2 of 2.'),
          { description: 'navigation to announce the second item' },
        );
      }
      await hs.proof.capture(`collection-audio-guide-${enabled ? 'on' : 'off'}-${mode}`, {
        controls: { collection: hs.control.byId(COLLECTION_ID), panel: hs.control.byId('audioGuideInitialFocusPanel') },
        includeHierarchy: true,
        includeLogs: true,
      });
    });
  }
}
