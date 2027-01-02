import { describe, expect, it, vi } from 'vitest';
import { nativeNodeRegistry } from './WebSGNativeRegistry';
import { WebSGGroup } from './WebSGGroup';
import { WebSGNode } from './WebSGNode';
import { RoFactoryFunctions, SGFactoryFunctions } from './WebFactoryFunctions';
import { WebSGAudio } from './WebSGAudio';
import { WebSGAnimatedImage } from './WebSGAnimatedImage';
import { WebSGEffect } from './WebSGEffect';
import { WebSGVideo } from './WebSGVideo';
import { WebRoAudioGuide } from '../brs/WebRoAudioGuide';
import { WebRoDeviceInfo } from '../brs/WebRoDeviceInfo';

describe('WebFactoryFunctions', () => {
  it('shares native classes, isolates host bindings and warns only for declared base fallbacks', () => {
    const js = nativeNodeRegistry({});
    const channel = nativeNodeRegistry({ WebSGComponentLibrary: WebSGNode, baseFallback: WebSGGroup });
    expect(js.constructors.labellist).toBe(channel.constructors.labellist);
    expect(channel.create('componentlibrary')).toBeInstanceOf(WebSGNode);
    expect(js.create('componentlibrary')).toBeUndefined();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(js.create('dynamickeyboardbase')).toBeUndefined();
      expect(channel.create('unknown')).toBeUndefined();
      expect(channel.create('constructor')).toBeUndefined();
      expect(channel.create('arraygrid')).toBeUndefined();
      expect(channel.create('dynamickeyboardbase')).toBeInstanceOf(WebSGGroup);
      expect(warning).toHaveBeenCalledExactlyOnceWith('Only base SceneGraph behavior is available for DynamicKeyboardBase');
    } finally {
      warning.mockRestore();
    }
  });

  it('constructs the Effect subtype through its registered factory', () => {
    const effect = new SGFactoryFunctions.effect();

    expect(effect).toBeInstanceOf(WebSGEffect);
    expect(effect.subtype()).toBe('Effect');
  });

  it('registers the SceneGraph Audio node factory', () => {
    expect(SGFactoryFunctions.audio).toBe(WebSGAudio);
  });

  it('constructs Browser platform factories through compile-time aliases', () => {
    expect(SGFactoryFunctions.video).toBe(WebSGVideo);
    expect(RoFactoryFunctions.roaudioguide).toBe(WebRoAudioGuide);
    expect(RoFactoryFunctions.rodeviceinfo).toBe(WebRoDeviceInfo);
  });
});

describe('WebFactoryFunctions AnimatedImage node', () => {
  it('registers the Roku OS 15.3 AnimatedImage subtype case-insensitively', () => {
    expect(SGFactoryFunctions.animatedimage).toBe(WebSGAnimatedImage);
  });

  it('constructs an AnimatedImage through the registered factory', () => {
    const node = new SGFactoryFunctions.animatedimage();

    expect(node).toBeInstanceOf(WebSGAnimatedImage);
    expect(node.subtype()).toBe('AnimatedImage');
  });
});
