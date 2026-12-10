// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AssetBundleRigViewStruct, AssetBundleRig } from '@hs-generated/hosanna-ui-examples/rigs/async/AssetBundleRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { AssetBundleRigState } from '@hs-generated/hosanna-ui-examples/rigs/async/AssetBundleRig-generated-struct';
export { AssetBundleRigViewStruct, AssetBundleRig };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { AssetBundleManager } from '@hs-src/hosanna-ui/lib/assets/AssetBundleManager';
import { AssetBundleEnsureArgs, AssetBundleManifest } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';
import { getAssetBundleDir, getAssetBundlePath } from '@hs-src/hosanna-bridge-core/assets/AssetBundlePathUtils';
import { FileManager } from '@hs-src/hosanna-ui/lib/files/FileManager';
import { FileStatResult } from '@hs-src/hosanna-ui/lib/files/FileTypes';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const NOTO_SANS_FONT_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/notosans/NotoSans%5Bwdth,wght%5D.ttf';

const LAUNCH_BUNDLE: AssetBundleEnsureArgs = {
  bundleId: 'asset-rig-launch',
  maxConcurrent: 2,
  assets: [
    {
      key: 'config',
      url: 'https://jsonplaceholder.typicode.com/todos/1',
      fileName: 'launch-config.json',
    },
    {
      key: 'font',
      url: NOTO_SANS_FONT_URL,
      fileName: 'launch-noto-sans.ttf',
    },
    {
      key: 'image',
      url: 'https://placehold.co/320x180/png',
      fileName: 'launch-image.png',
    },
  ],
};

const LOCALE_BUNDLE: AssetBundleEnsureArgs = {
  bundleId: 'asset-rig-locale-es',
  maxConcurrent: 2,
  assets: [
    {
      key: 'copy',
      url: 'https://dummyjson.com/products/1',
      fileName: 'locale-copy.json',
    },
    {
      key: 'font',
      url: NOTO_SANS_FONT_URL,
      fileName: 'locale-noto-sans.ttf',
    },
    {
      key: 'image',
      url: 'https://placehold.co/320x180/jpg',
      fileName: 'locale-image.jpg',
    },
  ],
};

interface RigBundle {
  title: string;
  args: AssetBundleEnsureArgs;
}

interface RigAssetRow {
  bundle: RigBundle;
  key: string;
  path: string;
}

const RIG_BUNDLES: RigBundle[] = [
  { title: 'Launch', args: LAUNCH_BUNDLE },
  { title: 'Locale ES', args: LOCALE_BUNDLE },
];

@view('AssetBundleRig')
export class AssetBundleRigView extends BaseExampleScreenView<AssetBundleRigState> {
  @state status = 'Choose a bundle to download';
  @state activeBundleId = '';
  @state summary = 'No manifest loaded';
  @state imageUri = 'pkg:/assets/images/pixel.png';
  @state jsonPath = '';
  @state fontPath = '';
  @state fontKey = 'Medium,28';
  @state fileStatusVersion = 0;

  private fileStatsByPath: Record<string, FileStatResult> = {};

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Asset Bundle Rig',
          fontKey: 'LargeBold,40',
          width: 900,
          height: 56,
        }),
        Label({
          text: this.status,
          fontKey: 'Medium,24',
          color: '#dddddd',
          width: 1180,
          height: 42,
        }),
        HGroup([
          Button({
            text: 'Ensure launch bundle',
            styleKey: 'controls.Button.primary',
            width: 310,
            height: 48,
          }).isInitialFocus().onClick(() => this.ensureBundle(LAUNCH_BUNDLE)),
          Button({
            text: 'Ensure locale bundle',
            styleKey: 'controls.Button.primary',
            width: 310,
            height: 48,
          }).onClick(() => this.ensureBundle(LOCALE_BUNDLE)),
          Button({
            text: 'Clear launch',
            styleKey: 'controls.Button.primary',
            width: 220,
            height: 48,
          }).onClick(() => this.clearBundle(LAUNCH_BUNDLE.bundleId)),
          Button({
            text: 'Clear locale',
            styleKey: 'controls.Button.primary',
            width: 220,
            height: 48,
          }).onClick(() => this.clearBundle(LOCALE_BUNDLE.bundleId)),
          Button({
            text: 'Refresh files',
            styleKey: 'controls.Button.primary',
            width: 230,
            height: 48,
          }).onClick(() => this.refreshFileStates()),
        ]).itemSpacing(24),
        Spacer({ height: 22 }),
        HGroup([
          Image({
            imageUri: this.imageUri,
            loadingBitmapUri: 'pkg:/assets/images/loader.png',
            failedBitmapUri: 'pkg:/assets/images/icons/close@res.png',
            width: 320,
            height: 180,
          }),
          VGroup([
            Label({
              text: 'Active bundle: ' + (this.activeBundleId || 'none'),
              fontKey: 'Medium,22',
              width: 820,
              height: 36,
            }),
            Label({
              text: this.summary,
              fontKey: 'Medium,20',
              color: '#cccccc',
              width: 920,
              height: 128,
              wrap: true,
            }),
            Label({
              text: this.jsonPath ? 'JSON: ' + this.jsonPath : 'JSON path will appear here',
              fontKey: 'Small,18',
              color: '#aaaaaa',
              width: 920,
              height: 34,
            }),
            Label({
              text: this.fontPath ? 'Font: ' + this.fontPath : 'Font path will appear here',
              fontKey: 'Small,18',
              color: '#aaaaaa',
              width: 920,
              height: 34,
            }),
          ]).itemSpacing(8),
        ]).itemSpacing(34),
        Spacer({ height: 28 }),
        Label({
          text: 'This text switches to the downloaded font after a bundle succeeds.',
          fontKey: this.fontKey,
          color: '#ffffff',
          width: 1120,
          height: 48,
        }),
        Spacer({ height: 12 }),
        HGroup(RIG_BUNDLES.map((bundle) => this.renderBundleFilePanel(bundle))).itemSpacing(40),
      ]).itemSpacing(10).translation([120, 120]),
    ];
  }

  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    this.refreshFileStates();
  }

  private renderBundleFilePanel(bundle: RigBundle): ViewStruct<ViewState> {
    const bundleDir = getAssetBundleDir(bundle.args.bundleId, bundle.args.baseDir);
    return VGroup([
      Label({
        text: bundle.title + ': ' + bundle.args.bundleId,
        fontKey: 'MediumBold,24',
        width: 720,
        height: 36,
      }),
      Label({
        text: bundleDir,
        fontKey: 'Small,18',
        color: '#bbbbbb',
        width: 720,
        height: 30,
      }),
      ...this.getRigAssetRows(bundle).map((row) => this.renderAssetFileRow(row)),
    ]).itemSpacing(6);
  }

  private renderAssetFileRow(row: RigAssetRow): ViewStruct<ViewState> {
    return HGroup([
      Label({
        text: this.getFileRowText(row),
        fontKey: 'Small,18',
        color: this.getFileRowColor(row.path),
        width: 560,
        height: 54,
        wrap: true,
      }),
      Button({
        text: 'Delete',
        styleKey: 'controls.Button.primary',
        width: 130,
        height: 44,
      }).onClick(() => this.deleteAssetFile(row)),
    ]).itemSpacing(16);
  }

  private ensureBundle(args: AssetBundleEnsureArgs): void {
    this.status = 'Ensuring ' + args.bundleId;
    this.assetBundleManager().ensureBundle(args)
      .then((manifest) => {
        this.applyManifest(manifest);
        this.refreshFileStates();
      })
      .catch((reason) => {
        const manifest = (reason as { manifest?: AssetBundleManifest }).manifest;
        this.status = 'Failed: ' + String((reason as { message?: string }).message ?? reason);
        if (manifest) {
          this.applyManifest(manifest);
        }
        this.refreshFileStates();
      });
  }

  private clearBundle(bundleId: string): void {
    this.status = 'Clearing ' + bundleId;
    this.assetBundleManager().clearBundle({ bundleId })
      .then(() => {
        if (this.activeBundleId === bundleId) {
          this.activeBundleId = '';
          this.summary = 'Cleared ' + bundleId;
          this.imageUri = 'pkg:/assets/images/pixel.png';
          this.jsonPath = '';
          this.fontPath = '';
          this.fontKey = 'Medium,28';
        }
        this.status = 'Cleared ' + bundleId;
        this.refreshFileStates();
      })
      .catch((reason) => {
        this.status = 'Clear failed: ' + String(reason);
        this.refreshFileStates();
      });
  }

  private deleteAssetFile(row: RigAssetRow): void {
    this.status = 'Deleting ' + row.key + ' from ' + row.bundle.args.bundleId;
    this.fileManager().deleteFile({ path: row.path })
      .then((result) => {
        this.status = result.success ? 'Deleted ' + row.path : 'Delete skipped or failed: ' + row.path;
        this.refreshFileStates();
      })
      .catch((reason) => {
        this.status = 'Delete failed: ' + String(reason);
        this.refreshFileStates();
      });
  }

  private refreshFileStates(): void {
    const rows = RIG_BUNDLES.flatMap((bundle) => this.getRigAssetRows(bundle));
    this.fileManager().statMany({ paths: rows.map((row) => row.path) })
      .then((result) => {
        const nextStats: Record<string, FileStatResult> = {};
        for (const file of result.files) {
          nextStats[file.path] = file;
        }
        this.fileStatsByPath = nextStats;
        this.fileStatusVersion++;
      })
      .catch((reason) => {
        this.status = 'File refresh failed: ' + String(reason);
      });
  }

  private applyManifest(manifest: AssetBundleManifest): void {
    const imagePath = manifest.assets.image?.path ?? 'pkg:/assets/images/pixel.png';
    const jsonPath = manifest.assets.config?.path ?? manifest.assets.copy?.path ?? '';
    const fontPath = manifest.assets.font?.path ?? '';
    this.activeBundleId = manifest.bundleId;
    this.imageUri = imagePath;
    this.jsonPath = jsonPath;
    this.fontPath = fontPath;
    this.fontKey = fontPath ? fontPath + ',28' : 'Medium,28';
    this.status = 'Ready: ' + manifest.bundleId;
    this.summary = 'ready=' + this.joinKeys(manifest.readyKeys)
      + '\ndownloaded=' + this.joinKeys(manifest.downloadedKeys)
      + '\nfailed=' + this.joinKeys(manifest.failedKeys);
  }

  private assetBundleManager(): AssetBundleManager {
    return AppUtils.resolve<AssetBundleManager>('assetBundleManager');
  }

  private fileManager(): FileManager {
    return AppUtils.resolve<FileManager>('fileManager');
  }

  private getRigAssetRows(bundle: RigBundle): RigAssetRow[] {
    const rows: RigAssetRow[] = [];
    for (const asset of bundle.args.assets) {
      rows.push({
        bundle,
        key: asset.key,
        path: getAssetBundlePath(bundle.args.bundleId, asset.key, asset.url, asset.fileName, bundle.args.baseDir),
      });
    }
    return rows;
  }

  private joinKeys(keys: string[]): string {
    let text = '';
    for (let i = 0; i < keys.length; i++) {
      text += (i === 0 ? '' : ', ') + keys[i];
    }
    return text;
  }

  private getFileRowText(row: RigAssetRow): string {
    const stat = this.fileStatsByPath[row.path];
    const state = stat ? (stat.exists ? 'present' : 'missing') : 'unknown';
    const manifestAsset = this.assetBundleManager().getCachedManifest(row.bundle.args.bundleId)?.assets[row.key];
    const source = manifestAsset?.fromCache === true ? 'cached' : manifestAsset ? 'downloaded' : '';
    return row.key + ' - ' + state + (source ? ' - ' + source : '') + '\n' + row.path;
  }

  private getFileRowColor(path: string): string {
    const stat = this.fileStatsByPath[path];
    if (!stat) return '#dddddd';
    return stat.exists ? '#b9f6ca' : '#ffb3b3';
  }
}
