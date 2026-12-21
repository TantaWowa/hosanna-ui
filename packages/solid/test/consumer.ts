import {
  useCollection, useCommand, useDialog, useFocus, useNavigation, useScreen, useTabs,
  type NavigationScreen, type ScreenHandle,
} from '..';

export function connect(details: NavigationScreen) {
  const screen: ScreenHandle = useScreen();
  const navigation = useNavigation();
  const tabs = useTabs();
  const catalog = useCollection<{ id: string; title: string }>();
  const load = useCommand<string, string[]>('Catalog.Load', 'cinema');
  const dialog = useDialog();
  const play = useFocus({ focusId: 'play' });
  screen.onKey((key, pressed) => {
    if (!pressed || key !== 'ok') return false;
    if (catalog.selected()) navigation.push(details, 'slide');
    else dialog.open({ title: tabs.selectedTab(), onClose: () => play.requestFocus() });
    return true;
  });
  // @ts-expect-error The command takes a string, even when inferred through a binding.
  load(123);
  return load('new');
}
