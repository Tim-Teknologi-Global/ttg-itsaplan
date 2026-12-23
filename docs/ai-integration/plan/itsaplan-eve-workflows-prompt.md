# Task: Build agent workflows in itsaplan that run on my Eve agent

## Goal
I have a fork or checkout of itsaplan (open-source issue tracker, AGPL-3.0) and an Eve agent (Vercel's `eve` framework) deployed separately with no UI. Build an n8n-style workflow feature in itsaplan that controls that agent. From the UI I must be able to add models from various providers, manage credentials, connect MCP servers, write skills, set triggers and view runs.

It's a Plan provides the Workflows dashboard and authorizes dashboard requests. Autofactory owns configuration, credentials, workflow execution and run history. Eve runs agents inside Autofactory.

## Before writing code
1. Read the itsaplan repo: AGENTS.md, DESIGN.md, CONTRIBUTING.md, the license files, and the existing code for agents, skills, schedules, run queue, webhooks, credentials and MCP.
2. Find my existing itsaplan–Eve integration and explain how it works.
3. Locate the Eve project (ask me for the path if it is not here). Note its version and hosting, and read `node_modules/eve/docs`. Those docs override any Eve API detail in this brief.
4. Reply with your findings, a file-level plan for Phase 0, and any conflicts with this brief. Wait for my approval.

## Rules
- Follow the repo's stack and conventions (expected: Bun, Turborepo, Elysia, Next.js, shadcn/ui, Tailwind, Drizzle, PostgreSQL). Reuse what exists before adding anything.
- Write an original implementation. Do not copy itsaplan Pro or n8n code, and do not bypass or alter license checks.
- Work one phase at a time. At the end of each, run tests, lint and type checks, tell me how to verify it, and stop.
- Say so if something cannot work as described. Do not fake it or stub it silently.
- Do not deploy or change production without asking.

## Eve integration
- Use the HTTP session API: create with `POST /eve/v1/session`, send to `POST /eve/v1/session/:id`, read NDJSON from `GET /eve/v1/session/:id/stream`, cancel with `/cancel`.
- Save the session ID before sending work. Retry `409 session_not_ready` with backoff. Verify the resume cursor and event deduplication against the installed version.
- Interpret `turn.settled` outcomes and input pauses according to the installed Eve version. Use stable stream positions when adding incremental reads.
- The planner API forwards authorized requests to Autofactory. The planner stores no provider secrets or workflow history.
- Eve resolves models, credentials, instructions and capabilities from Autofactory. Standalone runs do not contact the planner.
- Changing keys, models of installed providers, MCP servers, skills or workflows must not require redeploying Eve.

## Data model
Credentials, models, Eve instances, MCP servers, skills, workflows, workflow versions (draft and published), trigger subscriptions, runs, step runs, run events. A run is pinned to the workflow version it started with.

## Nodes and triggers
- One registry, one module per node type: type, kind, Zod config schema, output ports, optional `loadOptions`, `activate`/`deactivate` (triggers) and `execute`. Generate settings forms from the schema.
- Triggers: manual, issue event (assigned, state, label), @mention, schedule, signed webhook. All emit `{ source, payload, issueId?, dedupeKey }`. It's a Plan forwards its own events. Autofactory owns standalone schedules and webhooks.
- Nodes: Eve agent, If/Switch on structured output, Send back (loop to an earlier agent in its existing session, max 3 rounds), human Approval, update issue, comment, HTTP request, direct MCP tool call.
- Variables: `{{trigger.issue.title}}`, `{{steps.<id>.output.<field>}}`, resolved by path lookup, never `eval`.
- Joins support "any" and "all".
- Prevent duplicate runs and self-triggering loops.
- Execute with a Postgres-backed queue. First compare itsaplan's existing queue and Mastra's workflow engine, then recommend one. Runs must survive restarts.

## UI
- Workflows list: name, triggers, on/off, last run, cost, plus empty-state templates.
- Editor: React Flow canvas, left to right. Node palette on the left, `+` on node outputs, right panel with Setup, Tools, Input and Output tabs, collapsible run drawer.
- Draft/Publish, validation badges, test run with write actions previewed.
- Run view: run list, step timeline (tokens, cost, duration), input and output per step, tool calls, approve/reject, stop, retry from step with a side-effect warning.
- Setup screens: Credentials (test, replace, never reveal), Models (including OpenAI-compatible base URL and context window), MCP servers (discover tools, per-tool allow and approval), Skills (Markdown editor, GitHub import), Eve instances (health and `/eve/v1/info`).
- Match itsaplan's existing design system, including dark mode and translations.

## Security
- Encrypt secrets with AES-256-GCM, master key outside the database.
- Config and secret endpoints require a service token and the run token, and return only what that run needs.
- No secrets in prompts, logs, run events, client responses or `ctx.memo`.
- Block requests to private networks from user-supplied URLs.
- Enforce tool allowlists and approvals server-side.
- Limit run time, loop rounds and spend. Check workspace and project permissions on every endpoint.

## Phases
| Phase | Build | Done when |
| --- | --- | --- |
| 0. Spike | Run a saved Manual Trigger → Agent draft; prove one dynamic, read-only MCP binding | Autofactory runs without the planner, and the Workflows dashboard shows the result when connected |
| 1. Setup | Credentials, models, Eve instances | I switch models without redeploying |
| 2. Capabilities | MCP servers, skills, instructions | Added in itsaplan and used by Eve |
| 3. Runner | Linear workflows from JSON, manual trigger, run view | A 3-step run survives a restart |
| 4. Canvas | Editor, versions, validation | No JSON editing needed |
| 5. Full flow | All triggers, branches, joins, send back, approvals, actions | Three triggers, each with its own agent, feed plan → build → review with send back |

If Phase 0 fails, stop and propose alternatives.

Start with "Before writing code".
