import { expect, it, vi } from 'vitest';
import { previewWatch } from './previewWatch';

function setup() {
  const compiler = vi.fn((input: string) => 'compiled(' + input + ')');
  const tracker = previewWatch([{ path: '/main.BRS' }, { path: '/card.xml' }, { path: '/view.tsx' }], compiler);
  function stack(paths: string[]) {
    tracker.onDidSendMessage!({
      command: 'stackTrace', success: true,
      body: { stackFrames: paths.map((path, id) => ({ id, source: { path } })) }
    });
  }
  stack(['/card.xml', '/main.BRS', '/view.tsx', '/app.js']);
  function request(seq: number, frameId?: number, context = 'watch') {
    const args = { frameId, context, expression: 'n = 42' };
    tracker.onWillReceiveMessage!({ seq, command: 'evaluate', arguments: args });
    return args.expression;
  }
  function reply(id: number, result: string, type = 'string') {
    const message = { command: 'evaluate', request_seq: id, success: true, body: { type, result, variablesReference: 0 } };
    tracker.onDidSendMessage!(message);
    return message;
  }
  return { tracker, compiler, stack, request, reply };
}

it('rewrites only Watch requests for original BrightScript and XML frames', () => {
  const { compiler, request, reply } = setup();
  expect(request(12, 0)).toBe('compiled(n = 42)');
  expect(request(13, 1)).toBe('compiled(n = 42)');
  expect(request(14, 2)).toBe('n = 42');
  expect(request(15, 3)).toBe('n = 42');
  expect(request(16, 0, 'repl')).toBe('n = 42');
  expect(compiler).toHaveBeenCalledTimes(2);
  expect(reply(13, "'@Boolean:true'").body).toMatchObject({ type: 'Boolean', result: 'true' });
  expect(reply(12, "'@roString:@Error:value'").body).toMatchObject({ type: 'roString', result: "'@Error:value'" });
  expect(reply(15, "'@Error:value'").body).toMatchObject({ type: 'string', result: "'@Error:value'" });
});

it('discards stale frame IDs and blocks unbound watches during a reload', () => {
  const { tracker, compiler, request, stack, reply } = setup();
  tracker.onDidSendMessage!({ event: 'continued' });
  expect(request(17, 0)).toBe('void 0');
  expect(request(18)).toBe('void 0');
  expect(reply(17, 'undefined', 'undefined')).toMatchObject({ success: false, message: expect.stringMatching(/paused BrightScript/) });
  expect(compiler).not.toHaveBeenCalled();
  tracker.onDidSendMessage!({ event: 'stopped' });
  stack(['/view.tsx', '/card.xml', '/other-source.brs']);
  expect(request(19, 0)).toBe('n = 42');
  expect(request(20, 1)).toBe('compiled(n = 42)');
  expect(request(21, 2)).toBe('void 0');
});

it('keeps syntax errors, runtime errors and returned invalid distinct', () => {
  const { compiler, request, reply } = setup();
  compiler.mockImplementationOnce(() => { throw Error('Syntax error'); });
  expect(request(40, 0)).toBe('void 0');
  request(41, 0);
  request(42, 0);
  expect(reply(42, "'@Invalid:invalid'").body).toMatchObject({ type: 'Invalid', result: 'invalid' });
  expect(reply(40, 'undefined', 'undefined')).toMatchObject({ success: false, message: 'BrightScript: Syntax error' });
  expect(reply(41, '"@Error:Division by zero"')).toMatchObject({ success: false, message: 'BrightScript: Division by zero' });
});
