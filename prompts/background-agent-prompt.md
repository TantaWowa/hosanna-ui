### Background Agent Prompt – Usage

- **Macro includes**: The `.mdc` template auto-loads `@hosanna-ui.mdc`. Reference `@testing.mdc` within your ticket only if tests are needed.
- **Purpose**: Generate a succinct execution plan, not code. The background agent must avoid deep repo reads and long-form research.
- **Native integration guardrail**: Bootstrap, packaging, runtime, launcher, package-id, and entrypoint patterns are sacred. A plan must not recommend changing those contracts without explicit human approval. If the ticket cannot be implemented without such a change, the plan should stop and call that out as a required discussion.

#### How to use
1. Paste your ticket below this line when invoking the background agent.
2. Add optional `Constraints:` and `Hints:` sections.
3. Ask for the 7-section output from the template.

Example invocation snippet:
```
Use prompts/background-agent-prompt.mdc

Ticket:
- Add minimal keyboard navigation to `CollectionView` when list has <= 100 items.
- AC: Arrow keys move focus; Home/End jump; no scroll jitter.

Constraints:
- Timebox 90 minutes; no refactor; web-only.

Hints:
- Likely files: `src/hosanna-ui/views/controls/CollectionView.ts`, focus manager.
- Related: selection behavior in `SelectionManager.ts`.
```

The agent should return: Scope, Deliverables, Implementation plan, Acceptance criteria, Test plan (if necessary), Risks/assumptions/questions, and Handoff checklist.
