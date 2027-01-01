import { WebRoMessagePort } from './draw.js';
import { aa, ro } from './values.js';
import { copyTypes } from './valueTypes.js';

// A component and its bases share one instance receiver and dispatch table.
// Bind every override before running the base-to-derived initializers.
export function componentSpace(components, type, environment, job) {
  if (job) environment = taskBindings(environment, job);
  const chain = [];
  let base = type;
  while (Object.hasOwn(components, base)) {
    const component = components[base];
    if (chain.includes(component)) throw Error('Cyclic component inheritance: ' + base);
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

// The running Task gets its own m. Node handles stay live, mutable containers
// are copied once per identity, and a port moves out of the render scope.
function launchScope(scope, job, lifetime) {
  const seen = new Map();
  function copy(source) {
    if (!source || typeof source !== 'object') return source;
    if (seen.has(source)) return seen.get(source);
    if (source[ro]) {
      if (!source[cloneForTask]) return source;
      const clone = source[cloneForTask]();
      seen.set(source, clone);
      return clone;
    }
    const array = Array.isArray(source);
    const prototype = Object.getPrototypeOf(source);
    if (!array && prototype !== null && prototype !== Object.prototype) return source;
    const result = array ? new Array(source.length) : aa();
    seen.set(source, result);
    copyTypes(source, result);
    for (const key of Object.keys(source)) {
      const value = source[key];
      if (value instanceof WebRoMessagePort) {
        result[key] = value;
        source[key] = undefined;
        const listeners = lifetime.ports.get(value);
        if (listeners) job.cleanup.add(() => listeners.forEach(remove => remove()));
      } else result[key] = copy(value);
    }
    return result;
  }
  return copy(scope);
}

export const cloneForTask = Symbol('clone for Task');

// A synchronous field observer can stop the writing Task. Unwind that
// generator at the bridge call before its next statement can publish data.
const stopped = Symbol('Task stopped');
function taskBindings(environment, job) {
  const guarded =
    fn =>
    (...args) => {
      if (job.stopped) throw stopped;
      const result = fn(...args);
      if (job.stopped) throw stopped;
      return result;
    };
  return {
    ...environment,
    set: guarded(environment.set),
    bump: guarded(environment.bump),
    method: guarded(environment.method),
    *readMethod(...args) {
      if (job.stopped) throw stopped;
      const result = yield* environment.readMethod.call(this, ...args);
      if (job.stopped) throw stopped;
      return result;
    },
  };
}

// Each run owns its frame and script observers. A callback can stop a Task
// (and start another run) while its old generator is still on the stack.
export function taskRunner(lifetime) {
  const jobs = new Map();
  function cancel(job) {
    job.stopped = true;
    cancelAnimationFrame(job.frame);
    job.cleanup.forEach(remove => remove());
    job.cleanup.clear();
  }
  function bind(state, scope, bindSpace, resume) {
    const { top, view, observers } = state;
    view.focusable = false;
    view.control = view.state = 'init';
    view.functionName = '';
    function control(command) {
      const value = String(command).toLowerCase();
      if (lifetime.closed || view.control === value) return;
      if (value === 'run') {
        const job = { cleanup: new Set() };
        let program;
        function next() {
          if (jobs.get(top) !== job) return;
          try {
            if (!program) {
              const receiver = launchScope(scope, job, lifetime);
              const fn = bindSpace(receiver, job).functions[top.functionname.toLowerCase()];
              if (!fn) throw Error('Missing Task function ' + top.functionname);
              program = fn.call(receiver);
            }
            const result = resume(program, job);
            if (jobs.get(top) !== job) return;
            if (result.done) top.control = 'stop';
            else job.frame = requestAnimationFrame(next);
          } catch (error) {
            if (error === stopped) return;
            if (jobs.get(top) === job) top.control = 'stop';
            throw error;
          }
        }
        jobs.set(top, job);
        job.frame = requestAnimationFrame(next);
      } else if (value === 'stop' || value === 'done') {
        const job = jobs.get(top);
        if (job) cancel(job);
        jobs.delete(top);
      } else throw Error('Unsupported Task control ' + command);

      // Roku notifies state first. Both fields already reflect the change.
      view.control = value;
      top.state = value;
      if (view.control === value) observers.notifyChange('control', value);
    }
    Object.defineProperties(top, {
      control: { get: () => view.control, set: control },
      state: {
        get: () => view.state,
        set: value => {
          view.state = value;
        },
      },
      functionname: {
        get: () => view.functionName,
        set: value => {
          view.functionName = value;
        },
      },
    });
  }
  return {
    bind,
    close() {
      for (const job of jobs.values()) cancel(job);
      jobs.clear();
    },
  };
}
