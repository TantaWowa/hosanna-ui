import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNTask, TaskControl } from '../../common/sg-api';
import { WebSGNode } from './WebSGNode';

export class WebSGTask extends WebSGNode implements ISGNTask {
  @sgField control?: TaskControl;
  @sgField functionName?: string;
  @sgField state?: string;

  override get _subType(): string {
    return 'Task';
  }

  override observeField(
    fieldName: string,
    portOrString: Parameters<WebSGNode['observeField']>[1],
    infoFields?: string[],
  ): boolean {
    if (typeof portOrString !== 'function' && typeof portOrString !== 'string') {
      return this.observeFieldScopedEx(fieldName, portOrString, infoFields);
    }
    return this.observeFieldScoped(fieldName, portOrString, infoFields);
  }

  override observeFieldScoped(fieldName: string, callback: Exclude<Parameters<WebSGNode['observeField']>[1], ISGROMessagePort>, infoFields?: string[]): boolean;
  /** @deprecated Use observeFieldScopedEx for scoped message-port registration. */
  override observeFieldScoped(fieldName: string, port: ISGROMessagePort, infoFields?: string[]): boolean;
  override observeFieldScoped(
    fieldName: string,
    portOrString: Parameters<WebSGNode['observeField']>[1],
    infoFields?: string[],
  ): boolean {
    if (typeof portOrString === 'string') {
      return super.observeFieldScoped(fieldName, portOrString, infoFields);
    }
    if (typeof portOrString !== 'function') {
      return super.observeFieldScopedEx(fieldName, portOrString, infoFields);
    }

    const globalAAScope = GetGlobalAA();
    // Importing sg-global-functions-web here cycles through the node factories
    // and WebAsyncManagerTask before this base class has initialized.
    const runWithGlobalAA = (globalThis as typeof globalThis & {
      hs_runWithGlobalAA?: <T>(aa: Record<string, unknown>, fn: () => T) => T;
    }).hs_runWithGlobalAA;
    if (typeof runWithGlobalAA !== 'function') {
      throw new Error('WebSGTask observers require addWebGlobals() before registration');
    }
    const callback = portOrString as (event: unknown) => unknown;
    return super.observeFieldScoped(
      fieldName,
      (event: unknown) => runWithGlobalAA(globalAAScope, () => callback(event)),
      infoFields,
    );
  }

  override render(): void {}

  override mount(): void {}
}
