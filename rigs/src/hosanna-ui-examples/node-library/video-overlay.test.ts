/* eslint-disable @typescript-eslint/no-explicit-any */
import { mockPlatformModules } from '../../hosanna-ui/lib/test-utils';
mockPlatformModules();

import { describe, it, expect, beforeEach } from 'vitest';
import { prepareUITestEnv } from '../../hosanna-ui/lib/test-utils';
import { TimerService } from '../../hosanna-bridge-core/TimerService';
import { TaskControl, VideoState } from '../../hosanna-bridge-targets/common/sg-api';
import { mountLibraryNode } from '../../hosanna-bridge-targets/web/sg/node-library-harness';
import { registerNodeLibraryMocks } from '../../../src-generated/node-library/register-node-library-mocks';
import { IVideoControlsOverlay } from './VideoControlsOverlay';
import { VendorAnalyticsTask } from './VendorAnalyticsTask';

const BIG_BUCK_BUNNY = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4';

describe('VideoControlsOverlay (visual node) + VendorAnalyticsTask (consumer wiring)', () => {
  let fakeNow = 0;

  beforeEach(() => {
    const globalAA: any = {};
    // WebSGLabel measures text via document.body and loads fonts via
    // FontFace/document.fonts — give the stub document both
    prepareUITestEnv(globalAA, {
      body: { appendChild: () => {}, removeChild: () => {} },
      fonts: { add: () => {} },
    });
    (globalThis as any).FontFace = class {
      load() {
        return Promise.resolve(this);
      }
    };
    fakeNow = 0;
    globalAA.__hs_container.systemService = { _tick: () => {}, now: () => fakeNow };
    globalAA.__hs_container.timerService = new TimerService();
    (VendorAnalyticsTask.prototype as any).timerService = globalAA.__hs_container.timerService;
    registerNodeLibraryMocks();
  });

  // On device this is a real Video node playing Big Buck Bunny; the overlay
  // only touches the observable field surface (position/duration/state/
  // control), so a field-compatible node keeps jsdom out of the HTML video
  // pipeline while exercising the identical contract.
  function createVideo(): any {
    const video = CreateObject<any>('roSGNode', 'Node');
    video.addFields({ position: 0, duration: 0, state: 'none', control: 'none' });
    return video;
  }

  it('builds the control bar from SG primitives on mount', () => {
    const overlay = mountLibraryNode<IVideoControlsOverlay & any>('VideoControlsOverlay');

    // bar rectangle with play glyph, progress bg + fill, position label
    expect(overlay.getChildCount()).toBe(1);
    const bar = overlay.getChild(0);
    expect(bar._subType.toLowerCase()).toContain('rectangle');
    expect(bar.getChildCount()).toBe(4);
    expect(overlay.positionText).toBe('0:00 / 0:00');
    expect(overlay.controlsVisible).toBe(true);
  });

  it('observes the playhead of an attached video node', () => {
    const overlay = mountLibraryNode<IVideoControlsOverlay & any>('VideoControlsOverlay');
    const video = createVideo();

    overlay.callFunc('setVideo', video);

    video.duration = 596; // Big Buck Bunny runtime
    video.position = 149;

    expect(overlay.positionText).toBe('2:29 / 9:56');
    expect(overlay.progressRatio).toBeCloseTo(0.25, 2);

    const progressFill = overlay.getChild(0).getChild(2);
    expect(progressFill.width).toBeGreaterThan(0);
  });

  it('toggles play/pause on the video and reports lastAction', () => {
    const overlay = mountLibraryNode<IVideoControlsOverlay & any>('VideoControlsOverlay');
    const video = createVideo();
    overlay.video = video; // field assignment path, not setVideo

    overlay.callFunc('togglePlayPause');
    expect(video.control).toBe('play');
    expect(overlay.lastAction).toBe('play');

    video.state = VideoState.Playing;
    overlay.callFunc('togglePlayPause');
    expect(video.control).toBe('pause');
    expect(overlay.lastAction).toBe('pause');

    // resuming from pause must continue from position, not restart
    video.state = VideoState.Paused;
    overlay.callFunc('togglePlayPause');
    expect(video.control).toBe('resume');
    expect(overlay.lastAction).toBe('play');
  });

  it('drives analytics: every play/pause toggle sends an event through VendorAnalyticsTask', async () => {
    const overlay = mountLibraryNode<IVideoControlsOverlay & any>('VideoControlsOverlay');
    const video = createVideo();
    overlay.callFunc('setVideo', video);

    // consumer wiring: observe lastAction, fire a task per transport event
    const delivered: any[] = [];
    const tasks: any[] = [];
    overlay.observeFieldScoped('lastAction', () => {
      const task = CreateObject<any>('roSGNode', 'VendorAnalyticsTask');
      task.observeFieldScoped('output', () => delivered.push(task.output));
      task.args = {
        payload: { event: overlay.lastAction, position: video.position ?? 0, url: BIG_BUCK_BUNNY },
      };
      task.control = TaskControl.Run;
      tasks.push(task);
    });

    overlay.callFunc('togglePlayPause'); // play
    video.state = VideoState.Playing;
    video.position = 42;
    overlay.callFunc('togglePlayPause'); // pause

    // drive the task lifecycle: macrotask start + 50ms virtual delivery delay
    const timerService = (GetGlobalAA() as any).__hs_ioc.resolve('timerService');
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
      fakeNow += 16;
      timerService._tick(16);
    }
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
    }

    expect(tasks).toHaveLength(2);
    expect(delivered).toHaveLength(2);
    expect(delivered[0].payload.event).toBe('play');
    expect(delivered[1].payload.event).toBe('pause');
    expect(delivered[1].payload.position).toBe(42);
    expect(tasks.every(task => task.state === 'done')).toBe(true);
  });

  it('hides and shows the control bar', () => {
    const overlay = mountLibraryNode<IVideoControlsOverlay & any>('VideoControlsOverlay');

    overlay.callFunc('showControls', false);
    expect(overlay.controlsVisible).toBe(false);
    expect(overlay.getChild(0).visible).toBe(false);

    overlay.callFunc('showControls', true);
    expect(overlay.getChild(0).visible).toBe(true);
  });
});
