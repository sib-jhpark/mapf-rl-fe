# MAPF-RL Frontend

React/TypeScript operator UI for maps, robots, tasks, events and scenarios. Use only versioned Core REST/WebSocket APIs. Prohibit and flag direct Redis or PostgreSQL access. Robot state, order transitions, collisions and safety are outside UI authority.

## Implementation and review

- Prefer clear names, small units and direct control flow. Avoid duplication and speculative abstractions, extensions or configuration. Handle errors at boundaries where recovery or context helps. Never mask bugs.
- Centralize REST paths, WebSocket lifecycle, auth, retries, error normalization and schema adaptation at the API boundary. Validate untrusted payloads where possible. Use typed domain/view models. Flag duplicate protocol types and rules conflicting with Core.
- On reconnect, reconcile snapshots and events by stable ID and version. Handle duplicates, delays and reordering. Flag ordered or exactly-once assumptions.
- Bound rendering and telemetry work. Avoid full-map redraws for individual updates. Measure before optimizing. Centralize coordinate and unit conversions in named, tested utilities.
- Prioritize robot state, active orders, collision/deadlock alerts, connectivity and recovery. Distinguish confirmed and optimistic state. Show loading, empty, stale, disconnected, partial, permission and error states explicitly.
- Keep critical incidents inspectable beyond notifications. Require keyboard access for core flows and non-color safety cues. Flag inaccessible, ambiguous or color-only status and actions.
- Confirm destructive actions when required by the flow. Prevent duplicate submissions. Reuse existing tokens and components. Get approval before adding UI libraries for local changes.

## Validation and commits

- Follow the lockfile and `package.json`. Never switch package managers or invent scripts. Report unavailable checks.
- Test adapters, reducers/transitions, conversions, reconnects and operator workflows. Cover duplicates, stale `orderUpdateId`, disconnects, partial snapshots and large fleets.
- Do not run `typecheck`, `test` or builds after every edit. Run `npm run typecheck` and relevant `npm test` before proposing a commit. Otherwise run them only on explicit user request.
- Before staging React/TypeScript, run the configured formatter in check mode. Use `prettier . --check` for Prettier. Fix with `prettier . --write` and recheck. Run configured ESLint when practical.
- Review the diff, split unrelated changes and propose exact files and message. Commit only approved files after user confirmation.

```text
type(scope): concise English summary

- type(scope): 제목의 한국어 번역.
- English detail.
- 한국어 세부 사항.
```

## Recommended Codex profile

Default to `Gemini 3.7 Flash` with `Medium` reasoning. Use `high` for real-time state architecture, complex map interactions, performance or broad UI redesigns.
