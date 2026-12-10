import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

// The two POSTs are asynchronous. API contract:
// https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/addons-api-reference
export async function publishEdgeArtifact(artifact, credentials, {
  endpoint = 'https://api.addons.microsoftedge.microsoft.com',
  maxPolls = 60,
  pollIntervalMs = 5_000,
  requestTimeoutMs = 30_000,
  operationTimeoutMs = 300_000,
} = {}) {
  for (const name of ['productId', 'clientId', 'apiKey']) {
    if (!credentials[name]?.trim()) throw new Error(`Missing Edge ${name}`);
  }
  for (const [name, value] of Object.entries({ maxPolls, requestTimeoutMs, operationTimeoutMs })) {
    if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`Invalid Edge ${name}`);
  }
  if (!Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < 0) throw new Error('Invalid Edge pollIntervalMs');
  const origin = new URL(endpoint).origin;
  const productPath = `/v1/products/${encodeURIComponent(credentials.productId)}`;
  const headers = { Authorization: `ApiKey ${credentials.apiKey}`, 'X-ClientID': credentials.clientId };

  async function request(url, stage, { method = 'GET', body, contentType, timeoutMs = requestTimeoutMs } = {}) {
    let response;
    try {
      response = await fetch(url, {
        method, body, headers: { ...headers, ...(contentType ? { 'Content-Type': contentType } : {}) },
        signal: AbortSignal.timeout(timeoutMs), redirect: 'error',
      });
    } catch (error) {
      throw new Error(`Edge ${stage} request failed: ${error.message}`, { cause: error });
    }
    const expected = method === 'POST' ? [202] : [200, 202];
    if (!expected.includes(response.status)) {
      await response.body?.cancel();
      throw new Error(`Edge ${stage} returned HTTP ${response.status}; expected ${expected.join(' or ')}`);
    }
    return response;
  }

  function operationUrl(location, operationPath, stage) {
    if (!location?.trim()) throw new Error(`Edge ${stage} response has no Location operation ID`);
    const prefix = `${operationPath}/operations/`;
    const url = /^[\w-]+$/.test(location)
      ? new URL(`${prefix}${location}`, origin)
      : new URL(location, origin);
    const id = url.pathname.slice(prefix.length);
    if (url.origin !== origin || !url.pathname.startsWith(prefix) || !/^[\w-]+$/.test(id) ||
        url.search || url.hash || url.username || url.password) {
      throw new Error(`Edge ${stage} returned an invalid Location operation`);
    }
    return url;
  }

  async function waitForOperation(location, operationPath, stage) {
    const url = operationUrl(location, operationPath, stage);
    const deadline = Date.now() + operationTimeoutMs;
    for (let attempt = 0; attempt < maxPolls; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(`Edge ${stage} operation timed out`);
      const response = await request(url, stage, { timeoutMs: Math.min(requestTimeoutMs, remaining) });
      const body = await response.text();
      // Edge also returns 202 while polling, as in Microsoft's PowerShell example.
      // An empty 202 is pending; populated responses must still have a known status.
      if (response.status !== 202 || body.trim()) {
        const result = JSON.parse(body);
        if (result?.status === 'Succeeded') return result;
        if (result?.status === 'Failed') {
          const detail = [result.errorCode, result.message].filter((value) => typeof value === 'string' && value).join(': ');
          throw new Error(`Edge ${stage} operation failed${detail ? `: ${detail}` : ''}`);
        }
        if (result?.status !== 'InProgress') throw new Error(`Edge ${stage} returned an unknown operation status`);
      }
      if (attempt + 1 < maxPolls) {
        const remaining = Math.max(0, deadline - Date.now());
        await delay(Math.min(pollIntervalMs, remaining));
        if (pollIntervalMs >= remaining) throw new Error(`Edge ${stage} operation timed out`);
      }
    }
    throw new Error(`Edge ${stage} operation did not complete after ${maxPolls} polls`);
  }

  const uploadPath = `${productPath}/submissions/draft/package`;
  const upload = await request(new URL(uploadPath, origin), 'upload', {
    method: 'POST', body: await readFile(artifact), contentType: 'application/zip',
  });
  const uploadLocation = upload.headers.get('location');
  await upload.body?.cancel();
  await waitForOperation(uploadLocation, uploadPath, 'upload');

  const submissionPath = `${productPath}/submissions`;
  const submission = await request(new URL(submissionPath, origin), 'submission', {
    method: 'POST', body: JSON.stringify({ notes: 'Hosanna monorepo release' }), contentType: 'application/json',
  });
  const submissionLocation = submission.headers.get('location');
  await submission.body?.cancel();
  return waitForOperation(submissionLocation, submissionPath, 'submission');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (!process.argv[2]) throw new Error('Usage: publish-edge.mjs /path/to/extension.zip');
    await publishEdgeArtifact(process.argv[2], {
      productId: process.env.EDGE_PRODUCT_ID,
      clientId: process.env.EDGE_CLIENT_ID,
      apiKey: process.env.EDGE_API_KEY,
    });
    console.log('Edge submission operation succeeded; store certification may still be pending.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
