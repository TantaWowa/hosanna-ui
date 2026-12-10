export interface RokuTestLifecycleClient {
  exitChannel?(channelId: string): Promise<void>;
  sendKey(key: string): Promise<void>;
  launchChannel(channelId: string, params?: Record<string, string>): Promise<void>;
}

/**
 * Roku's ECP launch endpoint does not restart an already-running sideloaded
 * channel, and `Home` alone only suspends channels with Instant Resume
 * (`run_as_process=1`), so new test launch arguments can otherwise be silently
 * ignored. Explicitly exit the channel first, then return to Home to guarantee
 * that the next launch creates a fresh app instance with the requested
 * deterministic rig/test metadata.
 */
export async function relaunchRokuTestApp(
  client: RokuTestLifecycleClient,
  channelId: string,
  launchArgs: Record<string, string>,
  settle: (milliseconds: number) => Promise<void> = milliseconds =>
    new Promise(resolve => setTimeout(resolve, milliseconds)),
): Promise<void> {
  if (typeof client.exitChannel === 'function') {
    try {
      await client.exitChannel(channelId);
    } catch {
      // Older Roku OS builds or already-exited channels may reject /exit-app;
      // fall through to Home + launchChannel.
    }
  }
  await client.sendKey('Home');
  await settle(750);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await client.launchChannel(channelId, launchArgs);
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      await settle((attempt + 1) * 750);
    }
  }
}
