import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

vi.mock('./struct-generator', () => ({
  containsHosannaView: vi.fn().mockReturnValue(false), // Default to false, tests can override
  generateStructForFile: vi.fn(),
  GenerationMode: {
    Runtime: 'runtime',
    Types: 'types',
    Both: 'both'
  },
}));

// Import GenerationMode after the mock
import { GenerationMode } from './struct-generator';
vi.mock('./command-handler-generator', () => ({
	generateCommandHandlerMaps: vi.fn(),
	fileHasCommandCateogry: vi.fn(),
	mapContainsHandlerForFile: vi.fn(),
}));

vi.mock('./node-library-generator', () => ({
  generateNodeLibraryMocks: vi.fn(),
}));

vi.mock('./state-types-generator', () => ({
  StateTypesCollector: vi.fn().mockImplementation(function MockStateTypesCollector() {
    return {
      getViewCount: vi.fn().mockReturnValue(0),
      mergeParentStateFields: vi.fn(),
      generateReflectionFile: vi.fn(),
    } as unknown as import('./state-types-generator').StateTypesCollector;
  }),
}));

vi.mock('../lib/hosanna-tools-utils', () => ({
  findAllTSFiles: vi.fn(() => []),
}));

import { debounceHandler, getRelativePath, handleFileChange, cleanGeneratedFolder, generateAll, ChangeType } from './generation-utils';
import { containsHosannaView, generateStructForFile } from './struct-generator';
import { generateCommandHandlerMaps, fileHasCommandCateogry, mapContainsHandlerForFile } from './command-handler-generator';
import { generateNodeLibraryMocks } from './node-library-generator';
import { findAllTSFiles } from '../lib/hosanna-tools-utils';
import { StateTypesCollector } from './state-types-generator';

describe('generation-utils.debounceHandler', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('delays invocation by 3 seconds', () => {
		vi.useFakeTimers();
		const handler = vi.fn();
		const debounced = debounceHandler(handler);
    debounced('file.ts', ChangeType.Change, '/root', { mode: GenerationMode.Runtime });
		vi.advanceTimersByTime(2999);
		expect(handler).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith('file.ts', ChangeType.Change, '/root', { mode: GenerationMode.Runtime });
	});
});

describe('generation-utils.getRelativePath', () => {
	it('computes project-relative import path normalized with forward slashes', () => {
		const rootProjectPath = '/proj/src';
		const fileName = '/proj/src/views/Button.ts';
		const targetPath = '/proj/src/hosanna-ui/views/lib/view-api.ts';
		const rel = getRelativePath(rootProjectPath, fileName, targetPath);
		expect(rel).toBe('../hosanna-ui/views/lib/view-api.ts');
	});
});

describe('generation-utils.generateAll', () => {
	const originalEnv = process.env.HOSANNA_GENERATE_QUIET;

	beforeEach(() => {
		vi.restoreAllMocks();
		vi.resetAllMocks();
		vi.mocked(findAllTSFiles).mockReturnValue([]);
			vi.mocked(containsHosannaView).mockReturnValue(false);
			vi.mocked(StateTypesCollector).mockImplementation(function MockStateTypesCollector() {
				return {
					getViewCount: vi.fn().mockReturnValue(0),
					mergeParentStateFields: vi.fn(),
					generateReflectionFile: vi.fn(),
				} as unknown as InstanceType<typeof StateTypesCollector>;
			});
		process.env.HOSANNA_GENERATE_QUIET = '1';
	});

	afterEach(() => {
		process.env.HOSANNA_GENERATE_QUIET = originalEnv;
	});

	it('does not generate state-types when there are no view files', () => {
		vi.mocked(findAllTSFiles).mockReturnValue([]);
		const generatedFolder = path.join(os.tmpdir(), 'gen-all-no-views');
		generateAll('/proj/src', generatedFolder);

		expect(generateStructForFile).not.toHaveBeenCalled();
		const collectorInstance = vi.mocked(StateTypesCollector).mock.results[0]?.value;
		expect(collectorInstance).toBeDefined();
		expect(collectorInstance.mergeParentStateFields).not.toHaveBeenCalled();
		expect(collectorInstance.generateReflectionFile).not.toHaveBeenCalled();
	});

	it('passes stateTypesCollector to each generateStructForFile and generates state-types when there are view files', () => {
		const rootFolder = path.resolve('/proj/src');
		const viewFile1 = path.join(rootFolder, 'views', 'Button.ts');
		const viewFile2 = path.join(rootFolder, 'views', 'Input.ts');
		vi.mocked(findAllTSFiles).mockReturnValue([viewFile1, viewFile2]);
		vi.mocked(containsHosannaView).mockReturnValue(true);

			const mockGetViewCount = vi.fn().mockReturnValue(2);
			const mockMergeParentStateFields = vi.fn();
			const mockGenerateReflectionFile = vi.fn();
			vi.mocked(StateTypesCollector).mockImplementation(function MockStateTypesCollector() {
				return {
					getViewCount: mockGetViewCount,
					mergeParentStateFields: mockMergeParentStateFields,
					generateReflectionFile: mockGenerateReflectionFile,
				} as unknown as InstanceType<typeof StateTypesCollector>;
			});

		const generatedFolder = path.join(os.tmpdir(), 'gen-all-with-views');
		generateAll(rootFolder, generatedFolder);

		expect(generateStructForFile).toHaveBeenCalledTimes(2);
		expect(generateStructForFile).toHaveBeenCalledWith(viewFile1, rootFolder, generatedFolder, expect.objectContaining({ stateTypesCollector: expect.any(Object) }));
		expect(generateStructForFile).toHaveBeenCalledWith(viewFile2, rootFolder, generatedFolder, expect.objectContaining({ stateTypesCollector: expect.any(Object) }));

		expect(mockMergeParentStateFields).toHaveBeenCalledTimes(1);
		expect(mockGenerateReflectionFile).toHaveBeenCalledTimes(1);
		expect(mockGenerateReflectionFile).toHaveBeenCalledWith(generatedFolder);
	});

	it('uses the same stateTypesCollector instance for all view files', () => {
		const rootFolder = path.resolve('/proj/src');
		const viewFile1 = path.join(rootFolder, 'views', 'A.ts');
		const viewFile2 = path.join(rootFolder, 'views', 'B.ts');
		vi.mocked(findAllTSFiles).mockReturnValue([viewFile1, viewFile2]);
		vi.mocked(containsHosannaView).mockReturnValue(true);

			const sharedCollector = {
				getViewCount: vi.fn().mockReturnValue(2),
				mergeParentStateFields: vi.fn(),
				generateReflectionFile: vi.fn(),
			} as unknown as InstanceType<typeof StateTypesCollector>;
			vi.mocked(StateTypesCollector).mockImplementation(function MockStateTypesCollector() {
				return sharedCollector;
			});

		generateAll(rootFolder, path.join(os.tmpdir(), 'gen-all-same-collector'));

		const call1Options = vi.mocked(generateStructForFile).mock.calls[0][3];
		const call2Options = vi.mocked(generateStructForFile).mock.calls[1][3];
		expect(call1Options?.stateTypesCollector).toBe(sharedCollector);
		expect(call2Options?.stateTypesCollector).toBe(sharedCollector);
	});

	it('does not call mergeParentStateFields or generateReflectionFile when getViewCount is 0', () => {
		const rootFolder = path.resolve('/proj/src');
		const viewFile = path.join(rootFolder, 'views', 'OnlyView.ts');
		vi.mocked(findAllTSFiles).mockReturnValue([viewFile]);
			vi.mocked(containsHosannaView).mockReturnValue(true);
			// Collector returns 0 views (e.g. no state collected from mocked generateStructForFile)
			vi.mocked(StateTypesCollector).mockImplementation(function MockStateTypesCollector() {
				return {
					getViewCount: vi.fn().mockReturnValue(0),
					mergeParentStateFields: vi.fn(),
					generateReflectionFile: vi.fn(),
				} as unknown as InstanceType<typeof StateTypesCollector>;
			});

		generateAll(rootFolder, path.join(os.tmpdir(), 'gen-all-zero-views'));

		const collectorInstance = vi.mocked(StateTypesCollector).mock.results[0]?.value;
		expect(collectorInstance.mergeParentStateFields).not.toHaveBeenCalled();
		expect(collectorInstance.generateReflectionFile).not.toHaveBeenCalled();
	});

	it('still runs command handler generation after struct and state-types', () => {
		vi.mocked(findAllTSFiles).mockReturnValue([]);
		generateAll('/proj/src', '/proj/generated');
		expect(generateCommandHandlerMaps).toHaveBeenCalledWith('/proj/src', '/proj/generated', undefined);
		expect(generateNodeLibraryMocks).toHaveBeenCalledWith('/proj/src', '/proj/generated');
	});
});

describe('generation-utils.handleFileChange', () => {
	beforeEach(() => {
		vi.restoreAllMocks();
		vi.resetAllMocks();
			// Re-apply StateTypesCollector mock after reset (handleFileChange uses it)
			vi.mocked(StateTypesCollector).mockImplementation(function MockStateTypesCollector() {
				return {
					getViewCount: vi.fn().mockReturnValue(0),
					mergeParentStateFields: vi.fn(),
					generateReflectionFile: vi.fn(),
				} as unknown as InstanceType<typeof StateTypesCollector>;
			});
		vi.mocked(findAllTSFiles).mockReturnValue([]);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('on Unlink deletes sibling generated struct and regenerates handlers when present', () => {
		const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-utils-'));
    const generatedFolder = path.join(tmpRoot, 'generated');
		const filePath = path.join(tmpRoot, 'views', 'Button.ts');
    const relativePath = path.relative(tmpRoot, filePath);
    const generated = path.resolve(generatedFolder, relativePath.replace(/\.ts$/, '-generated-struct.ts'));
		fs.mkdirSync(path.dirname(generated), { recursive: true });
		fs.writeFileSync(generated, 'temp', 'utf8');
    vi.mocked(mapContainsHandlerForFile).mockReturnValue(true);

    handleFileChange(filePath, ChangeType.Unlink, tmpRoot, { generatedFolder });

		expect(fs.existsSync(generated)).toBe(false);
		expect(generateCommandHandlerMaps).toHaveBeenCalled();
		fs.rmSync(tmpRoot, { recursive: true, force: true });
	});

	it('on Unlink does not call containsHosannaView on deleted file (fixes bug where deleted file would cause read error)', () => {
		const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-utils-unlink-bug-test-'));
    const generatedFolder = path.join(tmpRoot, 'generated');
    const rootFolder = path.join(tmpRoot, 'src');

    // Create directory structure
    fs.mkdirSync(rootFolder, { recursive: true });
    fs.mkdirSync(generatedFolder, { recursive: true });

    // Create a view file that will be deleted
    const deletedFilePath = path.join(rootFolder, 'views', 'DeletedView.ts');
    const relativePath = path.relative(rootFolder, deletedFilePath);
    const generatedStructPath = path.resolve(generatedFolder, relativePath.replace(/\.ts$/, '-generated-struct.ts'));

    // Create another view file to verify state types regeneration happens
    const otherViewFile = path.join(rootFolder, 'views', 'OtherView.ts');

    fs.mkdirSync(path.dirname(deletedFilePath), { recursive: true });
    fs.mkdirSync(path.dirname(otherViewFile), { recursive: true });

    // Create the generated struct file (indicating the deleted file was a view)
    fs.mkdirSync(path.dirname(generatedStructPath), { recursive: true });
    fs.writeFileSync(generatedStructPath, '// generated struct', 'utf8');

    // Create the other view file
    fs.writeFileSync(otherViewFile, '@view("OtherView")', 'utf8');

    // Mock containsHosannaView to return true for the other view file
    vi.mocked(containsHosannaView).mockImplementation((filePath: string) => {
      return filePath.endsWith('OtherView.ts');
    });

    // Clear any previous calls
    vi.mocked(containsHosannaView).mockClear();
    vi.mocked(generateStructForFile).mockClear();
    vi.mocked(findAllTSFiles).mockReturnValue([otherViewFile]);

    // Simulate file deletion: file no longer exists
    // Call handleFileChange with Unlink for the deleted file
    handleFileChange(deletedFilePath, ChangeType.Unlink, rootFolder, { generatedFolder });

    // Verify containsHosannaView was NOT called with the deleted file path
    // (this would have thrown an error before the fix)
    const deletedFileCalls = vi.mocked(containsHosannaView).mock.calls.filter(
      call => path.resolve(call[0]) === path.resolve(deletedFilePath)
    );
    expect(deletedFileCalls.length).toBe(0);

    // Verify the generated struct file was deleted
    expect(fs.existsSync(generatedStructPath)).toBe(false);

    // Verify state types regeneration happened (generateStructForFile called for other view files)
    expect(generateStructForFile).toHaveBeenCalled();

    // Verify it was called for the other view file (via regenerateStateTypes)
    const otherViewCalls = vi.mocked(generateStructForFile).mock.calls.filter(
      call => path.resolve(call[0]) === path.resolve(otherViewFile)
    );
    expect(otherViewCalls.length).toBeGreaterThan(0);

    // Clean up
		fs.rmSync(tmpRoot, { recursive: true, force: true });
	});

	it('on Change regenerates struct when file contains a view', () => {
    vi.mocked(containsHosannaView).mockReturnValue(true);
    handleFileChange('/proj/src/views/Button.ts', ChangeType.Change, '/proj/src', { mode: GenerationMode.Runtime, generatedFolder: '/proj/src-generated' });
    expect(generateStructForFile).toHaveBeenCalled();
    // Verify it was called with the correct file and includes stateTypesCollector
    const calls = vi.mocked(generateStructForFile).mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0][0]).toBe('/proj/src/views/Button.ts');
    expect(calls[0][1]).toBe('/proj/src');
    expect(calls[0][2]).toBe('/proj/src-generated');
    expect(calls[0][3]).toMatchObject({ mode: GenerationMode.Runtime, generatedFolder: '/proj/src-generated' });
    expect(calls[0][3]).toHaveProperty('stateTypesCollector');
	});

	it('on Change regenerates command handlers when file has command category', () => {
    vi.mocked(containsHosannaView).mockReturnValue(false);
    vi.mocked(fileHasCommandCateogry).mockReturnValue(true);

		handleFileChange('/proj/src/async/Http.ts', ChangeType.Change, '/proj/src');
		expect(generateCommandHandlerMaps).toHaveBeenCalled();
	});

  it('on Change does not call generateStructForFile twice for the same file when regenerating state types', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-utils-duplicate-test-'));
    const generatedFolder = path.join(tmpRoot, 'generated');
    const rootFolder = path.join(tmpRoot, 'src');

    // Create directory structure
    fs.mkdirSync(rootFolder, { recursive: true });
    fs.mkdirSync(generatedFolder, { recursive: true });

    // Create multiple view files
    const changedFile = path.join(rootFolder, 'views', 'Button.ts');
    const otherViewFile1 = path.join(rootFolder, 'views', 'Input.ts');
    const otherViewFile2 = path.join(rootFolder, 'components', 'Card.ts');
    const nonViewFile = path.join(rootFolder, 'utils', 'helper.ts');

    fs.mkdirSync(path.dirname(changedFile), { recursive: true });
    fs.mkdirSync(path.dirname(otherViewFile1), { recursive: true });
    fs.mkdirSync(path.dirname(otherViewFile2), { recursive: true });
    fs.mkdirSync(path.dirname(nonViewFile), { recursive: true });

    fs.writeFileSync(changedFile, '// Button view');
    fs.writeFileSync(otherViewFile1, '// Input view');
    fs.writeFileSync(otherViewFile2, '// Card view');
    fs.writeFileSync(nonViewFile, '// helper');

    // Mock containsHosannaView to return true for view files
    vi.mocked(containsHosannaView).mockImplementation((filePath: string) => {
      return filePath.endsWith('Button.ts') ||
        filePath.endsWith('Input.ts') ||
        filePath.endsWith('Card.ts');
    });

    // Clear any previous calls
    vi.mocked(generateStructForFile).mockClear();
    vi.mocked(findAllTSFiles).mockReturnValue([changedFile, otherViewFile1, otherViewFile2]);

    // Call handleFileChange for the changed file
    handleFileChange(changedFile, ChangeType.Change, rootFolder, { generatedFolder });

    // Verify generateStructForFile was called
    expect(generateStructForFile).toHaveBeenCalled();

    // Count how many times generateStructForFile was called with the changed file
    const changedFileCalls = vi.mocked(generateStructForFile).mock.calls.filter(
      call => path.resolve(call[0]) === path.resolve(changedFile)
    );

    // The changed file should be processed exactly once (not twice)
    expect(changedFileCalls.length).toBe(1);

    // Verify it was called for other view files too (via regenerateStateTypes)
    const otherViewFile1Calls = vi.mocked(generateStructForFile).mock.calls.filter(
      call => path.resolve(call[0]) === path.resolve(otherViewFile1)
    );
    const otherViewFile2Calls = vi.mocked(generateStructForFile).mock.calls.filter(
      call => path.resolve(call[0]) === path.resolve(otherViewFile2)
    );

    // Other view files should be processed once each (via regenerateStateTypes)
    expect(otherViewFile1Calls.length).toBe(1);
    expect(otherViewFile2Calls.length).toBe(1);

    // Clean up
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });
});

describe('generation-utils.cleanGeneratedFolder', () => {
  it('cleans all files containing -generated- and legacy files from root folder and deletes entire generated folder', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-gen-test-'));
    const generatedFolder = path.join(tmpRoot, 'generated');
    const rootFolder = path.join(tmpRoot, 'src');

    // Create root folder structure
    fs.mkdirSync(rootFolder, { recursive: true });
    fs.mkdirSync(generatedFolder, { recursive: true });

    // Create various generated files in root folder
    const structFile = path.join(rootFolder, 'MyView-generated-struct.ts');
    const mapFile = path.join(rootFolder, 'AsyncManager-generated-map.ts');
    const commandsFile = path.join(rootFolder, 'AsyncManagerCommands.ts'); // This should be cleaned (legacy file)
    const legacyMapFile = path.join(rootFolder, 'AsyncManager-generated-map'); // This should be cleaned (legacy file without extension)
    const regularFile = path.join(rootFolder, 'RegularFile.ts'); // This shouldn't be cleaned

    fs.writeFileSync(structFile, '// generated struct');
    fs.writeFileSync(mapFile, '// generated map');
    fs.writeFileSync(commandsFile, '// commands file');
    fs.writeFileSync(legacyMapFile, '// legacy map file');
    fs.writeFileSync(regularFile, '// regular file');

    // Create files in generated folder
    const genFile1 = path.join(generatedFolder, 'file1.ts');
    const genFile2 = path.join(generatedFolder, 'file2.js');
    fs.writeFileSync(genFile1, '// generated file 1');
    fs.writeFileSync(genFile2, '// generated file 2');

    // Verify files exist before cleanup
    expect(fs.existsSync(structFile)).toBe(true);
    expect(fs.existsSync(mapFile)).toBe(true);
    expect(fs.existsSync(commandsFile)).toBe(true);
    expect(fs.existsSync(legacyMapFile)).toBe(true);
    expect(fs.existsSync(regularFile)).toBe(true);
    expect(fs.existsSync(genFile1)).toBe(true);
    expect(fs.existsSync(genFile2)).toBe(true);

    // cleanGeneratedFolder uses findAllTSFiles(rootFolder) to find generated files in root
    vi.mocked(findAllTSFiles).mockReturnValue([structFile, mapFile, commandsFile, regularFile]);

    // Run cleanGeneratedFolder
    await cleanGeneratedFolder(generatedFolder, rootFolder);

    // Verify generated files are cleaned from root folder
    expect(fs.existsSync(structFile)).toBe(false); // Should be cleaned (contains -generated-)
    expect(fs.existsSync(mapFile)).toBe(false); // Should be cleaned (contains -generated-)
    expect(fs.existsSync(commandsFile)).toBe(false); // Should be cleaned (legacy file)
    expect(fs.existsSync(legacyMapFile)).toBe(false); // Should be cleaned (legacy file without extension)
    expect(fs.existsSync(regularFile)).toBe(true); // Should remain (no -generated-)

    // Verify generated folder is entirely deleted
    expect(fs.existsSync(generatedFolder)).toBe(false); // Folder should be completely deleted

    // Clean up
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });
});
