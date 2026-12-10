/* eslint-disable @hosanna-eslint/no-unsafe-number-parsing */
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { TextMeasurementRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/measurements/TextMeasurementRig-generated-struct';
export { TextMeasurementRigViewStruct };
// Note: TextMeasurementRig is exported as a function below (line 428), not from the generated struct
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { MeasurementUtils } from '@hs-src/hosanna-ui/lib/MeasurementUtils';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TextMeasurementRigState extends ViewState {
}

interface TestCase {
  name: string;
  text: string;
  fontSize: number;
  fontWeight?: 'regular' | 'bold';
  italic?: boolean;
  maxWidth?: number;
  numberOfLines?: number;
  lineBreak?: 'word' | 'char' | 'clip';
  hAlign?: 'left' | 'center' | 'right';
}

interface MeasurementResult {
  width: number;
  height: number;
  lineCount: number;
  lineHeight: number;
  ascender: number;
  descender: number;
  capHeight: number;
}

@view('TextMeasurementRig')
export class TextMeasurementRigView extends BaseExampleScreenView<TextMeasurementRigState> {

  private testCases: TestCase[] = [
    // Small font sizes
    {
      name: 'Small Regular - Short Text',
      text: 'Hello World',
      fontSize: 14,
      fontWeight: 'regular',
    },
    {
      name: 'Small Bold - Short Text',
      text: 'Hello World',
      fontSize: 14,
      fontWeight: 'bold',
    },
    {
      name: 'Small Regular - Long Text',
      text: 'This is a longer text sample that will demonstrate how text measurement works with small fonts and longer content.',
      fontSize: 14,
      fontWeight: 'regular',
      maxWidth: 400,
    },
    // Medium font sizes
    {
      name: 'Medium Regular - Short Text',
      text: 'Hello World',
      fontSize: 24,
      fontWeight: 'regular',
    },
    {
      name: 'Medium Bold - Short Text',
      text: 'Hello World',
      fontSize: 24,
      fontWeight: 'bold',
    },
    {
      name: 'Medium Regular - Long Text Unconstrained',
      text: 'This is a longer text sample that will demonstrate how text measurement works with medium fonts and longer content without width constraints.',
      fontSize: 24,
      fontWeight: 'regular',
    },
    {
      name: 'Medium Regular - Long Text Constrained 200',
      text: 'This is a longer text sample that will demonstrate how text measurement works with medium fonts and longer content.',
      fontSize: 24,
      fontWeight: 'regular',
      maxWidth: 200,
    },
    {
      name: 'Medium Regular - Long Text Constrained 400',
      text: 'This is a longer text sample that will demonstrate how text measurement works with medium fonts and longer content.',
      fontSize: 24,
      fontWeight: 'regular',
      maxWidth: 400,
    },
    {
      name: 'Medium Regular - Long Text Constrained 600',
      text: 'This is a longer text sample that will demonstrate how text measurement works with medium fonts and longer content.',
      fontSize: 24,
      fontWeight: 'regular',
      maxWidth: 600,
    },
    // Large font sizes
    {
      name: 'Large Regular - Short Text',
      text: 'Hello World',
      fontSize: 33,
      fontWeight: 'regular',
    },
    {
      name: 'Large Bold - Short Text',
      text: 'Hello World',
      fontSize: 33,
      fontWeight: 'bold',
    },
    {
      name: 'Large Regular - Long Text Constrained 400',
      text: 'This is a longer text sample that will demonstrate how text measurement works with large fonts and longer content.',
      fontSize: 33,
      fontWeight: 'regular',
      maxWidth: 400,
    },
    {
      name: 'Large Regular - Long Text Constrained 600',
      text: 'This is a longer text sample that will demonstrate how text measurement works with large fonts and longer content.',
      fontSize: 33,
      fontWeight: 'regular',
      maxWidth: 600,
    },
    // Extra large font sizes
    {
      name: 'Extra Large Regular - Short Text',
      text: 'Hello World',
      fontSize: 48,
      fontWeight: 'regular',
    },
    {
      name: 'Extra Large Bold - Short Text',
      text: 'Hello World',
      fontSize: 48,
      fontWeight: 'bold',
    },
    {
      name: 'Extra Large Regular - Long Text Constrained 600',
      text: 'This is a longer text sample that will demonstrate how text measurement works with extra large fonts and longer content.',
      fontSize: 48,
      fontWeight: 'regular',
      maxWidth: 600,
    },
    // Single line vs multi-line
    {
      name: 'Single Line - No Wrapping',
      text: 'This is a single line of text that should not wrap.',
      fontSize: 24,
      fontWeight: 'regular',
      numberOfLines: 1,
      lineBreak: 'clip',
    },
    {
      name: 'Multi-Line - 2 Lines Max',
      text: 'This is a longer text sample that will wrap to multiple lines. It should be constrained to a maximum of two lines.',
      fontSize: 24,
      fontWeight: 'regular',
      maxWidth: 400,
      numberOfLines: 2,
    },
    {
      name: 'Multi-Line - 3 Lines Max',
      text: 'This is a longer text sample that will wrap to multiple lines. It should be constrained to a maximum of three lines and demonstrate proper line breaking behavior.',
      fontSize: 24,
      fontWeight: 'regular',
      maxWidth: 400,
      numberOfLines: 3,
    },
    // Line break modes
    {
      name: 'Word Break Mode',
      text: 'This is a longer text sample that will demonstrate word breaking behavior when constrained.',
      fontSize: 24,
      fontWeight: 'regular',
      maxWidth: 300,
      lineBreak: 'word',
    },
    {
      name: 'Char Break Mode',
      text: 'This is a longer text sample that will demonstrate character breaking behavior when constrained.',
      fontSize: 24,
      fontWeight: 'regular',
      maxWidth: 300,
      lineBreak: 'char',
    },
    {
      name: 'Clip Break Mode',
      text: 'This is a longer text sample that will demonstrate clipping behavior when constrained.',
      fontSize: 24,
      fontWeight: 'regular',
      maxWidth: 300,
      lineBreak: 'clip',
      numberOfLines: 1,
    },
    // Alignment
    {
      name: 'Left Aligned',
      text: 'This text is left aligned.',
      fontSize: 24,
      fontWeight: 'regular',
      maxWidth: 400,
      hAlign: 'left',
    },
    {
      name: 'Center Aligned',
      text: 'This text is center aligned.',
      fontSize: 24,
      fontWeight: 'regular',
      maxWidth: 400,
      hAlign: 'center',
    },
    {
      name: 'Right Aligned',
      text: 'This text is right aligned.',
      fontSize: 24,
      fontWeight: 'regular',
      maxWidth: 400,
      hAlign: 'right',
    },
    // Italic
    {
      name: 'Italic Regular',
      text: 'This is italic text.',
      fontSize: 24,
      fontWeight: 'regular',
      italic: true,
    },
    {
      name: 'Italic Bold',
      text: 'This is bold italic text.',
      fontSize: 24,
      fontWeight: 'bold',
      italic: true,
    },
  ];

  private executeMeasurement(testCase: TestCase): MeasurementResult | null {
    try {
      const utils = AppUtils.resolve<MeasurementUtils>('measurementUtils');
      const weightLabel = testCase.fontWeight === 'bold' ? 'Bold' : 'Regular';
      const fontKey = `${weightLabel},${testCase.fontSize}`;
      const size = utils.getTextSize({
        text: testCase.text,
        fontKey,
        fontStyleKey: '',
        wrap: !!testCase.maxWidth,
        maxLines: testCase.numberOfLines ?? 0,
        numLines: 0,
        size: [testCase.maxWidth ?? 0, 0],
        lineSpacing: 0,
        monospacedDigits: false,
      });
      return {
        width: size.width,
        height: size.height,
        lineCount: 0,
        lineHeight: testCase.fontSize,
        ascender: 0,
        descender: 0,
        capHeight: 0,
      };
    } catch (error) {
      console.error(`[TextMeasurement] Error measuring text for "${testCase.name}":`, error);
      return null;
    }
  }

  private formatMeasurementLog(testCase: TestCase, result: MeasurementResult | null): void {
    if (!result) {
      console.info(`[TextMeasurement] ${testCase.name}: MEASUREMENT FAILED`);
      return;
    }

    const params = [
      `fontSize=${testCase.fontSize}`,
      testCase.fontWeight ? `fontWeight=${testCase.fontWeight}` : '',
      testCase.italic ? 'italic=true' : '',
      testCase.maxWidth !== undefined ? `maxWidth=${testCase.maxWidth}` : '',
      testCase.numberOfLines !== undefined ? `numberOfLines=${testCase.numberOfLines}` : '',
      testCase.lineBreak ? `lineBreak=${testCase.lineBreak}` : '',
      testCase.hAlign ? `hAlign=${testCase.hAlign}` : '',
    ].filter(Boolean).join(' ');

    const textPreview = testCase.text.length > 50
      ? testCase.text.substring(0, 50) + '...'
      : testCase.text;

    // hs:disable-next-line HS-1105
    console.info(
      `[TextMeasurement] ${testCase.name} | ${params} | text="${textPreview}" -> ` +
      `width=${result.width} height=${result.height} lineCount=${result.lineCount} ` +
      `lineHeight=${result.lineHeight.toFixed(2)} ascender=${result.ascender.toFixed(2)} ` +
      `descender=${result.descender.toFixed(2)} capHeight=${result.capHeight.toFixed(2)}`
    );
  }

  private createTestCaseViews(): ViewStruct<ViewState>[] {
    const views: ViewStruct<ViewState>[] = [
      Label({
        text: 'Text Measurement Diagnostic Rig',
        fontKey: 'Medium,32',
        color: '#ffffff',
      }),
      Label({
        text: 'Measurement results are displayed below and logged to console.',
        fontKey: 'Medium,20',
        color: '#cccccc',
        wrap: true,
        width: 1800,
      }),
    ];

    for (const testCase of this.testCases) {
      const result = this.executeMeasurement(testCase);
      this.formatMeasurementLog(testCase, result);

      // Header label
      views.push(
        Label({
          text: `━━━ ${testCase.name} ━━━`,
          fontKey: 'Medium,24',
          color: '#00ff00',
        })
      );

      // Input parameters
      const params = [
        `Font: ${testCase.fontSize}pt ${testCase.fontWeight || 'regular'}${testCase.italic ? ' italic' : ''}`,
        testCase.maxWidth !== undefined ? `Max Width: ${testCase.maxWidth}` : 'Max Width: unconstrained',
        testCase.numberOfLines !== undefined ? `Max Lines: ${testCase.numberOfLines}` : '',
        testCase.lineBreak ? `Line Break: ${testCase.lineBreak}` : '',
        testCase.hAlign ? `Align: ${testCase.hAlign}` : '',
      ].filter(Boolean);

      views.push(
        Label({
          text: `Input: ${params.join(' | ')}`,
          fontKey: 'Medium,18',
          color: '#ffff00',
          wrap: true,
          width: 1800,
        })
      );

      // Measurement results
      if (result) {
        views.push(
          Label({
            text: `Results: width=${result.width} height=${result.height} lines=${result.lineCount} ` +
            // hs:disable-next-line HS-1105
              `lineHeight=${result.lineHeight.toFixed(1)} asc=${result.ascender.toFixed(1)} ` +
            // hs:disable-next-line HS-1105
              `desc=${result.descender.toFixed(1)} cap=${result.capHeight.toFixed(1)}`,
            fontKey: 'Medium,18',
            color: '#00ffff',
            wrap: true,
            width: 1800,
          })
        );
      } else {
        views.push(
          Label({
            text: 'Results: MEASUREMENT FAILED',
            fontKey: 'Medium,18',
            color: '#ff0000',
          })
        );
      }

      // Actual rendered text (for visual verification)
      // Construct fontKey with weight: "Regular,24" or "Bold,24"
      const weightLabel = testCase.fontWeight === 'bold' ? 'Bold' : 'Regular';
      const fontKey = `${weightLabel},${testCase.fontSize}`;

      views.push(
        Label({
          text: `Sample: "${testCase.text}"`,
          fontKey: fontKey,
          color: '#ffffff',
          wrap: true,
          width: testCase.maxWidth || 1800,
          maxLines: testCase.numberOfLines || 0,
          horizontalAlignment: testCase.hAlign === 'center' ? 1 : testCase.hAlign === 'right' ? 2 : 0,
        })
      );

      // Spacer
      views.push(
        Label({
          text: '',
          fontKey: 'Medium,12',
          height: 20,
        })
      );
    }

    return views;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    // Create all the test case views - this executes measurements
    const testCaseViews = this.createTestCaseViews();

    return [
      Rectangle({
        width: 1920,
        height: 1080,
        color: '#000000',
      }),
      VGroup(testCaseViews)
        .itemSpacing(8)
        .translation([50, 50]),
    ];
  }

  // Public method to get views for use in ExampleSpringboard
  public getViewsForSpringboard(): ViewStruct<ViewState>[] {
    // Create all the test case views - this executes measurements
    const testCaseViews = this.createTestCaseViews();

    return [
      Rectangle({
        width: 1920,
        height: 1080,
        color: '#000000',
      }),
      VGroup(testCaseViews)
        .itemSpacing(8)
        .translation([50, 50]),
    ];
  }
}

// Export a function that creates the view struct for use in ExampleSpringboard
// The generated struct would normally handle this, but we'll create it manually
export function TextMeasurementRig(): ViewStruct<ViewState> {
  // Create the view instance - this initializes the view
  const viewInstance = new TextMeasurementRigView();
  // Get the views array which includes Rectangle background and VGroup with content
  const views = viewInstance.getViewsForSpringboard();
  // Return a VGroup that contains both the background and content VGroup
  // This matches the pattern used by other rigs
  return VGroup(views).itemSpacing(0);
}
