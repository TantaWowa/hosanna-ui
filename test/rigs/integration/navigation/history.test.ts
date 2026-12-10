import { test, expect } from '../fixture';
import { openRig } from '../support/rig';

test('pushes, pops, and restores focus with remote-style input', async ({ hs }) => {
  const pop = await openRig(hs, 'NavigationRigView', 'Button2');
  const push = hs.control.byId('Button1');

  await hs.wait.forFocus(pop);
  await hs.remote.press('Down');
  await hs.wait.forFocus(push);
  await expect(push).toBeFocused();

  await hs.remote.press('Select');
  await hs.wait.forFocus(pop);
  await hs.control.byId('navigationChildTitle-1').waitFor({ visible: true });

  await hs.remote.press('Back');
  await hs.wait.forFocus(push);
  await hs.control.byId('navigationChildTitle-0').waitFor({ visible: true });
  await expect(push).toBeFocused();

  await hs.proof.capture('navigation-focus-restored', {
    description: 'Root navigation child restores focus after Pop',
    controls: { push, pop },
    includeHierarchy: true,
  });
});
