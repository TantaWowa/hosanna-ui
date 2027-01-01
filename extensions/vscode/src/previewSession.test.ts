import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { findPreviewWorker, previewInputForEditor, startPreviewSession, type PreviewTarget } from './previewSession';

let root: string;
let worker: string;
let target: PreviewTarget;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'HST editor '));
  worker = join(root, 'dist/preview/debug-session.js');
  mkdirSync(dirname(worker), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: '@tantawowa/hosanna-tools' }));
  target = { input: join(root, 'Example #1.brs'), workspace: root, launch: { id: 'East Bay' } };
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

it('runs an active BrightScript file or its nearest staged channel within this workspace', () => {
  const app = join(root, 'Roku app');
  mkdirSync(join(app, 'components', 'Pages'), { recursive: true });
  const script = join(app, 'components', 'Pages', 'Card.brs');
  const component = join(app, 'components', 'Pages', 'Card.xml');
  expect(previewInputForEditor(script, root)).toBe(script);
  expect(previewInputForEditor(component, root)).toBeUndefined();
  writeFileSync(join(app, 'manifest'), 'title=Roku');
  expect(previewInputForEditor(component, root)).toBeUndefined();
  mkdirSync(join(app, 'source'));
  expect(previewInputForEditor(script, root)).toBe(app);
  expect(previewInputForEditor(component, root)).toBe(app);
  expect(previewInputForEditor(join(app, 'source', 'Main.BRS'), app)).toBe(app);
  expect(previewInputForEditor(script, join(app, 'components'))).toBe(script);
  expect(previewInputForEditor(component, join(app, 'components'))).toBeUndefined();
  expect(previewInputForEditor(join(app, 'feed.xml'), root)).toBeUndefined();
  expect(previewInputForEditor(join(app, 'source', 'main.js'), root)).toBeUndefined();
  expect(previewInputForEditor(join(app, 'source', 'Main.brs'), root + '-elsewhere')).toBeUndefined();
});

it('resolves the installed HST worker without executing a channel script', () => {
  writeFileSync(worker, 'throw Error("unexpected invocation")');
  expect(findPreviewWorker(root)).toBe(worker);
  expect(() => findPreviewWorker('relative/path')).toThrow(/Preview Tools Path/);
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'unrelated' }));
  expect(() => findPreviewWorker(root)).toThrow(/Preview Tools Path/);
});

it('cancels a running compiler and waits for its own child to exit', async () => {
  writeFileSync(worker, `process.on('message', request => {
    require('node:fs').writeFileSync(request.input, String(process.pid));
    setInterval(() => {}, 5000);
  });`);
  const controller = new AbortController();
  const pending = startPreviewSession(worker, target, controller.signal);
  try {
    await vi.waitFor(() => expect(readFileSync(target.input, 'utf8')).toMatch(/^\d+$/));
  } finally {
    controller.abort(new Error('Cancelled build'));
    await expect(pending).rejects.toThrow('Cancelled build');
  }
  const pid = Number(readFileSync(target.input, 'utf8'));
  expect(() => process.kill(pid, 0)).toThrow();
});

it('cleans up failed sessions and detects an unexpected server exit', async () => {
  writeFileSync(worker, "process.on('message', () => process.send({ error: 'Broken source at line 3' }))");
  const { signal } = new AbortController();
  await expect(startPreviewSession(worker, target, signal)).rejects.toThrow(/Broken source/);
  writeFileSync(worker, `process.on('message', () => {
    process.send({ url: 'http://127.0.0.1:50373/', files: [], identity: 'example' }, () => process.exit());
  });`);
  const session = await startPreviewSession(worker, target, signal);
  try {
    await session.closed;
  } finally {
    await session.dispose();
  }
});
