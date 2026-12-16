// hs:no-module
declare function CreateObject<T>(type: string, subType: string): T;
interface SGNode { appendChild(node: SGNode): boolean; removeChild(node: SGNode): boolean; insertChild(node: SGNode, position: number): boolean; }
type Op = { kind: string; uid: number; name: string; parent: number; index: number; value: string | boolean | number | number[] };
function replayHsc(nodes: SGNode[], ops: Op[]): number {
  let writes = 0;
  for (const op of ops) {
    if (op.kind === 'new') {
      nodes[op.uid] = CreateObject<SGNode>('roSGNode', op.name);
    } else if (op.kind === 'append') {
      const parent = nodes[op.parent];
      parent.appendChild(nodes[op.uid]);
    } else if (op.kind === 'insert') {
      const target = nodes[op.parent];
      target.insertChild(nodes[op.uid], op.index);
    } else if (op.kind === 'remove') {
      const holder = nodes[op.parent];
      holder.removeChild(nodes[op.uid]);
    } else {
      (nodes[op.uid] as unknown as Record<string, unknown>)[op.name] = op.value;
      writes++;
    }
  }
  return writes;
}
