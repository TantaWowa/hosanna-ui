// hs:exclude-from-platform roku

/**
 * Interface representing a font service for managing font registration and retrieval.
 */
export interface IFontService {
  /**
   * Registers a default font with the specified name and URL.
   * This allows the application to use the font globally.
   *
   * @param fontName - The name of the font to register.
   * @param fontUrl - The URL of the font file.
   */
  registerDefaultFont(fontName: string, fontUrl: string): Promise<void>;
}
