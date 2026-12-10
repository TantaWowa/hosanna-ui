/* eslint-disable @typescript-eslint/no-explicit-any */
import { ISGISGROFontRegistry } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoFont } from './WebRoFont';

export class WebRoFontRegistry extends WebBrsComponent implements ISGISGROFontRegistry {

  private fontRegistry: Map<string, WebRoFont[]> = new Map();

  constructor() {
    super("roFontRegistry");
    this.fontRegistry.set("Arial", [new WebRoFont("Arial", 40, false, false)]);
  }

  // Register a new font by file path
  Register(path: string): boolean {
    const fontMetrics = this.parseFontMetrics(path);
    if (fontMetrics) {
      //FIXME
      //FIXME
      //FIXME
      //FIXME
      // @ts-expect-error - private access
      const fontFamily = fontMetrics.family;
      if (!this.fontRegistry.has(fontFamily)) {
        this.fontRegistry.set(fontFamily, []);
      }
      this.fontRegistry.get(fontFamily)?.push(fontMetrics);
      return true;
    }
    return false;
  }

  // Get a font object based on family, size, bold, and italic
  Get(family: string, size: number, bold: boolean, italic: boolean): any {
    const fonts = this.fontRegistry.get(family);
    if (fonts) {
      const exact = fonts.find(font => font.matches(size, bold, italic));
      if (exact) {
        return exact;
      }
      const font = new WebRoFont(family, size, bold, italic);
      fonts.push(font);
      return font;
    }
    return undefined; // Return undefined if the font family is not found
  }

  // Get the default font object
  GetDefaultFont(size: number = 40, bold: boolean = false, italic: boolean = false): WebRoFont | undefined {
    return this.Get("Arial", size, bold, italic); // Assuming "Arial" as the default font family
  }

  // Get the default font size
  GetDefaultFontSize(): number {
    return 40; // Default font size, can be customized
  }

  // Get the list of registered font families
  GetFamilies(): string[] {
    return Array.from(this.fontRegistry.keys());
  }

  // Internal method to parse font metrics from a font file path (simplified for example purposes)
   
  private parseFontMetrics(path: string): WebRoFont | undefined {
    //Implement me
    return new WebRoFont("Arial", 40, false, false);
  }

   
  GetFont(family: string, size: number, bold: boolean, italic: boolean) {
    return this.Get(family, size, bold, italic);
  }
}
