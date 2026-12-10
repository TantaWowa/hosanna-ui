import { remote } from '@hs-src/hosanna-ui/lib/logging';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ComponentLibraryAssetRigViewStruct, ComponentLibraryAssetRig } from '@hs-generated/hosanna-ui-examples/rigs/async/ComponentLibraryAssetRig-generated-struct';
export { ComponentLibraryAssetRigViewStruct, ComponentLibraryAssetRig };
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import type { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import type { AssetBundleEnsureArgs, AssetBundleManifest } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';
import { AssetBundleManager } from '@hs-src/hosanna-ui/lib/assets/AssetBundleManager';
import { FileManager } from '@hs-src/hosanna-ui/lib/files/FileManager';
import type { IBuildConfig } from '@hs-src/hosanna-ui/views/lib/BuildConfig';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('ComponentLibraryAssetRig')
export class ComponentLibraryAssetRigView extends BaseExampleScreenView<ViewState> {
  @state status = 'Choose cold load';
  @state summary = '';
  @state imageUri = '';
  @state fontKey = 'Medium,40';
  @state fontPath = '';
  private descriptor?: AssetBundleEnsureArgs;
  private generation = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    const margin = 100;
    const width = 1600;
    const buttonWidth = 240;
    const buttonFont = 'Medium,32';
    return [VGroup([
      Label({ text: 'Component-library asset delivery', fontKey: 'LargeBold,40', width, height: 60, wrap: true }),
      Label({ id: 'compLibAssetStatus', text: this.status, fontKey: 'Medium,32', width, height: 70, wrap: true }),
      HGroup([
        Button({ id: 'compLibCold', text: 'Cold load', width: buttonWidth, height: 50, titleFontKey: buttonFont }).isInitialFocus().onClick(() => this.load('v1', true)),
        Button({ id: 'compLibWarm', text: 'Warm cache', width: buttonWidth, height: 50, titleFontKey: buttonFont }).onClick(() => this.ensure()),
        Button({ id: 'compLibMissing', text: 'Missing file', width: buttonWidth, height: 50, titleFontKey: buttonFont }).onClick(() => this.missing()),
        Button({ id: 'compLibVersion', text: 'Version 2', width: buttonWidth, height: 50, titleFontKey: buttonFont }).onClick(() => this.load('v2', false)),
      ]).itemSpacing(20),
      HGroup([
        Button({ id: 'compLibFailLoad', text: 'Fail download', width: 300, height: 50, titleFontKey: buttonFont }).onClick(() => this.fail(false)),
        Button({ id: 'compLibFailExtract', text: 'Fail extraction', width: 300, height: 50, titleFontKey: buttonFont }).onClick(() => this.fail(true)),
        Button({ id: 'compLibEmbedded', text: 'Embedded', width: 300, height: 50, titleFontKey: buttonFont }).onClick(() => this.embedded()),
      ]).itemSpacing(20),
      Image({ id: 'compLibAssetImage', imageUri: this.imageUri, width: Math.min(320, width), height: 180 }),
      Label({ id: 'compLibAssetFont', text: 'Wild italic WWW iii 123', fontKey: this.fontKey, width, height: 80 }),
      Label({ id: 'compLibAssetFontPath', text: this.fontPath, fontKey: 'Medium,32', width, height: 48, wrap: true }),
      Label({ id: 'compLibAssetSummary', text: this.summary, fontKey: 'Medium,32', width, height: 130, wrap: true }),
    ]).translation([margin, 90]).itemSpacing(20)];
  }

  override onUnmount(): void { this.generation++; super.onUnmount(); }

  private load(version: string, cold: boolean): void {
    const baseUrl = AppUtils.resolve<IBuildConfig>('buildConfig').getConfig<string>('compLibProof.baseUrl');
    if (!baseUrl) { this.status = 'Configure compLibProof.baseUrl to the regression asset server'; return; }
    const generation = ++this.generation;
    this.status = 'Loading descriptor ' + version;
    this.dispatch<IHsFetchResponse>('Http.Get', { url: baseUrl + '/' + version + '/comp-lib-proof/asset-bundle.json' }).then(response => {
      if (generation !== this.generation) return;
      const descriptor = response.json as unknown as AssetBundleEnsureArgs;
      this.descriptor = { ...descriptor, compLib: { ...descriptor.compLib!, uri: baseUrl + '/' + version + '/comp-lib-proof/library.zip' } };
      if (cold) {
        this.manager().clearBundle({ bundleId: descriptor.bundleId }).then(() => this.ensure());
      } else {
        this.ensure();
      }
    }).catch(reason => { this.status = 'Failed: ' + String(reason); });
  }

  private embedded(): void {
    if (this.descriptor?.bundleId === 'comp-lib-default') { this.ensure(); return; }
    const generation = ++this.generation;
    this.status = 'Loading embedded default';
    AppUtils.resolve<FileManager>('fileManager').readFile({ path: 'pkg:/assets/component-libraries/comp-lib-default/asset-bundle.json' }).then(result => {
      if (generation !== this.generation) return;
      if (!result.success || !result.text) throw new Error(result.error ?? 'Embedded descriptor is missing');
      const descriptor = JSON.parse(result.text) as AssetBundleEnsureArgs;
      this.descriptor = descriptor;
      return this.manager().clearBundle({ bundleId: descriptor.bundleId }).then(() => {
        if (generation === this.generation) this.ensure();
      });
    }).catch(reason => {
      if (generation === this.generation) this.status = 'Failed: ' + String(reason);
    });
  }

  private ensure(args?: AssetBundleEnsureArgs): void {
    const descriptor = args ?? this.descriptor;
    if (!descriptor) { this.load('v1', false); return; }
    const generation = ++this.generation;
    const elapsed = CreateObject<ISGROTimespan>('roTimespan');
    elapsed.Mark();
    this.status = 'Ensuring bundle';
    remote.log('[CompLibAssetRig] ensure ' + JSON.stringify({ version: descriptor.version, library: descriptor.compLib?.uri }));
    this.manager().ensureBundle(descriptor).then(manifest => {
      if (generation !== this.generation) return;
      this.applyManifest(manifest, elapsed.TotalMilliseconds());
    }).catch(reason => {
      if (generation !== this.generation) return;
      const failure = reason as { message?: string; manifest?: AssetBundleManifest };
      this.status = 'Failed: ' + (failure.message ?? String(reason));
      this.summary = JSON.stringify(failure.manifest?.assets ?? {});
      remote.log('[CompLibAssetRig] failed ' + this.summary);
    });
  }

  private applyManifest(manifest: AssetBundleManifest, elapsed: number): void {
    this.imageUri = this.manager().resolve(manifest.bundleId, 'image') ?? '';
    this.fontPath = this.manager().resolve(manifest.bundleId, 'font') ?? '';
    this.fontKey = this.fontPath + (',40');
    this.status = 'Ready';
    this.summary = 'ready=' + manifest.readyKeys.length + ' downloaded=' + manifest.downloadedKeys.length + ' failed=' + manifest.failedKeys.length
      + ' workers=' + (manifest.workerCount ?? 0) + ' elapsed=' + elapsed + 'ms';
    remote.log('[CompLibAssetRig] ' + JSON.stringify({ elapsed, manifest }));
  }

  private missing(): void {
    if (!this.descriptor) return;
    const path = this.manager().resolve(this.descriptor.bundleId, 'image');
    if (path) AppUtils.resolve<FileManager>('fileManager').deleteFile({ path }).then(() => this.ensure());
  }

  private fail(extraction: boolean): void {
    if (!this.descriptor?.compLib) return;
    this.ensure({ ...this.descriptor, forceDownload: true,
      version: extraction ? 'wrong-version' : this.descriptor.version,
      compLib: { ...this.descriptor.compLib, uri: this.descriptor.compLib.uri + (extraction ? '' : '.missing.zip') },
    });
  }

  private manager(): AssetBundleManager { return AppUtils.resolve<AssetBundleManager>('assetBundleManager'); }
}
