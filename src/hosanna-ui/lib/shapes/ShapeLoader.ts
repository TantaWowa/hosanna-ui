import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AsyncCommand } from '@hs-src/hosanna-ui/async/AsyncApi';
import type { IAppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { resolveShapePatch, resolveShapeSpecFields } from './ShapePatchResolver';
import { CompiledShape, CompiledShapeRoku, SHAPE_RENDERER_CONTRACT_VERSION, ShapePatchRequest, ShapePatchResolverOptions, ShapeSpec, ShapeStyleEntry } from './ShapeTypes';

const SHAPE_COMPILE_TIMEOUT_MS = 20000;

export const THEME_SHAPES_KEY = 'theme.shapes';
export const THEME_COMPILED_SHAPES_KEY = 'theme.compiledShapes';

/** Resolves a shapeStyleKey ('primaryButton' or 'theme.shapes.primaryButton') to its theme.compiledShapes config key. */
export function getCompiledShapeKey(shapeStyleKey: string): string {
  return THEME_COMPILED_SHAPES_KEY + '.' + getShortShapeKey(shapeStyleKey);
}

/** Resolves a shapeStyleKey to its theme.shapes config key. */
export function getThemeShapeKey(shapeStyleKey: string): string {
  return THEME_SHAPES_KEY + '.' + getShortShapeKey(shapeStyleKey);
}

function getShortShapeKey(shapeStyleKey: string): string {
  if (shapeStyleKey.indexOf(THEME_SHAPES_KEY + '.') === 0) {
    return shapeStyleKey.substring(THEME_SHAPES_KEY.length + 1);
  }
  if (shapeStyleKey.indexOf(THEME_COMPILED_SHAPES_KEY + '.') === 0) {
    return shapeStyleKey.substring(THEME_COMPILED_SHAPES_KEY.length + 1);
  }
  return shapeStyleKey;
}

/**
 * Resolves a shapeStyleKey to its compiled shape fields for native-drawing
 * platforms, falling back to the raw theme.shapes entry if shapes have not
 * been loaded yet. Used by the hs_shape node implementations at render time.
 */
export function resolveShapeStyleSpec(shapeStyleKey: string | undefined): Partial<ShapeSpec> | undefined {
  if (!shapeStyleKey) {
    return undefined;
  }
  try {
    const appConfig = AppUtils.resolve<IAppConfig>('appConfig', false);
    if (!appConfig) {
      return undefined;
    }
    const compiled = appConfig.get<Partial<ShapeSpec>>(getCompiledShapeKey(shapeStyleKey));
    return compiled ?? appConfig.get<Partial<ShapeSpec>>(getThemeShapeKey(shapeStyleKey));
  } catch {
    return undefined;
  }
}

/**
 * Resolves a shapeStyleKey directly against the raw `theme.shapes` entry,
 * bypassing `theme.compiledShapes`. Needed where the compiled form is not
 * usable — on Roku it is `{ uri, translationOffset, sizeOffset }` and carries
 * no geometry, but shape masks need the cornerRadius fields.
 */
export function resolveThemeShapeSpec(shapeStyleKey: string | undefined): Partial<ShapeSpec> | undefined {
  if (!shapeStyleKey) {
    return undefined;
  }
  try {
    const appConfig = AppUtils.resolve<IAppConfig>('appConfig', false);
    if (!appConfig) {
      return undefined;
    }
    return appConfig.get<Partial<ShapeSpec>>(getThemeShapeKey(shapeStyleKey));
  } catch {
    return undefined;
  }
}

/**
 * Resolves a shapeStyleKey to its raw `theme.compiledShapes` record. On Roku
 * this carries the launch-generated artifact uris (`uri`, `maskUri`); on
 * native platforms the resolved shape fields plus the JSON reference size.
 * Returns undefined until `loadShapesForAppConfig` has run.
 */
export function resolveCompiledShape(shapeStyleKey: string | undefined): CompiledShape | undefined {
  if (!shapeStyleKey) {
    return undefined;
  }
  try {
    const appConfig = AppUtils.resolve<IAppConfig>('appConfig', false);
    if (!appConfig) {
      return undefined;
    }
    return appConfig.get<CompiledShape>(getCompiledShapeKey(shapeStyleKey));
  } catch {
    return undefined;
  }
}

/**
 * A style opts in as a mask source with `mask: true`, and Roku pre-renders
 * its flat mask image at the JSON reference size — so the size is required.
 * Runs on every platform so the mistake surfaces in web dev, not on-device.
 */
function validateMaskEntry(styleKey: string, entry: ShapeStyleEntry): void {
  const hasReferenceSize = typeof entry.width === 'number' && entry.width > 0
    && typeof entry.height === 'number' && entry.height > 0;
  if (entry.mask === true && !hasReferenceSize) {
    console.error(`[ShapeLoader] theme.shapes.${styleKey} declares mask: true but has no positive reference width/height; Roku cannot pre-render its mask image`);
  }
}

/**
 * Compiles `theme.shapes` into `theme.compiledShapes`.
 *
 * Safe to call at any time. Must be re-run after a config reload
 * (`setConfig` replaces styles wholesale, wiping `theme.compiledShapes`);
 * fragments created before that re-run must be recreated to pick up changes.
 */
export function loadShapesForAppConfig(appConfig: IAppConfig): HsPromise<void> {
  return new HsPromise<void>((resolve, reject) => {
    const shapes = appConfig.get<Record<string, ShapeStyleEntry>>(THEME_SHAPES_KEY);
    if (!shapes || typeof shapes !== 'object') {
      console.info('[ShapeLoader] No theme.shapes entries to compile');
      resolve();
      return;
    }

    const resolverOptions = getResolverOptions(appConfig, shapes);

    const requests: Record<string, ShapePatchRequest> = {};
    const supplied = appConfig.get<Record<string, CompiledShape>>(THEME_COMPILED_SHAPES_KEY, {});
    const compiled: Record<string, CompiledShape> = { ...supplied };
    let requestCount = 0;
    for (const styleKey in shapes) {
      const entry = shapes[styleKey];
      const delivery = entry.delivery ?? 'runtime';
      if (delivery !== 'runtime' && delivery !== 'embedded' && delivery !== 'bundled') {
        reject(new Error(`theme.shapes.${styleKey}.delivery must be runtime, embedded, or bundled`));
        return;
      }
      if (delivery !== 'runtime') {
        const precompiled = supplied[styleKey] as CompiledShapeRoku | undefined;
        if (!precompiled || typeof precompiled.uri !== 'string' || precompiled.uri.length === 0) {
          reject(new Error(`theme.shapes.${styleKey} uses ${delivery} delivery but theme.compiledShapes.${styleKey}.uri is missing`));
          return;
        }
        if (precompiled.rendererContractVersion !== SHAPE_RENDERER_CONTRACT_VERSION) {
          reject(new Error(`theme.compiledShapes.${styleKey} uses renderer contract ${precompiled.rendererContractVersion}; expected ${SHAPE_RENDERER_CONTRACT_VERSION}`));
          return;
        }
        compiled[styleKey] = precompiled;
        validateMaskEntry(styleKey, entry);
        continue;
      }
      // typeof guard first: BrightScript cannot compare roArray to String with '='
      const isPill = typeof entry.cornerRadius === 'string' && entry.cornerRadius === 'pill';
      const hasReferenceSize = typeof entry.width === 'number' && entry.width > 0
        && typeof entry.height === 'number' && entry.height > 0;
      if (isPill && !hasReferenceSize) {
        console.warn(`[ShapeLoader] theme.shapes.${styleKey} uses 'pill' cornerRadius without reference width/height; the generated patch will have square corners`);
      }
      validateMaskEntry(styleKey, entry);
      const request = resolveShapePatch(entry, resolverOptions);
      requests[styleKey] = request;
      const outsets = request.outsets;
      const compiledEntry: CompiledShapeRoku = {
        uri: request.uri,
        translationOffset: [-outsets.left, -outsets.top],
        sizeOffset: [outsets.left + outsets.right, outsets.top + outsets.bottom],
        rendererContractVersion: SHAPE_RENDERER_CONTRACT_VERSION,
      };
      if (request.mask) {
        // The style's launch-generated flat mask image; MaskView points the
        // native MaskGroup at it by style key — same images pipeline as
        // shapes, no dynamic generation.
        compiledEntry.maskUri = request.mask.uri;
      }
      compiled[styleKey] = compiledEntry;
      requestCount++;
    }

    if (!__ROKU__) {
      for (const styleKey in shapes) {
        const spec = resolveShapeSpecFields(shapes[styleKey], resolverOptions);
        compiled[styleKey] = {
          ...compiled[styleKey],
          kind: spec.kind,
          fillColor: spec.fillColor,
          cornerRadius: spec.cornerRadius,
          strokeColor: spec.strokeColor,
          strokeWidth: spec.strokeWidth,
          shadows: spec.shadows,
        };
      }
    }

    // uris and offsets are deterministic from the spec, so the compiled map is
    // valid before generation completes; the promise gates on the task so
    // callers can await the images existing on disk.
    storeCompiledShapes(appConfig, compiled);

    if (!__ROKU__) {
      if (requestCount === 0) {
        resolve();
        return;
      }
    }

    const compileState: {
      settled: boolean;
      timeoutHandle?: ReturnType<typeof setTimeout>;
    } = { settled: false };
    const settle = (message?: string, data?: unknown) => {
      if (compileState.settled) {
        return;
      }
      compileState.settled = true;
      if (compileState.timeoutHandle !== undefined) {
        clearTimeout(compileState.timeoutHandle);
        compileState.timeoutHandle = undefined;
      }
      if (message !== undefined) {
        if (data !== undefined) {
          console.warn(message, data);
        } else {
          console.warn(message);
        }
      }
      resolve();
    };

    try {
      console.info(`[ShapeLoader] Compiling ${requestCount} runtime theme shape(s)`);
      const command = new AsyncCommand();
      command.taskId = 'imageGenerator';
      compileState.timeoutHandle = setTimeout(() => {
        settle(`[ShapeLoader] Shape compile timed out after ${SHAPE_COMPILE_TIMEOUT_MS}ms; continuing`);
      }, SHAPE_COMPILE_TIMEOUT_MS);
      // Settle via the command promise, NOT a dispatch event callback:
      // AsyncCommandQueue invokes `command.callback` (typed any) directly,
      // which crashes on Roku when the callback is a transpiled closure.
      command.dispatch('ImageGenerator.CompileShapes', { requests });
      command.promise!.then(() => {
        console.info('[ShapeLoader] ✅ Compiled theme shapes');
        settle();
      }, (data: unknown) => {
        settle('[ShapeLoader] Shape compile reported failure:', data);
      });
    } catch (error) {
      settle('[ShapeLoader] Shape compile skipped:', error);
    }
  });
}

function getResolverOptions(appConfig: IAppConfig, shapes: Record<string, ShapeStyleEntry>): ShapePatchResolverOptions {
  return {
    resolveStyle: (shapeStyleKey: string): Partial<ShapeSpec> | undefined => {
      const entry = shapes[shapeStyleKey];
      if (entry) {
        return entry;
      }
      return appConfig.get<Partial<ShapeSpec>>(shapeStyleKey);
    },
  };
}

function storeCompiledShapes(appConfig: IAppConfig, compiled: Record<string, CompiledShape>): void {
  appConfig.updateBranch(THEME_COMPILED_SHAPES_KEY, compiled, { merge: false });
}
