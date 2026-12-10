import { test, expect } from '../fixture';

test('starts an isolated private rig host and exposes the command plane', async ({ hs }) => {
  const expectedPlatform = process.env.HS_TEST_PLATFORM ?? 'browser';
  await hs.app.deepLink({});
  const status = await hs.wait.forData(
    () => hs.app.status(),
    (value) => typeof value === 'object' && value !== null && value.phase === 'ready',
    {
      timeoutMs: 30_000,
      stableMs: 200,
      description: 'the relaunched app to reconnect to the command plane',
    },
  );

  expect(status).toMatchObject({
    phase: 'ready',
    testRunId: hs.descriptor.testRunId,
    appId: hs.descriptor.appId,
    platform: expectedPlatform,
  });
  expect(hs.descriptor.platform).toBe(expectedPlatform);
  if (hs.descriptor.target === 'web' && process.env.HS_TEST_DEVICE) {
    expect(hs.descriptor.url).toBeDefined();
    expect(new URL(hs.descriptor.url!).searchParams.get('device')).toBe(process.env.HS_TEST_DEVICE);
  }
  expect(hs.app.capabilities()).toMatchObject({
    remote: true,
    screenshot: true,
    registry: true,
    logs: true,
  });
  expect((await hs.views.hierarchy()).length).toBeGreaterThan(0);
  const fatalLogs = await hs.logs.find({
    since: 'test-start',
    levels: ['error'],
    message: /uncaught|fatal|unhandled/i,
  });
  expect(fatalLogs).toEqual([]);

  await hs.proof.capture('startup-ready', {
    description: 'Clean ExampleApp launch with a connected deterministic command plane',
    includeHierarchy: true,
    includeLogs: true,
  });
});
