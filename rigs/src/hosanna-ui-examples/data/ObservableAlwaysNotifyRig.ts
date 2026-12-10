// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ObservableAlwaysNotifyRigViewStruct, ObservableAlwaysNotifyRig } from '@hs-generated/hosanna-ui-examples/data/ObservableAlwaysNotifyRig-generated-struct';

export { ObservableAlwaysNotifyRigViewStruct, ObservableAlwaysNotifyRig };

import { observable, observableField, view } from '@hs-src/hosanna-ui/lib/decorators';
import { HsObservable } from '@hs-src/hosanna-ui/hosanna-api';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';


/** `setField` notifies even when assigning the same boolean value. */
export class AlwaysNotifyObservable extends HsObservable {
  @observableField(true)
  isUpdated = false;
}

/** Default: assigning the same value again does not notify observers. */
export class DedupeObservable extends HsObservable {
  @observableField()
  isUpdated = false;
}

export interface ObservableAlwaysNotifyRigState extends ViewState {
  alwaysNotifyDemo?: AlwaysNotifyObservable;
  dedupeDemo?: DedupeObservable;
}

@view('ObservableAlwaysNotifyRig')
export class ObservableAlwaysNotifyRigView extends BaseExampleScreenView<ObservableAlwaysNotifyRigState> {
  @observable(['isUpdated'])
  alwaysNotifyDemo = new AlwaysNotifyObservable();

  @observable(['isUpdated'])
  dedupeDemo = new DedupeObservable();

  /** Increments every time `getViews()` runs (each view rebuild). */
  private _viewUpdateCount = 0;

  private _alwaysNotifyLines: string[] = [];
  private _dedupeLines: string[] = [];

  protected override onObservableFieldUpdated(observableFieldName: string, field?: string): boolean {
    if (field === 'isUpdated') {
      if (observableFieldName === 'alwaysNotifyDemo') {
        const o = this.alwaysNotifyDemo;
        this._alwaysNotifyLines.push(
          `notify #${this._alwaysNotifyLines.length + 1} · HsObservable.version=${o.version} · isUpdated=${String(o.getField('isUpdated'))}`
        );
      } else if (observableFieldName === 'dedupeDemo') {
        const o = this.dedupeDemo;
        this._dedupeLines.push(
          `notify #${this._dedupeLines.length + 1} · HsObservable.version=${o.version} · isUpdated=${String(o.getField('isUpdated'))}`
        );
      }
    }
    return super.onObservableFieldUpdated(observableFieldName, field);
  }

  private clearLogs(): void {
    this._alwaysNotifyLines = [];
    this._dedupeLines = [];
    this.makeDirty('alwaysNotifyDemo');
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    this._viewUpdateCount++;
    return [
      VGroup([
        Label({
          text: 'Observable always-notify demo: @observableField(true) vs @observableField() on boolean isUpdated',
        }),
        Label({
          text:
            `getViews() / view rebuild count: ${this._viewUpdateCount}\n` +
            'Expectation: repeated “Set isUpdated FALSE” on the left still notifies; on the right the second identical assign does not notify.',
        }),
        Spacer({ height: 16 }),

        HGroup([
          Label({ text: 'alwaysNotify (@observableField(true))' }),
          Spacer({ width: 40 }),
          Label({ text: `version: ${this.alwaysNotifyDemo.version}` }),
        ]),
        HGroup([
          Button({ text: 'Set isUpdated TRUE' }).onClick(() => {
            this.alwaysNotifyDemo.isUpdated = true;
          }),
          Button({ text: 'Set isUpdated FALSE' }).onClick(() => {
            this.alwaysNotifyDemo.isUpdated = false;
          }),
        ]),
        Label({
          text: this._alwaysNotifyLines.length ? this._alwaysNotifyLines.join('\n') : '(no isUpdated notifications yet)',
          wrap: true,
          width: 900,
          height: 180,
        }),

        Spacer({ height: 24 }),

        HGroup([
          Label({ text: 'dedupe default (@observableField())' }),
          Spacer({ width: 40 }),
          Label({ text: `version: ${this.dedupeDemo.version}` }),
        ]),
        HGroup([
          Button({ text: 'Set isUpdated TRUE' }).onClick(() => {
            this.dedupeDemo.isUpdated = true;
          }),
          Button({ text: 'Set isUpdated FALSE' }).onClick(() => {
            this.dedupeDemo.isUpdated = false;
          }),
        ]),
        Label({
          text: this._dedupeLines.length ? this._dedupeLines.join('\n') : '(no isUpdated notifications yet)',
          wrap: true,
          width: 900,
          height: 180,
        }),

        Spacer({ height: 24 }),
        Button({ text: 'Clear logs (keeps observables)' }).onClick(() => this.clearLogs()),
      ])
        .itemSpacing(8)
        .translation([80, 80]),
    ];
  }
}
