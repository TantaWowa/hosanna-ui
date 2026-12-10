// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ShapeRigViewStruct, ShapeRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/ShapeRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ShapeRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/ShapeRig-generated-struct';
export { ShapeRigViewStruct, ShapeRig };

import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { IViewFragmentStyle } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Shape } from '@hs-src/hosanna-ui/views/primitives/Shape';
import { BaseExampleScreenView } from '../BaseExampleScreen';

interface ShapeRigItem {
  id: string;
  title: string;
  radiusLabel: string;
}

// Rule 0: all shape appearance comes from theme.shapes.* entries in
// app.config.json (compiled into theme.compiledShapes by loadShapes()).
// Views only carry a shapeStyleKey plus layout fields.
@view('ShapeRig')
export class ShapeRigView extends BaseExampleScreenView<ShapeRigState> {
  private dataSource = new CollectionViewDataSource([]);

  private didInitialize = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    this.ensureInitialized();
    return [
      VGroup([
        Label({ text: 'Shape', width: 720, color: '#111111', fontKey: 'LargeBold,44' }),
        Label({ text: 'Theme-styled Shape views plus Shape-backed collection fragments', width: 980, color: '#444444', fontKey: 'Medium,24' }),
        HGroup([
          this.glassCard(),
          this.greenHeader(),
        ]).itemSpacing(32),
        HGroup([
          this.chip('Feed', 'chipSelected'),
          this.chip('Explore', 'chip'),
          this.chip('Following', 'chip'),
          this.chip('Live', 'chip'),
          this.asymmetricBadge(),
        ]).itemSpacing(20),
        CollectionView({ id: 'shapeRigCollection' })
          .dataSource(this.dataSource)
          .translation([0, 520])
          .scale([0.72, 0.72]),
      ]).translation([90, 70]).itemSpacing(22),
    ];
  }

  private ensureInitialized(): void {
    if (this.didInitialize) {
      return;
    }
    this.didInitialize = true;
    this.registerFragmentStyles();
    this.dataSource = new CollectionViewDataSource([this.createShapeRow()]);
  }

  private glassCard(): ViewStruct<ViewState> {
    return Group([
      Shape({ width: 580, height: 230, shapeStyleKey: 'glassCard' }),
      Label({ text: 'Lesson 14: Making All Things New', width: 500, color: '#232529', fontKey: 'MediumBold,28' })
        .translation([36, 44]),
      Label({ text: 'large glass panel, asymmetric lower corners', width: 500, color: '#4E5661', fontKey: 'Medium,20' })
        .translation([36, 92]),
      Shape({ width: 188, height: 72, shapeStyleKey: 'primaryButton' }).translation([36, 136]),
      Label({ text: 'Follow', width: 188, color: '#FFFFFF', fontKey: 'MediumBold,32', horizontalAlignment: SGHorizontalAlignment.Center })
        .translation([36, 152]),
    ]).width(580).height(230);
  }

  private greenHeader(): ViewStruct<ViewState> {
    return Group([
      Shape({ width: 580, height: 230, shapeStyleKey: 'panelHeader' }),
      Label({ text: 'Home', width: 450, color: '#111111', fontKey: 'LargeBold,46' })
        .translation([38, 42]),
      HGroup([
        Shape({ width: 150, height: 72, shapeStyleKey: 'greenTab' }),
        Shape({ width: 190, height: 72, shapeStyleKey: 'whiteTab' }),
        Shape({ width: 220, height: 72, shapeStyleKey: 'whiteTab' }),
      ]).translation([36, 128]).itemSpacing(20),
      Label({ text: 'Feed', width: 150, color: '#FFFFFF', fontKey: 'Medium,30', horizontalAlignment: SGHorizontalAlignment.Center }).translation([36, 144]),
      Label({ text: 'Explore', width: 190, color: '#222222', fontKey: 'Medium,30', horizontalAlignment: SGHorizontalAlignment.Center }).translation([206, 144]),
      Label({ text: 'Following', width: 220, color: '#222222', fontKey: 'Medium,30', horizontalAlignment: SGHorizontalAlignment.Center }).translation([416, 144]),
    ]).width(580).height(230);
  }

  private chip(text: string, shapeStyleKey: 'chip' | 'chipSelected'): ViewStruct<ViewState> {
    return Group([
      Shape({ width: 178, height: 64, shapeStyleKey }),
      Label({
        text,
        width: 178,
        height: 64,
        color: shapeStyleKey === 'chipSelected' ? '#FFFFFF' : '#262626',
        fontKey: 'Medium,27',
        horizontalAlignment: SGHorizontalAlignment.Center,
        verticalAlignment: SGVerticalAlignment.Center,
      }),
    ]).width(178).height(64);
  }

  private asymmetricBadge(): ViewStruct<ViewState> {
    return Group([
      Shape({ width: 144, height: 64, shapeStyleKey: 'asymmetricBadge' }),
      Label({
        text: 'Chat',
        width: 144,
        height: 64,
        color: '#D77000',
        fontKey: 'Medium,26',
        horizontalAlignment: SGHorizontalAlignment.Center,
        verticalAlignment: SGVerticalAlignment.Center,
      }),
    ]).width(144).height(64);
  }

  private registerFragmentStyles(): void {
    (this.appConfig as AppConfig).set('cells', {
      shapeRigCard: this.createShapeCellStyle(),
    }, true);
    (this.appConfig as AppConfig).resetCache();
  }

  private createShapeRow(): ICollectionViewDataSourceRow<{ label: string }, ShapeRigItem> {
    return {
      id: 'shape-rig-fragment-row',
      settingsKey: 'rows.regular',
      settingsOverrides: {
        rowType: 'HorizontalRow',
        // eslint-disable-next-line @hosanna-eslint/app-config-style-key-valid
        cellSettingsKey: 'cells.shapeRigCard',
        cellSize: [430, 170],
        height: 190,
        spacing: 28,
        contentOffset: [0, 0],
        screenPosition: [72, 0],
        headerSettings: {
          headerAppearance: 'none',
          height: 0,
          labelOffset: [0, 0],
          fontKey: '~theme.fonts.text-bold-16',
          textColor: '#ffffff',
          backgroundVisible: false,
        },
        focusSettings: {
          indicatorImageUri: 'pkg:/assets/images/focus/border_3_rad_12_all@res.9.png',
          feedbackOffsets: [0, 0, 0, 0],
        },
      },
      data: { label: 'Shape-backed fragment cells' },
      items: [
        { id: 'ios-glass', title: 'Glass Card', radiusLabel: '36 / 64 / 24' },
        { id: 'green-square', title: 'Green Tab', radiusLabel: '6' },
        { id: 'soft-chip', title: 'Pill Chip', radiusLabel: 'pill' },
        { id: 'asym', title: 'Asymmetric', radiusLabel: '12 / 32' },
      ],
    };
  }

  private createShapeCellStyle(): IViewFragmentStyle {
    return {
      width: 430,
      height: 170,
      views: {
        base: [
          {
            id: 'background',
            subType: 'hs_shape',
            width: 400,
            height: 144,
            translation: [10, 12],
            shapeStyleKey: 'cardBackground',
          },
          {
            id: 'swatch',
            subType: 'hs_shape',
            width: 82,
            height: 82,
            translation: [34, 42],
            shapeStyleKey: 'cardSwatch',
          },
          {
            id: 'title',
            subType: 'Label',
            text: 'Shape Cell',
            width: 230,
            height: 38,
            translation: [142, 42],
            color: '#202124',
            fontKey: 'MediumBold,28',
          },
          {
            id: 'meta',
            subType: 'Label',
            text: 'fragment JSON',
            width: 230,
            height: 32,
            translation: [142, 86],
            color: '#6E7580',
            fontKey: 'Medium,20',
          },
        ],
        normal: {},
        focused: {
          background: {
            shapeStyleKey: 'cardBackgroundFocused',
          },
        },
      },
      _dataMap: {
        view: {},
        fn: {},
        data: {
          title: {
            text: 'title',
          },
          meta: {
            text: 'radiusLabel',
          },
        },
      },
    } as IViewFragmentStyle;
  }
}
