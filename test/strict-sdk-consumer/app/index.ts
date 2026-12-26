import { PlatformAppInitializer } from '@hs-platform/PlatformAppInitializer';
import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import type { AsyncCommand } from '@hs-src/hosanna-ui/async/AsyncApi';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { ComponentLibraryArchive } from '@hs-src/hosanna-bridge-targets/web/sg/ComponentLibraryArchive';

// Import the web initializer from a host-style entry point so TypeScript follows
// the same SDK dependency graph that strict web consumers compile.
void PlatformAppInitializer;
// The browser host loads ZIP component libraries using Uint8Array payloads.
void ComponentLibraryArchive;

// Legacy consumers must retain the app-level AppUtils surface when upgrading.
const app: BaseApp = AppUtils.getApp();
const command: AsyncCommand = AppUtils.getAsyncCommand();
AppUtils.sayText('Strict consumer compatibility', 0, app);
AppUtils.sayAudioGuideItem({ text: 'Selected', origin: app, dontRepeat: true });
void command;
