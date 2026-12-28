## Platform and compiler scope

Document Roku as the only supported Hosanna UI application platform. Browser
tooling emulates Roku for development and testing. Preserve actual CLI selectors
and API names such as `browser` and `__WEB__`. Check the license bundled with
the compiler release you document. MPL-2.0 covers the compiler and 0BSD covers
its emitted runtime and helpers in releases carrying those terms.
The npm packages for HSC 2.4.0 include the Hosanna Compiler Binary License.
The generated runtime and Hosanna fragments retain their 0BSD terms.
Source links for this release require repository access.
Tools 5.1.1 and newer resolve the compiler from npm
dependencies and the lockfile. Do not restore manual `bin/hsc` links or compiler
version pins in `hosanna.json`. Verify package availability before recommending
an exact Tools version.

## Git Branch Naming

Agents may create sensible, semantic feature branch names when a task needs a
branch or worktree. Do not include `codex`, `codex/`, `codex-`, or any other
automatic agent prefix in branch names.
