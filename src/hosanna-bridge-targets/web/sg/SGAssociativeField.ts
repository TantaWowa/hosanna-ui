// A reference is an alternative storage mode of one assocarray field.
// Ordinary reads still return snapshots. Keep observer dispatch and field
// validation in the node's existing write path, including reentrant writes.
export type FieldTransfer = 'reference' | 'move';

export class SGAssociativeField {
  reference?: object;

  constructor(
    private readonly read: () => object | undefined,
    private readonly write: (value: object | undefined, mode?: FieldTransfer) => boolean,
    private readonly clear = (value: object) => {
      for (const key of Object.keys(value)) Reflect.deleteProperty(value, key);
    },
  ) {}

  // Called only after a successful conversion, before any observer can run.
  commit(source: object | undefined, mode?: FieldTransfer) {
    this.reference = mode === 'reference' ? source : undefined;
    if (mode === 'move' && source) this.clear(source);
  }

  setRef(value: object): boolean {
    return isAssociativeArray(value) && this.write(value, 'reference');
  }

  moveInto(value: object, external = 0): number {
    if (!isAssociativeArray(value)) return -1;
    return this.write(value, 'move') ? external : -1;
  }

  moveFrom(): object | undefined {
    if (this.reference) return undefined;
    const result = this.read();
    return result && this.write(undefined) ? result : undefined;
  }
}

function isAssociativeArray(value: object): boolean {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
}
