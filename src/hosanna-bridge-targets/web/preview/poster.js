// Image.src starts fetching at a microtask checkpoint. When a row rebuilds
// in the same turn, retain the old blob until that request has begun.
function release(url) {
  if (url) queueMicrotask(() => URL.revokeObjectURL(url));
}

// Script URIs remain package paths. Only locally resolved blobs reach the
// browser, even for fallback images and missing external resources.
export function bindPoster(state, bytes, bitmap, cleanup, pixelScale) {
  const { top, view, observers } = state;
  let uri = '',
    failed = '',
    pending;
  const local = data => (data ? URL.createObjectURL(new Blob([data])) : '');
  view.failedBitmapOpacity = 1;
  view.observeField('loadStatus', event => {
    const value = event.getData();
    // The view clears its old blob before painting a failed image. That
    // intermediate 'none' is not a SceneGraph status change.
    if (value !== 'none' && !state.disposed) observers.notifyChange('loadstatus', value);
  });
  function setUri(value) {
    if (uri === value) return;
    // Only retain posters which own URLs or pending work. Scene backgrounds
    // receive a bitmap directly and may be removed many times in one screen.
    cleanup.set(view, dispose);
    pending?.();
    uri = value;
    release(view.uri);
    const data = value && bytes(value);
    const image = view.loadSync && value && bitmap(value);
    if (image) {
      if (!view.width) view.width = image.width;
      if (!view.height) view.height = image.height;
    }
    view.setResolvedUri(value, local(data));
    if (data) return;
    view.loadStatus = 'loading';
    // A cleared URI fails synchronously. Other misses fail after the
    // write returns, so a same-step read still sees 'loading'.
    const fail = () => {
      if (pending !== fail) return;
      pending = undefined;
      view.loadStatus = 'failed';
      if (view.failedBitmapUri) view.render();
    };
    pending = fail;
    if (value) queueMicrotask(fail);
    else fail();
  }
  Object.defineProperties(top, {
    // The bitmap is measured in display pixels. BrightScript reads scene units.
    bitmapwidth: { get: () => (view.loadStatus === 'ready' ? view.bitmapWidth * pixelScale : 0) },
    bitmapheight: { get: () => (view.loadStatus === 'ready' ? view.bitmapHeight * pixelScale : 0) },
    loadstatus: { get: () => view.loadStatus },
    uri: { get: () => uri, set: setUri },
    failedbitmapuri: {
      get: () => failed,
      set(value) {
        if (failed === value) return;
        cleanup.set(view, dispose);
        failed = value;
        release(view.failedBitmapUri);
        view.failedBitmapUri = local(value && bytes(value));
      },
    },
  });
  function dispose() {
    pending = undefined;
    release(view.uri);
    release(view.failedBitmapUri);
    view.uri = view.failedBitmapUri = '';
    view.unmount();
  }
}
