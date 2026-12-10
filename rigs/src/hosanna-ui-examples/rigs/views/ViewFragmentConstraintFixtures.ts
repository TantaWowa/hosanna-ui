import { ComputedFunctionName, ConstraintFunctionName, ConstraintProperty, IConstraintRule, IViewFragmentDataMap, IViewFragmentStyle } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { createInlineConstraintExpression } from '@hs-src/hosanna-ui/views/lib/utils';
export interface IConstraintRigFixture {
  name: string;
  style: IConstraintRigStyle;
  data: Record<string, unknown>;
}

export interface IConstraintRigStyle extends IViewFragmentStyle {
  _dataMap?: IViewFragmentDataMap;
}

export function createConstraintRigFixtures(): IConstraintRigFixture[] {
  return [
    createPosterOnlyFixture(),
    createStackedTitlesHeroFixture(),
    createPosterAboveTextFixture(),
    createTextAbovePosterFixture(),
    createTextOnTopOfPosterFixture(),
    createPosterRightFixture(),
    createCompactViewportLayoutFixture(),
    createWideFixture(),
    createTallFixture(),
    createBottomRightIconsFixture(),
    createTopRightIconsFixture(),
    createIconsAfterTextFixture(),
    createPosterFixture(),
    createDescriptionFixture(),
    createResponsiveFixture(),
    createAdaptiveTitleCardFixture(),
    createCompactViewportTestFixture(),
    createFluidSizingFixture(),
  ];
}

export function createInlineConstraintRigFixtures(): IConstraintRigFixture[] {
  const fixtures = createConstraintRigFixtures().map((fixture) => cloneConstraintRigFixture(fixture));
  for (const fixture of fixtures) {
    fixture.name = `${fixture.name} inline`;
    inlineConstraintsInFixture(fixture);
  }
  return fixtures;
}

export function createEfficientConstraintRigFixtures(): IConstraintRigFixture[] {
  const fixtures = createConstraintRigFixtures().map((fixture) => cloneConstraintRigFixture(fixture));
  for (const fixture of fixtures) {
    fixture.name = `${fixture.name} efficient`;
    optimizeConstraintPairsInFixture(fixture);
  }
  return fixtures;
}

export function cloneConstraintRigFixture(fixture: IConstraintRigFixture): IConstraintRigFixture {
  return {
    name: fixture.name,
    data: cloneObject(fixture.data),
    style: cloneObject(fixture.style),
  };
}

export function createDefaultConstraint(): IConstraintRule {
  return {
    viewId: 'titleLabel',
    property: ConstraintProperty.X,
    fn: ConstraintFunctionName.Pin,
    args: ['poster', 'left', 'right', 20],
  };
}

function optimizeConstraintPairsInFixture(fixture: IConstraintRigFixture): void {
  const constraints = fixture.style._dataMap?.constraints;
  if (!constraints) return;
  fixture.style._dataMap!.constraints = compactFullCellFillPairs(constraints);
}

function compactFullCellFillPairs(constraints: IConstraintRule[]): IConstraintRule[] {
  const used: boolean[] = [];
  const optimized: IConstraintRule[] = [];
  for (let i = 0; i < constraints.length; i++) {
    if (used[i]) continue;
    const xRule = constraints[i];
    const yIndex = findFullCellFillYPair(constraints, used, i, xRule);
    if (yIndex >= 0) {
      used[yIndex] = true;
      const yRule = constraints[yIndex];
      optimized.push({
        viewId: xRule.viewId,
        property: ConstraintProperty.X,
        fn: ConstraintFunctionName.MatchFrame,
        args: ['cell', xRule.args[4] ?? 0, yRule.args[4] ?? 0, xRule.args[5] ?? 0, yRule.args[5] ?? 0],
        options: xRule.options,
      });
    } else {
      optimized.push(xRule);
    }
  }
  return optimized;
}

function findFullCellFillYPair(constraints: IConstraintRule[], used: boolean[], startIndex: number, xRule: IConstraintRule): number {
  if (!isFullCellFillX(xRule)) return -1;
  for (let i = startIndex + 1; i < constraints.length; i++) {
    if (used[i]) continue;
    const candidate = constraints[i];
    if (candidate.viewId === xRule.viewId && isFullCellFillY(candidate)) {
      return i;
    }
  }
  return -1;
}

function isFullCellFillX(rule: IConstraintRule): boolean {
  return rule.fn === ConstraintFunctionName.FillX &&
    rule.args[0] === 'cell' &&
    rule.args[1] === 'left' &&
    rule.args[2] === 'cell' &&
    rule.args[3] === 'right';
}

function isFullCellFillY(rule: IConstraintRule): boolean {
  return rule.fn === ConstraintFunctionName.FillY &&
    rule.args[0] === 'cell' &&
    rule.args[1] === 'top' &&
    rule.args[2] === 'cell' &&
    rule.args[3] === 'bottom';
}

function cloneObject<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function inlineConstraintsInFixture(fixture: IConstraintRigFixture): void {
  const constraints = fixture.style._dataMap?.constraints;
  if (!constraints) return;
  const baseViews = fixture.style.views.base;
  if (!Array.isArray(baseViews)) return;

  for (let i = 0; i < constraints.length; i++) {
    inlineConstraint(baseViews as Record<string, unknown>[], constraints[i]);
  }

  delete fixture.style._dataMap;
}

function inlineConstraint(baseViews: Record<string, unknown>[], rule: IConstraintRule): void {
  const viewStyle = findViewStyle(baseViews, rule.viewId);
  if (!viewStyle) return;

  const expression = createInlineConstraintExpression(rule);
  if (!expression) return;

  if (rule.fn === ConstraintFunctionName.Inset) {
    setTranslationConstraint(viewStyle, 0, expression);
    return;
  }

  if (rule.property === ConstraintProperty.X) {
    setTranslationConstraint(viewStyle, 0, expression);
  } else if (rule.property === ConstraintProperty.Y) {
    setTranslationConstraint(viewStyle, 1, expression);
  } else {
    viewStyle[rule.property] = expression;
  }
}

function findViewStyle(baseViews: Record<string, unknown>[], viewId: string): Record<string, unknown> | undefined {
  for (const viewStyle of baseViews) {
    if (viewStyle.id === viewId) return viewStyle;
  }
  return undefined;
}

function setTranslationConstraint(viewStyle: Record<string, unknown>, axis: number, expression: string): void {
  const translation = Array.isArray(viewStyle.translation)
    ? [...viewStyle.translation]
    : [0, 0];
  translation[axis] = expression;
  viewStyle.translation = translation;
}

function baseViews() {
  return [
    { id: 'poster', subType: 'Poster', width: 240, height: 135, loadWidth: 240, loadHeight: 135, uri: '${data.imageUrl}', translation: [20, 20] },
    { id: 'titleLabel', subType: 'Label', text: '${data.title}', width: 320, height: 34, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff' },
    { id: 'descriptionBg', subType: 'Rectangle', color: '#14233f', width: 100, height: 60 },
    { id: 'descriptionLabel', subType: 'Label', text: '${data.description}', width: 300, height: 72, fontKey: '~theme.fonts.text-regular-16', color: '#dfe7ff', wrap: true },
    { id: 'icon', subType: 'Rectangle', color: '#f5c84b', width: 28, height: 28 },
    cellBorderView(),
  ];
}

function basicViews() {
  return [
    { id: 'poster', subType: 'Poster', width: 300, height: 169, loadWidth: 300, loadHeight: 169, uri: '${data.imageUrl}', translation: [20, 20] },
    { id: 'titleLabel', subType: 'Label', text: '${data.title}', width: 520, height: 34, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff' },
    { id: 'descriptionLabel', subType: 'Label', text: '${data.description}', width: 520, height: 64, fontKey: '~theme.fonts.text-regular-16', color: '#dfe7ff', wrap: true },
    cellBorderView(),
  ];
}

function iconViews() {
  return [
    { id: 'icon1', subType: 'Rectangle', color: '#f5c84b', width: 28, height: 28 },
    { id: 'icon2', subType: 'Rectangle', color: '#6be675', width: 28, height: 28 },
    { id: 'icon3', subType: 'Rectangle', color: '#6ea8ff', width: 28, height: 28 },
    cellBorderView(),
  ];
}

function textAndIconViews() {
  return [
    { id: 'titleLabel', subType: 'Label', text: '${data.title}', width: 0, height: 34, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff', translation: [24, 24] },
    { id: 'descriptionLabel', subType: 'Label', text: '${data.description}', width: 470, height: 64, fontKey: '~theme.fonts.text-regular-16', color: '#dfe7ff', wrap: true, translation: [24, 70] },
    { id: 'icon1', subType: 'Rectangle', color: '#f5c84b', width: 28, height: 28 },
    { id: 'icon2', subType: 'Rectangle', color: '#6be675', width: 28, height: 28 },
    { id: 'icon3', subType: 'Rectangle', color: '#6ea8ff', width: 28, height: 28 },
    cellBorderView(),
  ];
}

function cellBorderView() {
  return {
    id: 'cellBorder',
    subType: 'Poster',
    uri: 'pkg:/assets/images/focus/border_3_rad_12_all@res.9.png',
    loadSync: true,
    loadDisplayMode: 'scaleToFill',
    blendColor: '#ffffffff',
    width: 10,
    height: 10,
    translation: [0, 0],
  };
}

function cellBorderConstraints(): IConstraintRule[] {
  return [
    { viewId: 'cellBorder', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
    { viewId: 'cellBorder', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0] },
  ];
}

/** 800×450 (16:9) poster flush to cell; three stacked labels (only title1 has 20px under poster, 5px before title2); title3 has a flush Rectangle background. */
function stackedHeroViews() {
  return [
    {
      id: 'poster',
      subType: 'Poster',
      width: 800,
      height: 450,
      loadWidth: 800,
      loadHeight: 450,
      uri: '${data.imageUrl}',
      translation: [0, 0],
    },
    {
      id: 'icon1',
      subType: 'Rectangle',
      color: '#f5c84b',
      width: 28,
      height: 28,
      translation: [0, 0],
    },
    {
      id: 'icon2',
      subType: 'Rectangle',
      color: '#6be675',
      width: 28,
      height: 28,
      translation: [0, 0],
    },
    {
      id: 'title1Label',
      subType: 'Label',
      text: '${data.titleLine1}',
      width: 800,
      height: 34,
      fontKey: '~theme.fonts.text-bold-20',
      color: '#ffffff',
    },
    {
      id: 'title2Label',
      subType: 'Label',
      text: '${data.titleLine2}',
      width: 800,
      height: 72,
      fontKey: '~theme.fonts.text-regular-16',
      color: '#dfe7ff',
      wrap: true,
    },
    {
      id: 'title3Bg',
      subType: 'Rectangle',
      color: '#14233f',
      width: 100,
      height: 40,
      translation: [0, 0],
    },
    {
      id: 'title3Label',
      subType: 'Label',
      text: '${data.titleLine3}',
      width: 800,
      height: 34,
      fontKey: '~theme.fonts.text-bold-16',
      color: '#ffffff',
    },
    cellBorderView(),
  ];
}

function sampleDataStackedTitles(): Record<string, unknown> {
  return {
    titleLine1: 'Primary title (single line)',
    titleLine2:
      'Secondary title wraps to two lines with more detail about the hero image and the editorial context for this tile.',
    titleLine3: 'Caption with background',
    imageUrl: 'https://via.assets.so/movie.png?id=42&q=95&w=960&h=540',
  };
}

function createPosterOnlyFixture(): IConstraintRigFixture {
  return {
    name: 'Poster only',
    data: sampleData('Poster Only'),
    style: {
      $supportsDataMap: true,
      width: 720,
      height: 260,
      views: { base: basicViews(), normal: { titleLabel: { visible: false }, descriptionLabel: { visible: false } } },
      _dataMap: { view: {}, data: {}, fn: {}, constraints: cellBorderConstraints() },
    },
  };
}

function createPosterAboveTextFixture(): IConstraintRigFixture {
  return {
    name: 'Poster above text',
    data: sampleData('Poster Above Text'),
    style: {
      $supportsDataMap: true,
      width: 720,
      height: 360,
      views: { base: basicViews(), normal: {} },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'left', 0] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'bottom', 18] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'top', 'bottom', 10] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createTextAbovePosterFixture(): IConstraintRigFixture {
  return {
    name: 'Text above poster',
    data: sampleData('Text Above Poster'),
    style: {
      $supportsDataMap: true,
      width: 720,
      height: 360,
      views: {
        base: basicViews(),
        normal: {
          poster: { translation: [20, 130] },
          titleLabel: { translation: [20, 20] },
        },
      },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'top', 'bottom', 8] },
          { viewId: 'poster', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'poster', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['descriptionLabel', 'top', 'bottom', 18] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createTextOnTopOfPosterFixture(): IConstraintRigFixture {
  return {
    name: 'Text on top of poster',
    data: sampleData('Text Overlay'),
    style: {
      $supportsDataMap: true,
      width: 720,
      height: 260,
      views: { base: basicViews(), normal: { titleLabel: { color: '#ffffff' }, descriptionLabel: { visible: false } } },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'left', 18] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'bottom', 'bottom', -54] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createPosterRightFixture(): IConstraintRigFixture {
  return {
    name: 'Poster on right',
    data: sampleData('Poster On Right'),
    style: {
      $supportsDataMap: true,
      width: 820,
      height: 260,
      views: {
        base: basicViews(),
        normal: {
          titleLabel: { translation: [20, 24] },
          descriptionLabel: { translation: [20, 82] },
        },
      },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'poster', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'right', 'right', -28] },
          { viewId: 'poster', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'top', 'top', 24] },
          { viewId: 'titleLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'poster', 'left', 20, 24] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'top', 'bottom', 12] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['titleLabel', 'left', 'poster', 'left', 0, 24] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createCompactViewportLayoutFixture(): IConstraintRigFixture {
  return {
    name: 'Compact viewport layout',
    data: sampleData('Compact viewport layout'),
    style: {
      $supportsDataMap: true,
      width: 390,
      height: 844,
      views: { base: basicViews(), normal: {} },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'poster', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 20, 20] },
          { viewId: 'poster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.AspectRatio, args: [1.7777777778] },
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'left', 0] },
          { viewId: 'titleLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['poster', 'left', 'poster', 'right', 0, 0] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'bottom', 18] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['titleLabel', 'left', 'poster', 'right', 0, 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'top', 'bottom', 10] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createWideFixture(): IConstraintRigFixture {
  return {
    name: 'Wide',
    data: sampleData('Wide Layout'),
    style: {
      $supportsDataMap: true,
      width: 1180,
      height: 260,
      views: { base: basicViews(), normal: {} },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'poster', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'left', 'left', 28] },
          { viewId: 'poster', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'top', 'top', 28] },
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 36] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'top', 8] },
          { viewId: 'titleLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['poster', 'right', 'cell', 'right', 36, 40] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['titleLabel', 'left', 'cell', 'right', 0, 40] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'top', 'bottom', 12] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createTallFixture(): IConstraintRigFixture {
  return {
    name: 'Tall',
    data: sampleData('Tall Layout'),
    style: {
      $supportsDataMap: true,
      width: 430,
      height: 720,
      views: { base: basicViews(), normal: {} },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'poster', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 32, 32] },
          { viewId: 'poster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.AspectRatio, args: [1.7777777778] },
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'left', 0] },
          { viewId: 'titleLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['poster', 'left', 'poster', 'right', 0, 0] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'bottom', 22] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['titleLabel', 'left', 'poster', 'right', 0, 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'top', 'bottom', 12] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createBottomRightIconsFixture(): IConstraintRigFixture {
  return {
    name: 'Icons bottom right',
    data: sampleData('Bottom Right Icons'),
    style: {
      $supportsDataMap: true,
      width: 620,
      height: 240,
      views: { base: iconViews(), normal: {} },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'icon3', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'right', 'right', -24] },
          { viewId: 'icon3', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'bottom', 'bottom', -24] },
          { viewId: 'icon2', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon3', 'right', 'left', -10] },
          { viewId: 'icon2', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon3', 'bottom', 'bottom', 0] },
          { viewId: 'icon1', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon2', 'right', 'left', -10] },
          { viewId: 'icon1', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon2', 'bottom', 'bottom', 0] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createTopRightIconsFixture(): IConstraintRigFixture {
  return {
    name: 'Icons top right',
    data: sampleData('Top Right Icons'),
    style: {
      $supportsDataMap: true,
      width: 620,
      height: 240,
      views: { base: iconViews(), normal: {} },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'icon3', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'right', 'right', -24] },
          { viewId: 'icon3', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'top', 'top', 24] },
          { viewId: 'icon2', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon3', 'right', 'left', -10] },
          { viewId: 'icon2', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon3', 'top', 'top', 0] },
          { viewId: 'icon1', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon2', 'right', 'left', -10] },
          { viewId: 'icon1', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon2', 'top', 'top', 0] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createIconsAfterTextFixture(): IConstraintRigFixture {
  return {
    name: 'Icons after text',
    data: sampleData('Text With Icons'),
    style: {
      $supportsDataMap: true,
      width: 760,
      height: 220,
      views: { base: textAndIconViews(), normal: {} },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'icon1', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'right', 14] },
          { viewId: 'icon1', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'centerY', 'centerY', 0] },
          { viewId: 'icon2', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon1', 'left', 'right', 8] },
          { viewId: 'icon2', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon1', 'centerY', 'centerY', 0] },
          { viewId: 'icon3', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon2', 'left', 'right', 8] },
          { viewId: 'icon3', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon2', 'centerY', 'centerY', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['descriptionLabel', 'left', 'cell', 'right', 0, 30] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createPosterFixture(): IConstraintRigFixture {
  return {
    name: 'Poster pin',
    data: sampleData('Pinned Content'),
    style: {
      $supportsDataMap: true,
      width: 820,
      height: 300,
      views: { base: baseViews(), normal: {} },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 28] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'top', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'top', 'bottom', 12] },
          { viewId: 'icon', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'right', 'right', -28] },
          { viewId: 'icon', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'bottom', 'bottom', -28] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createDescriptionFixture(): IConstraintRigFixture {
  return {
    name: 'Description background',
    data: sampleData('Inset Background'),
    style: {
      $supportsDataMap: true,
      width: 820,
      height: 300,
      views: { base: baseViews(), normal: {} },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 28] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'top', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'top', 'bottom', 14] },
          { viewId: 'descriptionBg', property: ConstraintProperty.X, fn: ConstraintFunctionName.Inset, args: ['descriptionLabel', -18, -12, -18, -12] },
          { viewId: 'descriptionBg', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['poster', 'right', 'cell', 'right', 28, 70] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createStackedTitlesHeroFixture(): IConstraintRigFixture {
  return {
    name: 'App Cell1TV',
    data: sampleDataStackedTitles(),
    style: {
      $supportsDataMap: true,
      width: 800,
      height: 0,
      contentHeightAnchorViewId: 'title3Label',
      views: { base: stackedHeroViews(), normal: {} },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'poster', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'left', 'left', 0] },
          { viewId: 'poster', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'top', 'top', 0] },
          { viewId: 'poster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.AspectRatio, args: [16 / 9] },
          { viewId: 'title1Label', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
          { viewId: 'title1Label', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'bottom', 20] },
          { viewId: 'title2Label', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
          { viewId: 'title2Label', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['title1Label', 'top', 'bottom', 5] },
          { viewId: 'title3Label', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
          { viewId: 'title3Label', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['title2Label', 'top', 'bottom', 0] },
          { viewId: 'title3Bg', property: ConstraintProperty.X, fn: ConstraintFunctionName.Inset, args: ['title3Label', 0, 0, 0, 0] },
          { viewId: 'icon1', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'right', 'right', -20] },
          { viewId: 'icon1', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'top', 10] },
          { viewId: 'icon2', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'left', 0] },
          { viewId: 'icon2', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'bottom', 'bottom', 0] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createResponsiveFixture(): IConstraintRigFixture {
  return {
    name: 'Resizable cell',
    data: sampleData('Responsive Cell'),
    style: {
      $supportsDataMap: true,
      width: 900,
      height: 340,
      views: { base: baseViews(), normal: {} },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'poster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.AspectRatio, args: [1.7777777778] },
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 30] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'top', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['titleLabel', 'left', 'cell', 'right', 0, 40] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'top', 'bottom', 18] },
          { viewId: 'icon', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'right', 'right', -24] },
          { viewId: 'icon', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'bottom', 'bottom', -24] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function createAdaptiveTitleCardFixture(): IConstraintRigFixture {
  return {
    name: 'Adaptive Title Card',
    data: sampleData('Adaptive Title Card'),
    style: {
      $supportsDataMap: true,
      width: 760,
      height: 280,
      views: {
        base: [
          { id: 'poster', subType: 'Poster', width: 260, height: 146, loadWidth: 260, loadHeight: 146, uri: '${data.imageUrl}', translation: [24, 24] },
          { id: 'titleLabel', subType: 'Label', text: '${data.title}', width: 390, height: 34, maxLines: 'computed.titleLines', fontKey: '~theme.fonts.text-bold-16', color: '#ffffff' },
          { id: 'descriptionLabel', subType: 'Label', text: '${data.description}', width: 390, height: 'computed.descriptionHeight', fontKey: '~theme.fonts.text-regular-16', color: '#dfe7ff', wrap: true },
          cellBorderView(),
        ],
        normal: {},
        focused: {
          titleLabel: { maxLines: 'computed.titleLines', color: '#f5c84b' },
        },
      },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        computed: [
          { name: 'titleLines', fn: ComputedFunctionName.Select, args: ['focus', 2, 1] },
          { name: 'titleGap', fn: ComputedFunctionName.Select, args: ['focus', 18, 10] },
          { name: 'descriptionHeight', fn: ComputedFunctionName.Select, args: ['focus', 96, 58] },
        ],
        constraints: [
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 28] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'top', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'top', 'bottom', 'computed.titleGap'] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['titleLabel', 'left', 'cell', 'right', 0, 36] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

/**
 * Compact viewport fragment: background poster, top title, bottom panel with description + icon row.
 * Used by the compact viewport constraint fixture.
 */
export function buildCompactViewportFragmentCellStyle(): Omit<IViewFragmentStyle, 'width' | 'height'> & { views: IViewFragmentStyle['views']; _dataMap: IViewFragmentDataMap } {
  return {
    $supportsDataMap: true,
    views: {
      base: [
        { id: 'backgroundPoster', subType: 'Poster', uri: '${data.imageUrl}', loadDisplayMode: 'scaleToFill', width: 10, height: 10 },
        { id: 'titleLabel', subType: 'Label', text: '${data.title}', width: 10, height: 40, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff', wrap: false, maxLines: 1 },
        { id: 'bottomPanel', subType: 'Rectangle', color: '#000000', opacity: 0.5, width: 10, height: 132 },
        { id: 'descriptionLabel', subType: 'Label', text: '${data.description}', width: 10, height: 72, fontKey: '~theme.fonts.text-regular-16', color: '#ffffff', wrap: true, maxLines: 3 },
        { id: 'icon1', subType: 'Rectangle', color: '#f5c84b', width: 28, height: 28 },
        { id: 'icon2', subType: 'Rectangle', color: '#6be675', width: 28, height: 28 },
        { id: 'icon3', subType: 'Rectangle', color: '#6ea8ff', width: 28, height: 28 },
        {
          id: 'cellBorder',
          subType: 'Poster',
          uri: 'pkg:/assets/images/focus/border_3_rad_12_all@res.9.png',
          loadSync: true,
          loadDisplayMode: 'scaleToFill',
          blendColor: '#ffffffff',
          width: 10,
          height: 10,
        },
      ],
      normal: {},
    },
    _dataMap: {
      view: {},
      data: {},
      fn: {},
      constraints: compactViewportCellConstraints(),
    },
  };
}

function compactViewportCellConstraints(): IConstraintRule[] {
  return [
    { viewId: 'backgroundPoster', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
    { viewId: 'backgroundPoster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0] },
    { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'left', 'left', 18] },
    { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'top', 'top', 18] },
    { viewId: 'titleLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 18, 18] },
    { viewId: 'bottomPanel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
    { viewId: 'bottomPanel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'bottom', 'bottom', 0] },
    { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'left', 'left', 18] },
    { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'top', 'top', 18] },
    { viewId: 'icon3', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'right', 'right', -18] },
    { viewId: 'icon3', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'top', 'top', 22] },
    { viewId: 'icon2', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon3', 'right', 'left', -10] },
    { viewId: 'icon2', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon3', 'centerY', 'centerY', 0] },
    { viewId: 'icon1', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon2', 'right', 'left', -10] },
    { viewId: 'icon1', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon2', 'centerY', 'centerY', 0] },
    { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['bottomPanel', 'left', 'icon1', 'left', 18, 14] },
    { viewId: 'cellBorder', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
    { viewId: 'cellBorder', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0] },
  ];
}

function createCompactViewportTestFixture(): IConstraintRigFixture {
  const cell = buildCompactViewportFragmentCellStyle();
  return {
    name: 'Compact viewport test',
    data: sampleData('Compact viewport test'),
    style: {
      $supportsDataMap: true,
      width: 390,
      height: 844,
      views: cell.views,
      _dataMap: cell._dataMap,
    },
  };
}


function createFluidSizingFixture(): IConstraintRigFixture {
  return {
    name: 'Fluid Sizing',
    data: sampleData('Fluid Sizing'),
    style: {
      $supportsDataMap: true,
      width: 980,
      height: 360,
      views: {
        base: [
          { id: 'poster', subType: 'Poster', width: 'computed.posterWidth', height: 1, loadWidth: 300, loadHeight: 169, uri: '${data.imageUrl}', translation: [24, 24] },
          { id: 'titleLabel', subType: 'Label', text: '${data.title}', width: 420, height: 34, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff' },
          { id: 'descriptionLabel', subType: 'Label', text: '${data.description}', width: 420, height: 72, fontKey: '~theme.fonts.text-regular-16', color: '#dfe7ff', wrap: true },
          cellBorderView(),
        ],
        normal: {},
      },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        computed: [
          { name: 'innerWidth', fn: ComputedFunctionName.Subtract, args: ['cell.width', 64] },
          { name: 'posterWidth', fn: ComputedFunctionName.Clamp, args: ['computed.innerWidth', 220, 420] },
          { name: 'gutter', fn: ComputedFunctionName.Select, args: ['focus', 44, 28] },
        ],
        constraints: [
          { viewId: 'poster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.AspectRatio, args: [1.7777777778] },
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 'computed.gutter'] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'top', 0] },
          { viewId: 'titleLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['poster', 'right', 'cell', 'right', 'computed.gutter', 32] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'left', 'left', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['titleLabel', 'top', 'bottom', 12] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['titleLabel', 'left', 'cell', 'right', 0, 32] },
          ...cellBorderConstraints(),
        ],
      },
    },
  };
}

function sampleData(title: string): Record<string, unknown> {
  return {
    title,
    description: 'Constraints update this fragment at runtime. Edit each rule row to change refs, edges, margins, order, and size.',
    imageUrl: 'https://via.assets.so/movie.png?id=42&q=95&w=480&h=270',
  };
}
