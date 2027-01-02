import type { DebugAdapterTracker } from 'vscode';

interface Message {
  seq: number;
  command?: string;
  event?: string;
  request_seq?: number;
  success?: boolean;
  message?: string;
  arguments?: { expression: string; context: string; frameId?: number };
  body?: {
    stackFrames?: { id: number; source?: { path?: string } }[];
    result?: string;
    type?: string;
  };
}

// VS Code runs both tracker hooks synchronously around the built-in adapter.
// Keep frame IDs local to this Edge target. Never consult the active editor:
// a Watch request can refer to any caller or to a newly resumed Task.
export function previewWatch(files: { path: string }[], compile: (expression: string) => string): DebugAdapterTracker {
  const sources = new Map(files.map(file => [file.path, /\.(brs|xml)$/i.test(file.path)]));
  const frames = new Map<number, boolean>();
  const pending = new Map<number, string | undefined>();

  return {
    onWillReceiveMessage(message: Message) {
      const args = message.arguments;
      if (message.command !== 'evaluate' || args?.context !== 'watch') { return; }
      const mapped = args.frameId !== undefined ? frames.get(args.frameId) : undefined;
      if (mapped === false) { return; } // A known JavaScript or upstream source frame.

      try {
        // A Watch can be requested during a reload before a current stack
        // exists. Never let an unbound expression run in the global page.
        if (mapped === undefined) { throw new Error('Select a paused BrightScript frame.'); }
        args.expression = compile(args.expression);
        pending.set(message.seq, undefined);
      } catch (error) {
        // Consume the request with a constant so a syntax error can never
        // execute the original input as JavaScript or change paused state.
        args.expression = 'void 0';
        pending.set(message.seq, error instanceof Error ? error.message : String(error));
      }
    },
    onDidSendMessage(message: Message) {
      if (message.event === 'continued' || message.event === 'stopped') { frames.clear(); }
      if (message.command === 'stackTrace' && message.success) {
        for (const frame of message.body?.stackFrames ?? []) {
          const source = frame.source?.path;
          const original = source && sources.get(source);
          if (typeof original === 'boolean') { frames.set(frame.id, original); }
          else if (source && /\.js$/i.test(source)) { frames.set(frame.id, false); }
          else { frames.delete(frame.id); }
        }
      }
      const id = message.request_seq;
      if (message.command !== 'evaluate' || id === undefined || !pending.has(id)) { return; }
      let error = pending.get(id);
      pending.delete(id);
      const body = message.body;
      if (body?.type === 'string' && body.result) {
        const scalar = /^(['"])@(\w+|<uninitialized>):(.*)\1$/s.exec(body.result);
        if (scalar) {
          const [, quote, type, value] = scalar;
          if (type === 'Error') { error = value; }
          else {
            body.type = type;
            body.result = /^(ro)?String$/.test(type) ? quote + value + quote : value;
          }
        }
      }
      if (error) {
        message.success = false;
        message.message = 'BrightScript: ' + error;
        delete message.body;
      }
    }
  };
}
