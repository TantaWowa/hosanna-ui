import { describe, it, expect, vi, afterEach } from 'vitest';
import { WebRoTimespan } from '../hosanna-bridge-targets/web/brs/WebRoTimespan';
import { AppUtils } from './AppUtils';
import {
  REDACTED_LOG_VALUE,
  isSensitiveLogKey,
  redactLogError,
  redactLogHeaders,
  redactLogString,
  redactLogUrl,
  redactLogValue,
} from './log-redaction';
import { unpackJWT } from './hs-crypto';
import { AsyncCommand } from '@hs-src/hosanna-ui/async/AsyncApi';
import { HsFetch } from '@hs-src/hosanna-bridge-http/HosannaFetch';
import { HttpMethod } from '@hs-src/hosanna-ui/async/http-commands-api';
import { HttpCommands } from '@hs-src/hosanna-ui/async/HttpCommands';
import { RemoteLogger } from '@hs-src/hosanna-ui/lib/logging';
import { HsPromise } from './Promises';

describe('log-redaction', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('identifies sensitive auth, token, password, OTP, and PIN keys without false positives', () => {
    expect(isSensitiveLogKey('Authorization')).toBe(true);
    expect(isSensitiveLogKey('Set-Cookie')).toBe(true);
    expect(isSensitiveLogKey('password')).toBe(true);
    expect(isSensitiveLogKey('newPassword')).toBe(true);
    expect(isSensitiveLogKey('accessToken')).toBe(true);
    expect(isSensitiveLogKey('refreshToken')).toBe(true);
    expect(isSensitiveLogKey('code')).toBe(true);
    expect(isSensitiveLogKey('otpCode')).toBe(true);
    expect(isSensitiveLogKey('pin')).toBe(true);
    expect(isSensitiveLogKey('newPin')).toBe(true);
    expect(isSensitiveLogKey('currentPin')).toBe(true);
    expect(isSensitiveLogKey('ticket')).toBe(true);
    expect(isSensitiveLogKey('x-api-key')).toBe(true);

    expect(isSensitiveLogKey('email')).toBe(false);
    expect(isSensitiveLogKey('responseCode')).toBe(false);
    expect(isSensitiveLogKey('statusCode')).toBe(false);
    expect(isSensitiveLogKey('pinSet')).toBe(false);
    expect(isSensitiveLogKey('hasPin')).toBe(false);
    expect(isSensitiveLogKey('operationName')).toBe(false);
  });

  it('redacts sensitive headers while keeping non-sensitive headers', () => {
    const redacted = redactLogHeaders({
      Authorization: 'Bearer super-secret-jwt-value',
      'X-Api-Key': 'api-key-999',
      Cookie: 'sid=cookie-secret',
      Location: 'https://example.com/callback#access_token=fixture-token',
      Referer: 'https://example.com/login?code=fixture-code',
      'Content-Type': 'application/json',
      'JSL-Client-Id': 'client-123',
    });

    expect(redacted).toEqual({
      Authorization: REDACTED_LOG_VALUE,
      'X-Api-Key': REDACTED_LOG_VALUE,
      Cookie: REDACTED_LOG_VALUE,
      Location: 'https://example.com/callback',
      Referer: 'https://example.com/login?code=' + REDACTED_LOG_VALUE,
      'Content-Type': 'application/json',
      'JSL-Client-Id': 'client-123',
    });
  });

  it('redacts nested auth args, JSON bodies, URLs, JWTs, and error strings', () => {
    const sampleJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.signature12345';
    const args = {
      url: 'https://launch.jetstream.studio/graphql?token=query-secret&view=home',
      headers: {
        Authorization: `Bearer ${sampleJwt}`,
        'Content-Type': 'application/json',
      },
      variables: {
        input: {
          email: 'viewer@example.com',
          password: 'Password!123',
          code: '849201',
          refreshToken: 'refresh-secret-abc',
          pin: '4321',
          newPin: '9876',
          ticket: 'verify-ticket-xyz',
        },
      },
      body: JSON.stringify({
        operationName: 'SignIn',
        variables: {
          input: {
            password: 'BodyPassword!9',
            code: '654321',
            pin: '2468',
          },
        },
      }),
    };

    const serialized = JSON.stringify(redactLogValue(args));
    for (const secret of [
      sampleJwt,
      'query-secret',
      'Password!123',
      '849201',
      'refresh-secret-abc',
      '4321',
      '9876',
      'verify-ticket-xyz',
      'BodyPassword!9',
      '654321',
      '2468',
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(serialized).toContain('viewer@example.com');
    expect(serialized).toContain('view=home');

    expect(redactLogUrl('https://example.com/cb?code=777888&foo=bar#Bearer%20tok')).toBe(
      `https://example.com/cb?code=${REDACTED_LOG_VALUE}&foo=bar`,
    );
    expect(redactLogString(`Failed with Bearer ${sampleJwt} and password=SecretPass99`)).not.toContain(sampleJwt);
    expect(redactLogString(`Failed with Bearer ${sampleJwt} and password=SecretPass99`)).not.toContain('SecretPass99');
    expect(redactLogError(new Error(`401 Unauthorized: Bearer ${sampleJwt} pin=1357`))).not.toContain(sampleJwt);
    expect(redactLogError(new Error(`401 Unauthorized: Bearer ${sampleJwt} pin=1357`))).not.toContain('1357');
  });

  it('redacts sensitive args in AsyncCommand.dispatch()', () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const command = new AsyncCommand();
    command.dispatch('GraphQL.Request', {
      url: 'https://launch.jetstream.studio/graphql',
      headers: { Authorization: 'Bearer secret-bearer-token' },
      variables: { input: { password: 'TopSecretPassword', code: '112233', pin: '5555' } },
    });

    const output = JSON.stringify(infoSpy.mock.calls);
    expect(output).not.toContain('secret-bearer-token');
    expect(output).not.toContain('TopSecretPassword');
    expect(output).not.toContain('112233');
    expect(output).not.toContain('5555');
  });

  it.each(['\n', '\r\n', '\t'])('redacts GraphQL arguments separated by whitespace %j', whitespace => {
    const body = JSON.stringify({ query: `mutation { login(password${whitespace}:${whitespace}"fixture password") { id } }` });
    expect(redactLogString(body)).not.toContain('fixture password');
    expect(JSON.stringify(redactLogValue({ body }))).not.toContain('fixture password');
    expect(redactLogString(`invalid JSON: "pin"${whitespace}:${whitespace}"fixture pin"`)).not.toContain('fixture pin');
  });

  it('omits opaque credential values while preserving other structured log fields', () => {
    const query = 'mutation { login(password: """fixture block value""") { id } }';
    const data = { query, operationName: 'SignIn' };
    expect(JSON.parse(redactLogString(JSON.stringify(data)))).toEqual({
      query: 'mutation { login(password:' + REDACTED_LOG_VALUE,
      operationName: 'SignIn',
    });
    expect(redactLogString('Set-Cookie: sid=fixture-one; auth=fixture-two')).toBe('Set-Cookie:' + REDACTED_LOG_VALUE);
  });

  it('logs only the URL sent to the server for OAuth callbacks', () => {
    const callback = 'https://example.com/callback';
    expect(redactLogUrl(callback + '#access_token=fixture-token')).toBe(callback);
    expect(redactLogUrl(callback + '?view=home#access_token=fixture-token')).toBe(callback + '?view=home');
  });

  it('removes credentials from URL authorities and preserves at-signs in paths', () => {
    expect(redactLogUrl('https://viewer:fixture@example.com/users/@me?view=home')).toBe(
      'https://' + REDACTED_LOG_VALUE + '@example.com/users/@me?view=home',
    );
    expect(redactLogUrl('/users/@me')).toBe('/users/@me');
  });

  it('does not log raw JWT in unpackJWT()', () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const rawJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.raw-sig-secret';
    unpackJWT(rawJwt);

    const output = JSON.stringify(infoSpy.mock.calls);
    expect(output).not.toContain(rawJwt);
    expect(output).not.toContain('raw-sig-secret');
  });

  it('redacts curl command and failure logs in HsFetch', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const event = {
      GetResponseCode: () => 401,
      GetFailureReason: () => 'Unauthorized',
      GetString: () => JSON.stringify({ error: 'invalid', accessToken: 'resp-access-secret', refreshToken: 'resp-refresh-secret' }),
      GetResponseHeaders: () => ({ 'Set-Cookie': 'session=resp-cookie-secret', 'Content-Type': 'application/json' }),
      GetTargetIpAddress: () => '127.0.0.1',
    };
    const transfer = {
      SetCertificatesFile: vi.fn(),
      SetUrl: vi.fn(),
      SetMessagePort: vi.fn(),
      AddHeader: vi.fn(),
      EnableCookies: vi.fn(),
      RetainBodyOnError: vi.fn(),
      SetRequest: vi.fn(),
      GetIdentity: () => 42,
      AsyncPostFromString: vi.fn(),
      AsyncGetToString: vi.fn(),
      AsyncHead: vi.fn(),
      AsyncCancel: vi.fn(),
    };
    const port = {
      GetMessage: vi.fn().mockReturnValue(event),
    };
    const tickables: Array<{ _tick: (delta: number) => void }> = [];
    const timerService = {
      registerTickable: (tickable: { _tick: (delta: number) => void }) => {
        tickables.push(tickable);
      },
      unregisterTickable: vi.fn(),
    };
    AppUtils.register('timerService', timerService);
    vi.stubGlobal('CreateObject', (name: string) => {
      if (name === 'roUrlTransfer') return transfer;
      if (name === 'roMessagePort') return port;
      if (name === 'roTimespan') return new WebRoTimespan();
      return undefined;
    });

    const fetcher = new HsFetch();
    const requestPromise = fetcher.fetch('https://launch.jetstream.studio/graphql?token=url-secret', {
      method: HttpMethod.POST,
      headers: { Authorization: 'Bearer req-bearer-secret' },
      body: JSON.stringify({ variables: { input: { password: 'ReqPassword!1', code: '998877', pin: '6789' } } }),
      retainBodyError: true,
    });

    for (const tickable of tickables) tickable._tick(16);
    await expect(requestPromise).rejects.toThrow();

    const allLogs = JSON.stringify([...infoSpy.mock.calls, ...warnSpy.mock.calls]);
    for (const secret of [
      'url-secret',
      'req-bearer-secret',
      'ReqPassword!1',
      '998877',
      '6789',
      'resp-access-secret',
      'resp-refresh-secret',
      'resp-cookie-secret',
    ]) {
      expect(allLogs).not.toContain(secret);
    }
  });

  it('redacts headers, url, and body in HttpCommands.post()', () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    AppUtils.register('developerUtils', {
      getMockResponseForHttpRequest: () => undefined,
      getFlag: () => false,
    });
    AppUtils.register('hsFetch', {
      fetch: () => HsPromise.resolve({ ok: true, status: 200, statusText: 'OK', headers: {}, ipAddress: '' }),
    });
    const handler = new HttpCommands();
    (handler as unknown as { complete: unknown }).complete = vi.fn();

    handler.post({
      id: 'cmd-1',
      scope: 'Http',
      handler: 'Post',
      args: {
        url: 'https://launch.jetstream.studio/graphql?otp=443322',
        headers: { Authorization: 'Bearer http-cmd-bearer' },
        body: JSON.stringify({ input: { password: 'HttpCmdPassword!1', pin: '8080' } }),
      },
    });

    const output = JSON.stringify(infoSpy.mock.calls);
    expect(output).not.toContain('443322');
    expect(output).not.toContain('http-cmd-bearer');
    expect(output).not.toContain('HttpCmdPassword!1');
    expect(output).not.toContain('8080');
  });

  it('redacts secrets in RemoteLogger entries', () => {
    vi.stubGlobal('CreateObject', (name: string) => {
      if (name === 'roDateTime') {
        return {
          ToLocalTime: () => {},
          ToISOString: () => '2026-12-11T10:00:00Z',
          AsSeconds: () => 1796983200,
          GetMilliseconds: () => 0,
        };
      }
      return undefined;
    });
    const logger = new RemoteLogger();
    const sent: string[] = [];
    (logger as unknown as { isInitialized: boolean; remoteDebugClient: unknown }).isInitialized = true;
    (logger as unknown as { remoteDebugClient: unknown }).remoteDebugClient = {
      getIsConnected: () => true,
      dispatchRemoteDebugCommand: (cmd: { message: string }) => {
        sent.push(cmd.message);
      },
    };

    logger.log('Auth failed with Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.remotesig pin=4455');
    logger.log({
      level: 'info',
      message: 'Login payload',
      data: { password: 'RemotePassword!1', code: '334455', refreshToken: 'remote-refresh-tok' },
    });

    const combined = sent.join('\n');
    expect(combined).not.toContain('remotesig');
    expect(combined).not.toContain('4455');
    expect(combined).not.toContain('RemotePassword!1');
    expect(combined).not.toContain('334455');
    expect(combined).not.toContain('remote-refresh-tok');
  });
});
