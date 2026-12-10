export const CLOUDFLARE_PLAYLIST_BASE_URL = 'https://media.example.com/playlist-slots';
export const CLOUDFLARE_PLAYLIST_POSTER_FOLDER = 'playlist-posters';
export const CLOUDFLARE_PLAYLIST_STREAM_FOLDERS = 'abcdefghijklmnopqrst'.split('');

export function createCloudflarePlaylistStreamUrls(): string[] {
  return CLOUDFLARE_PLAYLIST_STREAM_FOLDERS.map((folder) => `${CLOUDFLARE_PLAYLIST_BASE_URL}/ts/${folder}/index.m3u8`);
}

export function createCloudflarePlaylistPosterUrl(folder: string): string {
  return `${CLOUDFLARE_PLAYLIST_BASE_URL}/${CLOUDFLARE_PLAYLIST_POSTER_FOLDER}/${folder}.jpg`;
}

export function createCloudflarePlaylistPosterItems(): Array<{ id: string; title: string; images: { poster: string } }> {
  return CLOUDFLARE_PLAYLIST_STREAM_FOLDERS.map((folder, index) => ({
    id: `playlist-${folder}`,
    title: `Playlist ${index + 1} (${folder})`,
    images: {
      poster: createCloudflarePlaylistPosterUrl(folder),
    },
  }));
}
