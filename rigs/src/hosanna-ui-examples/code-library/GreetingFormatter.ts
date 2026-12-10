/**
 * Second module in the sample code library — proves prefixed inter-module
 * accessor calls work when the library lands in a consumer's scope.
 */
export class GreetingFormatter {
  format(name: string): string {
    return 'hello ' + name;
  }
}
