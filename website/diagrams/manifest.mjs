import {collectionDiagrams} from './specs/collections.mjs';
import {compilerDiagrams} from './specs/compiler.mjs';
import {constraintDiagrams} from './specs/constraints.mjs';
import {deliveryDiagrams} from './specs/delivery.mjs';
import {solidAndClockDiagrams} from './specs/solid-and-clocks.mjs';
import {runtimeDiagrams} from './specs/runtime.mjs';
import {gameDiagrams} from './specs/game.mjs';

export const diagramManifest = [
  ...collectionDiagrams,
  ...compilerDiagrams,
  ...constraintDiagrams,
  ...deliveryDiagrams,
  ...runtimeDiagrams,
  ...solidAndClockDiagrams,
  ...gameDiagrams,
];

export default diagramManifest;
