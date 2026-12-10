// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { InputEventLogRigViewStruct, InputEventLogRig } from '@hs-generated/hosanna-ui-examples/rigs/focus/InputEventLogRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { InputEventLogRigState } from '@hs-generated/hosanna-ui-examples/rigs/focus/InputEventLogRig-generated-struct';
export { InputEventLogRigViewStruct, InputEventLogRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import type { HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const MAX_LOG_LINES = 18;

@view('InputEventLogRig')
export class InputEventLogRigView extends BaseExampleScreenView<InputEventLogRigState> {
  @state private eventCount = 0;
  @state private lastSequence = '';
  @state private logs: string[] = [];

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Input Event Log',
          width: 1200,
          height: 58,
          fontKey: 'Medium,42',
        }),
        HGroup([
          Button({
            id: 'inputEventLogClearButton',
            text: 'Clear',
            width: 220,
            height: 58,
          }).onClick(() => this.clearLogs()),
        ]).height(64),
        Label({
          text: `Sequence: ${this.lastSequence}`,
          width: 1500,
          height: 44,
          fontKey: 'Medium,28',
        }),
        Rectangle({
          width: 1500,
          height: 2,
          color: '#555555',
        }),
        ...this.logs.map((line, index) => Label({
          id: `inputEventLogLine-${index}`,
          text: line,
          width: 1550,
          height: 36,
          fontKey: 'Medium,24',
          color: index === 0 ? '#FFFF80' : '#FFFFFF',
        })),
      ])
        .id('inputEventLogContainer')
        .isInitialFocus()
        .itemSpacing(8)
        .translation([160, 120])
        .onInputEvent((event: HsInputEvent) => {
          this.recordInputEvent(event);
          event.preventDefault = true;
        }),
    ];
  }

  private clearLogs(): void {
    this.eventCount = 0;
    this.lastSequence = '';
    this.logs = [];
  }

  private recordInputEvent(event: HsInputEvent): void {
    this.eventCount++;
    const line = this.formatEvent(event);
    this.logs = [line, ...this.logs].slice(0, MAX_LOG_LINES);
    this.lastSequence = this.logs
      .slice(0, 8)
      .map(log => this.extractState(log))
      .reverse()
      .join(' > ');
  }

  private formatEvent(event: HsInputEvent): string {
    const viewId = event.view?.id ?? 'none';
    const targetId = event.target?.id ?? '';
    const longPress = event.longPress;
    const elapsed = longPress ? ` elapsed=${Math.floor(longPress.elapsedMs)}ms` : '';
    const progress = longPress ? ` progress=${Math.floor(longPress.progress * 100)}%` : '';
    const cancelled = longPress?.isCancelled ? ` cancelled=${longPress.cancelReason ?? 'true'}` : '';
    const target = targetId ? ` target=${targetId}` : '';

    return [
      `${this.eventCount}.`,
      `key=${event.key}`,
      `raw=${event.rawKey}`,
      `state=${event.keyState}`,
      `press=${event.isKeyPress ? 'Y' : 'N'}`,
      `release=${event.isKeyRelease ? 'Y' : 'N'}`,
      `source=${event.sourceAdapter}`,
      `view=${viewId}${target}`,
      `${elapsed}${progress}${cancelled}`.trim(),
    ].filter(Boolean).join('  ');
  }

  private extractState(log: string): string {
    const marker = 'state=';
    const start = log.indexOf(marker);
    if (start < 0) return '';
    const rest = log.slice(start + marker.length);
    const stateEndIndex = rest.indexOf('  ');
    return stateEndIndex < 0 ? rest : rest.slice(0, stateEndIndex);
  }
}
