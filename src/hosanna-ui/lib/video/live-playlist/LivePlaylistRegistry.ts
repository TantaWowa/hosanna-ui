export class LivePlaylistRegistry {
  private static playlists: Record<string, string> = {};
  private static listeners: Array<(url: string, playlistText: string) => void> = [];

  static set(url: string, playlistText: string): void {
    LivePlaylistRegistry.playlists[url] = playlistText;
    const normalizedUrl = LivePlaylistRegistry.normalizeUrl(url);
    if (normalizedUrl !== url) {
      LivePlaylistRegistry.playlists[normalizedUrl] = playlistText;
    }
    for (const listener of LivePlaylistRegistry.listeners.slice()) {
      listener(url, playlistText);
    }
  }

  static get(url: string): string | undefined {
    return LivePlaylistRegistry.playlists[url] ?? LivePlaylistRegistry.playlists[LivePlaylistRegistry.normalizeUrl(url)];
  }

  static has(url: string): boolean {
    return LivePlaylistRegistry.get(url) !== undefined;
  }

  static delete(url: string): void {
    delete LivePlaylistRegistry.playlists[url];
    delete LivePlaylistRegistry.playlists[LivePlaylistRegistry.normalizeUrl(url)];
  }

  static clear(): void {
    LivePlaylistRegistry.playlists = {};
  }

  static subscribe(listener: (url: string, playlistText: string) => void): () => void {
    LivePlaylistRegistry.listeners.push(listener);
    return () => {
      LivePlaylistRegistry.listeners = LivePlaylistRegistry.listeners.filter((item) => item !== listener);
    };
  }

  private static normalizeUrl(url: string): string {
    try {
      const parsed = new URL(url);
      return parsed.pathname + parsed.search + parsed.hash;
    } catch {
      return url;
    }
  }
}
