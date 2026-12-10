You are writing or updating one Hosanna documentation page.

Use `src/core/docTemplate.md` as a structural starting point, not as content.
Replace every `{{TOKEN}}`; never leave template text in the result.

Before writing:

1. Identify the owning implementation in the adjacent Hosanna repositories.
2. Read the exported types, implementation, tests, and any relevant generated
   API page under `static/api`.
3. Find the closest current example in
   `../hosanna-samples/src/hosanna-ui-examples`.
4. Verify CLI examples against the installed project-local command help.
5. Check adjacent docs so this page adds one clear responsibility rather than
   duplicating another guide.

Authoring requirements:

- Describe current behavior, including important limitations and platform
  differences.
- Prefer one complete, verified path over several speculative alternatives.
- Use exact public names and signatures from source.
- Label pseudocode or illustrative values explicitly.
- Do not invent lifecycle callbacks, configuration keys, command flags, default
  values, platform support, or performance guarantees.
- Do not paste generated code as if it were authored source.
- Link to an API page only when the target exists under `static/api`.
- Use a `SnippetViewer` only when the page's `dataKey` is added to
  `scripts/snippet-sources.json` and maps to a faithful sample. Then run
  `npm run generate-code-snippets`.
- Add a diagram only when a relationship is materially clearer visually.
  Add its spec and provenance to `diagrams/manifest.mjs`, use the matching
  renderer in `diagrams/specs`, and verify every label against current
  implementation. Embed it as
  `![Contextual description](/img/diagrams/output.svg "diagram:output")` so the
  theme can select the matching variant. Never hand-edit
  `static/img/diagrams`.
- Omit empty template sections rather than filling them with generic prose.

Validation:

```bash
npm run generate-code-snippets
npm run diagrams
npm run diagrams:verify-sources
npm run docs:validate
npm run build
git diff --check
```

Resolve warnings caused by the page. If an API or sample does not exist, say so
in the authoring handoff and omit the unsupported reference instead of leaving a
placeholder.
