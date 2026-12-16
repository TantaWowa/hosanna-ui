export type Op = {
  kind: string; uid: number; parent: number; name: string; before: number; index: number;
  value: string | number | boolean | number[];
};

function adjacent(next: Op | undefined, uid: number) {
  return next?.kind === 'set' && next.uid === uid;
}

// One compact list per event. Structural edits and observed writes are barriers.
// build.mjs rejects repeated keys so an object cannot hide intermediate values.
export function pack(ops: Op[], phase: string) {
  const commands = [];
  for (let i = 0; i < ops.length; i++) {
    const { kind, uid, parent, index, name, value } = ops[i];
    if (kind === 'new') commands.push(['n', uid, name]);
    else if (kind === 'append') commands.push(['a', uid, parent]);
    else if (kind === 'insert') commands.push(['i', uid, parent, index]);
    else if (kind === 'remove') commands.push(['r', uid, parent]);
    else {
      if (phase === 'change' || !adjacent(ops[i + 1], uid)) {
        commands.push(['s', uid, name, value]);
      } else {
        const fields: Record<string, Op['value']> = { [name]: value };
        while (adjacent(ops[i + 1], uid)) {
          const next = ops[++i];
          fields[next.name] = next.value;
        }
        commands.push(['g', uid, fields]);
      }
    }
  }
  return JSON.stringify(commands);
}
