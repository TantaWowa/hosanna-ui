import type { HosannaTestClient, HosannaControlLocator } from '@tantawowa/hosanna-tools/testing';

let capturedRigEntryRunId: string | undefined;

export async function openRig(
  hs: HosannaTestClient,
  rig: string,
  readyControlId: string,
  launchArgs: Record<string, string> = {},
): Promise<HosannaControlLocator> {
  if (launchArgs.device && !['rokufhd', 'rokuhd'].includes(launchArgs.device)) {
    throw new Error('Hosanna UI journeys launch only Roku or Roku browser emulation.');
  }
  await hs.app.deepLink({
    adapters: 'keyboard,mouse,touch',
    // Pixel assertions use scene coordinates, without the development TV frame.
    deviceChrome: 'off',
    defaultSpringboardRig: rig,
    noAutoOpenLastScreen: 'true',
    ...launchArgs,
  });
  await hs.wait.forData(
    () => hs.app.status(),
    value =>
      typeof value === 'object' &&
      value !== null &&
      value.phase === 'ready' &&
      value.testRunId === hs.descriptor.testRunId &&
      value.appId === hs.descriptor.appId,
    {
      timeoutMs: 60_000,
      stableMs: 250,
      description: `private rig host to reconnect after launching "${rig}"`,
    },
  );
  const ready = hs.control.byId(readyControlId);
  await ready.waitFor({
    visible: true,
    timeoutMs: 30_000,
    intervalMs: 100,
    stableMs: 250,
  });
  await hs.wait.forIdle({
    timeoutMs: 30_000,
    stableMs: 250,
    description: `rig "${rig}" to finish its opening transition`,
  });
  // A sharded regression can run a journey with no explicit proof captures.
  if (process.env.HS_REGRESSION_EVIDENCE_ROOT && capturedRigEntryRunId !== hs.descriptor.testRunId) {
    await hs.proof.capture('rig-ready', {
      description: `${rig} is ready for input`,
      controls: { ready },
      includeLogs: true,
    });
    capturedRigEntryRunId = hs.descriptor.testRunId;
  }
  return ready;
}
