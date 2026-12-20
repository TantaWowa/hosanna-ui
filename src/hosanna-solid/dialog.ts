import { Dialog } from '@hs-src/hosanna-ui/views/dialogs/Dialog';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { currentSolidHost } from './host';
import { useApp, useScreen } from './lifecycle';
import { useFocusActions, useFocusRestoration } from './navigation';
import { hsInvoke } from './properties';
import { batch, contextValue, createEffect, createSignal, onCleanup, solidValueEqual, untrack } from './solid';

interface DialogOptions {
  title: string;
  message?: string;
  buttons?: string[];
  onClose?: (index: number | undefined) => void;
}

interface Presentation {
  view?: IHosannaView<ViewState>;
  selected?: number;
}

/** Borrow the app's dialog stack and its native focus lock for one presentation. */
export function useDialog() {
  const setDialogOpen = currentSolidHost()?.setDialogOpen;
  const hostActive = contextValue<() => boolean>('host-active');
  if (!setDialogOpen || !hostActive) throw new Error('useDialog requires a hosted Solid screen');
  const app = useApp();
  const screen = useScreen();
  const focused = contextValue('focus') ? useFocusActions().isActive : undefined;
  const restore = focused ? useFocusRestoration() : undefined;
  const [isOpen, setOpen] = createSignal(false);
  const state: { disposed: boolean; current?: Presentation } = { disposed: false };
  const active = () => !state.disposed && hostActive() && screen.isVisible() && (!focused || focused());
  const close = () => {
    const dialog = state.current;
    if (!dialog?.view) return false;
    const nav = app.getAppDialogManager()?.getDialogNavController();
    if (!nav || !solidValueEqual(nav.currentView, dialog.view)) return false;
    return !!nav.pop(false);
  };
  const open = (options: DialogOptions) => untrack(() => {
    if (!active() || state.current) return false;
    const nav = app.getAppDialogManager()?.getDialogNavController();
    if (!nav || nav.currentView || nav.numberOfViews) return false;
    const dialog: Presentation = {};
    const buttons = options.buttons?.length ? options.buttons : ['OK'];
    const buttonCallbacks = buttons.map((_, index) => () => { dialog.selected = index; });
    const onDismissed = () => {
      if (!solidValueEqual(state.current, dialog)) return;
      state.current = undefined;
      batch(() => {
        setDialogOpen(false);
        setOpen(false);
        if (active() && restore) restore.restore();
      });
      if (active()) hsInvoke(options.onClose, [dialog.selected]);
    };
    const view = Dialog({ title: options.title, message: options.message ?? '', buttonTexts: buttons, buttonCallbacks, onDismissed });
    if (restore) restore.save();
    // A native controller can decline a push while finishing a transition.
    // Only suspend the hosted page once it actually presented the dialog.
    app.showDialog(view, { animated: false });
    dialog.view = nav.currentView;
    if (!dialog.view) return false;
    state.current = dialog;
    batch(() => {
      setDialogOpen(true);
      setOpen(true);
    });
    return true;
  });
  createEffect(() => { if (!screen.isVisible()) close(); });
  onCleanup(() => {
    state.disposed = true;
    close();
  });
  return { isOpen, open, close };
}
