import type { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

/** Anchor fields can already exist on the native base component. */
export function solidField(host: ISGNNode, name: string, fieldType: string, initial: unknown): void {
  if (!host.hasField(name)) {
    host.addField(name, fieldType, false);
  } else if (host.getField(name) !== undefined) {
    return;
  }
  host.setField(name, initial);
}

/** These bindings live for the lifetime of one native SceneGraph component. */
export function solidEffect(host: ISGNNode, fields: string[], effect: () => void): void {
  for (let i = 0; i < fields.length; i++) {
    host.observeFieldScoped(fields[i], effect);
  }
  effect();
}

/** Release all effects and node bindings owned by this anchor's component scope. */
export function solidDispose(host: ISGNNode, fields: string[]): void {
  for (let i = 0; i < fields.length; i++) {
    host.unobserveFieldScoped(fields[i]);
  }
}

type Fields = Record<string, unknown>;

/** Construct once. Only input-dependent fields are written again. */
export function solidNode(
  host: ISGNNode,
  kind: string,
  initial: Fields,
  children: ISGNNode[],
  binding?: { fields: string[]; read: () => Fields },
): ISGNNode {
  const node = CreateObject<ISGNNode>('roSGNode', kind);
  node.update(initial);
  if (binding) {
    const readFields = binding.read;
    solidEffect(host, binding.fields, () => node.update(readFields()));
  }
  for (let i = 0; i < children.length; i++) node.appendChild(children[i]);
  return node;
}
