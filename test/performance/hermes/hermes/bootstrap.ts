// SDK initialization only. Model and tree updates live in direct.ts.
import { makeStructuredDataHandler } from '@roku-sdk/ts-core';
import { apply, intern, reset } from './direct';

const tx = roku.Transaction;
const unused = () => {};
roku.Setup.initApiObject({
  anchorNode: {
    createAnchorNode: (_, anchor) => reset(anchor),
    removeAnchorNode: () => reset(),
    removeAllAnchorNodes: () => reset(),
    updateAnchorNodePropInt: (anchor, _, seq) => { if (seq > 0) apply(anchor, seq); },
    updateAnchorNodePropBool: unused,
    updateAnchorNodePropFloat: unused,
    updateAnchorNodePropString: unused,
    updateAnchorNodePropArray: unused,
    updateAnchorNodePropObject: unused,
    registerAnchorNodeEventListener: unused,
    unregisterAnchorNodeEventListener: unused,
  },
  structuredData: makeStructuredDataHandler(),
  treeManipulation: {
    onNodeNullFieldChange: unused,
    onNodeBoolFieldChange: unused,
    onNodeIntFieldChange: unused,
    onNodeFloatFieldChange: unused,
    onNodeStringFieldChange: unused,
    onNodeObjectFieldChange: unused,
    onNodeArrayFieldChange: unused,
  },
});
tx.setErrorCallback?.((ref, count) => {
  for (let i = 0; i < count; i++) console.error('SPIKE_TX_ERROR', tx.getErrorMessage?.(ref, i));
});
const declaration = roku.ComponentDeclarationApi;
const name = intern('SpikeRenderer');
declaration.declareComponent(name, intern('Group'));
declaration.addIntField(name, intern('command'), false, false);
declaration.addStringField(name, intern('applied'), false, true);
declaration.commit();
