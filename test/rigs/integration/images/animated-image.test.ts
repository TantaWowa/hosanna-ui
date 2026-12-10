import { test, expect } from '../fixture';
import type { HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { semanticValue } from '../support/assertions';
import { openRig } from '../support/rig';

async function waitForStatusText(
  hs: HosannaTestClient,
  id: string,
  predicate: (text: string) => boolean,
  description: string,
): Promise<string> {
  const control = hs.control.byId(id);
  const state = await hs.wait.forData(
    () => control.state(),
    candidate => predicate(String(semanticValue(candidate, 'text') ?? '')),
    { description },
  );
  return String(semanticValue(state, 'text') ?? '');
}

test('loads Lottie and WebP, reports failure, and applies playback controls', async ({ hs }) => {
  const play = await openRig(hs, 'AnimatedImageRig', 'animatedImagePlay');
  await hs.wait.forFocus(play);

  const webp = await waitForStatusText(
    hs,
    'animatedImagePackagedWebpStatus',
    text => text === 'ready • 64x80',
    'packaged animated WebP to report its exact ready dimensions',
  );
  const lottie = await waitForStatusText(
    hs,
    'animatedImagePackagedLottieStatus',
    text => /^ready • [1-9]\d*x[1-9]\d*$/.test(text),
    'packaged Lottie to report positive ready dimensions',
  );
  const failed = await waitForStatusText(
    hs,
    'animatedImageFailureStatus',
    text => text.startsWith('failed • '),
    'missing AnimatedImage to report an explicit failure',
  );

  expect(webp).toBe('ready • 64x80');
  expect(lottie).toMatch(/^ready • [1-9]\d*x[1-9]\d*$/);
  expect(failed.length).toBeGreaterThan('failed • '.length);

  const controls = [
    ['animatedImagePlay', 'play'],
    ['animatedImagePause', 'pause'],
    ['animatedImageResume', 'play'],
    ['animatedImageStop', 'stop'],
    ['animatedImageLoop', 'loop'],
  ] as const;
  for (let index = 0; index < controls.length; index++) {
    const [buttonId, controlValue] = controls[index];
    if (index > 0) {
      await hs.remote.press('Right');
      await hs.control.byId(buttonId).waitFor({ focused: true });
    }
    await hs.control.byId(buttonId).activate();
    const declaredControl = await waitForStatusText(
      hs,
      'animatedImageControlStatus',
      text => text === `Declared control: ${controlValue}`,
      `AnimatedImage control label to become ${controlValue}`,
    );
    expect(declaredControl).toBe(`Declared control: ${controlValue}`);
    expect(await waitForStatusText(
      hs,
      'animatedImagePackagedWebpStatus',
      text => text === 'ready • 64x80',
      `animated WebP to remain ready after ${controlValue}`,
    )).toBe('ready • 64x80');
  }

  await hs.proof.capture('animated-image-looping', {
    description: 'Animated WebP and Lottie decoded with looping playback restored',
    controls: {
      webp: hs.control.byId('animatedImagePackagedWebp'),
      lottie: hs.control.byId('animatedImagePackagedLottie'),
      status: hs.control.byId('animatedImageControlStatus'),
    },
  });
});
