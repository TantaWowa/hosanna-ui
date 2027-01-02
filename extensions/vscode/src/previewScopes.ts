interface Frame {
  id: number;
  name: string;
  source?: { name?: string; path?: string };
  presentationHint?: string;
}

interface Range { start?: number; count?: number; filter?: 'indexed' | 'named' }

export interface DebugMessage {
  seq: number;
  command?: string;
  event?: string;
  request_seq?: number;
  success?: boolean;
  message?: string;
  arguments?: Range & {
    expression?: string; context?: string; frameId?: number; variablesReference?: number;
    startFrame?: number; levels?: number;
  };
  body?: {
    stackFrames?: Frame[]; totalFrames?: number;
    scopes?: unknown[]; variables?: unknown[];
    result?: string; type?: string;
  };
}

interface Branch { frameId: number; path: number[] }
interface Row {
  name: string;
  presentationHint?: string;
  value?: string;
  type?: string;
  evaluateName?: string;
  indexedVariables?: number;
  expandable?: boolean;
}

// The built-in adapter owns the actual paused frame. Our handles are local
// to one target, high in DAP's positive 31-bit range and never recycled at
// another pause. Values travel as data, never as executable expressions.
export function previewScopes(frames: ReadonlyMap<number, boolean>) {
  const handles = new Map<number, Branch>();
  const requests = new Map<number, Branch & { start: number; pause: number }>();
  const pages = new Map<number, { start: number; count?: number }>();
  let next = 0x40000000;
  let pause = 0;

  function handle(branch: Branch, index: number) {
    const id = next++;
    handles.set(id, { frameId: branch.frameId, path: [...branch.path, index] });
    return id;
  }

  function request(message: DebugMessage) {
    const args = message.arguments;
    if (!args) { return; }
    if (message.command === 'stackTrace' && (args.startFrame || args.levels)) {
      // Apply paging after filtering. Otherwise a page of generated bridge
      // frames can hide the next BrightScript caller from the editor.
      pages.set(message.seq, { start: args.startFrame ?? 0, count: args.levels });
      args.startFrame = 0;
      args.levels = 0;
      return;
    }
    let branch: Branch | undefined;
    if (message.command === 'scopes' && args.frameId !== undefined && frames.get(args.frameId)) {
      branch = { frameId: args.frameId, path: [] };
    } else if (message.command === 'variables' && args.variablesReference !== undefined) {
      branch = handles.get(args.variablesReference);
    }
    if (!branch) { return; }

    const { frameId, path } = branch;
    const { start = 0, count, filter } = args;
    requests.set(message.seq, { ...branch, start, pause });
    // js-debug's copy context returns the full string without display
    // quotes or ellipses. Only request the branch VS Code is expanding.
    const query = JSON.stringify({ path, start, count, filter });
    message.command = 'evaluate';
    message.arguments = { frameId, context: 'copy', expression: '_hstFrame.call(this,' + query + ')' };
    return true;
  }

  function response(message: DebugMessage) {
    if (['continued', 'stopped', 'terminated', 'exited'].includes(message.event ?? '')) {
      handles.clear();
      pause++;
    }
    const seq = message.request_seq;
    const body = message.body;
    if (message.command === 'stackTrace') {
      const page = seq === undefined ? undefined : pages.get(seq);
      if (seq !== undefined) { pages.delete(seq); }
      if (!body?.stackFrames) { return; }
      let stack = body.stackFrames;
      if (stack.some(frame => frames.get(frame.id))) {
        stack = stack.filter(frame => {
          if (frames.get(frame.id)) {
            frame.name = frame.name?.replace(/^Object\./, '');
            if (frame.source?.path) {
              frame.source.name = frame.source.path.split(/[\\/]/).at(-1);
            }
            return true;
          }
          return frame.presentationHint !== 'label' &&
            !(frame.presentationHint === 'deemphasize' && /[\\/](app|preview-runtime)\.js$/.test(frame.source?.path ?? ''));
        });
        body.totalFrames = stack.length;
      }
      body.stackFrames = page ? stack.slice(page.start, page.count ? page.start + page.count : undefined) : stack;
      return;
    }
    if (message.command !== 'evaluate' || seq === undefined) { return; }
    const branch = requests.get(seq);
    if (!branch) { return; }
    requests.delete(seq);
    const root = branch.path.length === 0;
    message.command = root ? 'scopes' : 'variables';
    try {
      if (!message.success || branch.pause !== pause || body?.type !== 'string') { throw Error(); }
      const rows: Row[] = JSON.parse(body.result ?? '');
      if (!Array.isArray(rows) || rows.some(row =>
        typeof row?.name !== 'string' || (!root && typeof row.value !== 'string')
      )) { throw Error(); }
      message.body = root ? {
        scopes: rows.map(({ name, presentationHint }, i) => ({
          name, presentationHint, expensive: false, variablesReference: handle(branch, i)
        }))
      } : {
        variables: rows.map(({ name, value, type, evaluateName, indexedVariables, expandable }, i) => ({
          name, value, type, evaluateName, indexedVariables, presentationHint: { attributes: ['readOnly'] },
          variablesReference: expandable ? handle(branch, i + branch.start) : 0
        }))
      };
    } catch {
      message.success = false;
      message.message = 'BrightScript scopes unavailable. Select a live frame with matching Hosanna Tools and SDK.';
      delete message.body;
    }
    return true;
  }
  return { request, response };
}
