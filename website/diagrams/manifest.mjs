import {collectionDiagrams} from './specs/collections.mjs';
import {constraintDiagrams} from './specs/constraints.mjs';
import {deliveryDiagrams} from './specs/delivery.mjs';
import {runtimeDiagrams} from './specs/runtime.mjs';
import {gameDiagrams} from './specs/game.mjs';

export const diagramManifest = [
  ...collectionDiagrams,
  ...constraintDiagrams,
  ...deliveryDiagrams,
  ...runtimeDiagrams,
  ...gameDiagrams,
];

export default diagramManifest;
