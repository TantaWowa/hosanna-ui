import { buildParentChain } from "./buildParentChain";
import type { ShortTreeNodeType } from "../../../types";
import { describe, it, expect } from "vitest";

// This file doesn't use React, but keeping consistent with test imports

describe("buildParentChain", () => {
  const mockTree: ShortTreeNodeType = {
    id: "root",
    hid: "root_hid",
    label: "Root",
    isCompositeView: true,
    children: [
      {
        id: "child1",
        hid: "child1_hid",
        label: "Child 1",
        isCompositeView: false,
        children: [
          {
            id: "grandchild1",
            hid: "grandchild1_hid",
            label: "Grandchild 1",
            isCompositeView: false,
            children: []
          }
        ]
      },
      {
        id: "child2",
        hid: "child2_hid",
        label: "Child 2",
        isCompositeView: false,
        children: []
      }
    ]
  };

  it("should return empty array when tree is null", () => {
    const targetNode = mockTree.children[0];
    const result = buildParentChain(null, targetNode);
    expect(result).toEqual([]);
  });

  it("should return chain from root to target node", () => {
    const targetNode = mockTree.children[0].children[0]; // grandchild1
    const result = buildParentChain(mockTree, targetNode);

    expect(result).toHaveLength(3);
    expect(result[0]).toBe(mockTree); // root
    expect(result[1]).toBe(mockTree.children[0]); // child1
    expect(result[2]).toBe(targetNode); // grandchild1
  });

  it("should return chain with single node when target is root", () => {
    const result = buildParentChain(mockTree, mockTree);
    expect(result).toEqual([mockTree]);
  });

  it("should return chain for direct child of root", () => {
    const targetNode = mockTree.children[1]; // child2
    const result = buildParentChain(mockTree, targetNode);

    expect(result).toHaveLength(2);
    expect(result[0]).toBe(mockTree);
    expect(result[1]).toBe(targetNode);
  });

  it("should return empty array when target node is not in tree", () => {
    const externalNode: ShortTreeNodeType = {
      id: "external",
      hid: "external_hid",
      label: "External",
      isCompositeView: false,
      children: []
    };

    const result = buildParentChain(mockTree, externalNode);
    expect(result).toEqual([]);
  });
});
