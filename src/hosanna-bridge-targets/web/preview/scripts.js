// A component and its bases share one instance receiver and dispatch table.
// Bind every override before running the base-to-derived initializers.
export function componentSpace(components, type, environment) {
  const chain = [];
  let base = type;
  while (Object.hasOwn(components, base)) {
    const component = components[base];
    chain.unshift(component);
    base = component.spec.base.toLowerCase();
  }
  const functions = { ...environment };
  const initializers = [];
  const fields = new Map();
  const children = [];
  const methods = [];
  let initialFocus;
  for (const { spec, bind } of chain) {
    const previous = functions.init;
    bind(environment, functions);
    if (functions.init && functions.init !== previous) initializers.push(functions.init);
    for (const field of spec.fields) fields.set(field.name, field);
    children.push(...spec.children);
    methods.push(...spec.methods);
    initialFocus = spec.initialFocus ?? initialFocus;
  }
  return { base, functions, initializers, fields, children, methods, initialFocus };
}

// Step the same compiled generators as Main. Tasks may yield during sleep
// and wait without blocking the scene or running callbacks after screen close.
export function taskRunner() {
  const tasks = new Map();
  function stop(top) {
    const job = tasks.get(top);
    if (job) {
      cancelAnimationFrame(job.frame);
      tasks.delete(top);
      top.state = 'stop';
    }
  }
  function control(top, command, create, resume) {
    if (command.toLowerCase() === 'stop') return stop(top);
    if (command.toLowerCase() !== 'run') throw Error('Unsupported Task control ' + command);
    if (tasks.has(top)) return;
    const program = create(top.functionname);
    const job = {};
    function next() {
      try {
        const result = resume(program);
        if (tasks.get(top) !== job) return;
        if (result.done) stop(top);
        else job.frame = requestAnimationFrame(next);
      } catch (error) {
        stop(top);
        throw error;
      }
    }
    job.frame = requestAnimationFrame(next);
    tasks.set(top, job);
    top.state = 'run';
  }
  return {
    control,
    close() {
      for (const job of tasks.values()) cancelAnimationFrame(job.frame);
      tasks.clear();
    },
  };
}
