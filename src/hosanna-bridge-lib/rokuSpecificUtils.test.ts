/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  showRFIScreen,
  storeLoginCredentialsOnRokuChannelStore,
  retrieveLoginCredentialsFromRokuChannelStore
} from './rokuSpecificUtils';

// Mocks
const mockObserveFieldScoped = vi.fn();
const mockUnobserveFieldScoped = vi.fn();
const mockSetFields = vi.fn();
const mockAddFields = vi.fn();
const mockChannelStore = {
  observeFieldScoped: mockObserveFieldScoped,
  unobserveFieldScoped: mockUnobserveFieldScoped,
  setFields: mockSetFields,
  addFields: mockAddFields,
  command: undefined,
  userData: { email: 'test@example.com' },
  channelCredData: undefined,
};
const mockContentNode = {
  addFields: mockAddFields,
};

vi.stubGlobal('CreateObject', (type: string, name: string) => {
  if (name === 'ChannelStore') return mockChannelStore;
  if (name === 'ContentNode') return mockContentNode;
  return {};
});

beforeEach(() => {
  vi.clearAllMocks();
  mockChannelStore.userData = { email: 'test@example.com' };
});

vi.mock('@hs-src/hosanna-bridge-core/Promises', () => ({ HsPromise: Promise }));

describe('showRFIScreen', () => {
  it('should resolve with userData', async () => {
    mockObserveFieldScoped.mockImplementation((field, cb) => cb());
    const promise = showRFIScreen();
    await promise.then((data) => {
      expect(data).toEqual({ email: 'test@example.com' });
    });
    expect(mockSetFields).toHaveBeenCalled();
    expect(mockObserveFieldScoped).toHaveBeenCalledWith('userData', expect.any(Function));
    expect(mockUnobserveFieldScoped).toHaveBeenCalledWith('userData');
  });
});

describe('storeLoginCredentialsOnRokuChannelStore', () => {
  it('should resolve true on status 0', async () => {
    mockObserveFieldScoped.mockImplementation((field, cb) => cb({
      getData: () => ({ status: 0 })
    }));
    const promise = storeLoginCredentialsOnRokuChannelStore({ foo: 'bar' });
    await promise.then((result) => {
      expect(result).toBe(true);
    });
    expect(mockUnobserveFieldScoped).toHaveBeenCalledWith('storeChannelCredDataStatus');
  });

  it('should resolve false on non-zero status', async () => {
    mockObserveFieldScoped.mockImplementation((field, cb) => cb({
      getData: () => ({ status: 1 })
    }));
    const promise = storeLoginCredentialsOnRokuChannelStore({ foo: 'bar' });
    await promise.then((result) => {
      expect(result).toBe(false);
    });
    expect(mockUnobserveFieldScoped).toHaveBeenCalledWith('storeChannelCredDataStatus');
  });
});

describe('retrieveLoginCredentialsFromRokuChannelStore', () => {
  function read(response: unknown) {
    mockObserveFieldScoped.mockImplementation((_field, cb) => cb({ getData: () => response }));
    return retrieveLoginCredentialsFromRokuChannelStore();
  }

  it.each(['channel_data', 'channel_Data'])('reads credentials from %s', async (key) => {
    await expect(read({ status: 0, json: JSON.stringify({ [key]: JSON.stringify({ foo: 'bar' }) }) }))
      .resolves.toEqual({ foo: 'bar' });
    expect(mockChannelStore.command).toBe('getChannelCred');
    expect(mockUnobserveFieldScoped).toHaveBeenCalledWith('channelCred');
  });

  it.each([{}, { channel_data: '' }, { channel_data: null }, { channel_Data: '' }])('resolves absent credentials quietly: %j', async (data) => {
    await expect(read({ status: 0, json: JSON.stringify(data) })).resolves.toBeUndefined();
  });

  it('preserves status and numeric error code without credential data', async () => {
    await expect(read({ status: -1, errorCode: '123', json: 'secret' }))
      .rejects.toEqual({ reason: 'request_failed', status: -1, errorCode: '123' });
  });

  it('drops free-text error details', async () => {
    await expect(read({ status: -1, errorCode: 'secret credential' }))
      .rejects.toEqual({ reason: 'request_failed', status: -1 });
  });

  it('rejects missing responses safely', async () => {
    await expect(read(undefined)).rejects.toEqual({ reason: 'request_failed' });
  });

  it.each(['secret invalid JSON', 'null', '"text"', '[]'])('rejects invalid response JSON without exposing it', async (json) => {
    await expect(read({ status: 0, json })).rejects.toEqual({ reason: 'invalid_response', status: 0 });
  });

  it.each(['secret invalid credential JSON', 42, 'null', '[]', '42'])('rejects malformed credentials without exposing them', async (channel_data) => {
    await expect(read({ status: 0, json: JSON.stringify({ channel_data }) }))
      .rejects.toEqual({ reason: 'invalid_credentials', status: 0 });
  });
});
