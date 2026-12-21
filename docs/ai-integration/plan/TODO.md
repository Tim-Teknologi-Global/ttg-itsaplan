# Eve implementation handoff

**Phase 0 is incomplete. Start with team-scoped provider credentials and dynamic profiles.** The standalone server accepts sessions. The dashboard cannot configure Eve yet.

## Resume safely

1. Run `git status --short --untracked-files=all` on `farid/implement-ai-service`. The handoff includes uncommitted changes and untracked files under `apps/eve`, `scripts` and `docs/ai-integration`. Preserve them. A fresh clone needs those files too.
2. Read the root and affected apps' `AGENTS.md` files, the [integration plan](README.md), [agent access rules](../../dev/agents.md) and [endpoint contract](../../agent-endpoint.md).
3. Run `bun install --frozen-lockfile` from the root. Use Node 26 for Eve. If the shell defaults to Node 22, use `mise exec node@26.14.0 -- bun run dev:eve`.
4. Follow [local setup](../../../apps/eve/README.md) for the database and local token. Leave `OPENAI_API_KEY` unset. Never print or commit `.env` values.
5. Use a disposable database for integration tests. Confirm the destination before `bun run eve:migrate`. The intended local database is `autofactory`, separate from `itsaplan` on the same server. Its creation and migration are unconfirmed.

## Verified foundation

- [x] Pin Eve 1.21.0 and `@workflow/world-postgres` 5.8.0. Use `eve build` and `eve start` for persistence. The framework's `eve dev` uses memory.
- [x] Keep `bun run dev` limited to API, web, worker and bot. [Regression test](../../../scripts/eve-dev.test.ts): `bun test scripts/eve-dev.test.ts`.
- [x] Load `apps/eve/.env` explicitly in both `bun run dev:eve` and `bun run eve:migrate`. Confirm the filtered workspace receives the database setting.
- [x] Include the Eve workspace manifest in all four planner Dockerfiles. Image builds remain unverified.
- [x] Apply 38 backend migrations in a disposable database. Verify `GET /eve/v1/health` returns 200, missing authentication returns 401 and authenticated empty session creation returns 202. Confirm run rows in PostgreSQL.

The restart probe returned `unsupported` for session preparation. Stored rows alone do not prove recovery. No live model call, tenant isolation test or completed workflow has passed yet.

## Next task: one credential-backed agent

**Provider keys belong in the Credentials tab, never in environment variables.** The [agent scaffold](../../../apps/eve/agent/agent.ts) selects a fixed OpenAI model. The [HTTP channel](../../../apps/eve/agent/channels/eve.ts) maps every accepted token to one local service identity. Keep it on loopback.

- [ ] Inspect the existing [integration API](../../../apps/api/src/modules/agents/integrations/index.ts) and [credential dialog](../../../apps/web/src/features/teams/components/integrations/CredentialDialog.tsx). Reuse existing permission checks and UI where applicable.
- [ ] Authenticate the tenant and deployment server-side. Map one planner team to one Eve tenant. Reject caller-supplied scope changes. Keep standalone tenants independent of planner availability.
- [ ] Add Eve-owned migrations for encrypted provider credentials, agent profiles and revisions. Keep provider credentials separate from Eve's workflow state. Store only credential references in profiles.
- [ ] Add create, test, rotate and revoke actions in Credentials. Return masked metadata. Let authorized users select a credential and model in AI Agents. Manager rank alone grants no blanket edit access.
- [ ] Resolve the published profile with `defineDynamic` and the provider credential with `defineModel` and `auth.getToken`. Scope `authKey` to the binding. Check token caching and revocation against the installed Eve docs under `apps/eve/node_modules/eve/docs`.
- [ ] Remove the fixed provider setup and `OPENAI_API_KEY` from the example and setup guide. Reject missing or revoked bindings even if an ambient provider key exists.
- [ ] Test two tenants with different credentials in one process. Verify isolation, rotation without rebuild, revocation during a session and redaction. Use a test provider before a paid call.
- [ ] Measure configuration reads over 20 model calls. Memoize only non-secret metadata by revision. Verify an active run retains its revision after a profile edit.

## Remaining delivery checks

Use the [phase acceptance criteria](README.md#delivery-order-and-acceptance-checks) before marking each phase complete.

- [ ] **0 — Durability:** pause a predefined operation for approval, restart the same build, resume and verify exactly one observable effect. Test denial, cancellation and expired access.
- [ ] **1 — Service:** run the same read-only example through a signed standalone webhook and the planner endpoint. Test duplicate delivery, heartbeats and callback retries. Add the independent Eve image and GHCR release workflow.
- [ ] **2 — Dashboard:** complete delegated administration, credential bindings, tools, MCP configuration and test runs. Preserve native agents.
- [ ] **3 — Workflows:** replace both preview registrations with accessible editing, trigger bindings, revision publishing, pause, rollback and live run details. The preview contains sample data only.
- [ ] **4 — Portability:** import a versioned JSON template into another workspace as a disabled draft. Remap all resources locally and prove independence from the source.
- [ ] **5 — Automation:** support explicit project and workflow routing, conditions, multiple agents, approvals and schedules. Never infer project scope from prompt text.
- [ ] **6 — Internal use:** pilot a private company bot with streaming chat, cancellation and session continuity. Keep the native handler available for rollback.
- [ ] **7 — Release:** rehearse upgrades, restore, tenant deletion, least-privilege database access, load limits and independent startup. Complete before client onboarding.

## Decisions for the owner

Confirm the first external event source, model provider, spending limit and retention policy before a live pilot. Decide whether delegated managers can publish read-only workflows directly. Confirm whether company agents require native internal identities or can use managed external bots.
