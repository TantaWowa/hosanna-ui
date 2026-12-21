#!/usr/bin/env node
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const repository = 'TantaWowa/hosanna-ui';
const imported = new Set(['supported-apis', 'eslint-plugin', 'tools', 'solid']);
const audience = 'npm:registry.npmjs.org';
const classifications = new Map([
  [400, 'bad-request'], [401, 'unauthorized'], [403, 'forbidden'],
  [404, 'package-or-trust-not-found'], [429, 'rate-limited'], [500, 'registry-error'],
]);
const safeCodes = new Set(['E400', 'E401', 'E403', 'E404', 'E500', 'ENEEDAUTH', 'E_STAGE_REQUIRED']);
const safeMessages = new Set(['Bad request', 'Unauthorized', 'Forbidden', 'Package not found', 'Not found', 'Internal server error']);

function safeFailure(body) {
  return {
    ...(safeCodes.has(body?.code) ? { code: body.code } : {}),
    ...(safeMessages.has(body?.message) ? { message: body.message } : {}),
  };
}

function safeClaims(token, workflowRef) {
  let claims;
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part))) throw new Error();
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new Error('npm OIDC preflight received an invalid GitHub identity token.');
  }
  // Decode only for diagnostics. The registry verifies the token's signature.
  // Emit fixed expected values or fixed mismatch markers, never arbitrary claims.
  const expected = {
    aud: audience, repository, ref: 'refs/heads/main', workflow_ref: workflowRef,
    environment: 'monorepo-release', runner_environment: 'github-hosted',
  };
  return Object.fromEntries(Object.entries(expected).map(([key, value]) => [
    key, claims?.[key] === value ? value : claims?.[key] === undefined ? 'missing' : 'unexpected',
  ]));
}

/** Check authentication only; this does not publish, stage, or alter a package.
 * API: https://api-docs.npmjs.com/#tag/OIDC
 * A successful exchange does not establish permission for direct publication.
 */
export async function runNpmOidcPreflight({ env = process.env, fetchImpl = globalThis.fetch, log = console.log, packageId } = {}) {
  if (packageId !== undefined && !imported.has(packageId)) throw new Error('Unsupported npm OIDC preflight package.');
  const packageName = packageId ? `@tantawowa/hosanna-${packageId}` : '@tantawowa/hosanna-ui';
  const workflow = packageId ? 'monorepo-release.yml' : 'release.yml';
  const workflowRef = `${repository}/.github/workflows/${workflow}@refs/heads/main`;
  const exchangeUrl = `https://registry.npmjs.org/-/npm/v1/oidc/token/exchange/package/${encodeURIComponent(packageName)}`;
  if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_REPOSITORY !== repository
    || env.GITHUB_REF !== 'refs/heads/main' || env.GITHUB_WORKFLOW_REF !== workflowRef) {
    throw new Error(`npm OIDC preflight requires the ${workflow} workflow on repository main.`);
  }
  if (!env.ACTIONS_ID_TOKEN_REQUEST_URL || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) {
    throw new Error('npm OIDC preflight requires GitHub Actions id-token: write permission.');
  }
  let tokenUrl;
  try {
    tokenUrl = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
    if (tokenUrl.protocol !== 'https:' || !tokenUrl.hostname.endsWith('.actions.githubusercontent.com')
      || tokenUrl.username || tokenUrl.password || tokenUrl.port || tokenUrl.hash) throw new Error();
    tokenUrl.searchParams.set('audience', audience);
  } catch {
    throw new Error('npm OIDC preflight received an invalid GitHub token request URL.');
  }

  async function request(url, method, token, stage, expectedStatus) {
    let response;
    try {
      response = await fetchImpl(url, {
        method, headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
        redirect: 'error', signal: AbortSignal.timeout(15_000),
      });
    } catch {
      // Fetch errors may contain credential-bearing URLs. Do not forward them.
      throw new Error(`npm OIDC preflight ${stage} request failed; no response details were logged.`);
    }
    const status = Number.isInteger(response.status) ? response.status : 0;
    let body;
    try { body = await response.json(); } catch { /* Never log unparsed response bodies. */ }
    if (status !== expectedStatus) {
      const classification = classifications.get(status) || 'unexpected-response';
      log(JSON.stringify({ event: 'npm-oidc-preflight', stage, httpStatus: status, classification, ...safeFailure(body) }));
      throw new Error(`npm OIDC preflight ${stage} refused (${classification}; HTTP ${status}).`);
    }
    return body;
  }

  const identity = await request(tokenUrl, 'GET', env.ACTIONS_ID_TOKEN_REQUEST_TOKEN, 'github-identity', 200);
  if (typeof identity?.value !== 'string' || !identity.value) {
    throw new Error('npm OIDC preflight received no GitHub identity token.');
  }
  log(JSON.stringify({ event: 'npm-oidc-identity', claims: safeClaims(identity.value, workflowRef) }));
  const exchanged = await request(exchangeUrl, 'POST', identity.value, 'registry-exchange', 201);
  // Match npm CLI's exchange contract: the token is required; response metadata
  // varies by registry deployment. npm publish obtains and validates its own token.
  if (typeof exchanged?.token !== 'string' || !exchanged.token.trim()) {
    throw new Error('npm OIDC preflight received no registry exchange token.');
  }
  const receipt = { event: 'npm-oidc-exchange', package: packageName, httpStatus: 201, authenticated: true };
  log(JSON.stringify(receipt));
  return receipt;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { await runNpmOidcPreflight({ packageId: process.argv[2] }); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
