import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGRORegistrySection } from '@hs-src/hosanna-bridge-core/brs-api';
import type { IWebPersistentStore } from '../device/WebPersistentStore';
import { WebBrsComponent } from './WebBrsComponent';

export class WebRoRegistrySection extends WebBrsComponent implements ISGRORegistrySection {
  @inject() private persistentStore!: IWebPersistentStore;

  constructor(
    private readonly section: string,
    store?: IWebPersistentStore
  ) {
    super('roRegistrySection');
    if (store) this.persistentStore = store;
  }

  Delete(key: string): boolean {
    return this.persistentStore.delete(this.section, key);
  }

  Exists(key: string): boolean {
    return this.persistentStore.read(this.section, key) !== null;
  }

  Flush(): boolean {
    this.persistentStore.flush();
    return true;
  }

  GetKeyList(): string[] {
    return this.persistentStore.getKeyList(this.section);
  }

  Read(key: string): string {
    return this.persistentStore.read(this.section, key) || '';
  }

  ReadMulti(keysArray: string[]): { [key: string]: string | null } {
    return this.persistentStore.readMulti(this.section, keysArray);
  }

  Write(key: string, value: string): boolean {
    return this.persistentStore.write(this.section, key, value) !== false;
  }

  WriteMulti(values: { [key: string]: string }): boolean {
    return this.persistentStore.writeMulti(this.section, values) !== false;
  }
}
