# Plan: Web roUrlTransfer Completion

## Gap

`WebRoUrlTransfer` maps Roku network-transfer APIs onto browser fetch/XHR, but some Roku behaviors are impossible or incomplete in browser context: resume support, synchronous transfer APIs, request lifecycle parity, file output, TLS/cert behavior, headers, events, and timeout semantics need an explicit compatibility contract.

## Target Files

- `src/hosanna-bridge-targets/web/brs/WebRoUrlTransfer.ts`
- `src/hosanna-bridge-targets/web/brs/WebRoUrlTransfer.test.ts`
- `src/hosanna-bridge-targets/web/brs/WebRoUrlEvent.ts`
- `src/hosanna-bridge-targets/web/brs/WebRoHttpAgent.ts`
- `src/hosanna-bridge-targets/web/device/WebFileSystem.ts`

## Principles

1. Match Roku semantics where browser APIs allow it.
2. For impossible browser behaviors, fail explicitly and consistently instead of partially pretending.
3. Keep async transfer behavior driven through `roMessagePort` / `roUrlEvent` parity where possible.
4. Preserve CORS and browser security constraints rather than bypassing them with ad hoc caller code.

## Implementation Plan

1. Build a method matrix for `roUrlTransfer`: implemented, partial, unsupported, and browser-impossible.
2. Request setup:
   - Audit `SetUrl`, headers, certificates, `SetRequest`, `SetCertificatesFile`, `InitClientCertificates`, timeout, retries, and HTTP method handling.
   - Define unsupported return values for certificate APIs in browser.
3. Async transfer:
   - Ensure `AsyncGetToString`, `AsyncPostFromString`, `AsyncGetToFile`, `AsyncPostFromFile`, and HEAD requests emit `WebRoUrlEvent` shapes that match Roku expectations.
   - Verify message port posting, status code, failure reason, headers, and response body/file path behavior.
4. File integration:
   - Make file output paths use `WebFileSystem` consistently.
   - Define what paths are allowed for browser-backed downloads and in-memory files.
5. Resume and range:
   - Replace generic warnings with explicit unsupported behavior unless HTTP Range-based resume is implemented.
   - If implementing resume, map it to Range headers and partial file writes with tests.
6. Synchronous APIs:
   - Keep sync GET/POST unsupported in browser, but document and test exact thrown error/return behavior.
   - Search callers and ensure shared code uses async APIs on web.
7. Abort/cancel:
   - Use `AbortController` to implement cancel/timeout semantics.
   - Ensure canceled transfers emit the right event and do not leak promises.
8. CORS/security:
   - Document that browser fetch is subject to CORS.
   - Consider dev-server proxy support only for test rigs, not as hidden production behavior.
9. Rewrite tests around real fetch/XHR mocks, message port events, file writes, abort, timeout, unsupported certificate/resume/sync APIs, and headers.

## Acceptance Checks

- Every method has an explicit browser behavior: implemented, simulated, or unsupported.
- Async transfers post Roku-compatible URL events.
- File writes go through `WebFileSystem` and are tested.
- Resume, sync, and certificate APIs have stable documented unsupported behavior unless fully implemented.
- No caller needs web-only workarounds for normal async transfer use.
