import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGRORegistry } from '@hs-src/hosanna-bridge-core/brs-api';
import type { IWebPersistentStore } from '../device/WebPersistentStore';
import { WebBrsComponent } from './WebBrsComponent';

export class WebRoRegistry extends WebBrsComponent implements ISGRORegistry {
  @inject() private persistentStore!: IWebPersistentStore;

  constructor(private readonly session?: IWebPersistentStore) {
    super('roRegistry');
  }

  private get store(): IWebPersistentStore {
    return this.session ?? this.persistentStore;
  }

  Delete(section: string): boolean {
    return this.store.delete(section);
  }

  Flush(): boolean {
    this.store.flush();
    return true;
  }

  GetSectionList(): string[] {
    return this.store.getSectionList();
  }

  GetSpaceAvailable(): number {
    // The JS default is available before application services are wired.
    return this.session?.getSpaceAvailable?.() ?? 99999;
  }
}
