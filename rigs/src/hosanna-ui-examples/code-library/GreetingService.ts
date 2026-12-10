import { GreetingFormatter } from './GreetingFormatter';

/**
 * Sample class for a Roku CODE library (libraryMode: 'code').
 *
 * Built by `npm run roku:codelib:build` into plain .brs modules a consumer
 * channel imports directly. Consumers call `HosannaCodeLib_hs_lib_init()`
 * once per scope, then construct via `hs_getClassByName('GreetingService')`.
 */
export class GreetingService {
  private formatter = new GreetingFormatter();
  private greetings: string[] = [];

  addGreeting(name: string): string {
    const message = this.formatter.format(name);
    this.greetings.push(message);
    return message;
  }

  count(): number {
    return this.greetings.length;
  }
}
