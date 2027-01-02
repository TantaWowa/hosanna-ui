import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioControl, AudioState, IROSGNodeEvent, ISGNContentNode } from '../../common/sg-api';
import { WebSGAudio } from './WebSGAudio';
import { audioSession, closeAudio } from './audioResources';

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
  removeAttribute = vi.fn();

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
    expect(node.state).toBe(AudioState.None);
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
    expect(created[1].currentTime).toBe(0);
    expect(created[1].play).toHaveBeenCalledOnce();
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
    expect(node.state).toBe(AudioState.Finished);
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
    await Promise.resolve();
    expect(created[1].src).toBe('https://example.com/two.mp3');
  });

  it('matches the Ultra control order, retains stopped position and quantizes notifications', async () => {
    const node = new WebSGAudio();
    node.render();
    expect(created).toHaveLength(0);
    expect([node.state, node.control, node.contentIndex, node.nextContentIndex, node.notificationInterval, node.autoplayAfterSeek])
      .toEqual(['none', 'none', -1, -1, 0, false]);
    node.content = content('pkg:/noise.mp3');
    node.notificationInterval = 1;
    node.mute = true;
    const events: string[] = [];
    for (const key of ['control', 'state', 'position', 'duration', 'contentIndex'])
      node.observeField(key, (event: IROSGNodeEvent<unknown>) => events.push(key + ':' + event.getData()));
    node.control = AudioControl.Play;
    expect(events).toEqual(['contentIndex:0', 'control:play']);
    await Promise.resolve();
    const audio = created[0];
    expect(audio.muted).toBe(true);
    for (const time of [0.12, 1.2, 1.85, 2.4]) {
      audio.currentTime = time;
      audio.emit('timeupdate');
    }
    node.control = AudioControl.Stop;
    audio.emit('playing');
    await Promise.resolve();
    expect(node.position).toBe(2);
    expect(events).toEqual(['contentIndex:0', 'control:play', 'state:buffering', 'duration:30',
      'state:playing', 'position:1', 'position:2', 'state:stopped', 'control:stop']);
    expect(audio.removeAttribute).toHaveBeenCalledWith('src');
  });

  it('delivers the offline failure, resets on retry, and drops stale events after replacement', async () => {
    const node = new WebSGAudio();
    node.mute = true;
    const events: unknown[] = [];
    for (const name of ['errorCode', 'state'])
      node.observeField(name, (event: IROSGNodeEvent<unknown>) => events.push(event.getData()));
    node.readPackage = () => undefined;
    node.content = content('https://offline.invalid/missing.mp3');
    node.control = AudioControl.Play;
    await Promise.resolve();
    expect(created).toHaveLength(0);
    expect(events).toEqual(['buffering', -3, 'error', 'finished']);
    node.readPackage = undefined;
    node.content = content('pkg:/restored.mp3');
    node.control = AudioControl.Play;
    await Promise.resolve();
    expect(events.slice(-3)).toEqual(['buffering', 0, 'playing']);
    node.content = content('pkg:/replacement.mp3');
    node.control = AudioControl.Play;
    await Promise.resolve();
    created[0].emit('error');
    expect(node.errorCode).toBe(0);
    created[1].emit('error');
    expect(events.slice(-3)).toEqual([-5, 'error', 'finished']);
  });

  it('cancels a queued start when the scene closes, including detached handles', async () => {
    const node = new WebSGAudio();
    node.content = content('pkg:/busy.wav');
    node.mute = true;
    node.control = AudioControl.Play;
    closeAudio(node.getScene() ?? GetGlobalAA());
    await Promise.resolve();
    node.control = AudioControl.Play;
    await Promise.resolve();
    expect(created).toHaveLength(0);
  });

  it('lets a buffering observer stop without a late player or retained pending start', async () => {
    const node = new WebSGAudio();
    node.mute = true;
    node.content = content('pkg:/noise.wav');
    const session = audioSession(node.getScene() ?? GetGlobalAA());
    node.control = AudioControl.Play;
    node.control = AudioControl.Pause;
    await Promise.resolve();
    expect(session.active.has(node)).toBe(false);
    node.observeField('bufferingStatus', () => { node.control = AudioControl.Stop; });
    node.control = AudioControl.Play;
    await Promise.resolve();
    expect(created).toHaveLength(0);
    expect(node.state).not.toBe(AudioState.Buffering);
  });

  it('does not publish a previous decoder on the next track', async () => {
    const node = new WebSGAudio();
    node.mute = true;
    node.content = content('pkg:/noise.mp3');
    node.control = AudioControl.Play;
    await Promise.resolve();
    expect(node.audioFormat).toBe('mpg123');
    node.content = content('pkg:/pulse.wav');
    node.control = AudioControl.Play;
    await Promise.resolve();
    expect(node.audioFormat).not.toBe('mpg123');
  });
});
