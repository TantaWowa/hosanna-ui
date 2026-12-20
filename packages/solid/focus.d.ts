/** Use a stable string or an SDK focus identity, unique within this boundary. */
export type FocusId = string | object;

export interface FocusOptions {
  focusId?: FocusId;
  canReceiveFocus?: () => boolean;
  /** SDK key names, including OK, back, up, down, left and right. */
  onKey?: Record<string, (pressed: boolean) => unknown>;
}

export interface FocusHandle {
  readonly focusId: FocusId;
  isFocused(): boolean;
  requestFocus(): boolean;
}

export interface FocusManager {
  /** Inactive while covered, suspended or outside the selected focus path. */
  isActive(): boolean;
  /** The active direct child, excluding any pending request. */
  focusedId(): FocusId | undefined;
  /** True on immediate focus. A missing target can arrive later in this active interval. */
  requestFocus(id: FocusId): boolean;
}

export interface FocusRestoration {
  /** Remember the active child by ID. */
  save(): boolean;
  /** Prefer the saved ID, then the supplied fallback, then an eligible child. */
  restore(): boolean;
}

/** Register a target in a hosted controller page, tab bar or SDK focus boundary. */
export declare function useFocus(options?: FocusOptions): FocusHandle;
/** Address siblings in this same hosted focus boundary. */
export declare function useFocusManager(): FocusManager;
/** Save and restore a location within this boundary, independently of recycled cells. */
export declare function useFocusRestoration(fallbackId?: FocusId): FocusRestoration;

export interface DialogOptions {
  title: string;
  message?: string;
  /** Defaults to one OK button. */
  buttons?: readonly string[];
  /** Zero-based button index, or undefined after Back or close(). */
  onClose?: (index: number | undefined) => void;
}

export interface DialogHandle {
  isOpen(): boolean;
  /** False if the caller is inactive or another dialog already owns input. */
  open(options: DialogOptions): boolean;
  /** Close only the dialog opened by this handle. */
  close(): boolean;
}

/** Present a native Hosanna dialog attached to the current hosted screen. */
export declare function useDialog(): DialogHandle;
