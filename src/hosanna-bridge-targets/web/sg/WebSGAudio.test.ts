import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioControl, AudioState, ISGNContentNode } from '../../common/sg-api';
import { WebSGAudio } from './WebSGAudio';

class MockAudioElement {
  src = '';
  currentTime = 0;
  duration = 30;
  loop = false;
  muted = false;
  preload = '';
  paused = true;
  eventHandlers: Record<string, Array<() => void>> = {};

  play = vi.fn(() => {
    this.paused = false;
    this.emit('playing');
    return Promise.resolve();
  });
  pause = vi.fn(() => {
    this.paused = true;
    this.emit('pause');
  });
  load = vi.fn(() => this.emit('loadedmetadata'));
  remove = vi.fn();

  addEventListener(name: string, handler: () => void): void {
    this.eventHandlers[name] ??= [];
    this.eventHandlers[name].push(handler);
  }

  removeEventListener(name: string, handler: () => void): void {
    this.eventHandlers[name] = (this.eventHandlers[name] ?? []).filter((candidate) => candidate !== handler);
  }

  emit(name: string): void {
    for (const handler of this.eventHandlers[name] ?? []) {
      handler();
    }
  }
}

function content(url: string): ISGNContentNode {
  return { url } as ISGNContentNode;
}

describe('WebSGAudio', () => {
  let created: MockAudioElement[];
  let originalCreateElement: typeof document.createElement;

  beforeEach(() => {
    created = [];
    originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
      if (tagName.toLowerCase() === 'audio') {
        const audio = new MockAudioElement();
        created.push(audio);
        return audio as unknown as HTMLElement;
      }
      return originalCreateElement(tagName, options);
    }) as typeof document.createElement);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates an audio element and loads content uri on render', () => {
    const node = new WebSGAudio();
    node.content = content('pkg:/asset-bundles/sound-rig/audio/music.mp3');

    node.render();

    expect(created).toHaveLength(1);
    expect(created[0].src).toContain('/asset-bundles/sound-rig/audio/music.mp3');
    expect(created[0].load).toHaveBeenCalled();
    expect(node.state).toBe(AudioState.Stopped);
  });

  it('maps play pause resume stop and replay controls to element operations', async () => {
    const node = new WebSGAudio();
    node.content = content('https://example.com/audio.mp3');
    node.render();

    node.control = AudioControl.Play;
    await Promise.resolve();
    expect(created[0].play).toHaveBeenCalledTimes(1);
    expect(node.state).toBe(AudioState.Playing);

    node.control = AudioControl.Pause;
    expect(created[0].pause).toHaveBeenCalledTimes(1);
    expect(node.state).toBe(AudioState.Paused);

    node.control = AudioControl.Resume;
    await Promise.resolve();
    expect(created[0].play).toHaveBeenCalledTimes(2);

    node.control = AudioControl.Stop;
    expect(created[0].pause).toHaveBeenCalledTimes(2);
    expect(created[0].currentTime).toBe(0);
    expect(node.state).toBe(AudioState.Stopped);

    node.control = AudioControl.Replay;
    await Promise.resolve();
    expect(created[0].currentTime).toBe(0);
    expect(created[0].play).toHaveBeenCalledTimes(3);
  });

  it('syncs loop mute position duration buffering finished and errors', () => {
    const node = new WebSGAudio();
    node.content = content('https://example.com/audio.mp3');
    node.loop = true;
    node.mute = true;
    node.render();

    expect(created[0].loop).toBe(true);
    expect(created[0].muted).toBe(true);

    created[0].currentTime = 12;
    created[0].duration = 45;
    created[0].emit('timeupdate');
    created[0].emit('loadedmetadata');
    expect(node.position).toBe(12);
    expect(node.duration).toBe(45);

    created[0].emit('waiting');
    expect(node.state).toBe(AudioState.Buffering);
    created[0].emit('ended');
    expect(node.state).toBe(AudioState.Finished);
    created[0].emit('error');
    expect(node.state).toBe(AudioState.Error);
  });

  it('applies seek immediately to currentTime and position', () => {
    const node = new WebSGAudio();
    node.content = content('https://example.com/audio.mp3');
    node.render();

    node.seek = 8;

    expect(created[0].currentTime).toBe(8);
    expect(node.position).toBe(8);
  });

  it('uses content children as a playlist and skipcontent advances index', async () => {
    const node = new WebSGAudio();
    node.contentIsPlaylist = true;
    node.content = {
      getChildren: () => [content('https://example.com/one.mp3'), content('https://example.com/two.mp3')],
    } as unknown as ISGNContentNode;

    node.render();
    node.control = AudioControl.Play;
    await Promise.resolve();
    expect(node.contentIndex).toBe(0);
    expect(created[0].src).toBe('https://example.com/one.mp3');

    node.control = AudioControl.SkipContent;
    expect(node.contentIndex).toBe(1);
    expect(created[0].src).toBe('https://example.com/two.mp3');
  });
});
