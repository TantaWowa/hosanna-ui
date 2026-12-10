# Documentation website

`website/` owns the Docusaurus documentation site and its package lockfile.
Root `docs/` remains repository and maintainer guidance. The website is a
private npm project and is excluded from the published framework SDK.

The import records `TantaWowa/hosanna-website` commit
`e741c1167e71243c18aab35e45f4f02736ef71e0`. The original repository retains its
history and redirects its former Pages URLs to the monorepo site after the
publishing cutover.

The canonical site is <https://tantawowa.github.io/hosanna-ui/>. Public guides
live under `website/docs/`. Only `website/build` is uploaded to Pages.

## Development and validation

```sh
npm ci
npm run generate
npm --prefix website ci
npm --prefix website run api:generate
npm --prefix website run lint
npm --prefix website run typecheck
npm --prefix website run docs:validate
npm --prefix website run build
```

Set `HOSANNA_DOCS_BASE_URL=/hosanna-ui/` when generating API output and building
for the deployed URL. Normal website CI validates the committed snippet
snapshot without access to the separate sample repository. See `website/README.md` for source inputs and checks.

The website workflow validates pull requests that affect the site or its
framework API/generator inputs. It generates API documentation from the same
framework revision, checks the site, and builds it. Documentation-only changes
skip framework runtime tests, regressions and performance suites. Mixed changes
retain their normal owner checks.

Merging a relevant change to `main` publishes the validated website artifact.
Use the **Website** workflow on `main` for a manual rebuild. This does not
publish an npm version or run an extension release. Website deployments use the
`github-pages` environment. See [publishing access](publishing-access.md) for
the release-maintainers team and the public release approval settings.
