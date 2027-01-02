// Direct construction diagnoses missing types. An update skips an unknown
// record and continues with its siblings. Never catch constructor errors.
export const optionalNode = Symbol('optionalNode');

interface UpdateTarget<T extends UpdateTarget<T>> {
  update(fields: object, addFields: boolean, operation: SGNodeUpdate<T>): unknown;
}

// A record identifies one node for the duration of a single update, even
// when reused under another parent. Separate updates create fresh nodes.
export class SGNodeUpdate<T extends UpdateTarget<T>> {
  private readonly nodes = new Map<object, T | undefined>();

  constructor(
    readonly addFields: boolean,
    private readonly create: (type: string) => T | undefined
  ) {}

  node(fields: unknown, fallback: string): T | undefined {
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return;
    if (this.nodes.has(fields)) return this.nodes.get(fields);

    // Roku uses the last inserted spelling, even in a case-sensitive AA.
    // Reading the winning key leaves the original dictionary intact.
    let type: unknown;
    for (const key of Object.keys(fields)) {
      if (key.toLowerCase() === 'subtype') type = (fields as Record<string, unknown>)[key];
    }
    const name = typeof type === 'string' ? type : fallback;
    const node = name ? this.create(name) : undefined;
    if (!node) return;

    // Do not attach a partially populated node through a cycle.
    this.nodes.set(fields, undefined);
    node.update(fields, this.addFields, this);
    this.nodes.set(fields, node);
    return node;
  }
}
