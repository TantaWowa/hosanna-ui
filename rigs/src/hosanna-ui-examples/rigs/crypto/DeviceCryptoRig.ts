// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DeviceCryptoRigViewStruct, DeviceCryptoRig } from '@hs-generated/hosanna-ui-examples/rigs/crypto/DeviceCryptoRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DeviceCryptoRigState } from '@hs-generated/hosanna-ui-examples/rigs/crypto/DeviceCryptoRig-generated-struct';
export { DeviceCryptoRigViewStruct, DeviceCryptoRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { TextInput } from '@hs-src/hosanna-ui/views/controls/TextInput';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { hsDeviceDecrypt, hsDeviceEncrypt } from '@hs-src/hosanna-bridge-core/hs-crypto';

@view('DeviceCryptoRig')
export class DeviceCryptoRigView extends BaseExampleScreenView<DeviceCryptoRigState> {
  @state inputText: string = '';
  @state encryptedText: string = '';
  @state decryptedText: string = '';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        TextInput({
          placeholderText: 'Input text or JWT/cipher...',
          styleKey: 'controls.TextInput.default',
          height: 100,
          width: 800
        })
          .onTextChange((event) => {
            this.inputText = event.text;
            this.startEncryptionDecryption(event.text);
          }),

        Label({
          text: `Encrypted (Device Crypto): ${this.encryptedText}`,
          width: 1600,
          wrap: true
        }),

        Label({
          text: `Decrypted (Device Crypto): ${this.decryptedText}`,
          width: 1600,
          wrap: true
        })
      ])
        .itemSpacing(20)
        .translation([150, 150])
    ];
  }

  private startEncryptionDecryption(text: string) {
    const encrypted = hsDeviceEncrypt(text);
    this.encryptedText = encrypted ?? 'Encryption failed';

    if (encrypted) {
      const decrypted = hsDeviceDecrypt(encrypted);
      this.decryptedText = decrypted ?? 'Decryption failed';
    } else {
      this.decryptedText = 'Decryption skipped due to encryption failure';
    }
  }
}