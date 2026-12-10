/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  printViewHierarchy,
  printSGNodeHierarchy,
  printFullHierarchy,
  getViewHierarchy,
  getSGNodeHierarchy,
  ViewHierarchyNode,
  SGNodeHierarchyNode,
} from './view-hierarchy-debug';
import { BaseView } from '../../views/lib/BaseView';
import { ViewState } from '../../views/lib/view-api';
import { ISGNNode, ISGNScene } from '@hs-src/hosanna-bridge-targets/common/sg-api';

// Mock GetGlobalAA
declare function GetGlobalAA(): any;
vi.mock('../../views/lib/BaseView', () => ({
  BaseView: class MockBaseView {
    constructor() {
      this.id = 'mock-view';
      this._hid = 'mock-hid';
      this.visible = true;
      this.children = [];
    }
    id: string;
    _hid: string;
    visible: boolean;
    children: any[];
  },
}));

describe('view-hierarchy-debug', () => {
  let mockRootView: BaseView<ViewState>;
  let mockChildView: BaseView<ViewState>;
  let mockSGScene: ISGNScene;
  let mockSGNode: ISGNNode;

  beforeEach(() => {
    // Reset mocks
    vi.clearAllMocks();

    // Create mock views
    mockRootView = {
      constructor: { name: 'RootView' },
      id: 'root-view',
      _hid: 'root-hid',
      visible: true,
      children: [],
      compositeView: false,
    } as any as BaseView<ViewState>;

    mockChildView = {
      constructor: { name: 'ChildView' },
      id: 'child-view',
      _hid: 'child-hid',
      visible: true,
      children: [],
      compositeView: false,
    } as any as BaseView<ViewState>;

    // Create mock SG nodes
    mockSGNode = {
      id: 'sg-node',
      subtype: () => 'Rectangle',
      getFields: () => ['visible', 'opacity', 'width', 'height', 'translation'],
      getField: (field: string) => {
        const fields: Record<string, any> = {
          visible: true,
          opacity: 1.0,
          width: 100,
          height: 50,
          translation: [10, 20],
        };
        return fields[field];
      },
      getParent: () => null,
      getChildren: () => [],
      getChildCount: () => 0,
      isInFocusChain: () => false,
    } as any as ISGNNode;

    mockSGScene = {
      ...mockSGNode,
      id: 'mainScene',
    } as any as ISGNScene;

    // Mock GetGlobalAA
    (global as any).GetGlobalAA = vi.fn().mockReturnValue({
      __hs_container: {
        viewManager: {
          rootView: mockRootView,
        },
      },
      scene: mockSGScene,
    });
  });

  describe('getViewHierarchy', () => {
    it('should collect view hierarchy with basic properties', () => {
      const hierarchy = getViewHierarchy(mockRootView);
      
      expect(hierarchy).not.toBeNull();
      expect(hierarchy?.type).toBe('RootView');
      expect(hierarchy?.id).toBe('root-view');
      expect(hierarchy?._hid).toBe('root-hid');
      expect(hierarchy?.visible).toBe(true);
      expect(hierarchy?.opacity).toBe(1.0);
      expect(hierarchy?.children).toEqual([]);
    });

    it('should collect view hierarchy with dimensions', () => {
      const viewWithDims = {
        ...mockRootView,
        calculatedWidth: 200,
        calculatedHeight: 100,
        calculatedX: 50,
        calculatedY: 75,
      } as BaseView<ViewState>;

      const hierarchy = getViewHierarchy(viewWithDims);

      expect(hierarchy?.dimensions.width).toBe(200);
      expect(hierarchy?.dimensions.height).toBe(100);
      expect(hierarchy?.dimensions.x).toBe(50);
      expect(hierarchy?.dimensions.y).toBe(75);
    });

    it('should collect view hierarchy with opacity', () => {
      const viewWithOpacity = {
        ...mockRootView,
        opacity: 0.5,
      } as any;

      const hierarchy = getViewHierarchy(viewWithOpacity);
      
      expect(hierarchy?.opacity).toBe(0.5);
    });

    it('should collect view hierarchy with children', () => {
      const parentView = {
        ...mockRootView,
        children: [mockChildView],
      } as any;

      const hierarchy = getViewHierarchy(parentView);
      
      expect(hierarchy?.children).toHaveLength(1);
      expect(hierarchy?.children[0].type).toBe('ChildView');
      expect(hierarchy?.children[0].id).toBe('child-view');
    });

    it('should collect view hierarchy with renderer info', () => {
      const viewWithRenderer = {
        ...mockRootView,
        renderer: {
          visible: false,
          opacity: 0.8,
          translation: [5, 10],
          width: 150,
          height: 75,
        },
      } as any;

      const hierarchy = getViewHierarchy(viewWithRenderer);
      
      expect(hierarchy?.renderer).toBeDefined();
      expect(hierarchy?.renderer?.visible).toBe(false);
      expect(hierarchy?.renderer?.opacity).toBe(0.8);
      expect(hierarchy?.renderer?.translation).toEqual([5, 10]);
    });

    it('should return null when no view provided and global state unavailable', () => {
      (global as any).GetGlobalAA = vi.fn().mockReturnValue({});
      
      const hierarchy = getViewHierarchy();
      
      expect(hierarchy).toBeNull();
    });

    it('should handle nested children recursively', () => {
      const grandchildView = {
        constructor: { name: 'GrandchildView' },
        id: 'grandchild-view',
        _hid: 'grandchild-hid',
        visible: true,
        children: [],
        compositeView: false,
      } as any;

      const childWithGrandchild = {
        ...mockChildView,
        children: [grandchildView],
      } as any;

      const parentView = {
        ...mockRootView,
        children: [childWithGrandchild],
      } as any;

      const hierarchy = getViewHierarchy(parentView);
      
      expect(hierarchy?.children).toHaveLength(1);
      expect(hierarchy?.children[0].children).toHaveLength(1);
      expect(hierarchy?.children[0].children[0].type).toBe('GrandchildView');
    });
  });

  describe('getSGNodeHierarchy', () => {
    it('should collect SG node hierarchy with basic properties', () => {
      const hierarchy = getSGNodeHierarchy(mockSGScene);
      
      expect(hierarchy).not.toBeNull();
      expect(hierarchy?.type).toBe('Rectangle');
      expect(hierarchy?.id).toBe('mainScene');
      expect(hierarchy?.visible).toBe(true);
      expect(hierarchy?.opacity).toBe(1.0);
    });

    it('should collect SG node hierarchy with dimensions', () => {
      const hierarchy = getSGNodeHierarchy(mockSGScene);
      
      expect(hierarchy?.dimensions.width).toBe(100);
      expect(hierarchy?.dimensions.height).toBe(50);
      expect(hierarchy?.dimensions.x).toBe(10);
      expect(hierarchy?.dimensions.y).toBe(20);
    });

    it('should collect SG node hierarchy with opacity', () => {
      const nodeWithOpacity = {
        ...mockSGNode,
        getField: (field: string) => {
          if (field === 'opacity') return 0.7;
          if (field === 'visible') return true;
          if (field === 'width') return 100;
          if (field === 'height') return 50;
          if (field === 'translation') return [0, 0];
          return undefined;
        },
      } as any;

      const sceneWithOpacity = {
        ...nodeWithOpacity,
        id: 'mainScene',
      } as any;

      const hierarchy = getSGNodeHierarchy(sceneWithOpacity);
      
      expect(hierarchy?.opacity).toBe(0.7);
    });

    it('should collect SG node hierarchy with children', () => {
      const childNode = {
        id: 'child-sg-node',
        subtype: () => 'Label',
        getFields: () => ['visible', 'opacity', 'width', 'height', 'translation'],
        getField: (field: string) => {
          const fields: Record<string, any> = {
            visible: true,
            opacity: 1.0,
            width: 50,
            height: 25,
            translation: [0, 0],
          };
          return fields[field];
        },
        getParent: () => mockSGNode,
        getChildren: () => [],
        getChildCount: () => 0,
        isInFocusChain: () => false,
      } as any;

      const parentNode = {
        ...mockSGNode,
        getChildren: () => [childNode],
        getChildCount: () => 1,
      } as any;

      const sceneWithChildren = {
        ...parentNode,
        id: 'mainScene',
      } as any;

      const hierarchy = getSGNodeHierarchy(sceneWithChildren);
      
      expect(hierarchy?.children).toHaveLength(1);
      expect(hierarchy?.children[0].type).toBe('Label');
      expect(hierarchy?.children[0].id).toBe('child-sg-node');
    });

    it('should handle bound view HID', () => {
      const boundView = { _hid: 'bound-view-hid' };
      const nodeWithBoundView = {
        ...mockSGNode,
        boundView,
        getField: (field: string) => {
          if (field === 'boundView') return boundView;
          return mockSGNode.getField(field);
        },
      } as unknown as ISGNNode;

      const sceneWithBoundView = {
        ...nodeWithBoundView,
        id: 'mainScene',
      } as unknown as ISGNScene;

      const hierarchy = getSGNodeHierarchy(sceneWithBoundView);

      expect(hierarchy?.boundViewHid).toBe('bound-view-hid');
    });

    it('should return null when no scene provided and global state unavailable', () => {
      (global as any).GetGlobalAA = vi.fn().mockReturnValue({});
      
      const hierarchy = getSGNodeHierarchy();
      
      expect(hierarchy).toBeNull();
    });
  });

  describe('printViewHierarchy', () => {
    it('should return view hierarchy debug string', () => {
      const result = printViewHierarchy(mockRootView);

      expect(typeof result).toBe('string');
      expect(result).toContain('[View Hierarchy Debug]');
      expect(result).toContain('RootView');
    });

    it('should handle missing root view gracefully', () => {
      (global as any).GetGlobalAA = vi.fn().mockReturnValue({});

      const result = printViewHierarchy();

      expect(result).toContain('No root view found');
    });

    it('should format view hierarchy with tree structure', () => {
      const parentView = {
        ...mockRootView,
        children: [mockChildView],
      } as any;

      const result = printViewHierarchy(parentView);
      
      expect(result).toContain('RootView');
      expect(result).toContain('ChildView');
      expect(result).toMatch(/└─|├─/); // Tree connectors
    });
  });

  describe('printSGNodeHierarchy', () => {
    it('should return SG node hierarchy debug string', () => {
      const result = printSGNodeHierarchy(mockSGScene);

      expect(typeof result).toBe('string');
      expect(result).toContain('[SG Hierarchy Debug]');
      expect(result).toContain('Rectangle');
    });

    it('should handle missing scene gracefully', () => {
      (global as any).GetGlobalAA = vi.fn().mockReturnValue({});

      const result = printSGNodeHierarchy();

      expect(result).toContain('No scene found');
    });
  });

  describe('printFullHierarchy', () => {
    it('should return both view and SG hierarchy strings', () => {
      const result = printFullHierarchy(mockRootView, mockSGScene);

      expect(result.viewHierarchy).toContain('[View Hierarchy Debug]');
      expect(result.sgHierarchy).toContain('[SG Hierarchy Debug]');
    });

    it('should attempt to find views from global state when not provided', () => {
      const result = printFullHierarchy();

      expect(result.viewHierarchy).toBeDefined();
      expect(result.sgHierarchy).toBeDefined();
    });
  });

  describe('edge cases', () => {
    it('should handle view with null children', () => {
      const viewWithNullChildren = {
        ...mockRootView,
        children: null,
      } as any;

      const hierarchy = getViewHierarchy(viewWithNullChildren);
      
      expect(hierarchy?.children).toEqual([]);
    });

    it('should handle view with undefined opacity', () => {
      const viewWithoutOpacity = {
        ...mockRootView,
        opacity: undefined,
      } as any;

      const hierarchy = getViewHierarchy(viewWithoutOpacity);
      
      expect(hierarchy?.opacity).toBe(1.0); // Default
    });

    it('should handle SG node with getFields throwing error', () => {
      const nodeWithError = {
        ...mockSGNode,
        getFields: () => {
          throw new Error('getFields failed');
        },
        getField: (field: string) => {
          const fallback: Record<string, unknown> = {
            visible: false,
            opacity: 0.5,
            width: 200,
            height: 100,
            translation: [30, 40],
          };
          return fallback[field];
        },
      } as unknown as ISGNNode;

      const sceneWithError = {
        ...nodeWithError,
        id: 'mainScene',
      } as unknown as ISGNScene;

      const hierarchy = getSGNodeHierarchy(sceneWithError);

      expect(hierarchy).not.toBeNull();
      expect(hierarchy?.visible).toBe(false);
      expect(hierarchy?.opacity).toBe(0.5);
    });

    it('should handle SG node with getChildren throwing error', () => {
      const nodeWithChildrenError = {
        ...mockSGNode,
        getChildren: () => {
          throw new Error('getChildren failed');
        },
      } as any;

      const sceneWithChildrenError = {
        ...nodeWithChildrenError,
        id: 'mainScene',
      } as any;

      const hierarchy = getSGNodeHierarchy(sceneWithChildrenError);
      
      expect(hierarchy).not.toBeNull();
      expect(hierarchy?.children).toEqual([]);
    });

    it('should handle view with translation array', () => {
      const viewWithTranslation = {
        ...mockRootView,
        translation: [15, 25],
      } as any;

      const hierarchy = getViewHierarchy(viewWithTranslation);
      
      expect(hierarchy?.dimensions.x).toBe(15);
      expect(hierarchy?.dimensions.y).toBe(25);
    });

    it('should calculate absolute position for SG nodes with parent translation', () => {
      const parentNode = {
        id: 'parent',
        _hid: 'parent-hid',
        subtype: () => 'Group',
        getFields: () => ['translation', 'width', 'height', 'visible', 'opacity'],
        Keys: () => ['translation', 'width', 'height', 'visible', 'opacity'],
        getField: (field: string) => {
          const fields: Record<string, any> = {
            translation: [100, 200],
            width: 300,
            height: 400,
            visible: true,
            opacity: 1.0,
          };
          return fields[field];
        },
        getParent: () => null,
        getChildren: () => [],
        getChildCount: () => 0,
        isInFocusChain: () => false,
      } as any;

      const childNode = {
        id: 'child',
        _hid: 'child-hid',
        subtype: () => 'Rectangle',
        getFields: () => ['translation', 'width', 'height', 'visible', 'opacity'],
        Keys: () => ['translation', 'width', 'height', 'visible', 'opacity'],
        getField: (field: string) => {
          const fields: Record<string, any> = {
            translation: [10, 20],
            width: 50,
            height: 25,
            visible: true,
            opacity: 1.0,
          };
          return fields[field];
        },
        getParent: () => parentNode,
        getChildren: () => [],
        getChildCount: () => 0,
        isInFocusChain: () => false,
      } as any;

      // Create a scene that contains the parent node, which contains the child
      const parentWithChild = {
        ...parentNode,
        getChildren: () => [childNode],
        getChildCount: () => 1,
      } as any;

      const sceneWithParent = {
        ...mockSGScene,
        getChildren: () => [parentWithChild],
        getChildCount: () => 1,
      } as any;

      // Get hierarchy from scene - child should have absolute position (parent translation + child translation)
      const hierarchy = getSGNodeHierarchy(sceneWithParent);
      
      expect(hierarchy).not.toBeNull();
      expect(hierarchy?.children).toHaveLength(1);
      const parentHierarchy = hierarchy?.children[0];
      expect(parentHierarchy).not.toBeNull();
      expect(parentHierarchy?.dimensions.x).toBe(100); // Parent's own translation
      expect(parentHierarchy?.dimensions.y).toBe(200);
      expect(parentHierarchy?.children).toHaveLength(1);
      const childHierarchy = parentHierarchy?.children[0];
      expect(childHierarchy).not.toBeNull();
      expect(childHierarchy?.dimensions.x).toBe(110); // 100 (parent) + 10 (child)
      expect(childHierarchy?.dimensions.y).toBe(220); // 200 (parent) + 20 (child)
    });
  });
});
