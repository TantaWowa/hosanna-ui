import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGRORegistry } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebPersistentStore } from '../device/WebPersistentStore';
import { WebBrsComponent } from './WebBrsComponent';

export class WebRoRegistry extends WebBrsComponent implements ISGRORegistry {
  @inject() private persistentStore!: WebPersistentStore;

  constructor() {
    super('roRegistry');
  }

  Delete(section: string): boolean {
    return this.persistentStore.delete(section);
  }

  Flush(): boolean {
    this.persistentStore.flush();
    return true;
  }

  GetSectionList(): string[] {
    return this.persistentStore.getSectionList();
  }

  GetSpaceAvailable(): number {
    // Assuming we're not implementing this function yet.
    return 99999;
  }
}
