// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PromisesRigViewStruct, PromisesRig } from '@hs-generated/hosanna-ui-examples/rigs/async/PromisesRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { PromisesRigState } from '@hs-generated/hosanna-ui-examples/rigs/async/PromisesRig-generated-struct';
export { PromisesRigViewStruct, PromisesRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { BaseExampleScreenView } from '../BaseExampleScreen';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HsPromise, PortPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { ISGROMessagePort, ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';

@view('PromisesRig')
export class PromisesRigView extends BaseExampleScreenView<PromisesRigState> {

  @state scenarioTitle: string = 'Idle';
  @state expectedText: string = 'Choose a scenario to run.';
  @state outcomeText: string = 'Not started';
  @state statusText: string = '';

  private scenarioRunId = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Promises Rig',
          width: 1800,
        }),
        HGroup([
          Button({
            text: 'Launch Sequence',
            width: 360,
            onClick: () => {
              const runId = this.startScenario(
                'Launch sequence with blocked config load',
                'Expected: initialization resolves, config load starts, then the chain stays pending. Later steps, finally(), and completion must not run.'
              );
              this.runRealScenarioThatWasBroken(runId)
                .then(() => {
                  this.failScenario(runId, 'Unexpected completion: blocked launch sequence resolved.');
                })
                .catch((error) => {
                  this.failScenario(runId, `Unexpected rejection: ${error}`);
                });
              setTimeout(() => {
                this.passScenario(runId, 'Still pending after 4s; downstream steps did not run.');
              }, 4000);
            }
          }),
          Button({
            text: 'Single Resolve',
            width: 300,
            onClick: () => this.runOnePromiseTest()
          }),
          Button({
            text: 'Never Resolve',
            width: 300,
            onClick: () => this.runOnePromiseThatDoesNothingTest()
          }),
          Button({
            text: 'Then Chain',
            width: 300,
            onClick: () => this.runInSequenceTest()
          }),
          Button({
            text: 'Blocked Chain',
            width: 300,
            onClick: () => this.runInSequenceTestWithNoop()
          }),
        ]),
        HGroup([
          Button({
            text: 'Port after idle',
            width: 360,
            onClick: () => this.runPortAfterIdle()
          }),
          Button({
            text: 'Clear',
            width: 180,
            onClick: () => {
              this.scenarioRunId++;
              this.scenarioTitle = 'Idle';
              this.expectedText = 'Choose a scenario to run.';
              this.outcomeText = 'Not started';
              this.statusText = '';
            }
          })
        ]),
        Label({
          text: `Scenario: ${this.scenarioTitle}`,
          wrap: true,
          width: 1800,
        }),
        Label({
          text: this.expectedText,
          wrap: true,
          width: 1800,
        }),
        Label({
          text: `Observed: ${this.outcomeText}`,
          wrap: true,
          width: 1800,
        }),
        Label({
          text: this.statusText,
          wrap: true,
          maxLines: 14,
          width: 1800,
          height: 520,
        })

      ])
    ];
  }

  private runPortAfterIdle(): void {
    const runId = this.startScenario(
      'New port after a long idle interval',
      'The empty port should time out after 1 second of its own lifetime.'
    );
    const port = CreateObject<ISGROMessagePort>('roMessagePort');
    const clock = CreateObject<ISGROTimespan>('roTimespan');
    clock.Mark();
    const request = new PortPromise(port, 1000);
    request.then(
      () => this.failScenario(runId, 'Unexpected message on an empty port.'),
      () => {
        const age = clock.TotalMilliseconds();
        if (age < 1000) {
          this.failScenario(runId, `Premature timeout at ${age} ms. The request inherited idle time.`);
        } else {
          this.passScenario(runId, `Timeout at ${age} ms. The prior idle interval was excluded.`);
        }
      }
    );
    this.addStatusText('Simulating a 33,528 ms first tick on a newly registered port.', runId);
    request._tick(33528);
  }

  private runOnePromiseTest() {
    const runId = this.startScenario(
      'Single promise resolves',
      'Expected: the executor runs immediately, then the promise resolves after 1s.'
    );
    new HsPromise((resolve) => {
      this.addStatusText('1. Executor started.', runId);
      setTimeout(() => {
        this.addStatusText('2. resolve() called after 1s.', runId);
        resolve('Result from one promise');
      }, 1000);
    }).then((result) => {
      this.addStatusText(`3. then() received: ${result}`, runId);
      this.passScenario(runId, 'Promise resolved and then() ran.');
    });
  }


  private runOnePromiseThatDoesNothingTest() {
    const runId = this.startScenario(
      'Single promise never resolves',
      'Expected: the executor runs, no then() callback fires, and the promise remains pending.'
    );
    new HsPromise((resolve) => {
      this.addStatusText('1. Executor ran.', runId);
      this.addStatusText('2. resolve() intentionally not called.', runId);
    })
      .then(() => {
        this.failScenario(runId, 'then() fired unexpectedly.');
      });
    setTimeout(() => {
      this.passScenario(runId, 'Still pending after 2s; then() did not run.');
    }, 2000);
  }

  private runInSequenceTest() {
    const runId = this.startScenario(
      'Then chain resolves in order',
      'Expected: first promise resolves, first then() creates the second promise, second then() receives the final result.'
    );
    new HsPromise((resolve) => {
      setTimeout(() => {
        this.addStatusText('1. First promise resolved after 1s.', runId);
        resolve('First result');
      }, 1000);
    })
      .then((result1) => {
        this.addStatusText(`2. First then() received: ${result1}`, runId);
        return new HsPromise((resolve) => {
          setTimeout(() => {
            this.addStatusText('3. Second promise resolved after 2s.', runId);
            resolve('Second result');
          }, 2000);
        });
      }).then((result2) => {
        this.addStatusText(`4. Second then() received: ${result2}`, runId);
        this.passScenario(runId, 'Both promises resolved in sequence.');
      });
  }

  private runInSequenceTestWithNoop() {
    const runId = this.startScenario(
      'Then chain blocked by first promise',
      'Expected: first executor runs, no downstream then() callbacks run, and the chain remains pending.'
    );

    const first = new HsPromise((resolve) => {
      this.addStatusText('1. First promise executor ran.', runId);
      this.addStatusText('2. First promise intentionally does not call resolve().', runId);
      // Intentionally no resolve() call
    });

    first
      .then((result1) => {
        this.failScenario(runId, `First promise then() fired unexpectedly with result: ${result1}`);
        return new HsPromise((resolve) => {
          this.addStatusText('Creating second promise; this should never happen.', runId);
          resolve(); // This one does resolve, but should not be reached
        });
      })
      .then(() => {
        this.failScenario(runId, 'Second then() block ran unexpectedly.');
        return new HsPromise((resolve) => {
          setTimeout(() => {
            this.addStatusText('Second promise resolved after 2s.', runId);
            resolve('Second result');
          }, 2000);
        });
      })
      .then((result2) => {
        this.failScenario(runId, `Final then() ran unexpectedly with result: ${result2}`);
      });

    setTimeout(() => {
      this.passScenario(runId, 'Still pending after 4s; downstream then() callbacks did not run.');
    }, 4000);
  }

  protected runRealScenarioThatWasBroken(runId: number): HsPromise<void> {
    return this.initializeAsyncServices(runId)
      .then(() => {
        this.addStatusText('[PROMISE] 2 CONFIGURED ASYNC SERVICES', runId);
      })
      .then(() => this.loadAppConfig(runId))
      .then(() => {
        this.addStatusText('[PROMISE] 3 LOADED APP CONFIG', runId);
      })
      .then(() => this.precreateSGViews(runId))
      .then(() => {
        this.addStatusText('[PROMISE] 4 LOADED SG VIEWS', runId);
      })
      .finally(() => {
        this.addStatusText('[PROMISE] 5 finally called', runId);
        // Ensure the app is ready after the launch sequence
        this.addStatusText('[BaseApp] App launch sequence finished', runId);
      });
  }

  initializeAsyncServices(runId: number): HsPromise<void> {
    this.addStatusText('1. initializeAsyncServices() started.', runId);
    return new HsPromise<void>((resolve) => {
      // resolve();
      setTimeout(() => {
        this.addStatusText('2. initializeAsyncServices() resolved.', runId);
        resolve();
      }, 1000);
    })

  }

  loadAppConfig(runId: number): HsPromise<void> {
    return new HsPromise<void>((resolve, reject) => {
      this.addStatusText('3. loadAppConfig() executor ran.', runId);
      this.addStatusText('4. loadAppConfig() intentionally does not resolve or reject.', runId);
    })
  }

  precreateSGViews(runId: number): HsPromise<void> {
    this.addStatusText('precreateSGViews() should not run in the blocked launch scenario.', runId);
    return new HsPromise<void>((resolve) => {
      // resolve();
    })
  }

  private startScenario(title: string, expected: string): number {
    this.scenarioRunId++;
    this.scenarioTitle = title;
    this.expectedText = expected;
    this.outcomeText = 'Running';
    this.statusText = '';
    return this.scenarioRunId;
  }

  private passScenario(runId: number, text: string) {
    if (runId !== this.scenarioRunId) {
      return;
    }
    this.outcomeText = `PASS - ${text}`;
  }

  private failScenario(runId: number, text: string) {
    if (runId !== this.scenarioRunId) {
      return;
    }
    this.outcomeText = `FAIL - ${text}`;
    this.addStatusText(`FAIL - ${text}`, runId);
  }

  private addStatusText(text: string, runId: number) {
    if (runId !== this.scenarioRunId) {
      return;
    }
    this.statusText += text + '\n';
  }
}
