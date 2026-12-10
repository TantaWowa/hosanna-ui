export interface IWebInputAdapterProfile {
  enabledAdapters: string[] | undefined;
  isRokuEmulationEnabled: boolean;
  isKeyboardRokuEnabled: boolean;
  isWebKeyboardEnabled: boolean;
  isDebugEnabled: boolean;
  isMouseEnabled: boolean;
  isTouchEnabled: boolean;
  isMouseTouchEnabled: boolean;
  isTouchMousePointerEnabled: boolean;
}

export function resolveWebInputAdapterProfile(search: string | undefined): IWebInputAdapterProfile {
  const enabledAdapters = parseEnabledAdapterNames(search);
  const hasExplicitAdapterFilter = !!enabledAdapters;
  const isAdapterEnabled = (name: string): boolean => !!enabledAdapters && enabledAdapters.includes(name);
  const isRokuEmulationEnabled = !hasExplicitAdapterFilter || isAdapterEnabled('roku');
  const isMouseEnabled = isAdapterEnabled('mouse');
  const isTouchEnabled = isAdapterEnabled('touch');
  const isMouseTouchEmulationEnabled = hasExplicitAdapterFilter && isTouchEnabled && !isMouseEnabled;

  return {
    enabledAdapters,
    isRokuEmulationEnabled,
    isKeyboardRokuEnabled: isAdapterEnabled('keyboard') || isRokuEmulationEnabled,
    isWebKeyboardEnabled: isAdapterEnabled('webkeyboard'),
    isDebugEnabled: isAdapterEnabled('debug'),
    isMouseEnabled,
    isTouchEnabled,
    isMouseTouchEnabled: isMouseTouchEmulationEnabled,
    isTouchMousePointerEnabled: isMouseTouchEmulationEnabled,
  };
}

function parseEnabledAdapterNames(search: string | undefined): string[] | undefined {
  if (!search) return undefined;
  const params = new URLSearchParams(search);
  const value = params.get('adapters');
  if (!value) return undefined;
  return value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}
