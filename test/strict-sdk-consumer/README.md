# Strict npm SDK consumer

This fixture installs the framework tarball and candidate tools in a temporary
application with its own npm dependency tree. It creates the SDK links through
`hst sdk:install`, generates into the application, and typechecks the browser
initializer under strict TypeScript settings. It then runs `npm ci` and verifies
link repair. It never links the repository's `node_modules` into the consumer.

Build the candidate toolchain and run the proof:

```sh
npm run monorepo:bootstrap
npm run test:strict-sdk-consumer
```

By default the runner packages the current framework checkout. To validate the
exact release artifact:

```sh
npm run test:strict-sdk-consumer -- --artifact dist/source/tantawowa-hosanna-ui-2.0.0.tgz
```

The fixture needs npm registry access for consumer dependencies. It does not
install the compiler or launch a Roku device.
Runtime builds and semantic journeys remain in the shared rigs.
