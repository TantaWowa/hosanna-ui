import { HsPromise, createPortPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { ISGROByteArray, ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { TaskControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { ISGNComponentLibrary, ISGNTask, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import {
  DEFAULT_ASSET_BUNDLE_COMPONENT_LIBRARY_WORKERS,
  MAX_ASSET_BUNDLE_COMPONENT_LIBRARY_WORKERS,
} from './AssetBundleTypes';
import type {
  AssetBundleAsset,
  AssetBundleComponentLibrary,
  AssetBundleExtractionFile,
  AssetBundleExtractionRequest,
  AssetBundleExtractionResult,
} from './AssetBundleTypes';

interface ExtractionTask extends ISGNTask {
  request: AssetBundleExtractionRequest;
  result: AssetBundleExtractionResult;
}

interface ExtractionWorker {
  task: ExtractionTask;
  port: ISGROMessagePort;
  files: AssetBundleExtractionFile[];
}

// Keep native calls in ordinary functions: captured variables in callback
// closures are held by the compiler's scope object, not native local names.
function observeLibraryPort(node: ISGNNode, field: string, port: ISGROMessagePort): void {
  if (__ROKU__) { hs_native_roku('node.observeField(field, port)'); }
  if (!__ROKU__) { node.observeField(field, port); }
}

function unobserveLibraryPort(node: ISGNNode, field: string): void {
  if (__ROKU__) { hs_native_roku('node.unobserveField(field)'); }
  if (!__ROKU__) { node.unobserveField(field); }
}

function normalizeWorkerCount(value: number | undefined, fileCount: number): number {
  const requested = value === undefined || !Number.isFinite(value) || value < 1
    ? DEFAULT_ASSET_BUNDLE_COMPONENT_LIBRARY_WORKERS
    : Math.floor(value);
  return Math.max(1, Math.min(requested, MAX_ASSET_BUNDLE_COMPONENT_LIBRARY_WORKERS, Math.max(fileCount, 1)));
}

function partitionExtractionFiles(files: AssetBundleExtractionFile[], workerCount: number): AssetBundleExtractionFile[][] {
  const partitions: AssetBundleExtractionFile[][] = [];
  const partitionBytes: number[] = [];
  for (let index = 0; index < workerCount; index++) {
    partitions.push([]);
    partitionBytes.push(0);
  }
  const sorted = files.slice().sort((left, right) => right.size - left.size);
  for (const file of sorted) {
    let selected = -1;
    for (let index = 0; index < partitions.length; index++) {
      if (selected === -1) {
        selected = index;
      } else if (partitionBytes[index] < partitionBytes[selected]) {
        selected = index;
      } else if (partitionBytes[index] === partitionBytes[selected] && partitions[index].length < partitions[selected].length) {
        selected = index;
      }
    }
    partitions[selected].push(file);
    partitionBytes[selected] += file.size;
  }
  return partitions;
}

function waitForWorker(worker: ExtractionWorker, onSettled?: () => void): HsPromise<AssetBundleExtractionResult> {
  return new HsPromise<AssetBundleExtractionResult>((resolve) => {
    createPortPromise<unknown>(worker.port, 60000).then(
      () => {
        onSettled?.();
        resolve(worker.task.result);
      },
      reason => {
        onSettled?.();
        resolve({ success: false, error: String(reason) });
      }
    );
  });
}


export function verifyAssetBundleFile(path: string, asset: AssetBundleAsset): boolean {
  const bytes = CreateObject<ISGROByteArray>('roByteArray');
  if (!bytes.ReadFile(path) || bytes.Count() !== asset.size) return false;
  let checksum = bytes.GetCRC32();
  // Roku returns a signed Integer; virtual byte arrays return an unsigned JS number.
  if (checksum > 2147483647) checksum -= 4294967296;
  return checksum === asset.crc32;
}

function waitForLibraryReady(library: ISGNComponentLibrary, port: ISGROMessagePort): HsPromise<string> {
  return createPortPromise<unknown>(port, 30000).then<string>(() => {
    console.info('[AssetBundleComponentLibrary] library', library.loadStatus);
    if (library.loadStatus === 'loading') {
      return waitForLibraryReady(library, port);
    }
    return library.loadStatus ?? '';
  });
}

/** The same library node and exported Task contract runs on every platform. */
export function extractAssetBundleComponentLibrary(
  descriptor: AssetBundleComponentLibrary,
  request: AssetBundleExtractionRequest,
  maxConcurrent?: number,
  onWorkerProgress?: (active: number) => void
): HsPromise<AssetBundleExtractionResult> {
  return new HsPromise<AssetBundleExtractionResult>((resolve, reject) => {
    const library = CreateObject<ISGNComponentLibrary>('roSGNode', 'ComponentLibrary');
    const port = CreateObject<ISGROMessagePort>('roMessagePort');
    library.id = descriptor.libraryName;
    const state: { workers: ExtractionWorker[] } = { workers: [] };
    const cleanup = () => {
      // Port observers are native registrations, not Hosanna callback observers.
      unobserveLibraryPort(library, 'loadStatus');
      for (const worker of state.workers) {
        unobserveLibraryPort(worker.task, 'result');
        worker.task.control = TaskControl.Stop;
        worker.task.getParent()?.removeChild(worker.task);
      }
      library.uri = '';
      library.getParent()?.removeChild(library);
    };
    const fail = (reason: unknown) => {
      cleanup();
      reject(reason);
    };
    observeLibraryPort(library, 'loadStatus', port);
    library.uri = descriptor.uri;
    waitForLibraryReady(library, port).then((loadStatus) => {
      if (loadStatus !== 'ready') {
        fail('ComponentLibrary failed to load: ' + descriptor.uri);
        return;
      }
      const partitions = partitionExtractionFiles(
        request.files,
        normalizeWorkerCount(maxConcurrent, request.files.length)
      );
      for (const files of partitions) {
        const task = CreateObject<ExtractionTask>('roSGNode', library.id + ':ExtractAssets');
        if (!task) {
          fail('ComponentLibrary does not export ExtractAssets');
          return;
        }
        const worker = { task, port: CreateObject<ISGROMessagePort>('roMessagePort'), files };
        task.request = { version: request.version, files };
        observeLibraryPort(task, 'result', worker.port);
        state.workers.push(worker);
      }
      const extractionState = { activeWorkers: state.workers.length };
      onWorkerProgress?.(extractionState.activeWorkers);
      const waits = state.workers.map(worker => waitForWorker(worker, () => {
        extractionState.activeWorkers--;
        onWorkerProgress?.(extractionState.activeWorkers);
      }));
      console.info('[AssetBundleComponentLibrary] extraction workers=' + String(state.workers.length) + ' files=' + String(request.files.length));
      for (const worker of state.workers) worker.task.control = TaskControl.Run;
      HsPromise.all(waits).then(results => {
        const failure = results.find(result => !result.success);
        const verifiedFiles: string[] = [];
        for (let index = 0; index < results.length; index++) {
          if (results[index].success) {
            for (const file of state.workers[index].files) verifiedFiles.push(file.destination);
          }
        }
        const result: AssetBundleExtractionResult = {
          success: failure === undefined,
          verifiedFiles,
          workerCount: state.workers.length,
        };
        if (failure?.error) result.error = failure.error;
        console.info(
          '[AssetBundleComponentLibrary] extraction success=' + String(result.success)
            + ' workers=' + String(state.workers.length)
            + (result.error ? ' error=' + result.error : '')
        );
        cleanup();
        resolve(result);
      }).catch(fail);
    }).catch(fail);
  });
}
