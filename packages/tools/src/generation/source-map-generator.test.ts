import { describe, it, expect } from 'vitest';
import { generateSourceMapMappings } from './source-map-generator';
import { SourceMapConsumer } from 'source-map';

// Mock IR structure for testing
interface MockViewIR {
  viewName: string;
  className: string;
  isAggregate: boolean;
  importFileName: string;
  stateFields: Array<{
    name: string;
    type: string;
    sourceLocation: { line: number; column: number };
  }>;
  classDeclarationLocation: { line: number; column: number };
  usedImports: Map<string, any>;
  exportedTypes: Set<string>;
  typeParams: string[];
  sourceAbsPath: string;
}

describe('source-map-generator.generateSourceMapMappings', () => {
  describe('Source map regression tests - Button component', () => {
    // This is the exact .d.ts content generated for the Button component
    const buttonDts = `/* eslint-disable */
/* AUTO-GENERATED TYPES ONLY for editor UX */
import { ViewStruct, ViewState } from "@hs-src/hosanna-ui/views/lib/view-api";
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewEventHandler } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ButtonEvent } from '@hs-src/hosanna-ui/views/controls/Button';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface ButtonState extends ViewState {
    text?: string;
    isActive?: boolean;
    isSelected?: boolean;
    collapsed?: boolean;
    expandOnFocus?: boolean;
    iconUri?: string;
    color?: string;
    backgroundColor?: string;
    iconColor?: string;
    titleFontKey?: string;
    width?: number;
    height?: number;
    iconStyleKey?: string;
    isFocused?: boolean;
    onClick?: ViewEventHandler<ButtonEvent>;
    backgroundUri?: string;
    labelOpacity?: number;
}

export class ButtonViewStruct<T extends ButtonState = ButtonState, R extends ISGNGroup = ISGNGroup> extends ViewStruct<ButtonState> {
  __viewClassName: "ButtonView";
  text(text: string): this;
  isActive(isActive: boolean): this;
  isSelected(isSelected: boolean): this;
  collapsed(collapsed: boolean): this;
  expandOnFocus(expandOnFocus: boolean): this;
  iconUri(iconUri: string): this;
  color(color: string): this;
  backgroundColor(backgroundColor: string): this;
  iconColor(iconColor: string): this;
  titleFontKey(titleFontKey: string): this;
  width(width: number): this;
  height(height: number): this;
  iconStyleKey(iconStyleKey: string): this;
  isFocused(isFocused: boolean): this;
  onClick(onClick: ViewEventHandler<ButtonEvent>): this;
  backgroundUri(backgroundUri: string): this;
  labelOpacity(labelOpacity: number): this;
  createHosannaView(): any;
}

export function Button(state?: ButtonState): ButtonViewStruct;

export { ButtonViewStruct as ButtonStruct };`;

    // Mock IR based on the actual Button component
    const buttonIR: MockViewIR = {
      viewName: 'Button',
      className: 'ButtonView',
      isAggregate: false,
      importFileName: 'Button',
      stateFields: [
        { name: 'text', type: 'string', sourceLocation: { line: 48, column: 10 } },
        { name: 'isActive', type: 'boolean', sourceLocation: { line: 50, column: 10 } },
        { name: 'isSelected', type: 'boolean', sourceLocation: { line: 52, column: 10 } },
        { name: 'collapsed', type: 'boolean', sourceLocation: { line: 54, column: 10 } },
        { name: 'expandOnFocus', type: 'boolean', sourceLocation: { line: 56, column: 10 } },
        { name: 'iconUri', type: 'string', sourceLocation: { line: 58, column: 10 } },
        { name: 'color', type: 'string', sourceLocation: { line: 60, column: 10 } },
        { name: 'backgroundColor', type: 'string', sourceLocation: { line: 62, column: 10 } },
        { name: 'iconColor', type: 'string', sourceLocation: { line: 64, column: 10 } },
        { name: 'titleFontKey', type: 'string', sourceLocation: { line: 66, column: 10 } },
        { name: 'width', type: 'number', sourceLocation: { line: 68, column: 10 } },
        { name: 'height', type: 'number', sourceLocation: { line: 70, column: 10 } },
        { name: 'iconStyleKey', type: 'string', sourceLocation: { line: 72, column: 10 } },
        { name: 'isFocused', type: 'boolean', sourceLocation: { line: 74, column: 10 } },
        { name: 'onClick', type: 'ViewEventHandler<ButtonEvent>', sourceLocation: { line: 76, column: 10 } },
        { name: 'backgroundUri', type: 'string', sourceLocation: { line: 78, column: 10 } },
        { name: 'labelOpacity', type: 'number', sourceLocation: { line: 79, column: 3 } }
      ],
      classDeclarationLocation: { line: 46, column: 1 },
      usedImports: new Map(),
      exportedTypes: new Set(),
      typeParams: [],
      sourceAbsPath: '/workspace/hosanna-ui/src/hosanna-ui/views/controls/Button.ts'
    };

    it('generates correct source map names array for Button - REGRESSION TEST', () => {
      const result = generateSourceMapMappings(buttonIR, buttonDts);

      // This is the CRITICAL regression test - the names array MUST be in this exact order
      expect(result.names).toEqual([
        "Button",           // Function name MUST be first
        "text",
        "isActive",
        "isSelected",
        "collapsed",
        "expandOnFocus",
        "iconUri",
        "color",
        "backgroundColor",
        "iconColor",
        "titleFontKey",
        "width",
        "height",
        "iconStyleKey",
        "isFocused",
        "onClick",
        "backgroundUri",
        "labelOpacity"
      ]);
    });

    it('Button function navigates to class declaration - REGRESSION TEST', async () => {
      const result = generateSourceMapMappings(buttonIR, buttonDts);
      const consumer = await new SourceMapConsumer({
        version: 3,
        file: 'Button-generated-struct.d.ts',
        sourceRoot: '',
        sources: [buttonIR.sourceAbsPath],
        names: result.names,
        mappings: result.mappings
      });

      // Find the line with "export function Button(" in the generated .d.ts
      const dtsLines = buttonDts.split('\n');
      const functionLineIndex = dtsLines.findIndex(line => line.includes('export function Button('));

      expect(functionLineIndex).toBeGreaterThan(-1);

      // The function name "Button" should map to the class declaration location
      const mapping = consumer.originalPositionFor({
        line: functionLineIndex + 1, // 1-indexed
        column: dtsLines[functionLineIndex].indexOf('Button(')
      });

      expect(mapping.line).toBe(buttonIR.classDeclarationLocation.line);
      expect(mapping.column).toBe(buttonIR.classDeclarationLocation.column);
      expect(mapping.source).toBe(buttonIR.sourceAbsPath);

      consumer.destroy();
    });

    it('Button.text() method navigates to original text field - REGRESSION TEST', async () => {
      const result = generateSourceMapMappings(buttonIR, buttonDts);
      const consumer = await new SourceMapConsumer({
        version: 3,
        file: 'Button-generated-struct.d.ts',
        sourceRoot: '',
        sources: [buttonIR.sourceAbsPath],
        names: result.names,
        mappings: result.mappings
      });

      // Find the line with "text(text: string): this;" in the generated .d.ts
      const dtsLines = buttonDts.split('\n');
      const methodLineIndex = dtsLines.findIndex(line => line.includes('text(text: string): this;'));

      expect(methodLineIndex).toBeGreaterThan(-1);

      // The method "text" should map to the original field location
      const mapping = consumer.originalPositionFor({
        line: methodLineIndex + 1, // 1-indexed
        column: dtsLines[methodLineIndex].indexOf('text(')
      });

      const textField = buttonIR.stateFields.find(f => f.name === 'text');
      expect(textField).toBeDefined();
      expect(mapping.line).toBe(textField!.sourceLocation.line);
      expect(mapping.column).toBe(textField!.sourceLocation.column);
      expect(mapping.source).toBe(buttonIR.sourceAbsPath);

      consumer.destroy();
    });

    it('Button.onClick() method navigates to original onClick field - REGRESSION TEST', async () => {
      const result = generateSourceMapMappings(buttonIR, buttonDts);
      const consumer = await new SourceMapConsumer({
        version: 3,
        file: 'Button-generated-struct.d.ts',
        sourceRoot: '',
        sources: [buttonIR.sourceAbsPath],
        names: result.names,
        mappings: result.mappings
      });

      // Find the line with "onClick(onClick: ViewEventHandler<ButtonEvent>): this;" in the generated .d.ts
      const dtsLines = buttonDts.split('\n');
      const methodLineIndex = dtsLines.findIndex(line => line.includes('onClick(onClick: ViewEventHandler<ButtonEvent>): this;'));

      expect(methodLineIndex).toBeGreaterThan(-1);

      // The method "onClick" should map to the original field location
      const mapping = consumer.originalPositionFor({
        line: methodLineIndex + 1, // 1-indexed
        column: dtsLines[methodLineIndex].indexOf('onClick(')
      });

      const onClickField = buttonIR.stateFields.find(f => f.name === 'onClick');
      expect(onClickField).toBeDefined();
      expect(mapping.line).toBe(onClickField!.sourceLocation.line);
      expect(mapping.column).toBe(onClickField!.sourceLocation.column);
      expect(mapping.source).toBe(buttonIR.sourceAbsPath);

      consumer.destroy();
    });

    it('generates valid source map structure for Button', () => {
      const result = generateSourceMapMappings(buttonIR, buttonDts);

      expect(result).toHaveProperty('mappings');
      expect(result).toHaveProperty('names');
      expect(typeof result.mappings).toBe('string');
      expect(Array.isArray(result.names)).toBe(true);
      expect(result.names.length).toBe(18); // 1 function + 17 fields
      expect(result.mappings.length).toBeGreaterThan(0);
    });

    it('ensures mappings string is valid VLQ encoding', () => {
      const result = generateSourceMapMappings(buttonIR, buttonDts);

      // Basic validation that it's not empty and contains valid VLQ characters
      expect(result.mappings).toMatch(/^[A-Za-z0-9+/;,]+$/);
    });
  });

  describe('Source map regression tests - Label component', () => {
    // This is the exact .d.ts content generated for the Label component
    const labelDts = `/* eslint-disable */
/* AUTO-GENERATED TYPES ONLY for editor UX */
import { ViewStruct, ViewState } from "@hs-src/hosanna-ui/views/lib/view-api";
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ISGNLabel, SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface LabelState extends ViewState {
    text?: string;
    color?: string;
    ellipsisText?: string;
    ellipsizeOnBoundary?: boolean;
    horizontalAlignment?: SGHorizontalAlignment;
    maxLines?: number;
    numLines?: number;
    verticalAlignment?: SGVerticalAlignment;
    wordBreakChars?: string;
    wrap?: boolean;
    displayPartialLines?: boolean;
    leadingEllipsis?: boolean;
    lineSpacing?: number;
    truncateOnDelimiter?: string;
    fontKey?: string;
    fontStyleKey?: string;
}

export class LabelViewStruct<T extends LabelState = LabelState, R extends ISGNLabel = ISGNLabel> extends ViewStruct<LabelState> {
  __viewClassName: "LabelView";
  text(text: string): this;
  color(color: string): this;
  ellipsisText(ellipsisText: string): this;
  ellipsizeOnBoundary(ellipsizeOnBoundary: boolean): this;
  horizontalAlignment(horizontalAlignment: SGHorizontalAlignment): this;
  maxLines(maxLines: number): this;
  numLines(numLines: number): this;
  verticalAlignment(verticalAlignment: SGVerticalAlignment): this;
  wordBreakChars(wordBreakChars: string): this;
  wrap(wrap: boolean): this;
  displayPartialLines(displayPartialLines: boolean): this;
  leadingEllipsis(leadingEllipsis: boolean): this;
  lineSpacing(lineSpacing: number): this;
  truncateOnDelimiter(truncateOnDelimiter: string): this;
  fontKey(fontKey: string): this;
  fontStyleKey(fontStyleKey: string): this;
  createHosannaView(): any;
}

export function Label(state?: LabelState): LabelViewStruct;

export { LabelViewStruct as LabelStruct };`;

    const labelIR: MockViewIR = {
      viewName: 'Label',
      className: 'LabelView',
      isAggregate: false,
      importFileName: 'Label',
      stateFields: [
        { name: 'text', type: 'string', sourceLocation: { line: 26, column: 9 } },
        { name: 'color', type: 'string', sourceLocation: { line: 27, column: 9 } },
        { name: 'ellipsisText', type: 'string', sourceLocation: { line: 29, column: 9 } },
        { name: 'ellipsizeOnBoundary', type: 'boolean', sourceLocation: { line: 31, column: 9 } },
        { name: 'horizontalAlignment', type: 'SGHorizontalAlignment', sourceLocation: { line: 33, column: 9 } },
        { name: 'maxLines', type: 'number', sourceLocation: { line: 35, column: 9 } },
        { name: 'numLines', type: 'number', sourceLocation: { line: 37, column: 9 } },
        { name: 'verticalAlignment', type: 'SGVerticalAlignment', sourceLocation: { line: 39, column: 9 } },
        { name: 'wordBreakChars', type: 'string', sourceLocation: { line: 41, column: 9 } },
        { name: 'wrap', type: 'boolean', sourceLocation: { line: 43, column: 9 } },
        { name: 'displayPartialLines', type: 'boolean', sourceLocation: { line: 45, column: 9 } },
        { name: 'leadingEllipsis', type: 'boolean', sourceLocation: { line: 47, column: 9 } },
        { name: 'lineSpacing', type: 'number', sourceLocation: { line: 49, column: 9 } },
        { name: 'truncateOnDelimiter', type: 'string', sourceLocation: { line: 51, column: 9 } },
        { name: 'fontKey', type: 'string', sourceLocation: { line: 53, column: 9 } },
        { name: 'fontStyleKey', type: 'string', sourceLocation: { line: 55, column: 9 } }
      ],
      classDeclarationLocation: { line: 25, column: 1 },
      usedImports: new Map(),
      exportedTypes: new Set(),
      typeParams: [],
      sourceAbsPath: '/workspace/hosanna-ui/src/hosanna-ui/views/primitives/Label.ts'
    };

    it('generates correct source map names array for Label - REGRESSION TEST', () => {
      const result = generateSourceMapMappings(labelIR, labelDts);

      expect(result.names).toEqual([
        "Label",              // Function name MUST be first
        "text",
        "color",
        "ellipsisText",
        "ellipsizeOnBoundary",
        "horizontalAlignment",
        "maxLines",
        "numLines",
        "verticalAlignment",
        "wordBreakChars",
        "wrap",
        "displayPartialLines",
        "leadingEllipsis",
        "lineSpacing",
        "truncateOnDelimiter",
        "fontKey",
        "fontStyleKey"
      ]);
    });

    it('Label function navigates to class declaration - REGRESSION TEST', async () => {
      const result = generateSourceMapMappings(labelIR, labelDts);
      const consumer = await new SourceMapConsumer({
        version: 3,
        file: 'Label-generated-struct.d.ts',
        sourceRoot: '',
        sources: [labelIR.sourceAbsPath],
        names: result.names,
        mappings: result.mappings
      });

      // Find the line with "export function Label(" in the generated .d.ts
      const dtsLines = labelDts.split('\n');
      const functionLineIndex = dtsLines.findIndex(line => line.includes('export function Label('));

      expect(functionLineIndex).toBeGreaterThan(-1);

      // The function name "Label" should map to the class declaration location
      const mapping = consumer.originalPositionFor({
        line: functionLineIndex + 1, // 1-indexed
        column: dtsLines[functionLineIndex].indexOf('Label(')
      });

      expect(mapping.line).toBe(labelIR.classDeclarationLocation.line);
      expect(mapping.column).toBe(labelIR.classDeclarationLocation.column);
      expect(mapping.source).toBe(labelIR.sourceAbsPath);

      consumer.destroy();
    });

    it('Label.text() method navigates to original text field - REGRESSION TEST', async () => {
      const result = generateSourceMapMappings(labelIR, labelDts);
      const consumer = await new SourceMapConsumer({
        version: 3,
        file: 'Label-generated-struct.d.ts',
        sourceRoot: '',
        sources: [labelIR.sourceAbsPath],
        names: result.names,
        mappings: result.mappings
      });

      // Find the line with "text(text: string): this;" in the generated .d.ts
      const dtsLines = labelDts.split('\n');
      const methodLineIndex = dtsLines.findIndex(line => line.includes('text(text: string): this;'));

      expect(methodLineIndex).toBeGreaterThan(-1);

      // The method "text" should map to the original field location
      const mapping = consumer.originalPositionFor({
        line: methodLineIndex + 1, // 1-indexed
        column: dtsLines[methodLineIndex].indexOf('text(')
      });

      const textField = labelIR.stateFields.find(f => f.name === 'text');
      expect(textField).toBeDefined();
      expect(mapping.line).toBe(textField!.sourceLocation.line);
      expect(mapping.column).toBe(textField!.sourceLocation.column);
      expect(mapping.source).toBe(labelIR.sourceAbsPath);

      consumer.destroy();
    });

    it('Label.fontKey() method navigates to original fontKey field - REGRESSION TEST', async () => {
      const result = generateSourceMapMappings(labelIR, labelDts);
      const consumer = await new SourceMapConsumer({
        version: 3,
        file: 'Label-generated-struct.d.ts',
        sourceRoot: '',
        sources: [labelIR.sourceAbsPath],
        names: result.names,
        mappings: result.mappings
      });

      // Find the line with "fontKey(fontKey: string): this;" in the generated .d.ts
      const dtsLines = labelDts.split('\n');
      const methodLineIndex = dtsLines.findIndex(line => line.includes('fontKey(fontKey: string): this;'));

      expect(methodLineIndex).toBeGreaterThan(-1);

      // The method "fontKey" should map to the original field location
      const mapping = consumer.originalPositionFor({
        line: methodLineIndex + 1, // 1-indexed
        column: dtsLines[methodLineIndex].indexOf('fontKey(')
      });

      const fontKeyField = labelIR.stateFields.find(f => f.name === 'fontKey');
      expect(fontKeyField).toBeDefined();
      expect(mapping.line).toBe(fontKeyField!.sourceLocation.line);
      expect(mapping.column).toBe(fontKeyField!.sourceLocation.column);
      expect(mapping.source).toBe(labelIR.sourceAbsPath);

      consumer.destroy();
    });
  });

  describe('Source map regression tests - Image component', () => {
    // This is the exact .d.ts content generated for the Image component
    const imageDts = `/* eslint-disable */
/* AUTO-GENERATED TYPES ONLY for editor UX */
import { ViewStruct, ViewState } from "@hs-src/hosanna-ui/views/lib/view-api";
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewEventHandler } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ISGNPoster, SGImageLoadDisplayMode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface ImageEvent extends ViewEvent<ImageView> {
  status: SGImageLoadStatus;
}

export interface ImageState extends ViewState {
    color?: string;
    imageUri?: string;
    loadingBitmapOpacity?: number;
    loadingBitmapUri?: string;
    failedBitmapOpacity?: number;
    failedBitmapUri?: string;
    onLoadStatusChange?: ViewEventHandler<ImageEvent>;
    loadDisplayMode?: SGImageLoadDisplayMode;
}

export class ImageViewStruct<T extends ImageState = ImageState, R extends ISGNPoster = ISGNPoster> extends ViewStruct<ImageState> {
  __viewClassName: "ImageView";
  color(color: string): this;
  imageUri(imageUri: string): this;
  loadingBitmapOpacity(loadingBitmapOpacity: number): this;
  loadingBitmapUri(loadingBitmapUri: string): this;
  failedBitmapOpacity(failedBitmapOpacity: number): this;
  failedBitmapUri(failedBitmapUri: string): this;
  onLoadStatusChange(onLoadStatusChange: ViewEventHandler<ImageEvent>): this;
  loadDisplayMode(loadDisplayMode: SGImageLoadDisplayMode): this;
  createHosannaView(): any;
}

export function Image(state?: ImageState): ImageViewStruct;

export { ImageViewStruct as ImageStruct };`;

    const imageIR: MockViewIR = {
      viewName: 'Image',
      className: 'ImageView',
      isAggregate: false,
      importFileName: 'Image',
      stateFields: [
        { name: 'color', type: 'string', sourceLocation: { line: 42, column: 9 } },
        { name: 'imageUri', type: 'string', sourceLocation: { line: 44, column: 9 } },
        { name: 'loadingBitmapOpacity', type: 'number', sourceLocation: { line: 46, column: 9 } },
        { name: 'loadingBitmapUri', type: 'string', sourceLocation: { line: 47, column: 9 } },
        { name: 'failedBitmapOpacity', type: 'number', sourceLocation: { line: 49, column: 9 } },
        { name: 'failedBitmapUri', type: 'string', sourceLocation: { line: 50, column: 9 } },
        { name: 'onLoadStatusChange', type: 'ViewEventHandler<ImageEvent>', sourceLocation: { line: 53, column: 9 } },
        { name: 'loadDisplayMode', type: 'SGImageLoadDisplayMode', sourceLocation: { line: 55, column: 9 } }
      ],
      classDeclarationLocation: { line: 41, column: 1 },
      usedImports: new Map(),
      exportedTypes: new Set(),
      typeParams: [],
      sourceAbsPath: '/workspace/hosanna-ui/src/hosanna-ui/views/primitives/Image.ts'
    };

    it('generates correct source map names array for Image - REGRESSION TEST', () => {
      const result = generateSourceMapMappings(imageIR, imageDts);

      expect(result.names).toEqual([
        "Image",                   // Function name MUST be first
        "color",
        "imageUri",
        "loadingBitmapOpacity",
        "loadingBitmapUri",
        "failedBitmapOpacity",
        "failedBitmapUri",
        "onLoadStatusChange",
        "loadDisplayMode"
      ]);
    });

    it('Image function navigates to class declaration - REGRESSION TEST', async () => {
      const result = generateSourceMapMappings(imageIR, imageDts);
      const consumer = await new SourceMapConsumer({
        version: 3,
        file: 'Image-generated-struct.d.ts',
        sourceRoot: '',
        sources: [imageIR.sourceAbsPath],
        names: result.names,
        mappings: result.mappings
      });

      // Find the line with "export function Image(" in the generated .d.ts
      const dtsLines = imageDts.split('\n');
      const functionLineIndex = dtsLines.findIndex(line => line.includes('export function Image('));

      expect(functionLineIndex).toBeGreaterThan(-1);

      // The function name "Image" should map to the class declaration location
      const mapping = consumer.originalPositionFor({
        line: functionLineIndex + 1, // 1-indexed
        column: dtsLines[functionLineIndex].indexOf('Image(')
      });

      expect(mapping.line).toBe(imageIR.classDeclarationLocation.line);
      expect(mapping.column).toBe(imageIR.classDeclarationLocation.column);
      expect(mapping.source).toBe(imageIR.sourceAbsPath);

      consumer.destroy();
    });

    it('Image.color() method navigates to original color field - REGRESSION TEST', async () => {
      const result = generateSourceMapMappings(imageIR, imageDts);
      const consumer = await new SourceMapConsumer({
        version: 3,
        file: 'Image-generated-struct.d.ts',
        sourceRoot: '',
        sources: [imageIR.sourceAbsPath],
        names: result.names,
        mappings: result.mappings
      });

      // Find the line with "color(color: string): this;" in the generated .d.ts
      const dtsLines = imageDts.split('\n');
      const methodLineIndex = dtsLines.findIndex(line => line.includes('color(color: string): this;'));

      expect(methodLineIndex).toBeGreaterThan(-1);

      // The method "color" should map to the original field location
      const mapping = consumer.originalPositionFor({
        line: methodLineIndex + 1, // 1-indexed
        column: dtsLines[methodLineIndex].indexOf('color(')
      });

      const colorField = imageIR.stateFields.find(f => f.name === 'color');
      expect(colorField).toBeDefined();
      expect(mapping.line).toBe(colorField!.sourceLocation.line);
      expect(mapping.column).toBe(colorField!.sourceLocation.column);
      expect(mapping.source).toBe(imageIR.sourceAbsPath);

      consumer.destroy();
    });

    it('Image.imageUri() method navigates to original imageUri field - REGRESSION TEST', async () => {
      const result = generateSourceMapMappings(imageIR, imageDts);
      const consumer = await new SourceMapConsumer({
        version: 3,
        file: 'Image-generated-struct.d.ts',
        sourceRoot: '',
        sources: [imageIR.sourceAbsPath],
        names: result.names,
        mappings: result.mappings
      });

      // Find the line with "imageUri(imageUri: string): this;" in the generated .d.ts
      const dtsLines = imageDts.split('\n');
      const methodLineIndex = dtsLines.findIndex(line => line.includes('imageUri(imageUri: string): this;'));

      expect(methodLineIndex).toBeGreaterThan(-1);

      // The method "imageUri" should map to the original field location
      const mapping = consumer.originalPositionFor({
        line: methodLineIndex + 1, // 1-indexed
        column: dtsLines[methodLineIndex].indexOf('imageUri(')
      });

      const imageUriField = imageIR.stateFields.find(f => f.name === 'imageUri');
      expect(imageUriField).toBeDefined();
      expect(mapping.line).toBe(imageUriField!.sourceLocation.line);
      expect(mapping.column).toBe(imageUriField!.sourceLocation.column);
      expect(mapping.source).toBe(imageIR.sourceAbsPath);

      consumer.destroy();
    });
  });

  describe('Source map ordering and structure validation', () => {
    it('ensures function name appears first in names array', () => {
      const mockIR: MockViewIR = {
        viewName: 'TestView',
        className: 'TestView',
        isAggregate: false,
        importFileName: 'TestView',
        stateFields: [
          { name: 'field1', type: 'string', sourceLocation: { line: 10, column: 5 } },
          { name: 'field2', type: 'number', sourceLocation: { line: 11, column: 5 } }
        ],
        classDeclarationLocation: { line: 5, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/TestView.ts'
      };

      const dts = `export class TestViewViewStruct extends ViewStruct<TestViewState> {
  field1(field1: string): this;
  field2(field2: number): this;
  createHosannaView(): any;
}

export function TestView(state?: TestViewState): TestViewViewStruct;
`;

      const result = generateSourceMapMappings(mockIR, dts);

      // Function name should be first - this is CRITICAL for IDE navigation
      expect(result.names[0]).toBe('TestView');
      expect(result.names).toEqual(['TestView', 'field1', 'field2']);
    });

    it('handles empty state fields gracefully', () => {
      const mockIR: MockViewIR = {
        viewName: 'EmptyView',
        className: 'EmptyView',
        isAggregate: false,
        importFileName: 'EmptyView',
        stateFields: [],
        classDeclarationLocation: { line: 3, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/EmptyView.ts'
      };

      const dts = `export class EmptyViewViewStruct extends ViewStruct<EmptyViewState> {
  createHosannaView(): any;
}

export function EmptyView(state?: EmptyViewState): EmptyViewViewStruct;
`;

      const result = generateSourceMapMappings(mockIR, dts);

      // Should still have the function name
      expect(result.names).toEqual(['EmptyView']);
      expect(result.mappings).toBeTruthy();
    });

    it('maintains consistent source map structure', () => {
      const mockIR: MockViewIR = {
        viewName: 'ConsistentView',
        className: 'ConsistentView',
        isAggregate: false,
        importFileName: 'ConsistentView',
        stateFields: [
          { name: 'prop1', type: 'string', sourceLocation: { line: 8, column: 5 } }
        ],
        classDeclarationLocation: { line: 4, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/ConsistentView.ts'
      };

      const dts = `export class ConsistentViewViewStruct extends ViewStruct<ConsistentViewState> {
  prop1(prop1: string): this;
  createHosannaView(): any;
}

export function ConsistentView(state?: ConsistentViewState): ConsistentViewViewStruct;
`;

      const result = generateSourceMapMappings(mockIR, dts);

      // Names should match the expected order: function first, then methods
      expect(result.names).toEqual(['ConsistentView', 'prop1']);

      // Should have valid mappings
      expect(result.mappings).toBeTruthy();
      expect(typeof result.mappings).toBe('string');
      expect(result.mappings.length).toBeGreaterThan(0);
    });
  });
});
