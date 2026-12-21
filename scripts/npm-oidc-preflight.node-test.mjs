import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runNpmOidcPreflight } from './npm-oidc-preflight.mjs';

const requestSecret = 'github-request-secret';
const registrySecret = 'npm-registry-secret';
const claims = {
  aud: 'npm:registry.npmjs.org', repository: 'TantaWowa/hosanna-ui', ref: 'refs/heads/main',
  workflow_ref: 'TantaWowa/hosanna-ui/.github/workflows/release.yml@refs/heads/main',
  environment: 'monorepo-release', runner_environment: 'github-hosted',
  private_claim: 'never-print-this-claim',
};
const identityToken = `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;
const env = {
  GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: claims.repository, GITHUB_REF: claims.ref,
  GITHUB_WORKFLOW_REF: claims.workflow_ref,
  ACTIONS_ID_TOKEN_REQUEST_URL: 'https://pipelines.actions.githubusercontent.com/token?request=private-request',
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: requestSecret,
};
const exchange = { token_type: 'oidc', token: registrySecret, expires: '2026-11-13T09:00:00Z' };

function fixture({ identity = { value: identityToken }, status = 201, body = exchange, environment = env, failAt } = {}) {
  const requests = [];
  const output = [];
  const options = {
    env: environment, log: (line) => output.push(line),
    fetchImpl: async (url, init) => {
      requests.push({ url: String(url), ...init });
      if (requests.length === failAt) throw new Error(`secret exception ${requestSecret} ${identityToken} ${registrySecret}`);
      return requests.length === 1
        ? { status: 200, json: async () => identity }
        : { status, json: async () => body };
    },
  };
  return { options, requests, output };
}

function assertNoSecrets(output) {
  const text = JSON.stringify(output);
  for (const secret of [requestSecret, registrySecret, identityToken, 'private-request', 'never-print-this-claim']) {
    assert.ok(!text.includes(secret), `Leaked ${secret}`);
  }
}

test('exchanges the workflow identity without publishing or exposing either token', async () => {
  const f = fixture();
  const receipt = await runNpmOidcPreflight(f.options);
  assert.equal(receipt.authenticated, true);
  assert.deepEqual(f.requests.map(({ method }) => method), ['GET', 'POST']);
  assert.equal(new URL(f.requests[0].url).searchParams.get('audience'), claims.aud);
  assert.equal(f.requests[0].headers.Authorization, `Bearer ${requestSecret}`);
  assert.equal(f.requests[1].url, 'https://registry.npmjs.org/-/npm/v1/oidc/token/exchange/package/%40tantawowa%2Fhosanna-ui');
  assert.equal(f.requests[1].headers.Authorization, `Bearer ${identityToken}`);
  assert.equal(f.requests[1].redirect, 'error');
  assert.equal(JSON.parse(f.output[0]).claims.workflow_ref, claims.workflow_ref);
  assertNoSecrets([...f.output, receipt]);
});

test('stops a rejected exchange with fixed diagnostics and only allowlisted server text', async () => {
  for (const [status, body, expected] of [
    [401, { code: 'ENEEDAUTH', message: 'Unauthorized', token: registrySecret }, { code: 'ENEEDAUTH', message: 'Unauthorized' }],
    [404, { code: registrySecret, message: `${identityToken} ${requestSecret}`, extra: registrySecret }, {}],
  ]) {
    const f = fixture({ status, body });
    await assert.rejects(runNpmOidcPreflight(f.options), new RegExp(`HTTP ${status}`));
    const diagnostic = JSON.parse(f.output.at(-1));
    assert.equal(diagnostic.httpStatus, status);
    assert.equal(diagnostic.code, expected.code);
    assert.equal(diagnostic.message, expected.message);
    assert.equal(f.requests.length, 2);
    assertNoSecrets(f.output);
  }
});

test('accepts token-only responses supported by npm CLI without depending on response metadata', async () => {
  for (const body of [{ token: registrySecret }, { token: registrySecret, token_type: 'Bearer', expires: 123 }]) {
    const f = fixture({ body });
    const receipt = await runNpmOidcPreflight(f.options);
    assert.equal(receipt.authenticated, true);
    assertNoSecrets([...f.output, receipt]);
  }
});

test('rejects a missing or invalid exchange token despite HTTP success', async () => {
  for (const body of [{}, { token: '' }, { token: '  ' }, { token: 123 }]) {
    const f = fixture({ body });
    await assert.rejects(runNpmOidcPreflight(f.options), /no registry exchange token/);
    assertNoSecrets(f.output);
  }
});

test('rejects an unexpected workflow or token endpoint before sending credentials', async () => {
  for (const environment of [
    { ...env, GITHUB_REF: 'refs/heads/other' },
    { ...env, GITHUB_WORKFLOW_REF: 'TantaWowa/hosanna-ui/.github/workflows/other.yml@refs/heads/main' },
    { ...env, ACTIONS_ID_TOKEN_REQUEST_TOKEN: '' },
    { ...env, ACTIONS_ID_TOKEN_REQUEST_URL: 'https://example.com/token' },
  ]) {
    const f = fixture({ environment });
    await assert.rejects(runNpmOidcPreflight(f.options), /npm OIDC preflight/);
    assert.equal(f.requests.length, 0);
    assert.deepEqual(f.output, []);
  }
});

test('does not forward fetch exceptions or arbitrary identity claims', async () => {
  for (const failAt of [1, 2]) {
    const f = fixture({ failAt });
    let failure;
    try { await runNpmOidcPreflight(f.options); } catch (error) { failure = error.message; }
    assert.match(failure, /request failed/);
    assertNoSecrets([...f.output, failure]);
  }
  const changed = { ...claims, environment: registrySecret };
  const token = `header.${Buffer.from(JSON.stringify(changed)).toString('base64url')}.signature`;
  const f = fixture({ identity: { value: token } });
  await runNpmOidcPreflight(f.options);
  assert.equal(JSON.parse(f.output[0]).claims.environment, 'unexpected');
  assertNoSecrets(f.output);
});

test('package preflight binds the allowed package to the monorepo workflow only', async () => {
  const environment = { ...env, GITHUB_WORKFLOW_REF: claims.workflow_ref.replace('/release.yml', '/monorepo-release.yml') };
  for (const packageId of ['supported-apis', 'eslint-plugin', 'tools', 'solid']) {
    const f = fixture({ environment });
    const result = await runNpmOidcPreflight({ ...f.options, packageId });
    assert.equal(result.package, `@tantawowa/hosanna-${packageId}`);
    assert.equal(f.requests[1].url, `https://registry.npmjs.org/-/npm/v1/oidc/token/exchange/package/%40tantawowa%2Fhosanna-${packageId}`);
    assertNoSecrets(f.output);
  }
  for (const [source, packageId] of [[env, 'eslint-plugin'], [environment, undefined], [environment, 'unrelated']]) {
    const f = fixture({ environment: source });
    await assert.rejects(runNpmOidcPreflight({ ...f.options, packageId }), /npm OIDC preflight/);
    assert.deepEqual(f.requests, []);
  }
});
