import { expect } from 'vitest';
import { getSubTypeFromBaseView } from './appConfigContext';

describe('getSubTypeFromBaseView', () => {
  const testJson = {
    views: {
      base: [
        {
          id: 'poster',
          subType: 'Poster',
          loadSync: true,
          loadDisplayMode: 'ScaleToFill',
          loadWidth: '384',
          loadHeight: '216',
          width: '384',
          height: '216',
          scaleRotateCenter: [192, 108],
          uri: '${data.imageUrl}',
          scale: [1.0, 1.0],
          opacity: 0.8,
        },
        {
          id: 'label',
          subType: 'label',
          text: '${data.title}',
          fontKey: '~theme.fonts.text-regular-20',
          color: '~theme.colors.lightGrey',
        },
      ],
      normal: {
        poster: {
          opacity: 0.8,
          blendColor: '#FFFFFFFF',
        },
        label: {
          fontKey: '~theme.fonts.text-regular-20',
          color: '~theme.colors.lightGrey',
        },
      },
      focused: {
        poster: {
          opacity: 1.0,
          blendColor: '#FFFFFFFF',
        },
        label: {
          fontKey: '~theme.fonts.text-regular-24',
          color: '~theme.colors.white',
        },
      },
    },
  };

  const { parseTree, findNodeAtOffset } = require('jsonc-parser');

  describe('Strategy 1: Finding subType in base array item', () => {
    it('should find subType when completing inside a base array item', () => {
      const jsonStr = JSON.stringify(testJson, null, 2);
      const root = parseTree(jsonStr);

      // Find node at "loadSync" property inside the poster base item
      const offset = jsonStr.indexOf('loadSync');
      const node = findNodeAtOffset(root, offset);

      const subType = getSubTypeFromBaseView(node, root, 0);
      expect(subType).toBe('Poster');
    });

    it('should find subType for label base item', () => {
      const jsonStr = JSON.stringify(testJson, null, 2);
      const root = parseTree(jsonStr);

      // Find node at "text" property inside the label base item
      const offset = jsonStr.indexOf('"text":');
      const node = findNodeAtOffset(root, offset);

      const subType = getSubTypeFromBaseView(node, root, 1);
      expect(subType).toBe('label');
    });

    it('should find subType when at subType property itself', () => {
      const jsonStr = JSON.stringify(testJson, null, 2);
      const root = parseTree(jsonStr);

      // Find node at subType value
      const offset = jsonStr.indexOf('"Poster"');
      const node = findNodeAtOffset(root, offset);

      const subType = getSubTypeFromBaseView(node, root, 0);
      expect(subType).toBe('Poster');
    });

    it('should find subType when completing a property key after loadWidth', () => {
      const jsonStr = JSON.stringify(testJson, null, 2);
      const root = parseTree(jsonStr);

      // Find position after "loadWidth": "384", - this is where we'd be typing a new property
      const loadWidthEnd = jsonStr.indexOf('"loadWidth"');
      const afterLoadWidth = jsonStr.indexOf(',', loadWidthEnd) + 1;
      // Position after the comma, where we'd type a new property key
      const node = findNodeAtOffset(root, afterLoadWidth);

      const subType = getSubTypeFromBaseView(node, root, 0);
      expect(subType).toBe('Poster');
    });

    it('should find subType when completing at empty object after loadWidth', () => {
      // Test with JSON matching user's exact scenario
      // User is completing after "loadWidth": "384", and pressing CTRL+space
      const jsonStr = `{
  "views": {
    "base": [
      {
        "id": "poster",
        "subType": "Poster",
        "loadSync": true,
        "loadDisplayMode": "ScaleToFill",
        "loadWidth": "384"
      }
    ]
  }
}`;

      const root = parseTree(jsonStr);

      // Find position after "loadWidth": "384" - this is where user would be typing
      // Position should be after the closing quote of "384", before the closing brace
      const loadWidthValueEnd = jsonStr.indexOf('"384"') + 5; // After the closing quote
      const node = findNodeAtOffset(root, loadWidthValueEnd);

      const subType = getSubTypeFromBaseView(node, root, 0);
      expect(subType).toBe('Poster');
    });

    it('should find subType when completing property key after loadWidth with comma', () => {
      // Test with JSON where loadWidth has a trailing comma
      const jsonStr = `{
  "views": {
    "base": [
      {
        "id": "poster",
        "subType": "Poster",
        "loadSync": true,
        "loadDisplayMode": "ScaleToFill",
        "loadWidth": "384",
        "loadHeight": "216"
      }
    ]
  }
}`;

      const root = parseTree(jsonStr);

      // Find position after the comma after loadWidth - this is where user would type a new property
      const commaAfterLoadWidth = jsonStr.indexOf('"loadWidth": "384",') + '"loadWidth": "384",'.length;
      const node = findNodeAtOffset(root, commaAfterLoadWidth);

      const subType = getSubTypeFromBaseView(node, root, 0);
      expect(subType).toBe('Poster');
    });
  });

  describe('Strategy 2: Finding subType from state override via viewId', () => {
    it('should find subType when completing inside normal.poster override', () => {
      const jsonStr = JSON.stringify(testJson, null, 2);
      const root = parseTree(jsonStr);

      // Find node at "blendColor" property inside normal.poster
      const offset = jsonStr.indexOf('"blendColor":');
      const node = findNodeAtOffset(root, offset);

      const subType = getSubTypeFromBaseView(node, root, 0);
      expect(subType).toBe('Poster');
    });

    it('should find subType when completing inside normal.label override', () => {
      const jsonStr = JSON.stringify(testJson, null, 2);
      const root = parseTree(jsonStr);

      // Find node at "fontKey" property inside normal.label (first occurrence in normal)
      const normalLabelOffset = jsonStr.indexOf('normal');
      const labelFontKeyOffset = jsonStr.indexOf('"fontKey":', normalLabelOffset);
      const node = findNodeAtOffset(root, labelFontKeyOffset);

      const subType = getSubTypeFromBaseView(node, root, 0);
      expect(subType).toBe('label');
    });

    it('should find subType when completing inside focused.poster override', () => {
      const jsonStr = JSON.stringify(testJson, null, 2);
      const root = parseTree(jsonStr);

      // Find node at "opacity" property inside focused.poster
      const focusedPosterOffset = jsonStr.indexOf('focused');
      const opacityOffset = jsonStr.indexOf('"opacity":', focusedPosterOffset);
      const node = findNodeAtOffset(root, opacityOffset);

      const subType = getSubTypeFromBaseView(node, root, 0);
      expect(subType).toBe('Poster');
    });

    it('should find subType when completing inside focused.label override', () => {
      const jsonStr = JSON.stringify(testJson, null, 2);
      const root = parseTree(jsonStr);

      // Find node at "color" property inside focused.label
      const focusedLabelOffset = jsonStr.indexOf('focused');
      const colorOffset = jsonStr.indexOf('"color":', focusedLabelOffset);
      const node = findNodeAtOffset(root, colorOffset);

      const subType = getSubTypeFromBaseView(node, root, 0);
      expect(subType).toBe('label');
    });
  });

  describe('Edge cases', () => {
    it('should return null when node is null', () => {
      const jsonStr = JSON.stringify(testJson, null, 2);
      const root = parseTree(jsonStr);

      const subType = getSubTypeFromBaseView(null, root, 0);
      expect(subType).toBeNull();
    });

    it('should return null when not in views context', () => {
      const simpleJson = { foo: { bar: 'baz' } };
      const jsonStr = JSON.stringify(simpleJson, null, 2);
      const root = parseTree(jsonStr);

      const offset = jsonStr.indexOf('bar');
      const node = findNodeAtOffset(root, offset);

      const subType = getSubTypeFromBaseView(node, root, 0);
      expect(subType).toBeNull();
    });
  });
});
