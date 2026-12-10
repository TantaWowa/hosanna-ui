import type { AnimationItem, LottiePlayer } from 'lottie-web';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AnimatedImageControl,
  AnimatedImageState,
  type ISGNAnimatedImage,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { WebSGAnimatedImage } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGAnimatedImage';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { NodePool } from '@hs-src/hosanna-ui/lib/NodePool';
import {
  AnimatedImageView,
  type AnimatedImageEvent,
} from '@hs-src/hosanna-ui/views/primitives/AnimatedImage';

const LOTTIE_MIME_TYPE = 'video/lottie+json';
const FIRST_URI = 'pkg:/contracts/first-animation.json';
const SECOND_URI = 'pkg:/contracts/second-animation.json';

const FIXTURES: Record<string, Record<string, unknown>> = {
  'contracts/first-animation.json': {
    v: '5.7.4',
    fr: 30,
    ip: 0,
    op: 30,
    w: 80,
    h: 40,
    layers: [],
  },
  'contracts/second-animation.json': {
    v: '5.7.4',
    fr: 24,
    ip: 0,
    op: 24,
    w: 120,
    h: 90,
    layers: [],
  },
};

interface ObservableState {
  state: AnimatedImageState;
  error: string;
  mediaWidth: number;
  mediaHeight: number;
}

interface ControlledAnimation {
  callbacks: Record<string, Array<() => void>>;
  destroy: ReturnType<typeof vi.fn>;
  emit(name: string): void;
}

class ContractAnimatedImageView extends AnimatedImageView {
  attachRenderer(): ISGNAnimatedImage {
    this.renderer = this.createRenderer();
    return this.renderer;
  }

  releaseRendererToPool(): void {
    this.releaseRenderer();
  }
}

function createControlledLottiePlayer(): {
  animations: ControlledAnimation[];
  player: LottiePlayer;
} {
  const animations: ControlledAnimation[] = [];
  const player = {
    loadAnimation: vi.fn(() => {
      const callbacks: Record<string, Array<() => void>> = {};
      const animation = {
        isLoaded: false,
        currentFrame: 0,
        totalFrames: 30,
        play: vi.fn(),
        pause: vi.fn(),
        stop: vi.fn(),
        destroy: vi.fn(),
        resize: vi.fn(),
        setLoop: vi.fn(),
        goToAndPlay: vi.fn(),
        addEventListener: vi.fn((name: string, callback: () => void) => {
          callbacks[name] ??= [];
          callbacks[name].push(callback);
          return () => {
            callbacks[name] = callbacks[name]?.filter(candidate => candidate !== callback) ?? [];
          };
        }),
      };
      animations.push({
        callbacks,
        destroy: animation.destroy,
        emit(name: string): void {
          for (const callback of [...(callbacks[name] ?? [])]) callback();
        },
      });
      return animation as unknown as AnimationItem;
    }),
  } as unknown as LottiePlayer;
  return { animations, player };
}

function okJsonResponse(document: Record<string, unknown>): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn().mockResolvedValue(document),
  } as unknown as Response;
}

function snapshot(event: AnimatedImageEvent): ObservableState {
  return {
    state: event.state,
    error: event.error,
    mediaWidth: event.mediaWidth,
    mediaHeight: event.mediaHeight,
  };
}

describe('AnimatedImage production lifecycle contract', () => {
  let instancePool: InstancePool;
  let nodePool: NodePool;
  let lottie: ReturnType<typeof createControlledLottiePlayer>;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    addWebGlobals();
    const contractGlobal = {
      __hs_container: {},
      __hs_pre_init_commands: [],
    } as Record<string, unknown>;
    SetGlobalAA(contractGlobal);
    contractGlobal.scene = CreateObject('roSGNode', 'Group') as WebSGGroup;

    instancePool = new InstancePool();
    nodePool = new NodePool();
    contractGlobal.__hs_container = {
      instancePool,
      nodePool,
      appConfig: {},
      viewManager: {},
      viewBuilder: {},
      focusManager: {},
    };

    lottie = createControlledLottiePlayer();
    vi.spyOn(WebSGAnimatedImage.prototype as unknown as {
      loadLottiePlayer(): Promise<LottiePlayer>;
    }, 'loadLottiePlayer').mockResolvedValue(lottie.player);

    fetchMock = vi.fn((input: string | URL | Request) => {
      const fixture = FIXTURES[String(input)];
      if (!fixture) return Promise.reject(new Error(`Unexpected contract URI: ${String(input)}`));
      return Promise.resolve(okJsonResponse(fixture));
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('stages MIME before URI and publishes only settled data for the current source', async () => {
    const events: ObservableState[] = [];
    const view = instancePool.get(
      'AnimatedImageContractView',
      ContractAnimatedImageView,
    );
    view.attachRenderer();

    view.setState({
      mimeType: LOTTIE_MIME_TYPE,
      control: AnimatedImageControl.Loop,
      uri: FIRST_URI,
      onStateChange: event => events.push(snapshot(event)),
    });
    view.applyStateChanges();

    expect(events).toEqual([{
      state: AnimatedImageState.Downloading,
      error: '',
      mediaWidth: 0,
      mediaHeight: 0,
    }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'contracts/first-animation.json',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    await vi.waitFor(() => expect(lottie.animations).toHaveLength(1));
    const staleReady = lottie.animations[0].callbacks.DOMLoaded[0];
    lottie.animations[0].emit('DOMLoaded');

    expect(events.at(-1)).toEqual({
      state: AnimatedImageState.Ready,
      error: '',
      mediaWidth: 80,
      mediaHeight: 40,
    });

    view.setState({ uri: SECOND_URI });
    view.applyStateChanges();

    expect(events.at(-1)).toEqual({
      state: AnimatedImageState.Downloading,
      error: '',
      mediaWidth: 0,
      mediaHeight: 0,
    });
    expect(lottie.animations[0].destroy).toHaveBeenCalledOnce();
    staleReady();
    expect(events).toHaveLength(3);

    await vi.waitFor(() => expect(lottie.animations).toHaveLength(2));
    lottie.animations[1].emit('DOMLoaded');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(events).toEqual([
      { state: AnimatedImageState.Downloading, error: '', mediaWidth: 0, mediaHeight: 0 },
      { state: AnimatedImageState.Ready, error: '', mediaWidth: 80, mediaHeight: 40 },
      { state: AnimatedImageState.Downloading, error: '', mediaWidth: 0, mediaHeight: 0 },
      { state: AnimatedImageState.Ready, error: '', mediaWidth: 120, mediaHeight: 90 },
    ]);
  });

  it('tears down ownership and returns the same view and renderer from both pools cleanly', async () => {
    const firstOwnerEvents: ObservableState[] = [];
    const view = instancePool.get(
      'AnimatedImageContractView',
      ContractAnimatedImageView,
    );
    const renderer = view.attachRenderer();
    view.setState({
      mimeType: LOTTIE_MIME_TYPE,
      control: AnimatedImageControl.Loop,
      uri: FIRST_URI,
      onStateChange: event => firstOwnerEvents.push(snapshot(event)),
    });
    view.applyStateChanges();
    await vi.waitFor(() => expect(lottie.animations).toHaveLength(1));
    lottie.animations[0].emit('DOMLoaded');
    expect(view.loadState).toBe(AnimatedImageState.Ready);

    view.releaseRendererToPool();
    expect(renderer.state).toBe(AnimatedImageState.None);
    expect(renderer.uri).toBe('');
    expect(renderer.control).toBe(AnimatedImageControl.None);
    expect(lottie.animations[0].destroy).toHaveBeenCalledOnce();
    expect(firstOwnerEvents).toHaveLength(2);

    instancePool.release(view);
    const reusedView = instancePool.get(
      'AnimatedImageContractView',
      ContractAnimatedImageView,
    );
    expect(reusedView).toBe(view);
    expect(reusedView.loadState).toBe(AnimatedImageState.None);
    expect(reusedView.error).toBe('');
    expect(reusedView.mediaWidth).toBe(0);
    expect(reusedView.mediaHeight).toBe(0);

    const reusedRenderer = reusedView.attachRenderer();
    expect(reusedRenderer).toBe(renderer);
    const secondOwnerEvents: ObservableState[] = [];
    reusedView.setState({
      mimeType: LOTTIE_MIME_TYPE,
      control: AnimatedImageControl.Play,
      uri: SECOND_URI,
      onStateChange: event => secondOwnerEvents.push(snapshot(event)),
    });
    reusedView.applyStateChanges();
    await vi.waitFor(() => expect(lottie.animations).toHaveLength(2));
    lottie.animations[1].emit('DOMLoaded');

    expect(firstOwnerEvents).toHaveLength(2);
    expect(secondOwnerEvents).toEqual([
      { state: AnimatedImageState.Downloading, error: '', mediaWidth: 0, mediaHeight: 0 },
      { state: AnimatedImageState.Ready, error: '', mediaWidth: 120, mediaHeight: 90 },
    ]);
  });
});
