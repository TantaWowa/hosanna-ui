import { ISGROFont } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';

export class WebRoFont extends WebBrsComponent implements ISGROFont {
  private family: string;
  private size: number;
  private bold: boolean;
  private italic: boolean;

  constructor(family: string, size: number, bold: boolean, italic: boolean) {
    super("roFont");
    this.family = family;
    this.size = size;
    this.bold = bold;
    this.italic = italic;
  }

  GetAscent(): number {
    // Return a rough estimate of the ascent based on the size (can be adjusted if needed)
    return this.size * 0.75;
  }

  GetDescent(): number {
    // Return a rough estimate of the descent based on the size (can be adjusted if needed)
    return this.size * 0.25;
  }

  GetMaxAdvance(): number {
    // Max advance (widest character width), can return the size as a basic approximation
    return this.size;
  }

  GetOneLineHeight(): number {
    // Return the total height of one line of text
    return this.size;
  }

  GetOneLineWidth(text: string, maxWidth: number): number {
    // Create a canvas context to measure the text
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (context) {
      context.font = this.toFontString();
      const width = context.measureText(text).width;
      return Math.min(width, maxWidth);
    }
    return 0;
  }

  matches(size: number, bold: boolean, italic: boolean): boolean {
    return this.size === size && this.bold === bold && this.italic === italic;
  }

  toFontString(): string {
    const weight = this.bold ? 'bold' : '';
    const style = this.italic ? 'italic' : '';
    return `${style} ${weight} ${this.size}px '${this.family}'`;
  }
}
