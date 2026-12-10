// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { RepeaterViewStruct, Repeater } from '@hs-generated/hosanna-ui/views/groups/Repeater-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { RepeaterState } from '@hs-generated/hosanna-ui/views/groups/Repeater-generated-struct';
export { RepeaterViewStruct, Repeater };

import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { IHosannaView, ViewState, ViewStruct } from '../lib/view-api';
import { JsonData } from '../../async/AsyncApi';
import { VGroup } from './VGroup';
import { HGroup } from './HGroup';
import { Spacer } from './Spacer';
import { Group } from './Group';
import { Direction } from '../../hosanna-api';
import { Rectangle } from '../primitives/Rectangle';


export interface IRepeaterDebugInfo {
  preBufferSize: [number, number];
  postBufferSize: [number, number];
  virtualStartIndex: number;
  virtualEndIndex: number;
  visibleIds: string[];
  updateCount: number;
  info?: string;
  wrapperSize: [number, number];
  totalSizeInDirection: string;
  id: string;
}

enum RepeaterSizeType {
  None,
  Constant,
  GetSizeBased,
  TranslationBased,
  Precalculated
}

const layoutFields: Record<string, boolean> = {
  'items': true,
  'direction': true,
  'itemspacing': true,
  'constantviewsize': true,
  'getviewsize': true,
  'gettranslation': true,
  'padding': true,
};

/**
 * The repeater view is a view that can display a list of items in a scrollable view.
 * It can be used to display a list of items in a grid or a list.
 *
 * The layout of the repeater is based on the direction, item spacing, and the size of the items.
 *
 * The algorithm used is to create an empty space before the first displayed item, of the size of any items that
 * would be displayed before the first item, and then display the items in the repeater.
 * After the last displayed item, it creates an empty space of the size of any items that would be displayed after the last item.
 *
 *  i.e. [PRE_SPACER] [VISIBLE_ITEMS] [POST_SPACER]
 *  e.g. [Spacer representing items 0..5] [Items 6..10] [Spacer representing items 11..15]
 *
 * As an optmiization, the POST_SPACER is 2000 pixels in size, until the user scrolls within a few items before the end of the list, whenceforth it shall shrink to fit the remaining items. NOT YET IMPLEMENTED.
 *
 * For this reason, it is essential for the repeater to know the size of the items in the repeater.
 * Whenever the items change, it will recalculate the sizes of the items, and their translations.
 *
 * These sizes and translations are used to determine the size and position of the spacer items before and after the visible items, and the visible items themselves.
 *
 * The repeater will also update the visible items based on the current translation of the repeater.
 *
 * Optimizations when translation can be calculated.
 * Each time we get a new repeater item, we can call getTranslation, to calcluate the translation.
 * If this is available, it means the first one we call on the left is the SIZE of the first pre-buffer spacer.
 * WE also know that the last item's (i.e. items.length - 1) translation + it's size - last visible item translation + size, will be the size of the post-buffer spacer.
 *
 * e.g when we have getTranslation available:
 * [Spacer representing items 0..5] [Items 6..10] [Spacer representing items 11..15]
 * Can be ascertained with the following calculations:
 * - preBufferSize = getTranslation(items[0]) // size of the first item
 * - postBufferSize = getTranslation(items[items.length - 1]) + getViewSize(items[items.length - 1]) - getTranslation(visibleItems[visibleItems.length - 1])
 *
 * As a further optimization, the repeater can cache sizes and translations of items.
 */
@view('Repeater')
export class RepeaterView extends BaseView<RepeaterState> {
  /**
   * The items to display in the repeater.
   */
  @state items: JsonData[] = [];

  /**
   * The size of the visible area in the direction of the repeater.
   */
  @state visibleSizeInDirection = 0;

  /**
   * The direction of the repeater.
   */
  @state direction: Direction = Direction.Vertical;

  /**
   * The spacing between items in the repeater.
   */
  @state itemSpacing = 0;
  @state preCalculatedSizes: [number, number][] = [];
  @state minNumberItemsBefore = 1;
  @state minNumberItemsAfter = 0;
  @state showBuffers = false;

  /**
   * If the view size is constant, it can be set here. This will be used instead of getViewSize.
   */
  @state constantViewSize: [number, number] | undefined = undefined;

  /**
   * Returns a view for each item in the repeater.
   * @returns a view for each item in the repeater.
   */
  @state getView: (item: JsonData, itemIndex: number) => ViewStruct<ViewState> = () => { return Group([]) };

  /**
   * Provides a means to calculate the size of the view in the direction of the repeater, when view.size is not constant.
   * @returns the size of the view in the direction of the repeater.
   */
  @state getViewSize?: (item: JsonData, index: number) => [number, number];
  // @state getViewSize?: (item: JsonData, index: number) => [number, number] = () => {
  //   return [0, 0];
  // };

  /**
   * NOTE YET IMPLEMENTED.
   * This is an optimiztion that will speed up performance.
   *
   * @returns the translation of the item in the repeater.
   */
  @state getViewTranslation?: (item: JsonData, index: number) => [number, number];


  @state updateCount = 0;
  @state padding = 0;

  private wrapperSize: [number, number] = [0, 0];

  private totalSizeInDirection = 0;

  private virtualStartIndex = 0;
  private virtualEndIndex = 0;
  private directionIndex = 1; // 0 for horizontal, 1 for vertical
  private preBufferSize: [number, number] = [0, 0];
  private postBufferSize: [number, number] = [0, 0];
  private visibleItems: JsonData[] = [];
  private visibleItemsSize: number = 0; // the size of the visible items in the direction of the repeater
  private lastMovementDirection = 0;

  private sizeType: RepeaterSizeType = RepeaterSizeType.None;

  private isUsingApproximatePostBufferSize = false; // if true, the post buffer size will be set to a large value, and will shrink when the user scrolls close to the end of the list.
  private postBufferApproximateSize = 99999;
  private layoutCalculationsAreInvalid = true;


  // Note - for now we are precalculating non-constant sizes, to make life easier
  private itemSizes: [number, number][] = []
  private positionsAtIndex: number[] = []

  protected override getViews(): ViewStruct<ViewState>[] {
    if (this.layoutCalculationsAreInvalid) {
      this.recalculateItemLayout();
    }

    const Wrapper = this.direction === Direction.Vertical ? VGroup : HGroup;
    if (this.id === 'episodeList') {
      console.info('--------------------------------------------------');
      console.info('RepeaterView.getViews() VSI: ', this.virtualStartIndex, ' VEI: ', this.virtualEndIndex, '', this.visibleItems.length);
      console.info('RepeaterView.getViews() PreBS: ', this.preBufferSize[0], '', this.preBufferSize[1]);
      console.info('RepeaterView.getViews() PostBS: ', this.postBufferSize[0], '', this.postBufferSize[1]);
    }

    const repeatedViews = this.visibleItems.map((item: JsonData, itemIndex: number) => {
      return this.getView(item, itemIndex + Math.max(0, this.virtualStartIndex))
    });

    return [
      Wrapper([
        this.showBuffers ? Rectangle({
          width: this.preBufferSize[0],
          height: this.preBufferSize[1],
          color: '#00ff00',
        })
          .id('preBuffer')
          : Spacer({
            id: 'preSpacer',
            width: this.preBufferSize[0],
            height: this.preBufferSize[1]
          }),

        ...repeatedViews,
        this.showBuffers ? Rectangle({
          width: this.postBufferSize[0],
          height: this.postBufferSize[1],
          color: '#0000ff',
        })
          .id('postBuffer')
          : Spacer({
            id: 'postSpacer',
            width: this.postBufferSize[0],
            height: this.postBufferSize[1]
          })
      ])
        .id('wrapper')
        .width(this.wrapperSize[0])
        .height(this.wrapperSize[1])
        .itemSpacing(this.itemSpacing)
    ];
  }

  // ***************************************************************************
  // * Public methods
  // ***************************************************************************

  private lastDelta = 0;
  updateLayout(newTranslation: [number, number]): void {
    const delta = newTranslation[this.directionIndex];

    if (delta > this.lastDelta) {
      this.lastMovementDirection = 1; // scrolling down or right
    } else if (delta < this.lastDelta) {
      this.lastMovementDirection = 1; // scrolling up or left
    } else {
      this.lastMovementDirection = 0; // no movement
    }

    console.info('Repeater.updateLayout "', this.id, '", delta: ', delta);
    this.preparePreBuffer(delta);
    this.prepareVisibleItems(delta);
    this.preparePostBuffer(delta);
    this.updateCount++;
    this.lastDelta = delta;
  }

  getDebugInfo(): IRepeaterDebugInfo {
    return {
      preBufferSize: this.preBufferSize,
      postBufferSize: this.postBufferSize,
      info: `LMD: ${this.lastMovementDirection}, ST: ${this.sizeType},  LD: ${this.lastDelta}`,
      virtualStartIndex: this.virtualStartIndex,
      virtualEndIndex: this.virtualEndIndex,
      visibleIds: this.visibleItems.map((item: JsonData) => item.id),
      updateCount: this.updateCount,
      wrapperSize: this.wrapperSize,
      totalSizeInDirection: `${this.totalSizeInDirection} ${this.isUsingApproximatePostBufferSize ? '(approximate)' : ''}`,
      id: this.id
    };
  }


  private recalculateItemLayout() {
    console.warn('Repeater.recalculateItemLayout Recalcuating all items sies and translations');

    this.initLayoutData();
    this.updateLayout([0, 0]);
    this.layoutCalculationsAreInvalid = false;
  }

  // ***************************************************************************
  // * Prebuffer calculations
  // ***************************************************************************

  private preparePreBuffer(delta: number): void {
    if (delta === 0) {
      console.info('Repeater.preparePreBuffer 0 delta');
      this.preBufferSize = this.createSizeForDirection(this.padding - this.itemSpacing);
      this.virtualStartIndex = 0;
    } else {

      switch (this.sizeType) {
        case RepeaterSizeType.Constant:
          this.preparePreBufferUsingConstantSize(delta);
          break;

        case RepeaterSizeType.TranslationBased:
          // this.preparePreBufferUsingGetTranslation(delta);
          this.preparePreBufferUsingPreCalculatedSizes(delta);
          break;

        case RepeaterSizeType.GetSizeBased:
          // this.preparePreBufferUsingGetSize(delta);
          this.preparePreBufferUsingPreCalculatedSizes(delta);
          break;

        default:
          throw new Error('RepeaterView: Unknown size type.');
      }
    }
  }


  private preparePreBufferUsingConstantSize(delta: number): void {
    let additionalItemsWhileMoving = this.minNumberItemsBefore;

    if (this.lastMovementDirection === 1) {
      additionalItemsWhileMoving = this.minNumberItemsAfter;
    } else if (this.lastMovementDirection === -1) {
      additionalItemsWhileMoving = this.minNumberItemsBefore;
    }

    this.virtualStartIndex = Math.max(0, Math.floor(Math.abs(delta) / (this.constantViewSize![this.directionIndex] + this.itemSpacing)) - additionalItemsWhileMoving);
    // The value of bufferSizeInDirection cpould be negative to compensate itemSpacing when virtualStartIndex is 0
    const bufferSizeInDirection = this.virtualStartIndex * this.constantViewSize![this.directionIndex] + (this.virtualStartIndex - 1) * this.itemSpacing;
    this.preBufferSize = this.createSizeForDirection(bufferSizeInDirection + this.padding);

    console.info('Repeater.preparePreBuffer called preBufferSize: ', this.preBufferSize, 'virtualStartIndex: ', this.virtualStartIndex);
  }



  // This is not used yet - we use precalculated sizes instead.
  private preparePreBufferUsingGetSize(delta: number): void {
    //Sadly, this is expensive, as we need to calculate the size of each item, up to the virtual start index.
    let bufferSizeInDirection = 0;
    let virtualStartIndex = 0;

    //add on additional min items
    let additionalItemsWhileMoving = this.minNumberItemsBefore;
    if (this.lastMovementDirection === 1) {
      additionalItemsWhileMoving = this.minNumberItemsAfter;
    } else if (this.lastMovementDirection === -1) {
      additionalItemsWhileMoving = this.minNumberItemsBefore;
    }
    let calculatedEndIndex = this.items.length - 1;
    let i = 0;
    let didFillViewport = false;

    while (i < calculatedEndIndex) {
      //FIXMETRANSPILER
      //this.getViewSize!( is not supported2
      const itemSize = this.getViewSize?.(this.items[i], i);
      if (!didFillViewport && bufferSizeInDirection + itemSize![this.directionIndex] + (i > 0 ? this.itemSpacing : 0) >= Math.abs(delta)) {
        calculatedEndIndex = Math.min(i + additionalItemsWhileMoving, this.items.length - 1);
        didFillViewport = true; // we have filled the viewport, so we can stop adding items
      }
      bufferSizeInDirection += itemSize![this.directionIndex] + (i > 0 ? this.itemSpacing : 0);
      virtualStartIndex++;
      i++;
    }

    this.virtualStartIndex = virtualStartIndex;
    this.preBufferSize = this.createSizeForDirection(bufferSizeInDirection + this.padding);
  }

  //This is not used yet - we use precalculated sizes instead.
  private preparePreBufferUsingGetTranslation(delta: number): void {
    //This is pretty straight-froward, we just need to get the translation of the first item, and use it as the preBuffer size.

    //OPTIMIZATION: We can use binary search to find the first item that has a translation greater than the delta.
    const { index, translation } = this.getIndexAndTranslationFirstItemWithTranslationGreaterThan(delta);

    this.virtualStartIndex = index;
    const bufferSizeInDirection = translation[this.directionIndex] - (this.itemSpacing * Math.max(0, index - 1));
    this.preBufferSize = this.createSizeForDirection(bufferSizeInDirection + this.padding);
  }

  private getIndexAndTranslationFirstItemWithTranslationGreaterThan(delta: number): { index: number, translation: [number, number] } {
    //This is a binary search to find the first item that has a translation greater than the delta.
    let left = 0;
    let right = this.items.length - 1;
    let translation: [number, number] = [0, 0];
    while (left <= right) {
      const mid = Math.floor((left + right) / 2);

      //FIXMETRANSPILER
      //this.getViewTranslation!( is not supported
      translation = this.getViewTranslation?.(this.items[mid], mid) as [number, number];
      if (translation[this.directionIndex] > Math.abs(delta)) {
        right = mid - 1;
      } else {
        left = mid + 1;
      }
    }
    return { index: left, translation };
  }

  private preparePreBufferUsingPreCalculatedSizes(delta: number): void {
    let additionalItemsWhileMoving = this.minNumberItemsBefore;

    if (this.lastMovementDirection === 1) {
      additionalItemsWhileMoving = this.minNumberItemsAfter;
    } else if (this.lastMovementDirection === -1) {
      additionalItemsWhileMoving = this.minNumberItemsBefore;
    }

    const absDelta = Math.abs(delta);
    let virtualStartIndex = 0;

    for (let i = 0; i < this.positionsAtIndex.length; i++) {
      if (this.positionsAtIndex[i] >= absDelta) {
        virtualStartIndex = i;
        break;
      }
    }

    this.virtualStartIndex = Math.max(0, virtualStartIndex - additionalItemsWhileMoving);

    // Calculate buffer size using the total distance from index 0 to virtualStartIndex
    let bufferSizeInDirection = 0;
    for (let i = 0; i < this.virtualStartIndex; i++) {
      bufferSizeInDirection += this.itemSizes[i][this.directionIndex] + (i > 0 ? this.itemSpacing : 0);
    }

    this.preBufferSize = this.createSizeForDirection(bufferSizeInDirection + this.padding);

    console.info('Repeater.preparePreBufferUsingPreCalculatedSizes called preBufferSize: ', this.preBufferSize, 'virtualStartIndex: ', this.virtualStartIndex);
  }

  // ****************************************************************************
  // * Visible items calculations
  // ****************************************************************************

  private prepareVisibleItems(delta: number): void {
    switch (this.sizeType) {
      case RepeaterSizeType.None:
        console.warn('Repeater.prepareVisibleItems: No size type set, cannot prepare visible items.');
        break;

      case RepeaterSizeType.Constant:
        this.prepareVisibleItemsUsingConstantSize(delta, this.constantViewSize!);
        break;

      case RepeaterSizeType.TranslationBased:
        // this.prepareVisibleItemsUsingGetTranslation(delta);
        this.prepareVisibleItemsUsingPreCalculatedSizes();
        break;

      case RepeaterSizeType.GetSizeBased:
        // this.prepareVisibleItemsUsingGetSize();
        this.prepareVisibleItemsUsingPreCalculatedSizes();
        break;

      default:
        throw new Error('RepeaterView: Unknown size type.');
    }

  }

  private prepareVisibleItemsUsingPreCalculatedSizes(): void {
    let additionalItemsWhileMoving = this.minNumberItemsBefore;

    if (this.lastMovementDirection === 1) {
      additionalItemsWhileMoving = this.minNumberItemsAfter;
    } else if (this.lastMovementDirection === -1) {
      additionalItemsWhileMoving = this.minNumberItemsBefore;
    }

    const items: JsonData[] = [];
    let visibleSizeInDirection = 0;
    let calculatedEndIndex = this.items.length - 1;
    let didFillViewport = false;

    for (let i = this.virtualStartIndex; i < this.items.length; i++) {
      const itemSize = this.itemSizes[i];
      const sizeInDirection = itemSize[this.directionIndex] + (i > this.virtualStartIndex ? this.itemSpacing : 0);

      items.push(this.items[i]);
      visibleSizeInDirection += sizeInDirection;

      if (!didFillViewport && visibleSizeInDirection >= this.visibleSizeInDirection) {
        calculatedEndIndex = Math.min(i + additionalItemsWhileMoving, this.items.length - 1);
        didFillViewport = true;
      }

      if (didFillViewport && i >= calculatedEndIndex) {
        break;
      }
    }

    this.virtualEndIndex = Math.min(calculatedEndIndex, this.items.length - 1);
    this.visibleItems = items;
  }

  private prepareVisibleItemsUsingConstantSize(delta: number, constantViewSize: [number, number]): void {
    let additionalItemsWhileMoving = this.minNumberItemsBefore;

    if (this.lastMovementDirection === 1) {
      additionalItemsWhileMoving = this.minNumberItemsAfter;
    } else if (this.lastMovementDirection === -1) {
      additionalItemsWhileMoving = this.minNumberItemsBefore;
    }

    this.virtualEndIndex = Math.min(Math.floor(this.visibleSizeInDirection / (constantViewSize[this.directionIndex] + this.itemSpacing)) + this.virtualStartIndex + additionalItemsWhileMoving, this.items.length - 1);
    const items: JsonData[] = [];
    for (let i = this.virtualStartIndex; i <= this.virtualEndIndex; i++) {
      if (i >= 0 && i < this.items.length) {
        items.push(this.items[i]);
      }
    }
    this.visibleItems = items;
  }

  private prepareVisibleItemsUsingGetSize(): void {

    //This is a bit more complex, as we need to calculate the size of each item, and then determine how many items fit in the visible area, from the virtual start index.



    const items: JsonData[] = [];
    let visibleSizeInDirection = 0;

    //add on additional min items
    let additionalItemsWhileMoving = this.minNumberItemsBefore;
    if (this.lastMovementDirection === 1) {
      additionalItemsWhileMoving = this.minNumberItemsAfter;
    } else if (this.lastMovementDirection === -1) {
      additionalItemsWhileMoving = this.minNumberItemsBefore;
    }
    let calculatedEndIndex = this.items.length - 1;
    let i = this.virtualStartIndex
    let didFillViewport = false;
    while (i <= calculatedEndIndex) {
      items.push(this.items[i]);

      //FIXMETRANSPILER
      //this.getViewSize!( is not supported
      const itemSize = this.getViewSize?.(this.items[i], i);
      visibleSizeInDirection += itemSize![this.directionIndex] + (i > 0 ? this.itemSpacing : 0);
      if (!didFillViewport && visibleSizeInDirection >= this.visibleSizeInDirection) {
        calculatedEndIndex = Math.min(i + additionalItemsWhileMoving, this.items.length - 1);
        didFillViewport = true; // we have filled the viewport, so we can stop adding items
      }
      i++;
    }
    this.virtualEndIndex = Math.min(calculatedEndIndex, this.items.length - 1);
    this.visibleItems = items;
    this.visibleItemsSize = visibleSizeInDirection;
  }

  prepareVisibleItemsUsingGetTranslation(delta: number) {

    // This is a bit more complex, as we need to calculate the translation of each item, and then determine how many items fit in the visible area, from the virtual start index.
    const items: JsonData[] = [];
    let visibleSizeInDirection = 0;
    for (let i = this.virtualStartIndex; i < this.items.length; i++) {
      const item = this.items[i];
      //FIXMETRANSPILER
      //this.getViewTranslation!( is not supported
      const translation = this.getViewTranslation?.(item, i);
      if (translation![this.directionIndex] - this.preBufferSize[this.directionIndex] > Math.abs(delta) + this.visibleSizeInDirection) {
        // we have reached the end of the visible items
        break;
      }
      items.push(item);

      const itemSize = this.getViewSize?.(item, i);
      visibleSizeInDirection += itemSize![this.directionIndex] + (i > 0 ? this.itemSpacing : 0);

      if (visibleSizeInDirection >= this.visibleSizeInDirection) {
        this.virtualEndIndex = i;
        break;
      }
    }
    this.visibleItems = items;
  }

  // ****************************************************************************
  // * Post buffer calculations
  // ****************************************************************************

  private preparePostBuffer(delta: number): void {
    if (delta === 0) {
      console.info('Repeater.preparePostBuffer 0 delta');
      this.postBufferSize = [0, 0];
      this.virtualEndIndex = this.items.length - 1;
      return;
    }

    switch (this.sizeType) {
      case RepeaterSizeType.Constant:
        this.preparePostBufferUsingConstantSize();
        break;
      case RepeaterSizeType.TranslationBased:
        this.preparePostBufferUsingPreCalculatedSizes();

        break;

      case RepeaterSizeType.GetSizeBased:
        this.preparePostBufferUsingGetSize();
        // this.preparePostBufferUsingGetSize();
        this.preparePostBufferUsingPreCalculatedSizes();
        break;

      default:
        throw new Error('RepeaterView: Unknown size type.');
    }

  }

  preparePostBufferUsingPreCalculatedSizes(): void {
    // Compute total size consumed by visible items up to and including virtualEndIndex
    let usedSizeInDirection = 0;

    for (let i = 0; i <= this.virtualEndIndex && i < this.items.length; i++) {
      usedSizeInDirection += this.itemSizes[i][this.directionIndex] + (i > 0 ? this.itemSpacing : 0);
    }

    const postBufferSizeInDirection = Math.max(0, this.totalSizeInDirection - usedSizeInDirection);
    this.postBufferSize = this.createSizeForDirection(postBufferSizeInDirection);
    this.isUsingApproximatePostBufferSize = false;
  }

  preparePostBufferUsingConstantSize() {
    //1. we already ahve the virtualEndIndex, so we can calculate the postBufferSize using this.totalSizeInDirection - this.virtualEndIndex * this.constantViewSize![this.directionIndex] - (this.virtualEndIndex - 1) * this.itemSpacing;

    const postBufferSizeInDirection = Math.max(0, this.totalSizeInDirection - this.virtualEndIndex * this.constantViewSize![this.directionIndex] - (this.virtualEndIndex - 1) * this.itemSpacing);
    this.postBufferSize = this.createSizeForDirection(postBufferSizeInDirection);
    this.isUsingApproximatePostBufferSize = false; // we are not using approximate post

  }

  preparePostBufferUsingGetSize() {
    //TODO - we need to know if we are near the end, and if so, we need to calculate the post buffer size based on the last item translation and size.

    // We have already precaculated the virtualEndIndex, so we can use it to calculate the postBufferSize
    //for now we are just approximating a really big size
    if (this.isUsingApproximatePostBufferSize) {
      this.postBufferSize = this.createSizeForDirection(this.postBufferApproximateSize);
      return;
    } else {
      //we know the total size
      // we know the preBuffer size
      // we know the visibleItems size

      //so let's cacutlate it
      this.postBufferSize = this.createSizeForDirection(this.totalSizeInDirection - this.visibleItemsSize - this.preBufferSize[this.directionIndex]);
    }
    // this.postBufferSize = this.createSizeForDirection(this.postBufferApproximateSize);
  }

  preparePostBufferForGetTranslation() {

    //we know the total size. we just need to know the translation and size of the last visible item.
    //FIXMETRANSPILER
    //this.getViewSize!( is not supported
    const viewSize = this.getViewSize?.(this.items[this.virtualEndIndex], this.virtualEndIndex);

    //FIXMETRANSPILER
    //this.getViewTranslation!( is not supported
    const lastItemTranslation = this.getViewTranslation?.(this.items[this.virtualEndIndex], this.virtualEndIndex);
    const postBufferSizeInDirection = Math.max(0, this.totalSizeInDirection - lastItemTranslation![this.directionIndex] - viewSize![this.directionIndex] - (this.virtualEndIndex > 0 ? this.itemSpacing : 0));
    this.postBufferSize = this.createSizeForDirection(postBufferSizeInDirection);
    this.isUsingApproximatePostBufferSize = false; // we are not using approximate post
  }

  // ***************************************************************************
  // * Precalculations
  // ***************************************************************************

  private initLayoutData(): void {
    console.warn('Repeater.initLayoutData called');

    this.directionIndex = this.direction === Direction.Vertical ? 1 : 0;
    this.ascertainSizeType();
    this.calculateOverallSizes()
  }

  private ascertainSizeType(): void {
    if (this.constantViewSize !== undefined) {
      this.sizeType = RepeaterSizeType.Constant;

    } else if (this.getViewTranslation) {
      if (!this.getViewSize) {
        throw new Error('RepeaterView: getViewTranslation provided, but getViewSize is not. Cannot calculate visible items.');
      }
      // if we have getViewTranslation, we can use it to calculate the size of the
      this.sizeType = RepeaterSizeType.TranslationBased;

    } else if (this.getViewSize) {
      this.sizeType = RepeaterSizeType.GetSizeBased;

    } else {
      throw new Error('RepeaterView: No constantViewSize, getTranslation or getViewSize provided. Cannot calculate visible items.');
    }

  }

  private calculateOverallSizes(): void {

    if (this.items.length === 0) {
      this.initLayoutDataForEmptyItems();
      return;
    }

    switch (this.sizeType) {
      case RepeaterSizeType.Constant:
        this.caclaulateOverallSizeUsingConstantSize(this.constantViewSize!);
        break;

      case RepeaterSizeType.TranslationBased:
        this.precalculateItemSizesAndPositions();
        // this.calculateOverallSizeUsingGetTranslation();
        break;

      case RepeaterSizeType.GetSizeBased:
        this.precalculateItemSizesAndPositions();
        // this.calculateOverallSizeUsingGetSize();
        break;
      default:
        throw new Error('RepeaterView: Unknown size type.');
    }
  }

  private initLayoutDataForEmptyItems(): void {
    this.totalSizeInDirection = 0;
    this.wrapperSize = [0, 0];
  }

  private caclaulateOverallSizeUsingConstantSize(constantViewSize: [number, number]): void {
    this.totalSizeInDirection = constantViewSize[this.directionIndex] * this.items.length + (this.items.length - 1) * this.itemSpacing;
    this.wrapperSize = this.createSizeForDirection(this.totalSizeInDirection);
  }


  private precalculateItemSizesAndPositions(): void {
    let accumulatedSize = 0;
    for (let i = 0; i < this.items.length; i++) {
      //FIXMETRANSPILER
      //this.getViewSize!( is not supported
      const itemSize = this.getViewSize?.(this.items[i], i);
      accumulatedSize += itemSize![this.directionIndex] + (i > 0 ? this.itemSpacing : 0);
      this.itemSizes.push(itemSize!);
      this.positionsAtIndex.push(accumulatedSize); // assuming the other
    }

    this.totalSizeInDirection = accumulatedSize;
    this.wrapperSize = this.createSizeForDirection(accumulatedSize);
  }

  // Note presently used - we precalcualte instead
  private calculateOverallSizeUsingGetSize() {

    //anything bigger than 5x the visible size in direction is considered a large item, and will be treated as an approximation.
    // eslint-disable-next-line @hosanna-eslint/no-infinity-usage
    const largeItemSizeThreshold = Infinity;
    // const largeItemSizeThreshold = this.visibleSizeInDirection * 5;
    let totalSizeInDirection = 0;
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const itemSize = this.getViewSize ? this.getViewSize(item, i) : [0, 0];
      totalSizeInDirection += itemSize[this.directionIndex] + (i > 0 ? this.itemSpacing : 0);
      if (itemSize[this.directionIndex] > largeItemSizeThreshold) {
        this.isUsingApproximatePostBufferSize = true;
        totalSizeInDirection = this.postBufferApproximateSize; // add a large post buffer size
        break;
      }
    }
    this.totalSizeInDirection = totalSizeInDirection;
    this.wrapperSize = this.createSizeForDirection(totalSizeInDirection);
  }

  calculateOverallSizeUsingGetTranslation(): void {
    //simpley need to get the last item translation add it's size
    const lastItemIndex = this.items.length - 1;

    //FIXMETRANSPILER
    //this.getViewTranslation!( is not supported
    const translation = this.getViewTranslation?.(this.items[lastItemIndex], lastItemIndex);
    const lastItemSize = this.getViewSize ? this.getViewSize(this.items[lastItemIndex], lastItemIndex) : [0, 0];
    this.totalSizeInDirection = translation![this.directionIndex] + lastItemSize[this.directionIndex];
    this.wrapperSize = this.createSizeForDirection(this.totalSizeInDirection);
    this.isUsingApproximatePostBufferSize = false; // we are not using approximate postBuffer size when using translation based sizes.
  }

  // ***************************************************************************
  // * Helper methods
  // ***************************************************************************

  private createSizeForDirection(sizeInDirection: number): [number, number] {
    const sizeInOtherDirection = this.constantViewSize ? this.constantViewSize[1 - this.directionIndex] : 100;
    if (this.direction === Direction.Vertical) {
      return [sizeInOtherDirection, sizeInDirection];
    } else {
      return [sizeInDirection, sizeInOtherDirection];
    }
  }

  // ***************************************************************************
  // * Override methods
  // ***************************************************************************


  override setField<K extends keyof RepeaterState>(field: K, value: RepeaterState[K]): void {
    //FIXMETRANSPIELR: should not need === true here
    if (layoutFields[(field as string).toLowerCase()] === true) {
      console.info(`Repeater.setField layout field ${field} has changed. invalidating layout calculations.`);
      this.layoutCalculationsAreInvalid = true;
    }
    super.setField(field, value);
  }

  getRepeatedViews(): IHosannaView<ViewState>[] {
    const items = [];
    const wrapper = this.children[0]!;
    const wrapperChildrenLength = wrapper.children.length;
    for (let i = 1; i < wrapperChildrenLength - 1; i++) {
      items.push(wrapper.children[i]);
    }
    return items;
  }

}
