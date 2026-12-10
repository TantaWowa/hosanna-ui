import { ISGNLabel, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import {
  ICollectionViewSupplementaryPresentationState,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewSupplementaryView } from '@hs-src/hosanna-list/CollectionViewSupplementaryView';
import { IAudioGuideItem } from '@hs-src/hosanna-ui/hosanna-api';
import { HsNotification } from '@hs-src/hosanna-ui/lib/notification-api';

export const LONG_PRESS_HEADER_MATRIX_FOCUS_NOTIFICATION =
  'supplementaryLongPressHeaderMatrixFocusChanged';

export interface LongPressHeaderMatrixFocusEvent {
  focused: boolean;
  rowId: string;
  rowIndex: number;
}

export interface SupplementaryViewSampleRowData {
  title?: string;
  label?: string;
  subtitle?: string;
  accentColor?: string;
  accessibilityText?: string;
  matrixRowId?: string;
  matrixRowIndex?: number;
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * A content-measured row header.
 *
 * CollectionView owns the fragment, placement, visibility, and reuse lifecycle.
 * The controller owns only application-specific measurement and behavior.
 */
export class SupplementaryViewSampleHeader extends CollectionViewSupplementaryView {
  override setFocused(focused: boolean): void {
    const changed = this.isFocused !== focused;
    super.setFocused(focused);
    if (!changed) {
      return;
    }

    const data = this.getRowData();
    if (data.matrixRowId === undefined || data.matrixRowIndex === undefined) {
      return;
    }
    new HsNotification<LongPressHeaderMatrixFocusEvent>(
      LONG_PRESS_HEADER_MATRIX_FOCUS_NOTIFICATION,
      {
        focused,
        rowId: data.matrixRowId,
        rowIndex: data.matrixRowIndex,
      },
    ).dispatch();
  }

  override getAudioGuideItem(): IAudioGuideItem | undefined {
    const data = this.getRowData();
    const text = normalizeText(data.accessibilityText) || normalizeText(data.title);
    return text === '' ? undefined : { text, flushPrevious: true };
  }

  protected override prepareFragmentData(
    rowData: Record<string, unknown>,
    _presentationState: ICollectionViewSupplementaryPresentationState | undefined,
  ): Record<string, unknown> {
    const data = rowData as SupplementaryViewSampleRowData;
    return {
      title: normalizeText(data.title),
      subtitle: normalizeText(data.subtitle),
      accentColor: typeof data.accentColor === 'string' ? data.accentColor : '#66E3FF',
      accessibilityText: normalizeText(data.accessibilityText),
      focused: this.isFocused,
      unfocused: !this.isFocused,
      titleColor: this.isFocused ? '#202329' : '#FFFFFF',
      headerHeight: this.measureHeight(),
    };
  }

  protected override shouldDisplay(): boolean {
    return normalizeText(this.getRowData().title) !== '';
  }

  protected override measureHeight(): number {
    const data = this.getRowData();
    if (normalizeText(data.title) === '') {
      return 0;
    }
    return normalizeText(data.subtitle) === '' ? 60 : 92;
  }

  private getRowData(): SupplementaryViewSampleRowData {
    return (this.row.content.data ?? {}) as SupplementaryViewSampleRowData;
  }
}

/**
 * A passive footer that receives continuous row-presentation updates.
 *
 * The footer never participates in focus. It reflects the focused item and the
 * visible window while CollectionView remains responsible for navigation.
 */
export class SupplementaryViewSampleFooter extends CollectionViewSupplementaryView {
  private static readonly TRACK_WIDTH = 1500;

  protected override measureHeight(): number {
    return this.settings.height ?? 44;
  }

  protected override onPresentationChanged(
    state: ICollectionViewSupplementaryPresentationState,
  ): void {
    const statusLabel = this.fragment?.viewsById['statusLabel'] as ISGNLabel | undefined;
    const progressFill = this.fragment?.viewsById['progressFill'] as ISGNRectangle | undefined;
    if (!statusLabel || !progressFill) {
      return;
    }

    const focusedIndex = Math.max(0, state.focusedIndex);
    const itemCount = Math.max(0, state.itemCount);
    const visibleStart = state.firstVisibleIndex >= 0 ? state.firstVisibleIndex + 1 : 0;
    const visibleEnd = state.lastVisibleIndex >= 0 ? state.lastVisibleIndex + 1 : 0;
    statusLabel.text = itemCount > 0
      ? `Item ${focusedIndex + 1} of ${itemCount} · visible ${visibleStart}–${visibleEnd}`
      : 'No items';

    const denominator = Math.max(1, itemCount - 1);
    const progress = Math.min(1, focusedIndex / denominator);
    progressFill.width = Math.max(8, progress * SupplementaryViewSampleFooter.TRACK_WIDTH);
  }
}
