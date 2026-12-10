import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { findAllTSFiles } from './hosanna-tools-utils';

let tmpDir = '';

function make(pathname: string, contents = '') {
	const dir = path.dirname(pathname);
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(pathname, contents, 'utf8');
}

describe('hosanna-tools-utils.findAllTSFiles', () => {
	beforeEach(() => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-tools-utils-'));
	});

	afterEach(() => {
		try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* noop */ }
	});

	it('finds .ts files recursively and excludes .d.ts', () => {
		make(path.join(tmpDir, 'a.ts'), 'export const a = 1;');
		make(path.join(tmpDir, 'a.d.ts'), 'declare const a: number;');
		make(path.join(tmpDir, 'nested', 'b.ts'), 'export const b = 2;');
		make(path.join(tmpDir, 'nested', 'file.txt'), 'not ts');

		const result = findAllTSFiles(tmpDir).sort();
		expect(result).toContain(path.join(tmpDir, 'a.ts'));
		expect(result).toContain(path.join(tmpDir, 'nested', 'b.ts'));
		expect(result).not.toContain(path.join(tmpDir, 'a.d.ts'));
	});

	it('follows symlinks to directories and files', () => {
		const targetDir = path.join(tmpDir, 'target');
		const symlinkDir = path.join(tmpDir, 'linkDir');
		const targetFileDir = path.join(tmpDir, 'dir2');
		const targetFile = path.join(targetFileDir, 'c.ts');
		const symlinkFile = path.join(tmpDir, 'linkFile');

		fs.mkdirSync(targetDir, { recursive: true });
		make(path.join(targetDir, 'e.ts'), 'export const e = 5;');
		make(path.join(targetDir, 'skip.d.ts'), 'declare const skip: any;');
		fs.symlinkSync(targetDir, symlinkDir, 'dir');

		make(targetFile, 'export const c = 3;');
		fs.symlinkSync(targetFile, symlinkFile);

		const result = findAllTSFiles(tmpDir);
		expect(result).toContain(path.join(targetDir, 'e.ts'));
		expect(result).not.toContain(path.join(targetDir, 'skip.d.ts'));
		expect(result).toContain(targetFile);
	});
});