// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HttpRigViewStruct, HttpRig } from '@hs-generated/hosanna-ui-examples/rigs/async/HttpRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { HttpRigState } from '@hs-generated/hosanna-ui-examples/rigs/async/HttpRig-generated-struct';
export { HttpRigViewStruct, HttpRig };


import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import { HttpMethod } from '@hs-src/hosanna-ui/hosanna-api';
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { CheckBox } from '@hs-src/hosanna-ui/views/controls/CheckBox';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';


@view('HttpRig')
export class HttpRigView extends BaseExampleScreenView<HttpRigState> {

  @state loadingState: string = '';
  @state result = '';
  @state method: HttpMethod = HttpMethod.Get;
  @state useQueryParams = false;
  @state useJsonContent = false;

  private httpMethodCommandMap = {
    [HttpMethod.Get]: 'Http.Get',
    [HttpMethod.Post]: 'Http.Post',
    [HttpMethod.Patch]: 'Http.Patch',
    [HttpMethod.Put]: 'Http.Put',
    [HttpMethod.Delete]: 'Http.Delete',
    [HttpMethod.Head]: 'Http.Head'
  };

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'HTTP Rig with Multiple Methods'
        }),
        Spacer({
          height: 50
        }),
        VGroup([
          HGroup([
            CheckBox({
              text: 'GET',
              isChecked: this.method === HttpMethod.Get,
              styleKey: 'controls.CheckBox.default',
              labelStyleKey: 'controls.Label.checkbox',
              height: 40,
              width: 100
            }).onCheckChange(() => this.method = HttpMethod.Get),
            CheckBox({
              text: 'POST',
              isChecked: this.method === HttpMethod.Post,
              styleKey: 'controls.CheckBox.default',
              labelStyleKey: 'controls.Label.checkbox',
              height: 40,
              width: 100

            }).onCheckChange(() => this.method = HttpMethod.Post),
            CheckBox({
              text: 'PATCH',
              isChecked: this.method === HttpMethod.Patch,
              styleKey: 'controls.CheckBox.default',
              labelStyleKey: 'controls.Label.checkbox',
              height: 40,
              width: 100
            }).onCheckChange(() => this.method = HttpMethod.Patch),
            CheckBox({
              text: 'PUT',
              isChecked: this.method === HttpMethod.Put,
              styleKey: 'controls.CheckBox.default',
              labelStyleKey: 'controls.Label.checkbox',
              height: 40,
              width: 100
            }).onCheckChange(() => this.method = HttpMethod.Put),
            CheckBox({
              text: 'DELETE',
              isChecked: this.method === HttpMethod.Delete,
              styleKey: 'controls.CheckBox.default',
              labelStyleKey: 'controls.Label.checkbox',
              height: 40,
              width: 100
            }).onCheckChange(() => this.method = HttpMethod.Delete),
            CheckBox({
              text: 'HEAD',
              isChecked: this.method === HttpMethod.Head,
              styleKey: 'controls.CheckBox.default',
              labelStyleKey: 'controls.Label.checkbox',
              height: 40,
              width: 100
            }).onCheckChange(() => this.method = HttpMethod.Head)
          ]).itemSpacing(50)
        ]),

        Spacer({
          height: 50
        }),
        Button({
          text: `Toggle Query Params: ${this.useQueryParams}`,
          styleKey: 'controls.Button.primary',
          width: 300,
          height: 40
        }).onClick(() => this.useQueryParams = !this.useQueryParams),
        Button({
          text: `Toggle JSON Content: ${this.useJsonContent}`,
          styleKey: 'controls.Button.primary',
          width: 300,
          height: 40
        }).onClick(() => this.useJsonContent = !this.useJsonContent),
        Spacer({
          height: 20
        }),
        Label({
          text: `Request Details:\nMethod: ${this.method}\nURL: ${this.useQueryParams
            ? 'https://jsonplaceholder.typicode.com/posts?userId=1'
            : 'https://jsonplaceholder.typicode.com/posts'
            }\nUse JSON Content: ${this.useJsonContent}`,
          numLines: 5,
          width: 1000
        }),
        Spacer({
          height: 20
        }),
        Button({
          text: 'Execute Request',
          styleKey: 'controls.Button.primary',
          width: 300,
          height: 50
        }).isInitialFocus()
          .onClick(() => {
            this.loadingState = 'loading';
            this.result = '';
            const url = this.useQueryParams
              ? 'https://jsonplaceholder.typicode.com/posts?userId=1'
              : 'https://jsonplaceholder.typicode.com/posts';
            const body = this.useJsonContent
              ? { title: 'foo', body: 'bar', userId: 1 }
              : undefined;

            return this.dispatch<IHsFetchResponse>(this.httpMethodCommandMap[this.method], {
              url,
              body
            })
              .then<void>((response: IHsFetchResponse) => {
                this.loadingState = 'loaded';
                this.result = JSON.stringify(response);
              })
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .catch((reason: any): void => {
                //FIXME
                //error is not propagated in the promise chain
                this.loadingState = 'error ' + reason;
              });
          }),

        Spacer({
          height: 50
        }),
        Label({
          text: `State: ${this.loadingState}`
        }),
        Label({
          text: `Result: ${this.result}`,
          width: 1000,
          wrap: true
        })
      ])
    ];
  }
}
