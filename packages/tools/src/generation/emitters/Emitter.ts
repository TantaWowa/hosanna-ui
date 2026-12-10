import { ViewIR, GenerationMode } from '../struct-generator';
import { OutputLocator } from '../OutputLocator';

export interface Emitter {
  emit(ir: ViewIR, locator: OutputLocator, options: { mode: GenerationMode }): Array<{ path: string; contents: string }>;
}
