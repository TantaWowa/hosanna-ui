import type { HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { test, expect } from '../fixture';
import { semanticText } from '../support/assertions';
import { openRig } from '../support/rig';

interface VideoTaskReport {
  sessionId: string;
  locked: boolean;
  appControl: string;
  probeTaskId: string;
  defaultTaskId: string;
  ordinaryWorkDuringSession: boolean;
  ordinaryHttpCompleted: boolean;
  foregroundProbeValue: number;
  cleanup?: {
    taskId: string;
    probeValue: number;
    sameProbe: boolean;
    receivedAfterCleanup: boolean;
    reachedEmptyPort: boolean;
  };
  status?: {
    taskId: string;
    phase: string;
    acknowledgement: number;
    action: string;
    sameVideo: boolean;
    sameProbe: boolean;
    started: boolean;
    state: string;
    position: number;
    cleaned: boolean;
    probeValue: number;
  };
}

async function report(hs: HosannaTestClient, matches: (value: VideoTaskReport) => boolean): Promise<VideoTaskReport> {
  return hs.wait.forData(async () => {
    const value = semanticText(await hs.control.byId('videoTaskReport').state());
    return JSON.parse(value ?? '{}') as VideoTaskReport;
  }, matches, { timeoutMs: 30_000, stableMs: 0, description: 'dedicated video Task acknowledgement' });
}

async function move(hs: HosannaTestClient, direction: 'Up' | 'Down', controlId: string): Promise<void> {
  await hs.remote.press(direction);
  await hs.wait.forFocus(hs.control.byId(controlId));
}

test('a dedicated video Task shares nodes, acknowledges commands and releases ownership before restart', async ({ hs }) => {
  const start = await openRig(hs, 'Dedicated video Task', 'videoTaskStart', {
    testStreamBaseUrl: process.env.HS_TEST_STREAM_BASE_URL ?? '',
  });
  await hs.wait.forFocus(start);
  const sessionStartedAt = Date.now();
  await hs.remote.press('Select');
  const ready = await report(hs, value => value.status?.phase === 'ready');
  expect(ready.locked).toBe(true);
  expect(ready.status).toMatchObject({ sameVideo: true, sameProbe: true, cleaned: false, acknowledgement: 0 });
  expect(ready.status!.taskId).toMatch(/^video-/);
  expect(ready.probeTaskId).toBe(ready.status!.taskId);
  if (process.env.HS_TEST_STREAM_BASE_URL) {
    const playing = await report(hs, value => value.status?.state === 'playing' && value.status.position > 0);
    expect(playing.status!.started).toBe(true);
  }
  await move(hs, 'Down', 'videoTaskPause');
  await hs.remote.press('Select');
  await report(hs, value => value.status?.acknowledgement === 1 && value.status.action === 'pause');
  await hs.remote.press('Select');
  await report(hs, value => value.status?.acknowledgement === 2 && value.status.action === 'pause');
  await move(hs, 'Down', 'videoTaskResume');
  await hs.remote.press('Select');
  await report(hs, value => value.status?.acknowledgement === 3 && value.status.action === 'resume');
  await move(hs, 'Down', 'videoTaskAppStop');
  await hs.remote.press('Select');
  const appStop = await report(hs, value => value.status?.acknowledgement === 3 && value.locked);
  expect(appStop.appControl).toBe(ready.appControl);
  await move(hs, 'Down', 'videoTaskOrdinary');
  await hs.remote.press('Select');
  const concurrent = await report(hs, value => value.ordinaryWorkDuringSession);
  expect(concurrent.defaultTaskId).toMatch(/^default-/);
  expect(concurrent.defaultTaskId).not.toBe(concurrent.status!.taskId);
  if (process.env.HS_TEST_STREAM_BASE_URL) {
    expect(concurrent.ordinaryHttpCompleted).toBe(true);
    expect(concurrent.status!.state).toBe('playing');
  }
  await move(hs, 'Down', 'videoTaskProbe');
  await hs.remote.press('Select');
  await report(hs, value => value.foregroundProbeValue === 1 && value.status?.probeValue === 1);
  await move(hs, 'Down', 'videoTaskStop');
  await hs.remote.press('Select');
  const stopped = await report(hs, value => value.status?.phase === 'stopped' && !value.locked);
  expect(stopped.status).toMatchObject({ acknowledgement: 4, action: 'stop', cleaned: true });
  await move(hs, 'Up', 'videoTaskProbe');
  await hs.remote.press('Select');
  const cleanup = await report(hs, value => value.foregroundProbeValue === 2 && value.cleanup?.probeValue === 2);
  expect(cleanup.cleanup).toMatchObject({ taskId: ready.status!.taskId, sameProbe: true, receivedAfterCleanup: false, reachedEmptyPort: true });
  await move(hs, 'Down', 'videoTaskStop');
  await move(hs, 'Down', 'videoTaskEarlyStop');
  await hs.remote.press('Select');
  const early = await report(hs, value => value.sessionId !== stopped.sessionId && value.status?.phase === 'stopped' && !value.locked);
  expect(early.status).toMatchObject({ acknowledgement: 1, action: 'stop', started: false, cleaned: true });
  for (const id of ['videoTaskStop', 'videoTaskProbe', 'videoTaskOrdinary', 'videoTaskAppStop', 'videoTaskResume', 'videoTaskPause', 'videoTaskStart']) {
    await move(hs, 'Up', id);
  }
  await hs.remote.press('Select');
  const restarted = await report(hs, value => value.sessionId !== early.sessionId && value.status?.phase === 'ready');
  expect(restarted.locked).toBe(true);
  expect(restarted.status).toMatchObject({ taskId: ready.status!.taskId, acknowledgement: 0, sameVideo: true, sameProbe: true });
  for (const id of ['videoTaskPause', 'videoTaskResume', 'videoTaskAppStop', 'videoTaskOrdinary', 'videoTaskProbe']) {
    await move(hs, 'Down', id);
  }
  await hs.remote.press('Select');
  await report(hs, value => value.foregroundProbeValue === 3 && value.status?.probeValue === 3);
  await move(hs, 'Down', 'videoTaskStop');
  await hs.remote.press('Select');
  await report(hs, value => value.status?.phase === 'stopped' && !value.locked);
  await move(hs, 'Up', 'videoTaskProbe');
  await hs.remote.press('Select');
  const restartedCleanup = await report(hs, value => value.foregroundProbeValue === 4 && value.cleanup?.probeValue === 4);
  expect(restartedCleanup.cleanup).toMatchObject({ taskId: ready.status!.taskId, sameProbe: true, receivedAfterCleanup: false, reachedEmptyPort: true });
  // Roku console error headlines can arrive at info level; inspect all session logs.
  const errors = await hs.logs.find({ since: sessionStartedAt, message: /\[ERROR\]|uncaught|fatal|unhandled|runtime error|TypeError|ReferenceError|Function Call Operator/i });
  expect(errors).toEqual([]);
  await hs.proof.capture('dedicated-video-task', { includeHierarchy: true, includeLogs: true });
});
