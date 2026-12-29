import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { CollectionViewFocusIndicatorTransitionType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { AppConfig, type IViewFragmentStyle } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import {
  ApplyFocusPercentRigCellFocus,
  ApplyFocusPercentRigCellRowFocus,
  ApplyFocusPercentRigHeaderRowFocus,
  ConfigureFocusPercentRigModuleCallbacks,
  CreateFocusPercentRigCustomRows,
  CreateFocusPercentRigRows,
  FOCUS_PERCENT_RIG_CUSTOM_CELL_KEY,
  FOCUS_PERCENT_RIG_CUSTOM_CONTROL_KEY,
  FOCUS_PERCENT_RIG_CUSTOM_ROW_COUNT,
  FOCUS_PERCENT_RIG_ITEM_COUNT,
  FOCUS_PERCENT_RIG_ROW_COUNT,
  FocusPercentRigCustomCell,
  ResolveFocusPercentRigTransition,
} from './CollectionViewFocusPercentRig';

describe('CollectionViewFocusPercentRig', () => {
  it('puts supported, unsupported, and plain-header controls in one virtualized collection', () => {
    const rows = CreateFocusPercentRigRows();

    expect(rows).toHaveLength(FOCUS_PERCENT_RIG_ROW_COUNT);
    expect(rows.every(row => row.items.length === FOCUS_PERCENT_RIG_ITEM_COUNT)).toBe(true);
    expect(rows[0].settings?.headerSettings?.headerComponent).toBe('headerComponents.focusPercentRig');
    expect(rows[1].settings?.headerSettings?.headerComponent).toBe('headerComponents.focusPercentRig');
    expect(rows[2].settings?.headerSettings?.headerComponent).toBeUndefined();
    expect(rows[3].items.slice(0, 4).map(item => item.cellSettingsKey)).toEqual([
      'cells.focusPercentSupported',
      'cells.focusPercentSupported',
      'cells.focusPercentControl',
      'cells.focusPercentSupported',
    ]);
    expect(rows[4].settings?.focusSettings?.hideFocusIndicator).toBe(true);
    expect(rows.every(row => row.settings?.rowType === 'HorizontalRow')).toBe(true);
    expect(rows.every(row => row.settings?.headerSettings?.headerClass === undefined)).toBe(true);
    const ids = rows.flatMap(row => row.items.map(item => item.id));
    expect(new Set(ids).size).toBe(FOCUS_PERCENT_RIG_ROW_COUNT * FOCUS_PERCENT_RIG_ITEM_COUNT);
  });

  it('keeps callback fields separate from status styles and uses the same control fragment', () => {
    const config = JSON.parse(readFileSync(resolve(__dirname, '../../../../assets/meta/app.config.json'), 'utf8'));
    const control = config.cells.focusPercentControl;
    const supported = config.cells.focusPercentSupported;

    expect(control.callbacks).toBeUndefined();
    expect(supported.$extends).toBe('cells.focusPercentControl');
    expect(supported.callbacks).toEqual({
      onFocusPercentChanged: ['focusPercentRigCellFocus'],
      onRowFocusPercentChanged: ['focusPercentRigCellRowFocus'],
    });
    for (const status of ['normal', 'focused', 'selected', 'focusSelected', 'focusFootprint']) {
      expect(Object.keys(control.views[status])).toEqual(['surface']);
      expect(supported.views[status]).toEqual(control.views[status]);
    }
    expect(config.headerComponents.focusPercentRig.callbacks).toEqual({
      onRowFocusPercentChanged: ['focusPercentRigHeaderRowFocus'],
    });
    const rows = CreateFocusPercentRigRows();
    expect(rows.every(row => row.settings?.showSelectedStyles && row.settings.showFocusFootprint)).toBe(true);
    expect(rows.every(row => row.settings?.focusSettings?.focusedScale === 1.04)).toBe(true);
  });

  it('lets the same rig compare all indicator transitions without changing percentage consumers', () => {
    expect(ResolveFocusPercentRigTransition(undefined)).toBe(CollectionViewFocusIndicatorTransitionType.Continuous);
    expect(ResolveFocusPercentRigTransition('instant')).toBe(CollectionViewFocusIndicatorTransitionType.Instant);
    expect(ResolveFocusPercentRigTransition('startEnd')).toBe(CollectionViewFocusIndicatorTransitionType.StartEnd);
    expect(ResolveFocusPercentRigTransition('unknown')).toBe(CollectionViewFocusIndicatorTransitionType.Continuous);
  });

  it('offers a callbacks-off comparison with identical row geometry and fragment structure', () => {
    const enabled = CreateFocusPercentRigRows();
    const disabled = CreateFocusPercentRigRows(false);
    const config = JSON.parse(readFileSync(resolve(__dirname, '../../../../assets/meta/app.config.json'), 'utf8'));

    expect(disabled.flatMap(row => row.items).every(item => item.cellSettingsKey === 'cells.focusPercentControl')).toBe(true);
    expect(disabled.map(row => row.settings?.cellSize)).toEqual(enabled.map(row => row.settings?.cellSize));
    expect(disabled.map(row => row.items.map(item => item.id))).toEqual(enabled.map(row => row.items.map(item => item.id)));
    expect(disabled[0].settings?.headerSettings?.headerComponent).toBe('headerComponents.focusPercentControl');
    expect(disabled[2].settings?.headerSettings?.headerComponent).toBeUndefined();
    expect(config.cells.focusPercentSupported.$extends).toBe('cells.focusPercentControl');
    expect(config.headerComponents.focusPercentRig.$extends).toBe('headerComponents.focusPercentControl');
    expect(config.headerComponents.focusPercentControl.callbacks).toBeUndefined();
  });

  it('resolves module callbacks with the same inherited presentation as registered callbacks', () => {
    const config = JSON.parse(readFileSync(resolve(__dirname, '../../../../assets/meta/app.config.json'), 'utf8'));
    const appConfig = new AppConfig();
    appConfig.setConfig(config);
    expect(config.cells.focusPercentModule.$extends).toBe('cells.focusPercentControl');
    expect(config.headerComponents.focusPercentModule.$extends).toBe('headerComponents.focusPercentControl');
    expect(appConfig.get<IViewFragmentStyle>('cells.focusPercentModule')!.callbacks).toBeUndefined();
    ConfigureFocusPercentRigModuleCallbacks(appConfig);

    const cell = appConfig.get<IViewFragmentStyle>('cells.focusPercentModule')!;
    const header = appConfig.get<IViewFragmentStyle>('headerComponents.focusPercentModule')!;
    expect(cell.callbacks).toEqual({
      onFocusPercentChanged: [ApplyFocusPercentRigCellFocus],
      onRowFocusPercentChanged: [ApplyFocusPercentRigCellRowFocus],
    });
    expect(header.callbacks).toEqual({ onRowFocusPercentChanged: [ApplyFocusPercentRigHeaderRowFocus] });
    expect(cell.views.base).toEqual(appConfig.get<IViewFragmentStyle>('cells.focusPercentControl')!.views.base);
    expect(header.views.base).toEqual(appConfig.get<IViewFragmentStyle>('headerComponents.focusPercentControl')!.views.base);
    const rows = CreateFocusPercentRigRows(true, true);
    expect(rows[0].items[0].cellSettingsKey).toBe('cells.focusPercentModule');
    expect(rows[0].settings?.headerSettings?.headerComponent).toBe('headerComponents.focusPercentModule');
    expect(rows[3].items[2].cellSettingsKey).toBe('cells.focusPercentControl');
  });

  it('accepts the public three-argument progress delivery call', () => {
    new IoCContainer([{ key: 'viewFragmentProvider', value: { getViewFragmentByStyleKey: vi.fn(), releaseFragment: vi.fn() } }]);
    const cell = new FocusPercentRigCustomCell();
    cell.setFocusPercents(0.25, 0.75, true);
    expect(cell.focusPercent).toBe(0.25);
    expect(cell.rowFocusPercent).toBe(0.75);
  });

  it('bounds custom-cell proof rows and gives opted-in and omitted-flag classes separate pool keys', () => {
    const rows = CreateFocusPercentRigCustomRows();
    expect(rows).toHaveLength(FOCUS_PERCENT_RIG_CUSTOM_ROW_COUNT);
    expect(rows[0].items.every(item => item.cellSettingsKey === FOCUS_PERCENT_RIG_CUSTOM_CELL_KEY)).toBe(true);
    expect(rows[1].items.every(item => item.cellSettingsKey === FOCUS_PERCENT_RIG_CUSTOM_CONTROL_KEY)).toBe(true);
    expect(rows.slice(2).every(row => row.items.every(item => item.cellSettingsKey === 'cells.focusPercentControl'))).toBe(true);
    expect(rows[0].settings?.cellSettingsKey).toBe(FOCUS_PERCENT_RIG_CUSTOM_CELL_KEY);
    expect(rows[1].settings?.cellSettingsKey).toBe(FOCUS_PERCENT_RIG_CUSTOM_CONTROL_KEY);
    expect(rows.every(row => row.items.length === FOCUS_PERCENT_RIG_ITEM_COUNT)).toBe(true);
  });
});
