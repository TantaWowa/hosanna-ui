import { beforeAll, describe, expect, it } from 'vitest';
import { SGImageLoadDisplayMode } from '../../common/sg-api';
import { addWebGlobals } from './sg-global-functions-web';
import { SGFactoryFunctions } from './WebFactoryFunctions';
import type { WebSGContentNode } from './WebSGContentNode';
import type { WebSGPoster } from './WebSGPoster';
import type { WebSGRowList } from './WebSGRowList';

function content() {
  const data = new SGFactoryFunctions.contentnode() as WebSGContentNode;
  for (const name of ['portrait', 'landscape']) {
    const row = data.createChild<WebSGContentNode>('ContentNode');
    row.createChild('ContentNode').update({ hdPosterUrl: name + '.png' });
  }
  return data;
}

describe('default RowList poster cells on the JavaScript factory', () => {
  beforeAll(() => addWebGlobals());

  it('uses the slot size and the whole image when replacing content', () => {
    const list = new SGFactoryFunctions.rowlist() as WebSGRowList;
    list.render();
    const sibling = list.createChild('Group');
    list.itemSize = [500, 200];
    list.rowItemSize = [
      [180, 180],
      [224, 144],
    ];
    list.numRows = 2;
    list.content = content();
    const poster = (row: number) => list.children[row + 1].getChild(0) as WebSGPoster;
    expect(list.children).toHaveLength(3);
    expect(poster(0)).toMatchObject({
      width: 180,
      height: 180,
      uri: 'portrait.png',
      loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill,
    });
    expect(poster(1)).toMatchObject({ width: 224, height: 144, uri: 'landscape.png' });
    const old = poster(0);
    const replacement = content();
    replacement.getChild(0).getChild(0).update({ hdGridPosterUrl: 'replacement.png' });
    list.content = replacement;
    expect(poster(0).uri).toBe('replacement.png');
    expect(old.uri).toBe('');
    expect(old.div).toBeUndefined();
    expect(list.children).toHaveLength(3);
    list.content = undefined;
    expect(list.children).toEqual([sibling]);
    list.unmount();
  });

  it('applies sizes set after content and preserves a focused row on resize', () => {
    const list = CreateObject<WebSGRowList>('roSGNode', 'RowList');
    list.content = content();
    list.numRows = 2;
    list.itemSize = [300, 120];
    list.vertFocusAnimationStyle = 'floatingFocus';
    list.rowItemSize = [[90, 100]];
    list.setFocus(true);
    list.jump([1, 0]);
    list.rowItemSize = [[120, 110]];
    expect(list.rowItemFocused).toEqual([1, 0]);
    expect(list.children[1].getChild(0)).toMatchObject({ width: 120, height: 110 });
    list.itemComponentName = 'Tile';
    expect(list.children).toHaveLength(0);
    list.itemComponentName = '';
    expect(list.children).toHaveLength(2);
    list.unmount();
  });

  it('leaves custom item components to the host', () => {
    const list = new SGFactoryFunctions.rowlist() as WebSGRowList;
    list.itemComponentName = 'CustomTile';
    list.content = content();
    expect(list.children).toHaveLength(0);
  });
});
