// Models for the ViewModel cascade proof. Nothing here imports view code, so
// every class can be constructed and driven without a view tree.
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { HsObservable, HsScreenViewModel, HsViewModel, HsViewModelContract } from '@hs-src/hosanna-ui/hosanna-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { observable, observableField } from '@hs-src/hosanna-ui/lib/decorators';

export const VIEW_MODEL_CASCADE_PREFIX = '[VM-CASCADE] ';

const NOTHING_PLAYING = 'Nothing playing';

/** Shared state a screen reflects but does not own, such as a video player. */
export class CascadePlayerState extends HsObservable {
  @observableField
  position = 0;

  @observableField
  title = 'Morning Sessions';

  @observableField
  volume = 5;

  @observableField
  caption: string | undefined = 'English';
}

/** Middle of the chain: observes a player and republishes it as one line of text. */
export class CascadePlaybackViewModel extends HsViewModel {
  @observable(['position', 'title'])
  player: CascadePlayerState | undefined = new CascadePlayerState();

  @observableField
  nowPlaying = 'Morning Sessions @ 0';

  replacePlayer(player?: CascadePlayerState): void {
    this.player = player;
    this.republish();
  }

  protected override onObservableFieldUpdated(_observableFieldName: string, _field: string): void {
    this.republish();
  }

  private republish(): void {
    const player = this.player;
    if (player) {
      this.nowPlaying = `${player.title} @ ${player.position}`;
    } else {
      this.nowPlaying = NOTHING_PLAYING;
    }
  }
}

/** Top of the chain: observes the playback model, which observes the player. */
export class CascadeScreenViewModel extends HsScreenViewModel {
  @observable(['nowPlaying'])
  playback: CascadePlaybackViewModel = new CascadePlaybackViewModel();

  @observableField
  headline = 'Morning Sessions @ 0';

  @observableField
  cascadeCount = 0;

  @observableField
  checkLines: string[] = [];

  @observableField
  passedCount = 0;

  @observableField
  failedCount = 0;

  @observableField
  reportedFocus = '';

  @observableField
  keyCount = 0;

  focusTrace: string[] = [];
  private swapCount = 0;

  override get focus(): string {
    return super.focus;
  }

  override set focus(target: string) {
    this.focusTrace.push(target);
    super.focus = target;
  }

  override start(_context?: unknown): void {
    this.runSelfCheck();
  }

  /** Play and rewind reach the model without any handler in the view. */
  override onKey(key: string, isPress: boolean): boolean {
    if (key !== 'play' && key !== 'rewind') {
      return false;
    }
    if (isPress) {
      this.keyCount = this.keyCount + 1;
      console.info(`${VIEW_MODEL_CASCADE_PREFIX}KEY ${key}`);
      if (key === 'play') {
        this.advance();
      } else {
        this.focus = 'viewModelCascadeAdvance';
      }
    }
    return true;
  }

  override focused(target: string): void {
    console.info(`${VIEW_MODEL_CASCADE_PREFIX}FOCUSED ${target}`);
    this.reportedFocus = target;
  }

  focusOn(target: string): void {
    console.info(`${VIEW_MODEL_CASCADE_PREFIX}REQUEST ${target}`);
    this.focus = target;
  }

  advance(): void {
    const player = this.playback.player;
    if (player) {
      player.position = player.position + 10;
    }
  }

  renameTitle(): void {
    const player = this.playback.player;
    if (player) {
      player.title = player.title === 'Morning Sessions' ? 'Evening Prayer' : 'Morning Sessions';
    }
  }

  swapPlayer(): void {
    this.swapCount++;
    const player = new CascadePlayerState();
    player.title = `Player ${this.swapCount}`;
    this.playback.replacePlayer(player);
  }

  clearPlayer(): void {
    this.playback.replacePlayer(undefined);
  }

  runSelfCheck(): void {
    const results = runViewModelCascadeChecks();
    const lines: string[] = [];
    let passed = 0;
    let failed = 0;
    for (const result of results) {
      if (result.passed) {
        passed++;
      } else {
        failed++;
      }
      const line = `${result.passed ? 'PASS' : 'FAIL'} ${result.name}${result.passed ? '' : ` (${result.detail})`}`;
      lines.push(line);
      console.info(`${VIEW_MODEL_CASCADE_PREFIX}${line}`);
    }
    console.info(`${VIEW_MODEL_CASCADE_PREFIX}RESULT passed=${passed} failed=${failed}`);
    this.checkLines = lines;
    this.passedCount = passed;
    this.failedCount = failed;
  }

  protected override onObservableFieldUpdated(_observableFieldName: string, _field: string): void {
    this.cascadeCount = this.cascadeCount + 1;
    this.headline = this.playback.nowPlaying;
  }

  protected override describeContract(contract: HsViewModelContract): void {
    contract.state('headline', () => this.headline);
    contract.state('cascadeCount', () => this.cascadeCount);
    contract.action('Advance', () => { this.advance(); });
  }
}

/** Base for the per-class field-list check. */
export class CascadeFollower extends HsViewModel {
  @observable(['title'])
  player: CascadePlayerState = new CascadePlayerState();

  updates: string[] = [];

  protected override onObservableFieldUpdated(observableFieldName: string, field: string): void {
    this.updates.push(`${observableFieldName}.${field}`);
  }
}

export class CascadePositionFollower extends CascadeFollower {
  @observable(['position'])
  extra: CascadePlayerState = new CascadePlayerState();
}

export class CascadeVolumeFollower extends CascadeFollower {
  @observable(['volume'])
  extra: CascadePlayerState = new CascadePlayerState();
}

export interface ViewModelCascadeCheck {
  name: string;
  passed: boolean;
  detail: string;
}

class CascadeProbe implements IIdentifiable {
  id: string;
  _hid: string;
  private events: string[] = [];

  constructor(id: string) {
    this.id = id;
    this._hid = id;
  }

  watch(target: HsObservable, field: string): void {
    target.addObserver(field, this, (key) => {
      this.events.push(key);
    });
  }

  take(): string {
    const text = this.events.join(',');
    this.events = [];
    return text;
  }
}

function record(results: ViewModelCascadeCheck[], name: string, actual: string, expected: string): void {
  const passed = actual === expected;
  results.push({ name, passed, detail: `expected "${expected}", got "${actual}"` });
}

function presence(value: unknown): string {
  return value === undefined ? 'empty' : 'set';
}

/**
 * Drives the models with no view attached and reports each expectation.
 * Every check is a behaviour an MVVM screen depends on.
 */
export function runViewModelCascadeChecks(): ViewModelCascadeCheck[] {
  const results: ViewModelCascadeCheck[] = [];
  const probe = new CascadeProbe('viewModelCascadeProbe');

  const player = new CascadePlayerState();
  const playerData = player.getData<JsonData>();
  record(results, 'field initialisers are in observable state',
    `${playerData['position']}|${playerData['title']}|${playerData['caption']}`, '0|Morning Sessions|English');

  probe.watch(player, 'caption');
  player.caption = undefined;
  record(results, 'first write clears an initialised @observableField',
    `${presence(player.caption)}|${probe.take()}`, 'empty|caption');

  probe.watch(player, 'position');
  player.position = 5;
  player.position = 5;
  record(results, '@observableField notifies once per changed value',
    `${player.position}|${probe.take()}`, '5|position');

  const screen = new CascadeScreenViewModel();
  const playback = screen.playback;
  const first = playback.player!;
  probe.watch(screen, 'headline');
  first.position = 42;
  record(results, 'player change cascades through playback to screen',
    `${playback.nowPlaying}|${screen.headline}|${screen.cascadeCount}|${probe.take()}`,
    'Morning Sessions @ 42|Morning Sessions @ 42|1|headline');

  first.volume = 9;
  record(results, 'unlisted field does not cascade', `${screen.cascadeCount}|${probe.take()}`, '1|');

  const second = new CascadePlayerState();
  second.title = 'Evening Prayer';
  playback.replacePlayer(second);
  first.position = 99;
  second.position = 7;
  record(results, 'reassignment follows the new object and drops the old',
    `${screen.headline}|${screen.cascadeCount}`, 'Evening Prayer @ 7|3');

  playback.replacePlayer(undefined);
  second.position = 8;
  record(results, 'first write clears an initialised @observable',
    `${presence(playback.player)}|${screen.headline}|${screen.cascadeCount}`, `empty|${NOTHING_PLAYING}|4`);

  playback.replacePlayer(second);
  screen.dispose();
  second.position = 9;
  record(results, 'dispose stops the cascade at the disposed model',
    `${playback.nowPlaying}|${screen.headline}|${screen.cascadeCount}|${screen.isDisposed ? 'disposed' : 'live'}`,
    'Evening Prayer @ 9|Evening Prayer @ 8|5|disposed');

  screen.resumeObserving();
  second.position = 10;
  record(results, 'resumeObserving restores the cascade',
    `${screen.headline}|${screen.cascadeCount}`, 'Evening Prayer @ 10|6');

  probe.take();
  probe.watch(screen, 'focus');
  screen.focus = 'viewModelCascadeAdvance';
  const screenData = screen.getData<JsonData>();
  record(results, 'accessor override forwards through super',
    `${screen.focus}|${screen.focusTrace.join(',')}|${probe.take()}|${screenData['focus']}`,
    'viewModelCascadeAdvance|viewModelCascadeAdvance|focus|viewModelCascadeAdvance');

  screen.focus = 'viewModelCascadeAdvance';
  record(results, 'repeated focus request notifies again', probe.take(), 'focus');

  const keyScreen = new CascadeScreenViewModel();
  const didHandlePlay = keyScreen.onKey('play', true);
  const didHandleOk = keyScreen.onKey('ok', true);
  record(results, 'model handles its own keys and passes on the rest',
    `${didHandlePlay ? 'handled' : 'passed'}|${didHandleOk ? 'handled' : 'passed'}|${keyScreen.headline}|${keyScreen.keyCount}`,
    'handled|passed|Morning Sessions @ 10|1');

  probe.watch(screen, 'requesting');
  screen.requesting = true;
  record(results, 'inherited accessor pair notifies',
    `${screen.requesting ? 'requesting' : 'idle'}|${probe.take()}`, 'requesting|requesting');

  const positionFollower = new CascadePositionFollower();
  const volumeFollower = new CascadeVolumeFollower();
  positionFollower.player.title = 'A';
  positionFollower.player.position = 1;
  positionFollower.extra.position = 2;
  positionFollower.extra.volume = 3;
  volumeFollower.player.title = 'B';
  volumeFollower.extra.position = 4;
  volumeFollower.extra.volume = 6;
  record(results, 'field lists are inherited and separate per class',
    `${positionFollower.updates.join(',')}|${volumeFollower.updates.join(',')}`,
    'player.title,extra.position|player.title,extra.volume');

  const contractScreen = new CascadeScreenViewModel();
  const didAdvance = contractScreen.perform('Advance');
  const didUnknown = contractScreen.perform('NoSuchAction');
  const inspection = contractScreen.inspect();
  record(results, 'contract actions and state reach the cascade',
    `${didAdvance ? 'ran' : 'missing'}|${didUnknown ? 'ran' : 'missing'}|${inspection.state['headline']}|${inspection.state['cascadeCount']}`,
    'ran|missing|Morning Sessions @ 10|1');

  return results;
}
