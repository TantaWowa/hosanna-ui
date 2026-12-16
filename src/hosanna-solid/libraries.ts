import type { ISGNNode, IROSGNodeEvent } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { hsView } from '@hs-src/hosanna-solid/bindings';
import { onCleanup } from '@hs-src/hosanna-solid/solid';
import { hsInvoke, type Props } from '@hs-src/hosanna-solid/properties';

/** Both library languages use the existing SceneGraph ComponentLibrary contract. */
function createLibrary(name: string) {
  const library = CreateObject<ISGNNode>('roSGNode', 'ComponentLibrary');
  const state: { callback?: (status: string) => void } = {};
  const close = () => {
    state.callback = undefined;
    library.unobserveFieldScoped('loadStatus');
    library.setField('libraryName', '');
  };
  const setLoadStatusHandler = (callback?: (status: string) => void) => {
    if (callback) state.callback = callback;
    else close();
  };
  const load = () => {
    library.observeFieldScoped('loadStatus', (event: IROSGNodeEvent<string>) => {
      hsInvoke(state.callback, [event.getData()]);
    });
    library.setField('libraryName', name);
  };
  onCleanup(close);
  return { load, setLoadStatusHandler };
}

export function getComponentLibraryFactory() {
  return { createLibrary };
}

export function getDCLComponent(name: string, typeName: string) {
  const kind = name + ':' + typeName;
  return (props: Props) => hsView(kind, props, props.hsBindings);
}
