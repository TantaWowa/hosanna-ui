// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LabelRigCustomFontsViewStruct, LabelRigCustomFonts } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/LabelRigCustomFonts-generated-struct';

export { LabelRigCustomFontsViewStruct, LabelRigCustomFonts };


import { ISGNGroup, ISGNLabel, ISGNRectangle, ISGNFont } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { FontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label, LabelView } from '@hs-src/hosanna-ui/views/primitives/Label';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LabelRigCustomFontsState extends ViewState { }

@view('LabelRigCustomFonts')
export class LabelRigCustomFontsView extends BaseExampleScreenView<LabelRigCustomFontsState> {
  fontManager = new FontManager();
  private sgLabelWithFont?: ISGNLabel;
  private sgLabelNoFont?: ISGNLabel;

  protected override createRenderer(): ISGNGroup {
    return this.createLabels();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      // Left side - LabelView tests
      VGroup([
        Label({
          id: 'directModificationLabel',
          text: 'Test Label WITH fontKey - Click button below to modify font directly',
          width: 800,
          fontKey: 'pkg:/assets/fonts/Poppins-Italic.ttf,24',
        }),
        Button({
          text: 'Test Direct Modification WITH fontKey (LabelView)',
          styleKey: 'controls.Button.primary',
        }).onClick(() => {
          this.testDirectFontModification();
        }),
        Label({
          id: 'noFontKeyLabel',
          text: 'Test Label WITHOUT fontKey - Click button below to modify font directly',
          width: 800,
          // No fontKey set - will use default font
        }),
        Button({
          text: 'Test Direct Modification WITHOUT fontKey (LabelView)',
          styleKey: 'controls.Button.secondary',
        }).onClick(() => {
          this.testDirectFontModificationNoFontKey();
        }),
      ])
        .translation([10, 800])
        .itemSpacing(20)
        .id('leftGroup')
        .nextFocusMap({
          right: 'rightGroup',
        }),
      // Right side - WebSGLabel tests
      VGroup([
        Label({
          id: 'sgLabelDescription',
          text: 'ISGNLabel Direct Tests (renderer level):',
          width: 800,
        }),
        Button({
          text: 'Test Direct Modification WITH font (ISGNLabel)',
          styleKey: 'controls.Button.primary',
        }).onClick(() => {
          this.testSGLabelWithFont();
        }),
        Button({
          text: 'Test Direct Modification WITHOUT font (ISGNLabel)',
          styleKey: 'controls.Button.secondary',
        }).onClick(() => {
          this.testSGLabelNoFont();
        }),
      ])
        .id('rightGroup')
        .translation([1010, 800])
        .itemSpacing(20)
        .nextFocusMap({
          left: 'leftGroup',
        }),
    ];
  }

  /**
   * Test direct font property modification on LabelView WITH fontKey
   * This demonstrates: label.font.uri = 'some-font-uri'; label.font.size = some-font-size;
   */
  private testDirectFontModification(): void {
    const label = this.getSubView<LabelView>('directModificationLabel');
    if (!label) {
      console.error('directModificationLabel not found');
      return;
    }

    console.info('=== Testing WITH fontKey ===');
    console.info('Before: font =', label.font);
    if (label.font) {
      (label.font as ISGNFont).uri = 'pkg:/assets/fonts/Roboto-Medium.ttf';
      (label.font as ISGNFont).size = 48;
      console.info('After: Set uri=Roboto-Medium.ttf, size=48');
      console.info('Expected: Label should re-render with new font');
    }
  }

  /**
   * Test direct font property modification on LabelView WITHOUT fontKey
   * This tests the fix for the bug where resolveFont() replaces the font object
   * and breaks the callback chain when no fontKey is initially set.
   */
  private testDirectFontModificationNoFontKey(): void {
    const label = this.getSubView<LabelView>('noFontKeyLabel');
    if (!label) {
      console.error('noFontKeyLabel not found');
      return;
    }

    console.info('=== Testing WITHOUT fontKey ===');
    // Access the renderer's font since the view's font property is undefined
    const renderer = label.renderer;
    if (!renderer) {
      console.error('Renderer not found');
      return;
    }
    if (!label.font) {
      console.warn('Label.font is undefined');
    }
    console.info('Checking renderer.font');
    console.info('Before: font =', renderer.font);
    const font = renderer.font;
    if (font && typeof font !== 'string' && 'uri' in font && 'size' in font) {
      (font as ISGNFont).uri = 'pkg:/assets/fonts/Montserrat-Black.ttf';
      (font as ISGNFont).size = 36;
      console.info('After: Set uri=Montserrat-Black.ttf, size=36');
      console.info('Expected: Label should re-render with new font (fix applied)');
    } else {
      console.error('Font is not accessible');
    }
  }

  /**
   * Test direct font property modification on ISGNLabel WITH a font set
   * This tests at the renderer level (no LabelView wrapper)
   */
  private testSGLabelWithFont(): void {
    if (!this.sgLabelWithFont) {
      console.error('sgLabelWithFont not found');
      return;
    }

    console.info('=== Testing ISGNLabel WITH font (renderer level) ===');
    const font = this.sgLabelWithFont.font;
    console.info('Before: font =', font);

    if (font && typeof font !== 'string' && 'uri' in font && 'size' in font) {
      console.info('Before: font.uri =', (font as ISGNFont).uri, 'font.size =', (font as ISGNFont).size);
      (font as ISGNFont).uri = 'pkg:/assets/fonts/Roboto-Medium.ttf';
      (font as ISGNFont).size = 48;
      console.info('After: font.uri =', (font as ISGNFont).uri, 'font.size =', (font as ISGNFont).size);
      console.info('Expected: Label should re-render with new font automatically via callback');
    } else {
      console.error('Font is not accessible');
    }
  }

  /**
   * Test direct font property modification on ISGNLabel WITHOUT a font initially set
   * This tests the fix where resolveFont() replaces the font object
   * Tests at the renderer level (no LabelView wrapper)
   */
  private testSGLabelNoFont(): void {
    if (!this.sgLabelNoFont) {
      console.error('sgLabelNoFont not found');
      return;
    }

    console.info('=== Testing ISGNLabel WITHOUT font (renderer level) ===');
    const font = this.sgLabelNoFont.font;
    console.info('Before: font =', font);

    if (font && typeof font !== 'string' && 'uri' in font && 'size' in font) {
      console.info('Before: font.uri =', (font as ISGNFont).uri, 'font.size =', (font as ISGNFont).size);
      (font as ISGNFont).uri = 'pkg:/assets/fonts/Montserrat-Black.ttf';
      (font as ISGNFont).size = 36;
      console.info('After: font.uri =', (font as ISGNFont).uri, 'font.size =', (font as ISGNFont).size);
      console.info('Expected: Label should re-render with new font automatically via callback (fix applied)');
    } else {
      console.error('Font is not accessible');
    }
  }

  createLabels() {
    const rectangle = this.createRectangle();
    const fontKeys = [
      { key: 'font:LargeSystemFont', text: 'valid key' },
      { key: 'font:LargeBoldSystemFont', text: 'valid key' },
      { key: '55', text: 'invalid key' },
      { key: '24', text: 'invalid key' },
      { key: 'pkg:/assets/fonts/Roboto-Medium.ttf,42', text: 'valid key' },
      { key: 'pkg:/assets/fonts/Roboto-Medium.ttf,18', text: 'valid key' },
      { key: 'pkg:/assets/fonts/Montserrat-Black.ttf,40', text: 'valid key' },
      { key: 'pkg:/assets/fonts/Montserrat-Light.ttf,40', text: 'valid key' },
      { key: 'pkg:/assets/fonts/Roboto-Medium.ttf', text: 'invalid key' },
      { key: '', text: 'invalid key' },
      { key: 'pkg:/assets/fonts/Montserrat-Black.ttf', text: 'invalid key' },
      { key: 'pkg:/assets/fonts/Montserrat-Light.ttf', text: 'invalid key' },
    ];

    for (let i = 0; i < fontKeys.length; i++) {
      const { key, text } = fontKeys[i];
      const label = this.createLabel(
        {
          text: `Label ${i} - '${key}' - ${text}`,
          translation: [10, 20 + i * 55],
        },
        key,
      );
      rectangle.appendChild(label);
    }

    const descriptionLabel = this.createLabel(
      {
        text: 'Keys like "font:LargeSystemFont,34" are invalid keys for a system font. Using such a key will result in an error: "Font ... is not registered. Please register the font before using it in WebFontService."',
        translation: [10, 710],
        width: 1000,
        wrap: true,
      },
      'font:MediumSystemFont',
    );
    rectangle.appendChild(descriptionLabel);

    // Create ISGNLabel WITH font for direct testing (using CreateObject for Roku/web compatibility)
    this.sgLabelWithFont = CreateObject<ISGNLabel>('roSGNode', 'Label');
    this.sgLabelWithFont.text = 'ISGNLabel WITH font - Click button below';
    this.sgLabelWithFont.width = 800;
    this.sgLabelWithFont.color = '#000000';
    this.sgLabelWithFont.translation = [1010, 100];
    // Set a font with valid URI using FontManager
    const fontWithUri = this.fontManager.getFontWithKey('pkg:/assets/fonts/Poppins-Italic.ttf,24');
    if (fontWithUri) {
      this.sgLabelWithFont.font = fontWithUri;
    }
    rectangle.appendChild(this.sgLabelWithFont);

    // Create ISGNLabel WITHOUT font for direct testing
    this.sgLabelNoFont = CreateObject<ISGNLabel>('roSGNode', 'Label');
    this.sgLabelNoFont.text = 'ISGNLabel WITHOUT font - Click button below';
    this.sgLabelNoFont.width = 800;
    this.sgLabelNoFont.color = '#000000';
    this.sgLabelNoFont.translation = [1010, 200];
    // No font set - will use default font
    rectangle.appendChild(this.sgLabelNoFont);
    return rectangle;
  }

  createLabel(labelConfig: Partial<ISGNLabel>, fontKey: string) {
    const label = CreateObject<ISGNLabel>('roSGNode', 'Label');
    label.color = '#000000';

    const font = this.fontManager.getFontWithKey(fontKey);
    if (font) label.font = font;
    Object.assign(label, labelConfig);
    return label;
  }

  createRectangle() {
    const rectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    rectangle.color = '#ded4d4';
    rectangle.id = 'testRectangle';
    rectangle.width = 1920;
    rectangle.height = 1080;
    return rectangle;
  }
}
