import { HsObservable } from '../hosanna-api';
import { observableField } from './decorators';
import { IRemoteDebugCommand, RemoteDebugCommand } from './debugger/remote-debug-types';

/**
 * SharedRemoteDebugState manages the status and logs for remote debugging.
 * Extends HsObservable to provide observable state for UI updates.
 */
export class SharedRemoteDebugState extends HsObservable {
  /**
   * Observable status text for display in the UI.
   * Updated whenever a new status message is logged.
   */
  @observableField statusText: string = 'Waiting for connection...';

  /**
   * Buffer holding the most recent status messages.
   */
  private statusBuffer: string[] = [];
  /**
   * Maximum number of messages to keep in the status buffer.
   */
  private maxMessages = 10;

  /**
   * Logs a status message to the buffer and updates the observable statusText.
   * If the buffer exceeds maxMessages, the oldest message is removed.
   * @param text - The status message to log.
   */
  logStatus(text: string) {
    if (this.statusBuffer.length >= this.maxMessages) {
      this.statusBuffer.shift();
    }
    this.statusBuffer.push(text);
    // Show most recent first
    this.statusText = this.statusBuffer.slice().join('\n');
  }

  /**
   * Reports a received remote debug command by logging a corresponding status message.
   * @param command - The remote debug command to report.
   */
  reportCommand(command: IRemoteDebugCommand) {
    switch (command.command) {
      case RemoteDebugCommand.Connect: {
        this.logStatus('Received: Connect');
        break;
      }
      case RemoteDebugCommand.GetHsViews: {
        this.logStatus('Received: GetHsViews');
        break;
      }
      case RemoteDebugCommand.GetSGViews: {
        this.logStatus('Received: GetSGViews');
        break;
      }
      case RemoteDebugCommand.GetIOC: {
        this.logStatus('Received: GetIOC');
        break;
      }
      case RemoteDebugCommand.SetSGFields: {
        this.logStatus('Received: SetSGFields');
        break;
      }
      case RemoteDebugCommand.SetHSFields: {
        this.logStatus('Received: SetHSFields');
        break;
      }
    }
  }
}