import path from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  DEFAULT_VIDEO_CAPTURE_TIMEOUT_SECONDS,
  videoCaptureManager,
  type StartVideoCaptureOptions,
  type VideoCaptureManager,
} from './video-capture.js';

export const VIDEO_CAPTURE_PLATFORMS = ['roku', 'web'] as const;

export function registerVideoCaptureTools(
  server: McpServer,
  options: {
    cwd?: string;
    manager?: VideoCaptureManager;
  } = {},
): void {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const manager = options.manager ?? videoCaptureManager;

  server.tool(
    'start_video_capture',
    `Start an independent video capture session for an agent-driven scenario, manual demonstration, or test.

The capture stops and finalizes automatically after ${DEFAULT_VIDEO_CAPTURE_TIMEOUT_SECONDS} seconds by default. Override timeoutSeconds for a shorter or longer recording. Only one capture can be active in this MCP process at a time.`,
    {
      platform: z.enum(VIDEO_CAPTURE_PLATFORMS).describe('Platform being recorded'),
      source: z.enum(['avfoundation', 'macos-screen', 'macos-window']).optional()
        .describe('Capture source. Defaults from platform and supplied window/screen options.'),
      outputPath: z.string().optional().describe('Output video path, relative to the project when not absolute'),
      timeoutSeconds: z.number().int().positive().optional()
        .describe(`Automatic stop timeout in seconds. Defaults to ${DEFAULT_VIDEO_CAPTURE_TIMEOUT_SECONDS}.`),
      videoDevice: z.string().optional().describe('AVFoundation video device name or index'),
      audioDevice: z.string().optional().describe('Optional AVFoundation audio device name or index'),
      frameRate: z.number().int().positive().optional().describe('AVFoundation frame rate. Defaults to 30.'),
      videoBitrate: z.string().optional().describe('ffmpeg video bitrate. Defaults to 12M.'),
      display: z.number().int().positive().optional().describe('macOS display number. Defaults to 1.'),
      windowId: z.number().int().positive().optional().describe('macOS CoreGraphics window ID'),
      application: z.string().optional().describe('macOS application name used to resolve a window, for example QuickTime Player'),
      windowTitle: z.string().optional().describe('Optional title substring used to select an application window'),
      rect: z.object({
        x: z.number().int(),
        y: z.number().int(),
        width: z.number().int().positive(),
        height: z.number().int().positive(),
      }).optional().describe('Optional macOS screen rectangle'),
      showCursor: z.boolean().optional().describe('Include the pointer in macOS screen/window capture'),
      showClicks: z.boolean().optional().describe('Show clicks in macOS screen/window capture'),
    },
    async input => {
      try {
        const session = await manager.start({
          ...input,
          cwd,
        } as StartVideoCaptureOptions);
        return captureToolResult({
          status: 'recording',
          capture: session.status(),
          next: 'Drive the scenario, add markers at meaningful checkpoints, then call stop_video_capture.',
        });
      } catch (error) {
        return captureToolError(error);
      }
    },
  );

  server.tool(
    'get_video_capture_status',
    'Get one video capture session, or list recent sessions when sessionId is omitted.',
    {
      sessionId: z.string().optional().describe('Capture session ID. Omit to list active and recent sessions.'),
    },
    async ({ sessionId }) => {
      try {
        if (!sessionId) {
          return captureToolResult({ captures: manager.list() });
        }
        const session = manager.get(sessionId);
        if (!session) throw new Error(`Unknown video capture session ${sessionId}.`);
        return captureToolResult({ capture: session.status() });
      } catch (error) {
        return captureToolError(error);
      }
    },
  );

  server.tool(
    'add_video_marker',
    'Add a timestamped marker to the active capture manifest at a meaningful scenario checkpoint.',
    {
      sessionId: z.string().optional().describe('Capture session ID. Defaults to the active capture.'),
      name: z.string().min(1).describe('Short checkpoint name'),
      details: z.record(z.string(), z.unknown()).optional().describe('Optional structured checkpoint context'),
    },
    async ({ sessionId, name, details }) => {
      try {
        const session = manager.get(sessionId);
        if (!session) throw new Error(sessionId ? `Unknown video capture session ${sessionId}.` : 'No video capture is active.');
        const marker = session.addMarker(name, details);
        return captureToolResult({ status: 'marked', sessionId: session.id, marker });
      } catch (error) {
        return captureToolError(error);
      }
    },
  );

  server.tool(
    'stop_video_capture',
    'Stop and finalize a capture immediately. Returns only after the video and sidecar manifest are finalized.',
    {
      sessionId: z.string().optional().describe('Capture session ID. Defaults to the active capture.'),
    },
    async ({ sessionId }) => {
      try {
        const result = await manager.stop(sessionId, 'requested');
        return result.state === 'failed'
          ? captureToolResult({ status: 'failed', capture: result }, true)
          : captureToolResult({ status: 'completed', capture: result });
      } catch (error) {
        return captureToolError(error);
      }
    },
  );
}

function captureToolResult(value: unknown, isError = false) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

function captureToolError(error: unknown) {
  return captureToolResult({ error: error instanceof Error ? error.message : String(error) }, true);
}
