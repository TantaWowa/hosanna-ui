import { test, expect } from '../fixture';
import { waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

const configuredLiveTimelineUrl = process.env.HS_TEST_LIVE_TIMELINE_URL?.trim();
const livePlaybackTest = configuredLiveTimelineUrl ? test : test.skip;

test('shows LIVE for live content and normal duration for VOD', async ({ hs }) => {
  const dvr = await openRig(hs, 'Live Timeline', 'liveTimelineDvr');
  const label = hs.control.byId('liveTimelineLabel');
  const status = hs.control.byId('liveTimelineStatus');

  await waitForText(hs, label, 'LIVE');
  await waitForText(
    hs,
    status,
    'live=true seeking=false duration=0 position=0 edge=true',
  );

  await hs.wait.forFocus(dvr);
  await dvr.activate();
  await waitForText(hs, label, 'LIVE');
  await waitForText(
    hs,
    status,
    'live=true seeking=false duration=180 position=60 edge=false',
  );

  const goLive = hs.control.byId('liveTimelineGoLive');
  await hs.remote.press('Down');
  await hs.wait.forFocus(goLive);
  await goLive.activate();
  await waitForText(hs, label, 'LIVE');
  await waitForText(
    hs,
    status,
    'live=true seeking=false duration=180 position=180 edge=true',
  );

  const vod = hs.control.byId('liveTimelineVod');
  await hs.remote.press('Down');
  await hs.wait.forFocus(vod);
  await vod.activate();
  await waitForText(hs, label, '01:00 / 03:00');
  await waitForText(
    hs,
    status,
    'live=false seeking=false duration=180 position=60 edge=false',
  );

  await expect(label).toBeVisible();
  await hs.proof.capture('live-and-vod-timeline-labels', {
    description: 'Live content shows LIVE and non-live content shows a normal elapsed/total duration',
    controls: { label, status, vod },
    includeLogs: true,
  });
});

livePlaybackTest('renders visible video behind the live timeline contract', async ({ hs }) => {
  const ready = await openRig(hs, 'Live Timeline', 'liveTimelineDvr', {
    liveTimelineUrl: configuredLiveTimelineUrl!,
  });
  const video = hs.control.byId('liveTimelineVideo');
  const label = hs.control.byId('liveTimelineLabel');
  const status = hs.control.byId('liveTimelineStatus');

  await expect(video).toBeVisible();
  await hs.wait.forFocus(ready);
  await expect(label).toBeVisible();
  await expect(status).toBeVisible();

  // Native playback state is intentionally not exposed through the semantic
  // control snapshot. Keep the rig open long enough for the configured HLS
  // stream to render motion into the HST recording; the deterministic test
  // above owns the DVR/LIVE state assertions.
  await new Promise(resolve => setTimeout(resolve, 5_000));

  await hs.proof.capture('live-timeline-video-playing', {
    description: 'Visible HLS video plays behind the live timeline contract',
    controls: { video, label, status, ready },
    includeLogs: true,
  });
});
