import { describe, expect, it, vi } from 'vitest';
import { BaseApp } from './BaseApp';

function makeApp(isShowingDialog: boolean) {
  const app = Object.create(BaseApp.prototype) as BaseApp;
  const rootView = { id: 'root' } as BaseApp['rootView'];
  const dialogManager = {
    id: 'dialogManager',
    getIsShowingDialog: vi.fn(() => isShowingDialog),
  };

  app.rootView = rootView;
  Object.assign(app, { dialogManager });

  return { app, rootView, dialogManager };
}

describe('BaseApp input root', () => {
  it('routes pointer hit-testing to the dialog manager while a dialog is open', () => {
    const { app, dialogManager } = makeApp(true);

    expect(app.getInputRootView()).toBe(dialogManager);
  });

  it('routes pointer hit-testing to the app root without an open dialog', () => {
    const { app, rootView } = makeApp(false);

    expect(app.getInputRootView()).toBe(rootView);
  });
});
