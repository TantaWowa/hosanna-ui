// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CryptoRigViewStruct, CryptoRig } from '@hs-generated/hosanna-ui-examples/rigs/crypto/CryptoRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CryptoRigState } from '@hs-generated/hosanna-ui-examples/rigs/crypto/CryptoRig-generated-struct';
export { CryptoRigViewStruct, CryptoRig };


import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { CheckBox } from '@hs-src/hosanna-ui/views/controls/CheckBox';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { BaseExampleScreenView } from '../BaseExampleScreen';

import {
  base64Decode,
  base64UrlEncode,
  base64UrlDecode,
  unpackJWT,
  hsEncrypt,
  hsDecrypt,
  base64Encode
} from '@hs-src/hosanna-bridge-core/hs-crypto';
import { TextInput } from '@hs-src/hosanna-ui/views/controls/TextInput';

export enum CryptoOp {
  Base64Encode = 'Base64 Encode',
  Base64Decode = 'Base64 Decode',
  Base64UrlDecode = 'Base64 URL Decode',
  Base64UrlEncode = 'Base64 URL Encode',
  UnpackJWT = 'Unpack JWT',
  Encrypt = 'Encrypt',
  Decrypt = 'Decrypt'
}

@view('CryptoRig')
export class CryptoRigView extends BaseExampleScreenView<CryptoRigState> {
  @state inputText: string = 'Hello, World!';
  @state keyHex: string = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
  @state ivHex: string = '0102030405060708090a0b0c0d0e0f10';
  @state selectedOp: CryptoOp = CryptoOp.Base64Encode;
  @state result: string = '';
  @state padding = true;
  @state cipherFormat = 'aes-256-cbc';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      HGroup([
      // Left Column - Input Controls
        VGroup([
          Label({ text: 'Message or Cipher Input:' }),
          TextInput({
            placeholderText: 'Input text or JWT/cipher...',
            styleKey: 'controls.TextInput.default',
            height: 100,
            width: 600
          }).onTextChange((event) => this.inputText = event.text),

          Spacer({ height: 30 }),
          Label({ text: 'Encryption Key (hex):' }),
          TextInput({
            placeholderText: 'Key (hex)',
            text: this.keyHex,
            width: 600,
            height: 100,
          }).onTextChange((event) => this.keyHex = event.text),

          Spacer({ height: 30 }),
          Label({ text: 'Initialization Vector (IV in hex):' }),
          TextInput({
            placeholderText: 'IV (hex)',
            text: this.ivHex,
            width: 600
          }).onTextChange((event) => this.ivHex = event.text),

          Spacer({ height: 30 }),
          Label({ text: 'Cipher Format:' }),
          TextInput({
            placeholderText: 'Cipher Format (e.g., aes-256-cbc)',
            text: this.cipherFormat,
            height: 100,
            width: 300
          }).onTextChange((event) => this.cipherFormat = event.text),

          Spacer({ height: 20 }),
          CheckBox({
            text: 'Use Padding',
            labelStyleKey: 'controls.Label.checkbox',
            styleKey: 'controls.CheckBox.default',
            isChecked: this.padding
          }).onCheckChange(() => this.padding = !this.padding),

          Spacer({ height: 50 }),
          Button({
            text: 'Execute Crypto Operation',
            styleKey: 'controls.Button.primary',
            width: 300,
            height: 50
          }).onClick(() => { this.executeCryptoOp(); }),
        ]).itemSpacing(10),

        Spacer({ width: 100 }),

        // Right Column - Operation Selection and Results
        VGroup([
          Label({ text: 'Select Operation:' }),
          VGroup([
            HGroup([
              CheckBox({
                text: 'Base64 Encode',
                isChecked: this.selectedOp === CryptoOp.Base64Encode,
                labelStyleKey: 'controls.Label.checkbox',
                width: 250
              }).onCheckChange(() => this.selectedOp = CryptoOp.Base64Encode),
              CheckBox({
                text: 'Base64 Decode',
                labelStyleKey: 'controls.Label.checkbox',
                isChecked: this.selectedOp === CryptoOp.Base64Decode,
                width: 250
              }).onCheckChange(() => this.selectedOp = CryptoOp.Base64Decode),
            ]),
            HGroup([
              CheckBox({
                text: 'Base64 URL Encode',
                isChecked: this.selectedOp === CryptoOp.Base64UrlEncode,
                labelStyleKey: 'controls.Label.checkbox',
                width: 250
              }).onCheckChange(() => this.selectedOp = CryptoOp.Base64UrlEncode),
              CheckBox({
                text: 'Base64 URL Decode',
                labelStyleKey: 'controls.Label.checkbox',
                isChecked: this.selectedOp === CryptoOp.Base64UrlDecode,
                width: 250
              }).onCheckChange(() => this.selectedOp = CryptoOp.Base64UrlDecode),
            ]),
            HGroup([
              CheckBox({
                text: 'Unpack JWT',
                labelStyleKey: 'controls.Label.checkbox',
                isChecked: this.selectedOp === CryptoOp.UnpackJWT,
                width: 200
              }).onCheckChange(() => this.selectedOp = CryptoOp.UnpackJWT),
              CheckBox({
                text: 'Encrypt',
                labelStyleKey: 'controls.Label.checkbox',
                isChecked: this.selectedOp === CryptoOp.Encrypt,
                width: 150
              }).onCheckChange(() => this.selectedOp = CryptoOp.Encrypt),
              CheckBox({
                text: 'Decrypt',
                labelStyleKey: 'controls.Label.checkbox',
                isChecked: this.selectedOp === CryptoOp.Decrypt,
                width: 150
              }).onCheckChange(() => this.selectedOp = CryptoOp.Decrypt),
            ])
          ]).itemSpacing(15),

          Spacer({ height: 50 }),
          Label({ text: 'Result:' }),
          Label({
            text: this.result,
            width: 600,
            wrap: true,
            height: 200
          })
        ]).itemSpacing(20)
      ]).itemSpacing(50)
    ];
  }

  private executeCryptoOp(): void {
    try {
      switch (this.selectedOp) {
        case CryptoOp.Base64Encode: {
          this.result = base64Encode(this.inputText) ?? '[Error]';
          break;
        }
        case CryptoOp.Base64Decode: {
          this.result = base64Decode(this.inputText) ?? '[Error]';
          break;
        }
        case CryptoOp.Base64UrlEncode:
          {
            this.result = base64UrlEncode(this.inputText) ?? '[Error]';
            break;
          }
        case CryptoOp.Base64UrlDecode: {
          this.result = base64UrlDecode(this.inputText) ?? '[Error]';
          break;
        }
        case CryptoOp.UnpackJWT: {
          const unpacked = unpackJWT(this.inputText);
          this.result = JSON.stringify(unpacked);
          break;
        }
        case CryptoOp.Encrypt: {

          this.result = hsEncrypt(this.cipherFormat, this.keyHex, this.ivHex, this.inputText, this.padding) ?? '[Error]';
          break;
        }
        case CryptoOp.Decrypt: {
          this.result = hsDecrypt(this.cipherFormat, this.keyHex, this.ivHex, this.inputText, this.padding) ?? '[Error]';
          break;
        }
      }
    } catch (error: unknown) {
      const message = error && typeof error === 'object' && !Array.isArray(error) && 'message' in error ? error.message : undefined;
      this.result = '[Exception] ' + String(message);
    }
  }

}