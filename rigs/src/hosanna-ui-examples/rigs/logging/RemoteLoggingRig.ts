// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { RemoteLoggingRigViewStruct, RemoteLoggingRig } from '@hs-generated/hosanna-ui-examples/rigs/logging/RemoteLoggingRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { RemoteLoggingRigState } from '@hs-generated/hosanna-ui-examples/rigs/logging/RemoteLoggingRig-generated-struct';
export { RemoteLoggingRigViewStruct, RemoteLoggingRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { remote } from '@hs-src/hosanna-ui/lib/logging';

@view('RemoteLoggingRig')
export class RemoteLoggingRigView extends BaseExampleScreenView<RemoteLoggingRigState> {
  private timerId: ReturnType<typeof setTimeout> | undefined;

  protected override getViews() {
    return [
      VGroup([
        Label({ text: 'Remote Logging Rig' }),
        Label({ text: 'Test all log levels with remote.log()' }),
        Label({ text: 'Open the extension Logs tab to see them with level filtering' }),

        Label({ text: 'String Logs:' }),
        Button({ text: 'Send Simple String Log' })
          .translation([0, 80])
          .onClick(() => {
            remote.log('This is a simple string log from the app');
          }),

        Label({ text: 'Object Logs with Levels:' }),
        Button({ text: 'Send DEBUG Level Log' })
          .translation([0, 130])
          .onClick(() => {
            remote.log({
              level: 'debug',
              message: 'This is a debug log with detailed information',
              data: { component: 'RemoteLoggingRig', method: 'debugTest', extra: 'verbose details' }
            });
          }),

        Button({ text: 'Send INFO Level Log' })
          .translation([0, 160])
          .onClick(() => {
            remote.log({
              level: 'info',
              message: 'This is an info log for general information',
              data: { user: 'test-user', action: 'navigation', page: 'logging-rig' }
            });
          }),

        Button({ text: 'Send WARN Level Log' })
          .translation([0, 190])
          .onClick(() => {
            remote.log({
              level: 'warn',
              message: 'This is a warning log for potential issues',
              data: { warning: 'deprecated-api', component: 'RemoteLoggingRig', suggestion: 'use-new-api' }
            });
          }),

        Button({ text: 'Send ERROR Level Log' })
          .translation([0, 220])
          .onClick(() => {
            remote.log({
              level: 'error',
              message: 'This is an error log for critical failures',
              stack: 'Error: Something went wrong\n    at RemoteLoggingRigView.onClick\n    at Button.handleClick',
              data: { errorCode: 'TEST_ERROR', component: 'RemoteLoggingRig', severity: 'high' }
            });
          }),

        Label({ text: 'Batch Operations:' }),
        Button({ text: 'Send Mixed Level Logs' })
          .translation([0, 270])
          .onClick(() => {
            remote.log({ level: 'debug', message: 'Debug: Starting batch operation' });
            setTimeout(() => remote.log({ level: 'info', message: 'Info: Processing step 1' }), 500);
            setTimeout(() => remote.log({ level: 'warn', message: 'Warn: Step 2 had a minor issue' }), 1000);
            setTimeout(() => remote.log({ level: 'error', message: 'Error: Step 3 failed completely' }), 1500);
            setTimeout(() => remote.log({ level: 'info', message: 'Info: Batch operation completed with errors' }), 2000);
          }),

        Button({ text: 'Send Rapid Fire Logs' })
          .translation([0, 300])
          .onClick(() => {
            for (let i = 0; i < 10; i++) {
              setTimeout(() => {
                const levels: ('debug' | 'info' | 'warn' | 'error')[] = ['debug', 'info', 'warn', 'error'];
                const level = levels[i % 4];
                remote.log({
                  level,
                  message: `Rapid fire log #${i + 1} with ${level} level`,
                  data: { batchId: 'rapid-test', sequence: i + 1 }
                });
              }, i * 200);
            }
          }),

        Button({ text: 'Test Fallback (disconnect extension)' })
          .translation([0, 330])
          .onClick(() => {
            remote.log('This should fallback to local console if extension is disconnected');
          }),

        Label({ text: 'Continuous Logging:' }),
        Button({ text: 'Start Auto Logging (every 2s)' })
          .translation([0, 380])
          .onClick(() => this.startAutoLogging()),

        Button({ text: 'Stop Auto Logging' })
          .translation([0, 410])
          .onClick(() => this.stopAutoLogging()),
      ])
    ];
  }

  private startAutoLogging(): void {
    if (this.timerId !== undefined) {
      this.stopAutoLogging();
    }

    const countInfo = { sendCount: 0 };

    this.timerId = setInterval(() => {
      if (countInfo.sendCount < 7) {
        this.sendNextLog();
        countInfo.sendCount++;
      } else {
        clearInterval(this.timerId!);
        this.timerId = undefined;
        setTimeout(() => {
          remote.log({
            level: 'info',
            message: 'Auto logging completed',
            data: { component: 'RemoteLoggingRig', action: 'autoLoggingComplete' }
          });
        }, 3000);
      }
    }, 2000);

    remote.log({
      level: 'info',
      message: 'Started automatic logging (up to 7 logs)',
      data: { component: 'RemoteLoggingRig', action: 'startAutoLogging' }
    });
  }

  private stopAutoLogging(): void {
    if (this.timerId !== undefined) {
      clearInterval(this.timerId);
      this.timerId = undefined;

      remote.log({
        level: 'info',
        message: 'Stopped automatic logging',
        data: { component: 'RemoteLoggingRig', action: 'stopAutoLogging' }
      });
    }
  }

  private sendNextLog(): void {
    const logTypes = [
      { level: 'debug', message: 'Debug log from auto-timer', data: { type: 'debug', sequence: 0 } }, // Placeholder for sequence
      { level: 'info', message: 'Info log from auto-timer', data: { type: 'info', sequence: 0 } }, // Placeholder for sequence
      { level: 'warn', message: 'Warning log from auto-timer', data: { type: 'warning', sequence: 0 } }, // Placeholder for sequence
      { level: 'error', message: 'Error log from auto-timer', data: { type: 'error', sequence: 0 } } // Placeholder for sequence
    ];

    const logIndex = 0; // Always send the first log type
    const logEntry = logTypes[logIndex];

    remote.log({
      ...logEntry,
      data: {
        ...logEntry.data,
        component: 'RemoteLoggingRig',
        autoGenerated: true,
      }
    });
  }

  public override onDisappear(): void {
    this.stopAutoLogging();
    super.onDisappear();
  }
}
