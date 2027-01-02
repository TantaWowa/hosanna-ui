// Direct construction diagnoses missing types. An update skips an unknown
// record and continues with its siblings. Never catch constructor errors.
export const optionalNode = Symbol('optionalNode');

// Roku uses the last inserted spelling, even in a case-sensitive AA.
// Reading the winning key leaves the original dictionary intact.
export function recordSubtype(fields: object): unknown {
  const keys = Object.keys(fields);
  for (let i = keys.length - 1; i >= 0; i--) {
    if (keys[i].toLowerCase() === 'subtype') return (fields as Record<string, unknown>)[keys[i]];
  }
}

// A record identifies one node for the duration of a single update, even
// when reused under another parent. Separate updates create fresh nodes.
export class SGNodeUpdate<T> {
  private nodes?: Map<object, T | undefined>;

  constructor(
    readonly addFields: boolean,
    private readonly create: (type: string) => T | undefined,
    private readonly populate: (node: T, fields: object, operation: SGNodeUpdate<T>) => void
  ) {}

  node(fields: unknown, fallback: string): T | undefined {
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return;
    this.nodes ??= new Map();
    if (this.nodes.has(fields)) return this.nodes.get(fields);

    const type = recordSubtype(fields);
    const name = typeof type === 'string' ? type : fallback;
    const node = name ? this.create(name) : undefined;
    if (!node) return;

    // Do not attach a partially populated node through a cycle.
    this.nodes.set(fields, undefined);
    this.populate(node, fields, this);
    this.nodes.set(fields, node);
    return node;
  }
}
