import { ComputedFunctionName, ConstraintFunctionName, ConstraintProperty, IComputedVariable, IConstraintRule, IFragmentStyle } from '@hs-src/hosanna-ui/views/lib/AppConfig';

export interface IComputedRigFixture {
  name: string;
  style: IComputedRigStyle;
  data: Record<string, unknown>;
}

export interface IComputedRigStyle extends IFragmentStyle {
  width: number;
  height: number;
  _dataMap?: {
    view: Record<string, Record<string, unknown>>;
    data: Record<string, Record<string, unknown>>;
    fn: Record<string, Record<string, unknown>>;
    computed?: IComputedVariable[];
    constraints?: IConstraintRule[];
  };
}

export interface IComputedPropertyBinding {
  viewId: string;
  property: string;
  value: string;
  section: 'base' | 'normal' | 'focused';
}

export function createComputedRigFixtures(): IComputedRigFixture[] {
  return [
    createLabelLinesFixture(),
    createFocusedPosterFixture(),
    createFocusedColorFixture(),
    createHideShortLabelFixture(),
    createAdaptiveCardFixture(),
  ];
}

export function cloneComputedRigFixture(fixture: IComputedRigFixture): IComputedRigFixture {
  return JSON.parse(JSON.stringify(fixture)) as IComputedRigFixture;
}

export function getComputedPropertyBindings(style: IComputedRigStyle): IComputedPropertyBinding[] {
  const bindings: IComputedPropertyBinding[] = [];
  const baseViews = style.views.base;
  for (let i = 0; i < baseViews.length; i++) {
    const view = baseViews[i] as Record<string, unknown>;
    const viewId = String(view.id ?? `view${i}`);
    for (const property in view) {
      const value = view[property];
      if (isComputedValue(value)) {
        bindings.push({ viewId, property, value, section: 'base' });
      }
    }
  }

  collectStatusBindings(bindings, style.views.normal as Record<string, unknown>, 'normal');
  collectStatusBindings(bindings, style.views.focused as Record<string, unknown> | undefined, 'focused');
  return bindings;
}

export function setComputedPropertyBinding(style: IComputedRigStyle, binding: IComputedPropertyBinding, value: string): void {
  if (binding.section === 'base') {
    const view = findBaseView(style, binding.viewId);
    if (view) {
      view[binding.property] = value;
    }
    return;
  }

  const statusMap = binding.section === 'focused' ? style.views.focused : style.views.normal;
  if (!statusMap) {
    return;
  }
  const viewStyle = (statusMap as Record<string, Record<string, unknown>>)[binding.viewId];
  if (viewStyle) {
    viewStyle[binding.property] = value;
  }
}

export function createDefaultComputedVariable(index: number): IComputedVariable {
  return {
    name: `value${index + 1}`,
    fn: ComputedFunctionName.Select,
    args: ['focus', true, false],
  };
}

function collectStatusBindings(
  bindings: IComputedPropertyBinding[],
  statusMap: Record<string, unknown> | undefined,
  section: 'normal' | 'focused'
): void {
  if (!statusMap) {
    return;
  }
  for (const viewId in statusMap) {
    const viewStyle = statusMap[viewId] as Record<string, unknown>;
    for (const property in viewStyle) {
      const value = viewStyle[property];
      if (isComputedValue(value)) {
        bindings.push({ viewId, property, value, section });
      }
    }
  }
}

function findBaseView(style: IComputedRigStyle, viewId: string): Record<string, unknown> | undefined {
  const baseViews = style.views.base;
  for (let i = 0; i < baseViews.length; i++) {
    const view = baseViews[i] as Record<string, unknown>;
    if (view.id === viewId) {
      return view;
    }
  }
  return undefined;
}

function isComputedValue(value: unknown): value is string {
  return typeof value === 'string' && /^computed\.[A-Za-z_][A-Za-z0-9_.-]*$/.test(value);
}

function createBaseViews() {
  return [
    { id: 'cardBg', subType: 'Rectangle', color: '#263545', width: 640, height: 260, translation: [0, 0] },
    { id: 'poster', subType: 'Poster', uri: '${data.imageUrl}', width: 152, height: 86, loadWidth: 220, loadHeight: 124, translation: [24, 24], loadDisplayMode: 'scaleToFill' },
    { id: 'titleLabel', subType: 'Label', text: '${data.title}', width: 152, height: 48, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff', wrap: true, maxLines: 2, translation: [24, 124] },
    { id: 'descriptionLabel', subType: 'Label', text: '${data.description}', width: 152, height: 62, fontKey: '~theme.fonts.text-regular-16', color: '#d8e2f0', wrap: true, maxLines: 3, translation: [24, 164] },
    { id: 'badge', subType: 'Rectangle', color: '#f5c84b', width: 84, height: 28, translation: [24, 224] },
    { id: 'badgeLabel', subType: 'Label', text: '${data.badge}', width: 84, height: 28, fontKey: '~theme.fonts.text-regular-16', color: '#17202a', translation: [24, 224] },
  ];
}

function baseData(title: string): Record<string, unknown> {
  return {
    title,
    description: 'This longer description is intentionally verbose so the computed wrap and max line examples show a real visual difference as the preview width changes.',
    badge: 'HD',
    imageUrl: 'https://via.assets.so/movie.png?id=144&q=95&w=440&h=248',
    priority: 3,
  };
}

function baseStyle(width: number, height: number): IComputedRigStyle {
  return {
    $supportsDataMap: true,
    width,
    height,
    views: {
      base: createBaseViews(),
      normal: {},
      focused: {},
    },
    _dataMap: { view: {}, data: {}, fn: {}, computed: [], constraints: cardConstraints() },
  };
}

function cardConstraints(): IConstraintRule[] {
  return [
    { viewId: 'cardBg', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
    { viewId: 'cardBg', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0] },
    { viewId: 'titleLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 24, 24] },
    { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['descriptionLabel', 'left', 'cell', 'right', 0, 24] },
  ];
}

function createLabelLinesFixture(): IComputedRigFixture {
  const style = baseStyle(430, 260);
  const description = style.views.base[3] as Record<string, unknown>;
  description.maxLines = 'computed.descriptionLines';
  description.wrap = 'computed.descriptionWrap';
  style._dataMap!.computed = [
    { name: 'isWide', fn: ComputedFunctionName.Compare, args: ['cell.width', 'gt', 400] },
    { name: 'descriptionLines', fn: ComputedFunctionName.Select, args: ['computed.isWide', 2, 1] },
    { name: 'descriptionWrap', fn: ComputedFunctionName.Select, args: ['computed.isWide', true, false] },
  ];
  return { name: 'Description lines over 400px', data: baseData('Two Lines If Wide'), style };
}

function createFocusedPosterFixture(): IComputedRigFixture {
  const style = baseStyle(640, 260);
  const poster = style.views.base[1] as Record<string, unknown>;
  poster.visible = 'computed.posterVisible';
  style._dataMap!.computed = [
    { name: 'posterVisible', fn: ComputedFunctionName.Select, args: ['focus', true, false] },
  ];
  return { name: 'Poster visible if focused', data: baseData('Focus Shows Poster'), style };
}

function createFocusedColorFixture(): IComputedRigFixture {
  const style = baseStyle(640, 260);
  const title = style.views.base[2] as Record<string, unknown>;
  title.color = 'computed.titleColor';
  style.views.focused = {
    titleLabel: { color: 'computed.titleColor' },
  };
  style._dataMap!.computed = [
    { name: 'titleColor', fn: ComputedFunctionName.Select, args: ['focus', '#ff3b30', '#ffffff'] },
  ];
  return { name: 'Red title if focused', data: baseData('Focused Title Turns Red'), style };
}

function createHideShortLabelFixture(): IComputedRigFixture {
  const style = baseStyle(640, 280);
  const description = style.views.base[3] as Record<string, unknown>;
  description.visible = 'computed.descriptionVisible';
  style._dataMap!.computed = [
    { name: 'isShort', fn: ComputedFunctionName.Compare, args: ['cell.height', 'lt', 300] },
    { name: 'descriptionVisible', fn: ComputedFunctionName.Select, args: ['computed.isShort', false, true] },
  ];
  return { name: 'Hide description under 300px', data: baseData('Hide When Short'), style };
}

function createAdaptiveCardFixture(): IComputedRigFixture {
  const style = baseStyle(720, 320);
  const poster = style.views.base[1] as Record<string, unknown>;
  const title = style.views.base[2] as Record<string, unknown>;
  const description = style.views.base[3] as Record<string, unknown>;
  const badge = style.views.base[4] as Record<string, unknown>;
  const badgeLabel = style.views.base[5] as Record<string, unknown>;
  poster.width = 'computed.posterWidth';
  title.color = 'computed.titleColor';
  description.maxLines = 'computed.descriptionLines';
  badge.width = 'computed.badgeWidth';
  badgeLabel.width = 'computed.badgeWidth';
  style._dataMap!.computed = [
    { name: 'isWide', fn: ComputedFunctionName.Compare, args: ['cell.width', 'gt', 400] },
    { name: 'descriptionLines', fn: ComputedFunctionName.Select, args: ['computed.isWide', 3, 1] },
    { name: 'titleColor', fn: ComputedFunctionName.Select, args: ['focus', '#ff3b30', '#ffffff'] },
    { name: 'posterTargetWidth', fn: ComputedFunctionName.Multiply, args: ['cell.width', 0.3] },
    { name: 'posterWidth', fn: ComputedFunctionName.Clamp, args: ['computed.posterTargetWidth', 120, 260] },
    { name: 'badgeTargetWidth', fn: ComputedFunctionName.Multiply, args: ['data.priority', 24] },
    { name: 'badgeWidth', fn: ComputedFunctionName.Clamp, args: ['computed.badgeTargetWidth', 56, 128] },
  ];
  const data = baseData('Width, Focus, Priority');
  data.description = 'Wider cards show more description lines and a wider poster. Focus turns the title red. Priority stretches the yellow badge.';
  data.badge = 'P3';
  return { name: 'Adaptive card: width, focus, priority', data, style };
}
