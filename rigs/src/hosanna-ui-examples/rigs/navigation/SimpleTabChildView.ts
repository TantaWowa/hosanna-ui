// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SimpleTabChildViewViewStruct, SimpleTabChildView } from '@hs-generated/hosanna-ui-examples/rigs/navigation/SimpleTabChildView-generated-struct';

import { view, state } from '@hs-src/hosanna-ui/lib/decorators';


export { SimpleTabChildViewViewStruct, SimpleTabChildView }
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { getRandomColor } from '@hs-src/hosanna-ui/views/lib/ComponentUtils';
import { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export interface SimpleTabChildViewState extends ViewState {
  title: string;
}

@view('SimpleTabChildView')
export class SimpleTabChildViewView extends BaseExampleScreenView<SimpleTabChildViewState> {
  @state title = '';
  @state backgroundColor = getRandomColor()

  protected getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({ color: this.backgroundColor }).size(1920, 1080),
      Label({ text: this.title }).translation([960, 540])
        .canReceiveFocus(true)
        .isInitialFocus()
    ];
  }

  override onDidAddToAggregateView(view: IAggregateView): void {
    super.onDidAddToAggregateView(view);
    console.info('SimpleTabChildViewView.onDidAddToAggregateView', this.id, this.title);
  }

  override onDidRemoveFromAggregateView(view: IAggregateView): void {
    super.onDidRemoveFromAggregateView(view);
    console.info('SimpleTabChildViewView.onDidRemoveFromAggregateView', this.id, this.title);
  }

  override onWillAddToAggregateView(view: IAggregateView): void {
    super.onWillAddToAggregateView(view);
    console.info('SimpleTabChildViewView.onWillAddToAggregateView', this.id, this.title);
  }

  override onWillRemoveFromAggregateView(view: IAggregateView): void {
    super.onWillRemoveFromAggregateView(view);
    console.info('SimpleTabChildViewView.onWillRemoveFromAggregateView', this.id, this.title);
  }

  override onAppear(): void {
    super.onAppear();
    console.info('SimpleTabChildViewView.onAppear', this.id, this.title);
  }

  override onDisappear(): void {
    super.onDisappear();
    console.info('SimpleTabChildViewView.onDisappear', this.id, this.title);
  }
}