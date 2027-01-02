import { expect, it } from 'vitest';
import { previewWatch } from './previewWatch';
import type { DebugMessage } from './previewScopes';

function session() {
  const tracker = previewWatch([{ path: '/pkg/card.xml' }, { path: '/real/Owner.brs' }, { path: '/app.ts' }], x => x);
  const request = (seq: number, command: string, args: DebugMessage['arguments']) => {
    const message: DebugMessage = { seq, command, arguments: args };
    tracker.onWillReceiveMessage!(message);
    return message;
  };
  const respond = (message: DebugMessage) => {
    tracker.onDidSendMessage!(message);
    return message;
  };
  const reply = (request_seq: number, rows: unknown[]) => respond({
    seq: 20, request_seq, command: 'evaluate', success: true,
    body: { type: 'string', result: JSON.stringify(rows) }
  });
  function stack(seq?: number) {
    return respond({
      seq: 21, request_seq: seq, command: 'stackTrace', success: true,
      body: {
        totalFrames: 5, stackFrames: [
          { id: 0, name: 'Object.increment', source: { path: '/pkg/card.xml' } },
          { id: 1, name: 'resumeScript', source: { path: '127.0.0.1/app.js' }, presentationHint: 'deemphasize' },
          { id: 2, name: 'Object.onKeyEvent', source: { path: '/real/Owner.brs' } },
          { id: 3, name: 'render', source: { path: '/app.ts' } },
          { id: 4, name: 'await', presentationHint: 'label' }
        ]
      }
    });
  }
  stack();
  return { request, respond, reply, stack };
}

it('pages original callers after excluding bridge frames and preserves the full source path', () => {
  const { request, stack } = session();
  expect(request(8, 'stackTrace', { startFrame: 1, levels: 1 }).arguments).toEqual({ startFrame: 0, levels: 0 });
  expect(stack(8).body).toEqual({
    totalFrames: 3,
    stackFrames: [{ id: 2, name: 'onKeyEvent', source: { name: 'Owner.brs', path: '/real/Owner.brs' } }]
  });
  expect(request(9, 'scopes', { frameId: 1 }).command).toBe('scopes');
  expect(request(10, 'scopes', { frameId: 3 }).command).toBe('scopes');
  expect(request(11, 'variables', { variablesReference: 700 }).command).toBe('variables');
});

it('ties lazy branches and paged indexes to the selected invocation, including frame zero', () => {
  const { request, reply } = session();
  expect(request(1, 'scopes', { frameId: 0 })).toMatchObject({
    command: 'evaluate', arguments: { context: 'copy', frameId: 0, expression: expect.stringContaining('"path":[]') }
  });
  request(2, 'scopes', { frameId: 2 });
  const caller = reply(2, [{ name: 'Locals' }]).body!.scopes![0] as { variablesReference: number };
  const original = reply(1, [{ name: 'Locals' }]).body!.scopes![0] as { variablesReference: number };
  expect(caller.variablesReference).not.toBe(original.variablesReference);
  expect(request(3, 'variables', original).arguments?.frameId).toBe(0);
  const array = reply(3, [{ name: 'Items', type: 'roArray', value: 'roArray(120)', expandable: true, indexedVariables: 120 }])
    .body!.variables![0] as { variablesReference: number };
  expect(array).toMatchObject({ indexedVariables: 120, presentationHint: { attributes: ['readOnly'] } });
  request(4, 'variables', { ...array, start: 100, count: 20, filter: 'indexed' });
  const item = reply(4, [{ name: '100', value: 'roAssociativeArray', expandable: true }]).body!.variables![0];
  expect(request(5, 'variables', item as { variablesReference: number }).arguments?.expression).toContain('"path":[0,0,100]');
  const secret = '");danger();//';
  expect(reply(5, [{ name: secret, value: 'invalid' }]).body?.variables?.[0]).toMatchObject({
    name: secret, value: 'invalid', variablesReference: 0
  });
  expect(request(6, 'variables', caller).arguments?.frameId).toBe(2);
});

it('invalidates handles and late replies after resume, and never sends a malformed response to the Variables view', () => {
  const { request, respond, reply, stack } = session();
  request(1, 'scopes', { frameId: 0 });
  const scope = reply(1, [{ name: 'Locals' }]).body!.scopes![0] as { variablesReference: number };
  request(2, 'variables', scope);
  respond({ seq: 3, event: 'continued' });
  respond({ seq: 4, event: 'stopped' });
  stack();
  expect(reply(2, [{ name: 'old' }])).toMatchObject({ command: 'variables', success: false });
  expect(request(5, 'variables', scope).command).toBe('variables');
  request(6, 'scopes', { frameId: 0 });
  expect(reply(6, [{}])).toMatchObject({ command: 'scopes', success: false, message: expect.stringMatching(/unavailable/) });
});
