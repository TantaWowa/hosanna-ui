import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGRORegistrySection } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebPersistentStore } from '../device/WebPersistentStore';
import { WebBrsComponent } from './WebBrsComponent';

export class WebRoRegistrySection
  extends WebBrsComponent
  implements ISGRORegistrySection
{
  private section: string;

  @inject() private persistentStore!: WebPersistentStore;

  constructor(section: string) {
    super('roRegistrySection');
    this.section = section;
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
    this.persistentStore.write(this.section, key, value);
    return true;
  }

  WriteMulti(values: { [key: string]: string }): boolean {
    this.persistentStore.writeMulti(this.section, values);
    return true;
  }
}
