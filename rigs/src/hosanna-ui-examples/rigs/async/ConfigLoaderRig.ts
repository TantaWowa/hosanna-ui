// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ConfigLoaderRigViewStruct, ConfigLoaderRig } from '@hs-generated/hosanna-ui-examples/rigs/async/ConfigLoaderRig-generated-struct';

export { ConfigLoaderRigViewStruct, ConfigLoaderRig };

import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { IConfigurationLoader } from '@hs-src/hosanna-ui/lib/ConfigurationLoader';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export interface ConfigLoaderRigState extends ViewState {
  lastResult: string;
}

@view('ConfigLoaderRig')
export class ConfigLoaderRigView extends BaseExampleScreenView<ConfigLoaderRigState> {
  @state private lastResult: string;

  private configurationLoader = AppUtils.resolve<IConfigurationLoader>('configurationLoader');

  constructor() {
    super();
    this.lastResult = 'No configuration loaded yet';
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({
          width: 1920,
          height: 1080,
          color: '#1a1a1a',
        }),
        VGroup([
          Label({
            text: 'Configuration Loader Rig',
            fontKey: 'LargeBold,40',
          }),
          Label({
            text: 'This rig demonstrates configuration loading with error handling.',
            fontKey: 'Medium,24',
          }),
          Label({
            text: `Last result: ${this.lastResult}`,
            fontKey: 'Medium,20',
            color: '#ffffff',
          }),
          Button({
            text: 'Load Valid Debug Config',
            width: 400,
            height: 60,
          })
            .onClick(() => {
              this.loadValidConfig();
            }),
          Button({
            text: 'Load Non-Existent Config (Shows Error)',
            width: 400,
            height: 60,
          })
            .onClick(() => {
              this.loadInvalidConfig();
            }),
          Button({
            text: 'Load App Config',
            width: 400,
            height: 60,
          })
            .onClick(() => {
              this.loadAppConfig();
            }),
          Label({
            text: 'The second button will show a configuration error dialog because the file does not exist.',
            fontKey: 'Medium,16',
            color: '#cccccc',
          }),
        ])
          .itemSpacing(20)
      ]),
    ];
  }

  private loadValidConfig() {
    try {
      const config = this.configurationLoader.loadBuildConfig();
      this.lastResult = `✅ Successfully loaded build config with ${Object.keys(config).length} settings`;
      console.info('Loaded build config:', config);
    } catch (error) {
      this.lastResult = `❌ Failed to load build config: ${error}`;
      console.error('Error loading build config:', error);
    }
  }

  private loadInvalidConfig() {
    // Load a file that doesn't exist to trigger the error dialog
    try {
      this.configurationLoader.loadJsonFile('pkg:/assets/meta/build-config.nonexistent.json', 'Test configuration error');
      this.lastResult = '❌ Unexpected success';
    } catch (error) {
      this.lastResult = `❌ Error dialog should appear: ${error}`;
      console.info('Error occurred:', error);
    }
  }

  private loadAppConfig() {
    this.configurationLoader.loadAppConfig().then(() => {
      this.lastResult = '✅ Successfully loaded app config';
      console.info('App config loaded successfully');
    }).catch((error) => {
      this.lastResult = `❌ Failed to load app config: ${error}`;
      console.error('Error loading app config:', error);
    });
  }
}
