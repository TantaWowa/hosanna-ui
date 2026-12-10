import { describe, it, expect } from 'vitest';
import { WebRoChannelStoreEvent } from './WebRoChannelStoreEvent';

describe('WebRoChannelStoreEvent', () => {
  describe('getSourceIdentity', () => {
    it('should return the correct id', () => {
      const event = new WebRoChannelStoreEvent(1);
      expect(event.getSourceIdentity()).toBe(1);
    });
  });

  describe('getResponse', () => {
    it('should return the correct response', () => {
      const response = ['item1', 'item2'];
      const event = new WebRoChannelStoreEvent(1, response);
      expect(event.getResponse()).toBe(response);
    });

    it('should return undefined if response is not provided', () => {
      const event = new WebRoChannelStoreEvent(1);
      expect(event.getResponse()).toBeUndefined();
    });
  });

  describe('getStatus', () => {
    it('should return the correct status', () => {
      const event = new WebRoChannelStoreEvent(1);
      expect(event.getStatus()).toBe(-4);
    });
  });

  describe('getStatusMessage', () => {
    it('should return the correct status message', () => {
      const eventWithResponse = new WebRoChannelStoreEvent(1, ['item1']);
      expect(eventWithResponse.getStatusMessage()).toBe('Items Received');

      const eventWithoutResponse = new WebRoChannelStoreEvent(1);
      expect(eventWithoutResponse.getStatusMessage()).toBe('Empty List');
    });
  });

  describe('isRequestFailed', () => {
    it('should determine if the request has failed', () => {
      const eventWithResponse = new WebRoChannelStoreEvent(1, ['item1']);
      expect(eventWithResponse.isRequestFailed()).toBe(false);

      const eventWithoutResponse = new WebRoChannelStoreEvent(1);
      expect(eventWithoutResponse.isRequestFailed()).toBe(true);
    });
  });

  describe('isRequestInterrupted', () => {
    it('should determine if the request was interrupted', () => {
      const event = new WebRoChannelStoreEvent(1);
      expect(event.isRequestInterrupted()).toBe(false);
    });
  });

  describe('isRequestSucceeded', () => {
    it('should determine if the request has succeeded', () => {
      const eventWithResponse = new WebRoChannelStoreEvent(1, ['item1']);
      expect(eventWithResponse.isRequestSucceeded()).toBe(true);

      const eventWithoutResponse = new WebRoChannelStoreEvent(1);
      expect(eventWithoutResponse.isRequestSucceeded()).toBe(false);
    });
  });
});
