import type { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface GameNodePoolCounts {
  total: number;
  availableNodesById: Record<string, number>;
  createdNodesById: Record<string, number>;
}

export interface IGameNodePool {
  getPoolCounts(): GameNodePoolCounts;
  get<T extends ISGNNode>(componentType: string, initialState?: Record<string, unknown>): T;
  release(node: ISGNNode, removeFromParent?: boolean): void;
  cleanupRetainedNodesForParent(parent: ISGNNode): void;
  prepopulate(componentType: string, count: number): void;
}

type NodeWithParent = ISGNNode & {
  removeChild?(child: ISGNNode): unknown;
  getParent?(): NodeWithParent | undefined;
  update?(fields: Record<string, unknown>): unknown;
};

export class GameNodePool implements IGameNodePool {
  private readonly freeNodesByType: Record<string, ISGNNode[]> = {};
  private readonly createdNodesByType: Record<string, number> = {};

  getPoolCounts(): GameNodePoolCounts {
    const availableNodesById: Record<string, number> = {};
    const freeKeys = Object.keys(this.freeNodesByType);
    for (let i = 0; i < freeKeys.length; i++) {
      const key = freeKeys[i];
      availableNodesById[key] = this.freeNodesByType[key].length;
    }
    let total = 0;
    const createdKeys = Object.keys(this.createdNodesByType);
    for (let i = 0; i < createdKeys.length; i++) {
      const key = createdKeys[i];
      total += this.createdNodesByType[key];
    }
    return {
      total,
      availableNodesById,
      createdNodesById: { ...this.createdNodesByType },
    };
  }

  get<T extends ISGNNode>(componentType: string, initialState: Record<string, unknown> = {}): T {
    const freeNodes = this.freeNodesByType[componentType] ?? [];
    this.freeNodesByType[componentType] = freeNodes;
    const node = (freeNodes.pop() ?? this.createNode(componentType)) as T;
    this.applyInitialState(node, initialState);
    return node;
  }

  release(node: ISGNNode, removeFromParent = true): void {
    const componentType = node.subtype?.() ?? 'Unknown';
    if (!this.freeNodesByType[componentType]) {
      this.freeNodesByType[componentType] = [];
    }
    this.resetNode(node);
    if (removeFromParent) {
      const parent = (node as NodeWithParent).getParent?.();
      parent?.removeChild?.(node);
    }
    this.freeNodesByType[componentType].push(node);
  }

  cleanupRetainedNodesForParent(_parent: ISGNNode): void {
  }

  prepopulate(componentType: string, count: number): void {
    if (!this.freeNodesByType[componentType]) {
      this.freeNodesByType[componentType] = [];
    }
    for (let i = 0; i < count; i++) {
      this.freeNodesByType[componentType].push(this.createNode(componentType));
    }
  }

  private createNode(componentType: string): ISGNNode {
    this.createdNodesByType[componentType] = (this.createdNodesByType[componentType] ?? 0) + 1;
    return CreateObject<ISGNNode>('roSGNode', componentType);
  }

  private applyInitialState(node: ISGNNode, initialState: Record<string, unknown>): void {
    if (Object.keys(initialState).length === 0) {
      return;
    }
    const update = (node as NodeWithParent).update;
    if (update) {
      update.call(node, initialState);
      return;
    }
    for (const key in initialState) {
      (node as unknown as Record<string, unknown>)[key] = initialState[key];
    }
  }

  private resetNode(node: ISGNNode): void {
    const mutableNode = node as unknown as Record<string, unknown>;
    mutableNode.visible = false;
    mutableNode.translation = [-100000, -100000];
    mutableNode.opacity = 1;
  }
}
