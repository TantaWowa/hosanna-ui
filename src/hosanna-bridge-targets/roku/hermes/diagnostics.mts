// The device logger prints Error objects as "[Object]". Include their call
// sites in explicit diagnostic builds without serializing arbitrary objects.
const logger = console;
export function reportHosannaError(...args: unknown[]) {
  logger.error(...args.map(arg => {
    if (arg && typeof arg === 'object' && 'stack' in arg && typeof arg.stack === 'string') return arg.stack;
    return arg;
  }));
}
