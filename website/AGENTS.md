## Platform and compiler scope

Document Roku as the only supported Hosanna UI application platform. Browser
tooling emulates Roku for development and testing. Preserve actual CLI selectors
and API names such as `browser` and `__WEB__`. The compiler is proprietary and closed source. The published
`@tantawowa/hsc@1.58.0` executable uses its bundled Hosanna Compiler Binary
License, with no license key or machine activation. Do not describe the
compiler as Apache-2.0 or open source. Tools 5.1.1 and newer resolve the compiler from npm
dependencies and the lockfile. Do not restore manual `bin/hsc` links or compiler
version pins in `hosanna.json`. Verify package availability before recommending
an exact Tools version.

## Git Branch Naming

Agents may create sensible, semantic feature branch names when a task needs a
branch or worktree. Do not include `codex`, `codex/`, `codex-`, or any other
automatic agent prefix in branch names.
