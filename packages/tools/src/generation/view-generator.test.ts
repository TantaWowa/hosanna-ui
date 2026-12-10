import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

vi.mock('node:readline', () => {
	let answers: string[] = [];
	return {
		__esModule: true,
		default: {},
		createInterface: () => ({
			question: (q: string, cb: (a: string)=>void) => cb(answers.shift() ?? ''),
			close: () => { /* noop */ }
		}),
		__setAnswers: (a: string[]) => { answers = a.slice(); },
	};
});

import * as readline from 'node:readline';
import { generateView } from './view-generator';

let tmpDir = '';

describe('view-generator.generateView', () => {
	beforeEach(() => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-view-gen-'));
	});
	afterEach(() => {
		try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* noop */ }
	});

	it('creates a view TS file using answers and correct relative imports', async () => {
		(readline as unknown as { __setAnswers: (a: string[]) => void }).__setAnswers(['Button', 'views']);
		await generateView(tmpDir);
		const filePath = path.join(tmpDir, 'views', 'Button.ts');
		expect(fs.existsSync(filePath)).toBe(true);
		const text = fs.readFileSync(filePath, 'utf8');
		expect(text).toContain("@view('Button')");
		expect(text).toContain("from '../hosanna-ui/lib/decorators'");
		expect(text).toContain("from '../hosanna-ui/views/lib/view-api'");
	});
});