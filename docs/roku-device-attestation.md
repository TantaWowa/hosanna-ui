# Roku device attestation and DRM credentials

Hosanna no longer calls `InitClientCertificates()` when configuring a DRM HTTP
agent. Clients whose servers require proof that a request came from Roku must
migrate that server contract to device attestation. Clients that only need HTTPS
and ordinary playback authorization can continue supplying `drmHeaders` without
requesting attestation.

Roku documents the asynchronous
[ChannelStore attestation command](https://developer.roku.com/dev/docs/channelstore#getdeviceattestationtoken)
and the synchronous, task-side
[roChannelStore.GetDeviceAttestation(nonce)](https://developer.roku.com/dev/docs/ifchannelstore#getdeviceattestationnonce-as-string-as-string)
API. Hosanna exposes both through its existing bridge APIs. Attestation produces
a JWT; it does not configure mutual TLS or replace a user's entitlement check.

## Request from an application-owned service

Use a dedicated ChannelStore node for each outstanding request. Set its `nonce`
to a fresh challenge issued by your backend, observe `deviceAttestationToken`,
then issue the command:

```ts
import {
  IROSGNodeEvent,
  ISGNChannelStore,
  ISGNChannelStoreDeviceAttestationToken,
  SGNChannelStoreCommands,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';

const store = CreateObject<ISGNChannelStore>('roSGNode', 'ChannelStore');
store.nonce = nonceFromBackend;
store.observeFieldScoped('deviceAttestationToken', onAttestationResponse);
store.command = SGNChannelStoreCommands.GetDeviceAttestationToken;

function onAttestationResponse(event: IROSGNodeEvent<ISGNChannelStoreDeviceAttestationToken>) {
  store.unobserveFieldScoped('deviceAttestationToken');
  const result = event.getData();
  handleAttestationResult(result);
}
```

`nonceFromBackend` and `handleAttestationResult` are application-owned values and
behavior, not additional SDK APIs. The result preserves Roku's `status` and
optional `token` fields. A missing or empty token must fail an authentication
flow that requires attestation. Forward a returned token to your backend for
validation; receiving a token alone does not authorize playback.

The service must also time out requests, remove its observer on cancellation or
disposal, and ignore responses after the owning playback request changes. Keep
the request outside view rendering. Do not reuse a token or nonce for unrelated
requests or log credentials.

The backend validates the signature using Roku's published certificate and
checks the expected issuer, validity period, app/developer identity, and
single-use challenge. It can then issue the client-specific playback credential.
The server migration must be deployed before a client stops using the old
certificate contract.

## Supply the resulting DRM headers

Set the backend-provided headers on the content node before assigning it to
VideoPlayer:

```ts
content.drmHeaders = playbackHeadersFromBackend;
videoPlayer.content = content;
```

The header names and values are defined by your playback service. Do not assume
that a license server accepts the raw attestation JWT as an authorization
header. Hosanna creates an HTTP agent with these headers and retains Roku's CA
bundle for HTTPS server verification. Content with DRM headers replaces the
agent. Content without headers and removed content leave the existing agent
unchanged, including when a renderer is reused. A task that owns a locked
player remains responsible for its own playback state and credentials.

## Web emulation fixtures

Roku issues the real attestation token. The web bridge supports an explicit
`channelStore.mockResponses.GetDeviceAttestationToken` fixture containing the
complete `{ status, token }` response for development. It returns
`{ status: -1, token: '' }` when no fixture is configured. The web emulator
does not manufacture a real Roku credential.
