import { describe, expect, it } from 'vitest';
import type { IROSGNodeEvent, ISGNVideo, IVideoCaptionRenderArea } from '../../common/sg-api';
import { WebSGVideo } from './WebSGVideo';

describe('WebSGVideo compatibility fields', () => {
  it('delivers caption render area changes through SceneGraph observers and copies values on read', () => {
    const video: ISGNVideo = new WebSGVideo();
    const changes: Array<{ field: string; data: IVideoCaptionRenderArea }> = [];
    const renderArea: IVideoCaptionRenderArea = {
      mode: 'override',
      scaleFonts: 'by-width',
      keepSafeMargins: true,
    };

    video.observeField('captionRenderArea', (event: IROSGNodeEvent<IVideoCaptionRenderArea>) => {
      changes.push({ field: event.getField(), data: event.getData() });
    });
    video.captionRenderArea = renderArea;

    expect(changes).toEqual([{ field: 'captionRenderArea', data: renderArea }]);

    const readArea = video.captionRenderArea;
    expect(readArea).toEqual(renderArea);
    readArea.mode = 'fullscreen';

    expect(video.captionRenderArea).toEqual(renderArea);
    expect(changes).toHaveLength(1);
  });

  it('keeps playback configuration arrays independent between nodes and protects reads from mutation', () => {
    const first: ISGNVideo = new WebSGVideo();
    const second: ISGNVideo = new WebSGVideo();

    first.maxVideoDecodeResolution = [1920, 1080];
    first.timedMetaDataSelectionKeys = ['*'];

    const resolution = first.maxVideoDecodeResolution;
    const metadataKeys = first.timedMetaDataSelectionKeys;
    resolution[0] = 640;
    metadataKeys.push('ID3');

    expect(first.maxVideoDecodeResolution).toEqual([1920, 1080]);
    expect(first.timedMetaDataSelectionKeys).toEqual(['*']);
    expect(second.maxVideoDecodeResolution).toEqual([0, 0]);
    expect(second.timedMetaDataSelectionKeys).toEqual([]);
  });
});
