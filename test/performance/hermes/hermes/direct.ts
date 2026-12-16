// Plain TypeScript. The only host input is a sequence number. Tree changes use
// the v1 ABI, never an internal renderer or a synchronous read of the SG tree.
import type { AnNodeRef, TreeManipulationApi, TmArrayRef, TmNodeRef, TmStringRef } from '@roku-sdk/interfaces/tm/v1';
import { batched, workload } from './workload';
import { pack, type Op } from './pack';

const { plan, changes }: { plan: { phase: string }[]; changes: Op[][] } = JSON.parse(workload);
const tm: TreeManipulationApi = roku.TreeManipulationApi;
const sd = roku.StructuredDataApi;
const tx = roku.Transaction;
const strings = new Map<string, TmStringRef>();
let nodes: TmNodeRef[] = [];

export function intern(name: string) {
  let ref = strings.get(name);
  if (!ref) {
    ref = roku.InternStringApi.internString(name);
    strings.set(name, ref);
  }
  return ref;
}

export function reset(anchor?: AnNodeRef) {
  nodes = anchor ? [anchor] : [];
}

export function apply(anchor: AnNodeRef, seq: number) {
  const started = performance.now();
  let writes = 0;
  const ops = changes[seq - 1];
  const phase = plan[seq - 1].phase;
  // Match the SDK's synchronous burst boundary with either transport.
  tx.start();
  if (batched) {
    const payload = pack(ops, phase);
    const work = Math.round((performance.now() - started) * 1000);
    roku.AnchorManipulationEventApi.onAnchorNodeStringPropChange(anchor, intern('batch'), '[' + seq + ',' + work + ',' + payload + ']');
    tx.end();
    return;
  }
  for (const op of ops) {
    const uid = op.uid;
    if (op.kind === 'new') nodes[uid] = tm.createNode(anchor, intern(op.name));
    else if (op.kind === 'append') tm.appendNode(anchor, nodes[op.parent], nodes[uid]);
    else if (op.kind === 'insert') tm.insertNodeBefore(anchor, nodes[op.parent], nodes[uid], nodes[op.before]);
    else if (op.kind === 'remove') tm.removeNode(anchor, nodes[op.parent], nodes[uid]);
    else {
      const prop = intern(op.name);
      const node = nodes[uid];
      const value = op.value;
      if (typeof value === 'boolean') tm.setNodePropBool(anchor, node, prop, value);
      else if (typeof value === 'string') tm.setNodePropString(anchor, node, prop, value);
      else if (typeof value === 'number') {
        if (op.name === 'color') tm.setNodePropInt(anchor, node, prop, value);
        else tm.setNodePropFloat(anchor, node, prop, value);
      } else {
        const array = sd.createArray() as TmArrayRef;
        for (const item of value) sd.appendFloat(array, item);
        tm.setNodePropArray(anchor, node, prop, array);
      }
      writes++;
    }
  }
  if (phase === 'remove') delete nodes[1000];
  if (phase === 'dispose' || phase === 'clear') nodes = [anchor];
  const work = Math.round((performance.now() - started) * 1000);
  roku.AnchorManipulationEventApi.onAnchorNodeStringPropChange(anchor, intern('applied'), [seq, work, 1, writes, writes, 0].join('|'));
  tx.end();
}
