import { afterEach, describe, expect, it, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { crc32 } from 'crc';
import * as promises from '@hs-src/hosanna-bridge-core/Promises';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { ComponentLibraryArchive, getArchiveComponentLibraryNodeFactory } from './ComponentLibraryArchive';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function fixture() {
  const image = strToU8(String.fromCharCode(0, 255, 128, 42, 0), true);
  const files = new Map<string, Uint8Array>();
  const asset = { fileName: 'images/proof.png', size: image.length, crc32: crc32(image) | 0 };
  const descriptor = { schemaVersion: 1, version: 'v1', assets: [asset] };
  const zip = (version = 'v1', data = image) => zipSync({
    'hosanna-assets.json': strToU8(JSON.stringify({ ...descriptor, version }), true),
    'images/proof.png': data,
  });
  files.set('pkg:/proof.zip', zip());
  const fs = {
    readBytes: (path: string) => files.get(path),
    writeBytes: vi.fn((path: string, bytes: Uint8Array) => { files.set(path, bytes); return true; }),
    deleteFile: (path: string) => files.delete(path),
    renameFile: (from: string, to: string) => {
      const bytes = files.get(from);
      if (!bytes || files.has(to)) return false;
      files.set(to, bytes); files.delete(from); return true;
    },
  };
  vi.spyOn(AppUtils, 'resolve').mockReturnValue(fs);
  const archive = new ComponentLibraryArchive();
  const request = { version: 'v1', files: [{ source: asset.fileName, destination: 'cachefs:/proof/image.png', size: asset.size, crc32: asset.crc32 }] };
  return { archive, request, image, files, fs, zip };
}

describe('ComponentLibrary ZIP extraction on virtual platforms', () => {
  it('exports a Task that copies exact binary bytes, and unload removes the export but preserves copied files', async () => {
    const f = fixture();
    expect(f.request.files[0].crc32).toBe(-1770445244);
    await f.archive.load('pkg:/proof.zip', 'Proof');
    const Task = getArchiveComponentLibraryNodeFactory('Proof:ExtractAssets')!;
    const task = new Task();
    expect(task.subtype()).toBe('Task');
    expect(() => task.render()).not.toThrow();
    task.setField('request', f.request);
    const results: unknown[] = [];
    task.observeField('result', () => results.push(task.getField('result')));
    task.setField('control', 'run');
    await Promise.resolve();
    expect(results).toEqual([{ success: true }]);
    expect(Array.from(f.files.get('cachefs:/proof/image.png')!)).toEqual(Array.from(f.image));
    expect([...f.files.keys()].some(path => path.endsWith('.partial'))).toBe(false);
    f.archive.release();
    expect(getArchiveComponentLibraryNodeFactory('Proof:ExtractAssets')).toBeUndefined();
    expect(Array.from(f.files.get('cachefs:/proof/image.png')!)).toEqual(Array.from(f.image));
  });

  it.each(['version', 'checksum', 'missing', 'destination', 'write'] as const)('reports %s failure without publishing a destination', async failure => {
    const f = fixture();
    if (failure === 'checksum') f.files.set('pkg:/proof.zip', f.zip('v1', strToU8('xxxx', true)));
    await f.archive.load('pkg:/proof.zip', 'Proof');
    if (failure === 'version') f.request.version = 'v2';
    if (failure === 'missing') f.request.files[0].source = 'missing.png';
    if (failure === 'destination') f.request.files[0].destination = 'cachefs:/proof/../escape.png';
    if (failure === 'write') f.fs.writeBytes.mockReturnValue(false);
    expect(f.archive.extract(f.request)).toMatchObject({ success: false, error: expect.any(String) });
    expect(f.files.has('cachefs:/proof/image.png')).toBe(false);
    expect([...f.files.keys()].some(path => path.endsWith('.partial'))).toBe(false);
    f.archive.release();
  });

  it('rejects malformed ZIPs and releases the claimed namespace for retry', async () => {
    const f = fixture();
    f.files.set('pkg:/bad.zip', strToU8('bad', true));
    await expect(f.archive.load('pkg:/bad.zip', 'Proof')).rejects.toThrow();
    expect(getArchiveComponentLibraryNodeFactory('Proof:ExtractAssets')).toBeUndefined();
    await f.archive.load('pkg:/proof.zip', 'Proof');
    expect(f.archive.extract(f.request).success).toBe(true);
    f.archive.release();
  });

  it('keeps exports discoverable across scene initialization and task scopes without leaking to another app', async () => {
    const parent = { ...GetGlobalAA(), scene: undefined };
    const task = { ...parent, __hs_parent_aa: parent };
    let current: object = task;
    vi.stubGlobal('GetGlobalAA', () => current);
    const f = fixture();
    await f.archive.load('pkg:/proof.zip', 'Proof');
    Object.assign(parent, { scene: {} });
    current = parent;
    expect(getArchiveComponentLibraryNodeFactory('Proof:ExtractAssets')).toBeDefined();
    current = { __hs_parent_aa: parent };
    expect(getArchiveComponentLibraryNodeFactory('Proof:ExtractAssets')).toBeDefined();
    current = {};
    expect(getArchiveComponentLibraryNodeFactory('Proof:ExtractAssets')).toBeUndefined();
    f.archive.release();
  });

  it.each(['timeout', 'http', 'unload'] as const)('cancels the HTTP transfer before temporary cleanup on %s', async failure => {
    const f = fixture();
    const order: string[] = [];
    const transfer = {
      SetCertificatesFile: vi.fn(), SetMessagePort: vi.fn(), SetUrl: vi.fn(),
      AsyncGetToFile: vi.fn(() => true),
      AsyncCancel: vi.fn(() => { order.push('cancel'); return true; }),
    };
    vi.stubGlobal('CreateObject', (type: string) => type === 'roUrlTransfer' ? transfer : {});
    const wait = new promises.HsPromise();
    vi.spyOn(promises, 'createPortPromise').mockReturnValue(wait);
    vi.spyOn(f.fs, 'deleteFile').mockImplementation(() => { order.push('delete'); return true; });
    const loading = f.archive.load('https://assets.example/library.zip', 'Proof');
    const rejected = expect(loading).rejects.toThrow();
    if (failure === 'timeout') wait.reject(new Error('Timed out'));
    if (failure === 'http') wait.resolve({ GetResponseCode: () => 404, GetFailureReason: () => 'Not found' });
    if (failure === 'unload') f.archive.release();
    await rejected;
    expect(transfer.AsyncCancel).toHaveBeenCalled();
    expect(order.indexOf('cancel')).toBeLessThan(order.indexOf('delete'));
    expect(getArchiveComponentLibraryNodeFactory('Proof:ExtractAssets')).toBeUndefined();
  });

});
