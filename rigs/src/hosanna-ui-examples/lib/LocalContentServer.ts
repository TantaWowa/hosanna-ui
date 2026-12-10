export const LOCAL_CONTENT_SERVER_PORT = 5170;

/**
 * Resolves content served by the local Hosanna/Vite server.
 *
 * `serverIp` is intentionally a generic root build-config value so Roku
 * samples and other development tools can use the same host for files that
 * should not be packaged with the application.
 */
export function getLocalContentServerUrl(
  serverIp: string | undefined,
  relativePath: string,
  port = LOCAL_CONTENT_SERVER_PORT
): string {
  const configuredHost = serverIp?.trim();
  if (!configuredHost) {
    throw new Error(
      'build-config serverIp is required for local server content. ' +
      'Set it to the development machine IP that the device can reach.'
    );
  }

  const path = relativePath.replace(/^\/+/, '');
  const hostWithProtocol = configuredHost.includes('://')
    ? configuredHost
    : `http://${configuredHost}`;
  const hostWithoutTrailingSlash = hostWithProtocol.replace(/\/+$/, '');
  const hasExplicitPort = /:\d+$/.test(hostWithoutTrailingSlash);
  const baseUrl = hasExplicitPort
    ? hostWithoutTrailingSlash
    : `${hostWithoutTrailingSlash}:${port}`;
  return `${baseUrl}/${path}`;
}
