import { describe, expect, it } from 'vitest';
import { lintViewFixture } from '../__test__/hosanna-view-rule-linter';
import rule from './no-view-capture-in-fragment-callback';

const fixture = (body: string) => `
  import { IViewFragmentProvider, ViewFragmentProvider } from './hosanna-ui/views/lib/ViewFragmentProvider';
  declare const provider: IViewFragmentProvider;
  declare const concrete: ViewFragmentProvider;
  declare const other: { registerViewFragmentCallback(type: string, name: string, fn: () => void): void };
  function measure() {}
  class Card extends BaseView {
    update() {}
    private readonly render = () => this.update();
    mount() { ${body} }
  }
`;

describe('no-view-capture-in-fragment-callback', () => {
  it.each([
    ['inline handler', "provider.registerViewFragmentCallback('onMount', 'badge', () => this.update())"],
    ['nested callback', "concrete.registerViewFragmentCallback('onDataChange', 'badge', () => () => this.update())"],
    ['local handler', "const onMount = () => this.update(); provider.registerViewFragmentCallback('onMount', 'badge', onMount)"],
    ['bound handler', "provider.registerViewFragmentCallback('onMount', 'badge', this.update.bind(this))"],
    ['class field', "provider.registerViewFragmentCallback('onMount', 'badge', this.render)"],
    ['literal lookup', "provider['registerViewFragmentCallback']('onMount', 'badge', () => this.update())"],
    ['captured parameter', "const add = (card: Card) => provider.registerViewFragmentCallback('onMount', 'badge', () => card.update())"],
    ['default parameter', "provider.registerViewFragmentCallback('onMount', 'badge', (target = this) => target.update())"],
    ['local reference', "const screen = this; provider.registerViewFragmentCallback('onMount', 'badge', () => screen.update())"],
  ])('rejects a retained screen via %s', (_name, body) => {
    const messages = lintViewFixture(fixture(body), rule);
    expect(messages.map(message => message.messageId)).toEqual(['retainedView']);
  });

  it.each([
    "provider.registerViewFragmentCallback('onMount', 'badge', measure)",
    "provider.registerViewFragmentCallback('onMount', 'badge', host => (host as Card).update())",
    "provider.registerViewFragmentCallback('onMount', 'badge', function(this: Card) { this.update(); })",
    "provider.registerViewFragmentCallback('onMount', 'badge', () => { type Callback = typeof this.update; measure(); })",
    "provider.registerViewFragmentCallback('onMount', 'badge', (host: Card) => host.update())",
    "const width = 12; provider.registerViewFragmentCallback('onMount', 'badge', () => width)",
    "other.registerViewFragmentCallback('onMount', 'badge', () => this.update())",
    "const update = () => this.update(); provider.registerViewFragmentCallback('onMount', 'badge', () => { const update = measure; update(); })",
  ])('accepts %s', body => {
    expect(lintViewFixture(fixture(body), rule)).toEqual([]);
  });

  it('allows app-scoped handlers on the application itself', () => {
    const code = fixture("provider.registerViewFragmentCallback('onMount', 'badge', () => this.update())");
    expect(lintViewFixture(code.replace('extends BaseView', 'extends BaseApp'), rule)).toEqual([]);
  });

  it('skips an untyped namesake', () => {
    expect(lintViewFixture(fixture("provider.registerViewFragmentCallback('onMount', 'badge', () => this.update())"), rule, [], false)).toEqual([]);
  });
});
