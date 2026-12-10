import { describe, beforeEach, it, expect, beforeAll } from 'vitest';
import { WebRoUrlEvent } from './WebRoUrlEvent';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';

describe('WebRoUrlEvent', () => {
  let webRoUrlEvent: WebRoUrlEvent;
  const id = 1;
  const response = 'response body';
  const status = 200;
  const statusText = 'OK';
  const headers = {
    'Content-Type': 'application/json',
    'X-Custom-Header': 'custom-value',
  };


  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
      },
    });

  });
  beforeEach(() => {
    webRoUrlEvent = new WebRoUrlEvent(id, response, status, statusText, headers);
  });

  describe('GetResponseCode', () => {
    it('should return the correct response code', () => {
      expect(webRoUrlEvent.GetResponseCode()).toBe(status);
    });
  });

/**
 *



  describe('GetFailureReason', () => {
    it('should return the correct failure reason', () => {
      expect(webRoUrlEvent.GetFailureReason()).toBe(statusText);
    });
  });

  describe('GetString', () => {
    it('should return the correct response string', () => {
      expect(webRoUrlEvent.GetString()).toBe(response);
    });
  });

  describe('GetSourceIdentity', () => {
    it('should return the correct source identity', () => {
      expect(webRoUrlEvent.GetSourceIdentity()).toBe(id);
    });
  });

  describe('GetResponseHeaders', () => {
    it('should return the correct response headers when status is 2xx', () => {
      expect(webRoUrlEvent.GetResponseHeaders()).toEqual({
        'Content-Type': 'application/json',
        'X-Custom-Header': 'custom-value',
      });
    });

    it('should return an empty object for response headers when status is not 2xx', () => {
      const errorEvent = new WebRoUrlEvent(id, response, 404, 'Not Found', headers);
      expect(errorEvent.GetResponseHeaders()).toEqual({});
    });
  });

  describe('GetResponseHeadersArray', () => {
    it('should return the correct response headers array', () => {
      expect(webRoUrlEvent.GetResponseHeadersArray()).toEqual([{ 'Content-Type': 'application/json' }, { 'X-Custom-Header': 'custom-value' }]);
    });

    it('should return the correct response headers array for unsuccessful response', () => {
      const errorEvent = new WebRoUrlEvent(id, response, 404, 'Not Found', headers);
      expect(errorEvent.GetResponseHeadersArray()).toEqual([]);
    });
  });

  describe('GetTargetIpAddress', () => {
    it('should return the correct target IP address', () => {
      expect(webRoUrlEvent.GetTargetIpAddress()).toBe('');
    });
  });

  describe('GetInt', () => {
    it('should return the type of event as 1', () => {
      expect(webRoUrlEvent.GetInt()).toBe(1);
    });
  });
  */
});
