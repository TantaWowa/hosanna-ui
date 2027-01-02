// The Ultra chooses splash art for its 1080p display, independently of
// the scene's design size. Only decoded package images can be selected.
function paint(canvas, manifest, bitmap) {
  function image(pattern) {
    const uri = pattern.exec(manifest)?.[1].trim();
    if (/^pkg:\//i.test(uri)) return bitmap(uri);
  }
  const fhd = image(/^splash_screen_fhd=([^\r\n]*)/im);
  const art = fhd ?? image(/^splash_screen_hd=([^\r\n]*)/im);
  if (!art) return;
  canvas.width = fhd ? 1920 : 1280;
  canvas.height = fhd ? 1080 : 720;
  const context = canvas.getContext('2d');
  // On the Ultra a full-display FHD texture has a black backing. Smaller
  // images and HD textures use the manifest color, including transparent pixels.
  const color = /^splash_color=(#[\da-f]{6})[ \t]*$/im.exec(manifest)?.[1];
  const fullDisplay = fhd && art.width === canvas.width && art.height === canvas.height;
  context.fillStyle = fullDisplay ? '#000000' : (color ?? '#000000');
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(art, (canvas.width - art.width) / 2, (canvas.height - art.height) / 2);
  return () => context.clearRect(0, 0, canvas.width, canvas.height);
}

export async function waitForSplash(canvas, manifest, bitmap, signal) {
  const minimum = Number(/^splash_min_time=(\d+)[ \t]*$/im.exec(manifest)?.[1] ?? 0);
  // The document clock starts at navigation. Loading the channel and
  // decoding assets already consumed part (or all) of this minimum.
  if (signal.aborted || minimum <= performance.now() || minimum > 0x7fffffff) return;
  const clear = paint(canvas, manifest, bitmap);
  await new Promise(resolve => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, Math.ceil(minimum - performance.now()));
    signal.addEventListener('abort', finish);
  });
  clear?.();
}
