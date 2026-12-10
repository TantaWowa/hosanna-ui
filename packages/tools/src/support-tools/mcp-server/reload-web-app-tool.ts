/**
 * reload_web_app MCP tool — resolve target web app and run ReloadPage command.
 * Extracted for unit tests.
 */
import type { HosannaDebuggerClient } from './client.js';

export type ReloadWebAppMcpResult = {
  content: [{ type: 'text'; text: string }];
  isError?: boolean;
};

export type ReloadExecuteResult =
  | { data: { ok?: boolean; error?: string } }
  | { error: string };

/**
 * Run the reload_web_app flow: validate web app connection, then invoke ReloadPage via the given executor.
 */
export async function runReloadWebAppTool(
  client: Pick<HosannaDebuggerClient, 'getAppStatus' | 'getConnectedApps'>,
  appId: string | undefined,
  executeReload: (targetAppId: string) => Promise<ReloadExecuteResult>
): Promise<ReloadWebAppMcpResult> {
  let targetAppId: string;
  if (appId) {
    const info = await client.getAppStatus(appId);
    if (!info) {
      return {
        content: [{ type: 'text', text: JSON.stringify({ error: `App "${appId}" not found` }) }],
        isError: true,
      };
    }
    if (!info.connected) {
      return {
        content: [{ type: 'text', text: JSON.stringify({ error: `App "${appId}" is not connected` }) }],
        isError: true,
      };
    }
    if (info.appType !== 'web') {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: 'reload_web_app is web-only. Roku/device apps cannot reload the browser tab.',
              appType: info.appType,
            }),
          },
        ],
        isError: true,
      };
    }
    targetAppId = appId;
  } else {
    const apps = await client.getConnectedApps();
    const web = apps.find((a) => a.connected && a.appType === 'web');
    if (!web) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error:
                'No connected web app found. Run the web dev app with remote debugging (e.g. npm run dev) and ensure the debug proxy sees a web app.',
            }),
          },
        ],
        isError: true,
      };
    }
    targetAppId = web.appId;
  }

  const result = await executeReload(targetAppId);
  if ('error' in result) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: result.error, appId: targetAppId }, null, 2) }],
      isError: true,
    };
  }
  const data = result.data;
  if (data?.error) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ ...data, appId: targetAppId }, null, 2) }],
      isError: true,
    };
  }
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          {
            ok: true,
            appId: targetAppId,
            message:
              'Reload requested; the page should refresh momentarily (WebSocket may disconnect until reload completes).',
            ...data,
          },
          null,
          2
        ),
      },
    ],
  };
}
