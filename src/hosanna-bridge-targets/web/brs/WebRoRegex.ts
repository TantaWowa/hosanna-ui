import { ISGRORegex } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';

export class WebRoRegex extends WebBrsComponent implements ISGRORegex {
  private jsRegex: RegExp;

  constructor(expression: string, flags: string = "") {
    super("roRegex");
    this.jsRegex = new RegExp(expression, this.parseFlags(flags));
  }

  // Parses the flags and ensures they are valid
  private parseFlags(inputFlags: string): string {
    const supportedFlags = "gims"; // Supported flags for JavaScript regex
    let parsedFlags = "";

    for (const flag of inputFlags) {
      if (supportedFlags.includes(flag)) {
        parsedFlags += flag;
      } else {
        throw new Error(`${flag} is not supported.`);
      }
    }

    return parsedFlags;
  }

  // Converts positional backslashes to dollar signs
  private parseReplacementPattern(pattern: string): string {
    return pattern.replace(/\\/g, "$");
  }

  // Implements the ISGRORegex interface
  IsMatch(str: string): boolean {
    return this.jsRegex.test(str);
  }

  Match(str: string): string[] {
    const result = this.jsRegex.exec(str);
    return result ? result.map(match => match || "") : [];
  }

  Replace(str: string, replacement: string): string {
    const replacementPattern = this.parseReplacementPattern(replacement);
    return str.replace(this.jsRegex, replacementPattern);
  }

  ReplaceAll(str: string, replacement: string): string {
    const globalRegex = new RegExp(this.jsRegex.source, this.jsRegex.flags.includes('g') ? this.jsRegex.flags : this.jsRegex.flags + 'g');
    return str.replace(globalRegex, replacement);
  }

  Split(str: string): string[] {
    return str.split(this.jsRegex);
  }

  MatchAll(str: string): string[][] {
    const matches = [];
    let match: RegExpExecArray | null;

    // Ensure the regex is global so it can find all matches
    const globalRegex = new RegExp(this.jsRegex.source, this.jsRegex.flags.includes('g') ? this.jsRegex.flags : this.jsRegex.flags + 'g');

    while ((match = globalRegex.exec(str)) !== null) {
      matches.push(match.filter(m => m !== undefined));
    }
    return matches;
  }
}