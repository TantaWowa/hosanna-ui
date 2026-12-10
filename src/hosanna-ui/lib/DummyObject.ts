// Dummy observable object for testing

import { HsObservable } from '../hosanna-api';
import { observableField } from './decorators';

export class DummyObject extends HsObservable {
  @observableField
  isLoggedIn = false;

  @observableField
  sessionId? = 'dummy-session-id';

  @observableField
  accessToken? = 'dummy-access-token';

  @observableField
  refreshToken? = 'dummy-refresh-token';

  @observableField
  idToken? = 'dummy-id-token';

  @observableField
  expiresIn? = 3600;

  @observableField
  tokenType? = 'Bearer';

  private _isPremium = true;

  get isPremium(): boolean {
    return this._isPremium;
  }

  set isPremium(value: boolean) {
    this._isPremium = value;
  }
}