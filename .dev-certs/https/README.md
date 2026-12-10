# Local development HTTPS certificates

HTTPS testing uses certificates supplied by each developer. No private keys or
shared certificate authority are distributed with this repository.

Use the existing Vite inputs to select a certificate and private key:

```bash
HS_HTTPS=true \
HS_HTTPS_CERT=/absolute/path/to/local-cert.pem \
HS_HTTPS_KEY=/absolute/path/to/local-key.pem \
npm --prefix rigs run dev:browser
```

The certificate must cover the hostname or LAN IP used by the test device.
If a local certificate authority issued it, trust that developer-owned CA on
the device used for testing. Keep its private key local.

The rigs Vite config also recognizes local files named
`hosanna-ui-dev-cert.pem` and `hosanna-ui-dev-key.pem` under
`rigs/.dev-certs/https/`. Supply the environment variables above when storing
certificates elsewhere. Local certificate and key files are ignored.
Without `HS_HTTPS=true` and an available certificate/key pair, Vite uses HTTP.
