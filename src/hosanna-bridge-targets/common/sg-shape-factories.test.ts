import { describe, expect, it } from 'vitest';

import { SGFactoryFunctions } from '../web/sg/WebFactoryFunctions';
import { HsShape as WebHsShape } from '../web/sg/HsShape';

describe('HsShape SG factory registration', () => {
  it('registers hs_shape on Roku browser emulation', () => {
    expect(SGFactoryFunctions.hs_shape).toBe(WebHsShape);
  });
});
