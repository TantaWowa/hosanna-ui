import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

// V2 API contract: https://developer.chrome.com/docs/webstore/using-api
export async function publishChromeArtifact(artifact, credentials, {
  endpoint = 'https://chromewebstore.googleapis.com',
  tokenEndpoint = 'https://oauth2.googleapis.com/token',
  maxPolls = 60,
  pollIntervalMs = 5_000,
  requestTimeoutMs = 30_000,
  operationTimeoutMs = 300_000,
} = {}) {
  for (const name of ['extensionId', 'publisherId', 'clientId', 'clientSecret', 'refreshToken']) {
    if (!credentials[name]?.trim()) throw new Error(`Missing Chrome ${name}`);
  }
  for (const [name, value] of Object.entries({ maxPolls, requestTimeoutMs, operationTimeoutMs })) {
    if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`Invalid Chrome ${name}`);
  }
  if (!Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < 0) throw new Error('Invalid Chrome pollIntervalMs');
  const origin = new URL(endpoint).origin;
  const name = `publishers/${credentials.publisherId}/items/${credentials.extensionId}`;
  const itemPath = `publishers/${encodeURIComponent(credentials.publisherId)}/items/${encodeURIComponent(credentials.extensionId)}`;

  async function request(url, stage, { method = 'GET', body, headers, timeoutMs = requestTimeoutMs } = {}) {
    const signal = AbortSignal.timeout(timeoutMs);
    let response;
    try {
      response = await fetch(url, { method, body, headers, signal, redirect: 'error' });
    } catch {
      // OAuth responses and transport errors must not expose credentials in CI logs.
      throw new Error(`Chrome ${stage} request failed or timed out`);
    }
    if (response.status !== 200) {
      await response.body?.cancel();
      throw new Error(`Chrome ${stage} returned HTTP ${response.status}; expected 200`);
    }
    let result;
    try { result = await response.json(); }
    catch { throw new Error(`Chrome ${stage} response is invalid or timed out`); }
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error(`Chrome ${stage} returned an invalid response`);
    return result;
  }

  function validateItem(result, stage) {
    if (result.name !== name || result.itemId !== credentials.extensionId) {
      throw new Error(`Chrome ${stage} returned an unexpected item`);
    }
  }

  const archive = await readFile(artifact);
  const token = await request(tokenEndpoint, 'authentication', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: credentials.clientId, client_secret: credentials.clientSecret,
      refresh_token: credentials.refreshToken, grant_type: 'refresh_token',
    }),
  });
  if (typeof token.access_token !== 'string' || !token.access_token.trim()) throw new Error('Chrome authentication returned no access token');
  const headers = { Authorization: `Bearer ${token.access_token}` };
  const deadline = Date.now() + operationTimeoutMs;
  const upload = await request(new URL(`/upload/v2/${itemPath}:upload`, origin), 'upload', {
    method: 'POST', body: archive,
    headers: { ...headers, 'Content-Type': 'application/zip' },
    timeoutMs: Math.min(requestTimeoutMs, operationTimeoutMs),
  });
  validateItem(upload, 'upload');
  let uploadState = upload.uploadState;
  for (let attempt = 0; uploadState === 'IN_PROGRESS' && attempt < maxPolls; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error('Chrome upload operation timed out');
    await delay(Math.min(pollIntervalMs, remaining));
    if (pollIntervalMs >= remaining) throw new Error('Chrome upload operation timed out');
    const timeoutMs = Math.min(requestTimeoutMs, deadline - Date.now());
    if (timeoutMs <= 0) throw new Error('Chrome upload operation timed out');
    const status = await request(new URL(`/v2/${itemPath}:fetchStatus`, origin), 'upload status', { headers, timeoutMs });
    validateItem(status, 'upload status');
    uploadState = status.lastAsyncUploadState;
  }
  if (uploadState === 'IN_PROGRESS') throw new Error(`Chrome upload did not complete after ${maxPolls} polls`);
  if (uploadState !== 'SUCCEEDED') throw new Error('Chrome upload did not succeed');

  const submission = await request(new URL(`/v2/${itemPath}:publish`, origin), 'submission', {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }),
  });
  validateItem(submission, 'submission');
  if (!['PENDING_REVIEW', 'PUBLISHED', 'PUBLISHED_TO_TESTERS'].includes(submission.state)) {
    throw new Error('Chrome returned an unsuccessful or unknown submission state');
  }
  return submission;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (!process.argv[2]) throw new Error('Usage: publish-chrome.mjs /path/to/extension.zip');
    const result = await publishChromeArtifact(process.argv[2], {
      extensionId: process.env.CHROME_EXTENSION_ID,
      publisherId: process.env.CHROME_PUBLISHER_ID,
      clientId: process.env.CHROME_CLIENT_ID,
      clientSecret: process.env.CHROME_CLIENT_SECRET,
      refreshToken: process.env.CHROME_REFRESH_TOKEN,
    });
    console.log(`Chrome submission accepted (${result.state}); store review may still be pending.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
