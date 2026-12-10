/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest';
import { HsObservable } from './hosanna-api';
import type { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { observable, observableField } from './lib/decorators';

function makeOwner(hid: string): IIdentifiable {
  return { _hid: hid, id: hid };
}

describe('HsObservable.setField', () => {
  it('does not notify observers when the value is unchanged (default)', () => {
    const o = new HsObservable();
    let calls = 0;
    o.addObserver('x', makeOwner('o1'), () => {
      calls++;
    });
    o.setField('x', 1);
    o.setField('x', 1);
    expect(calls).toBe(1);
  });

  it('notifies on every set when onlyNotifyOnChangeKeys is true for that field', () => {
    const o = new HsObservable();
    (o as any).onlyNotifyOnChangeKeys.x = true;
    let calls = 0;
    o.addObserver('x', makeOwner('o1'), () => {
      calls++;
    });
    o.setField('x', 1);
    o.setField('x', 1);
    expect(calls).toBe(2);
  });

  it('notifies when the value changes', () => {
    const o = new HsObservable();
    let calls = 0;
    o.addObserver('x', makeOwner('o1'), () => {
      calls++;
    });
    o.setField('x', 1);
    o.setField('x', 2);
    expect(calls).toBe(2);
  });

  it('dedupes values passed through update()', () => {
    const o = new HsObservable();
    let calls = 0;
    o.addObserver('x', makeOwner('o1'), () => {
      calls++;
    });
    o.update({ x: 1 });
    o.update({ x: 1 });
    expect(calls).toBe(1);
  });
});

describe('@observableField alwaysNotify', () => {
  class DedupeDefault extends HsObservable {
    @observableField()
    n = 0;
  }

  class AlwaysNotifyField extends HsObservable {
    @observableField(true)
    n = 0;
  }

  it('@observableField() dedupes duplicate assignments', () => {
    const o = new DedupeDefault();
    let calls = 0;
    o.addObserver('n', makeOwner('o1'), () => {
      calls++;
    });
    o.n = 5;
    o.n = 5;
    expect(calls).toBe(1);
  });

  it('@observableField(true) notifies on duplicate assignments', () => {
    const o = new AlwaysNotifyField();
    let calls = 0;
    o.addObserver('n', makeOwner('o1'), () => {
      calls++;
    });
    o.n = 5;
    o.n = 5;
    expect(calls).toBe(2);
  });

  it('subclass inherits alwaysNotify from base @observableField(true)', () => {
    class Base extends HsObservable {
      @observableField(true)
      p = 0;
    }
    class Sub extends Base {
      @observableField()
      c = 0;
    }
    const o = new Sub();
    let pCalls = 0;
    o.addObserver('p', makeOwner('o1'), () => {
      pCalls++;
    });
    o.p = 1;
    o.p = 1;
    expect(pCalls).toBe(2);
  });

  it('subclass with no new observable fields still inherits alwaysNotify from base', () => {
    class Base extends HsObservable {
      @observableField(true)
      p = 0;
    }
    class Sub extends Base {}
    const o = new Sub();
    let pCalls = 0;
    o.addObserver('p', makeOwner('o1'), () => {
      pCalls++;
    });
    o.p = 1;
    o.p = 1;
    expect(pCalls).toBe(2);
  });
});

describe('@observable on an HsObservable', () => {
  class Player extends HsObservable {
    @observableField position = 0;
    @observableField title = 'none';
    @observableField volume = 1;
  }

  class Screen extends HsObservable {
    @observable(['position', 'title']) player!: Player;
    @observableField nowPlaying = '';
    updates: string[] = [];

    protected override onObservableFieldUpdated(observableFieldName: string, field: string): void {
      this.updates.push(`${observableFieldName}.${field}`);
      this.nowPlaying = `${this.player.title} @ ${this.player.position}`;
    }
  }

  class Shell extends HsObservable {
    @observable(['nowPlaying']) screen: Screen = new Screen();
    seen: string[] = [];

    protected override onObservableFieldUpdated(_observableFieldName: string, _field: string): void {
      this.seen.push(this.screen.nowPlaying);
    }
  }

  it('reports only the listed fields of the observed object', () => {
    const player = new Player();
    const screen = new Screen();
    screen.player = player;

    player.position = 10;
    player.volume = 0.5;
    player.title = 'Home';

    expect(screen.updates).toEqual(['player.position', 'player.title']);
    expect(screen.nowPlaying).toBe('Home @ 10');
  });

  it('cascades through a chain of models', () => {
    const player = new Player();
    const shell = new Shell();
    shell.screen.player = player;

    player.position = 42;

    expect(shell.seen).toEqual(['none @ 42']);
  });

  it('observes a model created by the field initializer', () => {
    const shell = new Shell();

    shell.screen.nowPlaying = 'direct';

    expect(shell.seen).toEqual(['direct']);
  });

  it('moves observation to the new object on reassignment', () => {
    const first = new Player();
    const second = new Player();
    const screen = new Screen();
    screen.player = first;
    screen.player = second;

    first.position = 1;
    second.position = 2;

    expect(screen.updates).toEqual(['player.position']);
    expect(screen.player).toBe(second);
  });

  it('notifies its own observers when the observed object is replaced', () => {
    const screen = new Screen();
    const owner = makeOwner('owner');
    let notified = 0;
    screen.addObserver('player', owner, () => { notified += 1; });

    screen.player = new Player();

    expect(notified).toBe(1);
  });

  it('gives each observer its own identity', () => {
    const player = new Player();
    const first = new Screen();
    const second = new Screen();
    first.player = player;
    second.player = player;

    player.position = 5;

    expect(first._hid).not.toBe(second._hid);
    expect(first.updates).toEqual(['player.position']);
    expect(second.updates).toEqual(['player.position']);
  });

  it('stops observing on dispose and when cleared', () => {
    const player = new Player();
    const disposed = new Screen();
    const cleared = new Screen();
    disposed.player = player;
    cleared.player = player;

    disposed.dispose();
    (cleared as unknown as { player?: Player }).player = undefined;
    player.position = 7;

    expect(disposed.updates).toEqual([]);
    expect(cleared.updates).toEqual([]);
  });

  it('keeps field lists separate between classes', () => {
    class Other extends HsObservable {
      @observable(['volume']) player!: Player;
      updates: string[] = [];
      protected override onObservableFieldUpdated(observableFieldName: string, field: string): void {
        this.updates.push(`${observableFieldName}.${field}`);
      }
    }
    const player = new Player();
    const screen = new Screen();
    const other = new Other();
    screen.player = player;
    other.player = player;

    player.volume = 0.2;
    player.position = 3;

    expect(other.updates).toEqual(['player.volume']);
    expect(screen.updates).toEqual(['player.position']);
  });
});
