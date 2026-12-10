/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AnimatedImageControl,
  AnimatedImageState,
  SGImageLoadDisplayMode,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '../../lib/test-utils';
import { AnimatedImageView } from './AnimatedImage';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

describe('AnimatedImageView', () => {
  let view: AnimatedImageView;
  let renderer: any;

  beforeEach(() => {
    prepareUITestEnv({});
    renderer = {
      observeFieldScoped: vi.fn(),
      unobserveFieldScoped: vi.fn(),
      update: vi.fn(),
      mount: vi.fn(),
      div: {},
      boundView: undefined,
      state: AnimatedImageState.None,
      error: '',
      mediaWidth: 0,
      mediaHeight: 0,
    };
    view = new AnimatedImageView();
    vi.spyOn(view as any, 'reserveRenderer').mockReturnValue(renderer);
  });

  it('uses the Roku-compatible defaults', () => {
    expect(view.uri).toBe('');
    expect(view.mimeType).toBe('');
    expect(view.control).toBe(AnimatedImageControl.None);
    expect(view.loadDisplayMode).toBe('noscale');
    expect(view.loadingBitmapOpacity).toBe(1);
    expect(view.failedBitmapOpacity).toBe(1);
    expect(view.loadState).toBe(AnimatedImageState.None);
    expect(view.canReceiveFocus).toBe(false);
    expect(view.compositeView).toBe(false);
  });

  it('keeps the initial load state as a Roku-safe string literal', () => {
    // sg-api is intentionally absent from Roku output. This source-level guard
    // prevents reintroducing a runtime enum lookup into generated BrightScript.
    expect(view.loadState).toBe('none');
  });

  it('reserves AnimatedImage and owns its state observer lifecycle', () => {
    const created = (view as any).createRenderer();
    expect(created).toBe(renderer);
    expect((view as any).reserveRenderer).toHaveBeenCalledWith('AnimatedImage');
    expect(renderer.observeFieldScoped).toHaveBeenCalledWith('state', expect.any(Function));

    (view as any).onReleaseRenderer(renderer);
    expect(renderer.update).toHaveBeenCalledWith({ control: 'none', uri: '' });
    expect(renderer.unobserveFieldScoped).toHaveBeenCalledWith('state');
  });

  it('resets renderer readbacks before pooled reuse', () => {
    view.loadState = AnimatedImageState.Ready;
    view.error = 'old error';
    view.mediaWidth = 640;
    view.mediaHeight = 360;

    // BaseView reuse requires the pool to have captured defaults; isolate the
    // AnimatedImage-owned reset from that shared lifecycle in this unit test.
    vi.spyOn(Object.getPrototypeOf(AnimatedImageView.prototype), 'onWillReuse').mockImplementation(() => undefined);
    view.onWillReuse();

    expect(view.loadState).toBe(AnimatedImageState.None);
    expect(view.error).toBe('');
    expect(view.mediaWidth).toBe(0);
    expect(view.mediaHeight).toBe(0);
  });

  it('batches the complete animation contract into its renderer', () => {
    view.renderer = renderer;
    view.setState({
      uri: 'pkg:/images/loading.json',
      mimeType: 'video/lottie+json',
      control: AnimatedImageControl.Loop,
      loadWidth: 320,
      loadHeight: 180,
      loadDisplayMode: SGImageLoadDisplayMode.ScaleToFit,
      loadingBitmapUri: 'pkg:/images/loading.png',
      loadingBitmapOpacity: 0.6,
      failedBitmapUri: 'pkg:/images/fail.png',
      failedBitmapOpacity: 0.8,
      audioGuideText: 'Loading illustration',
    });

    view.render((view as any).state);

    expect(renderer.update).toHaveBeenNthCalledWith(2, {
      mimeType: 'video/lottie+json',
    });
    expect(renderer.update).toHaveBeenNthCalledWith(3, {
      control: AnimatedImageControl.Loop,
      loadWidth: 320,
      loadHeight: 180,
      loadDisplayMode: SGImageLoadDisplayMode.ScaleToFit,
      loadingBitmapUri: 'pkg:/images/loading.png',
      loadingBitmapOpacity: 0.6,
      failedBitmapUri: 'pkg:/images/fail.png',
      failedBitmapOpacity: 0.8,
      audioGuideText: 'Loading illustration',
    });
    expect(renderer.update).toHaveBeenNthCalledWith(4, {
      uri: 'pkg:/images/loading.json',
    });
  });

  it('forwards only dirty fields and stages MIME before URI', () => {
    view.renderer = renderer;
    view.setState({
      uri: 'pkg:/images/loading.json',
      mimeType: 'video/lottie+json',
    });
    view.render((view as any).state);
    expect(renderer.update).toHaveBeenNthCalledWith(2, { mimeType: 'video/lottie+json' });
    expect(renderer.update).toHaveBeenNthCalledWith(3, expect.objectContaining({ control: 'none' }));
    expect(renderer.update).toHaveBeenNthCalledWith(4, { uri: 'pkg:/images/loading.json' });

    (view as any).dirtyFields = {};
    view.setState({ control: AnimatedImageControl.Pause });
    view.render((view as any).state);
    expect(renderer.update).toHaveBeenLastCalledWith({ control: AnimatedImageControl.Pause });
    expect(renderer.update).not.toHaveBeenLastCalledWith(expect.objectContaining({ uri: expect.anything() }));
  });

  it('emits settled state, error, and natural media dimensions', () => {
    const onStateChange = vi.fn();
    view.renderer = renderer;
    view.setState({ onStateChange });
    renderer.state = AnimatedImageState.Ready;
    renderer.error = '';
    renderer.mediaWidth = 512;
    renderer.mediaHeight = 512;

    (view as any).onRendererStateChange({
      getData: () => AnimatedImageState.Ready,
    });

    expect(view.loadState).toBe(AnimatedImageState.Ready);
    expect(view.mediaWidth).toBe(512);
    expect(view.mediaHeight).toBe(512);
    expect(onStateChange).toHaveBeenCalledWith({
      type: 'stateChange',
      state: AnimatedImageState.Ready,
      error: '',
      mediaWidth: 512,
      mediaHeight: 512,
      view,
    });
  });
});
