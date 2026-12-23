# Eve implementation handoff

**Phase 0 is incomplete.** Team owners can create, list and revoke Eve agents under AI agents. Clients call Eve directly. The planner manages deployments; Eve needs no planner API key. Keep planner-initiated execution and optional MCP access separate.

## Resume safely

1. Run `git status --short --untracked-files=all` before changing code. Preserve local changes.
2. Read the root and affected apps' `AGENTS.md` files, the [integration plan](README.md), [agent access rules](../../dev/agents.md) and [endpoint contract](../../agent-endpoint.md).
3. Run `bun install --frozen-lockfile` from the root. Use Node 26 for Eve. If the shell defaults to Node 22, use `mise exec node@26.14.0 -- bun run dev:eve`.
4. Follow [local setup](../../../apps/eve/README.md) for the database, management token and encryption key. Never print or commit `.env` values.
5. Use a disposable database for integration tests. Confirm the destination before `bun run eve:migrate`. The intended local database is `autofactory`, separate from `itsaplan` on the same server. Run the migration for the `eve` schema before testing the dashboard.

## Verified foundation

- [x] Pin Eve 1.21.0 and `@workflow/world-postgres` 5.8.0. Use `eve build` and `eve start` for persistence. The framework's `eve dev` uses memory.
- [x] Keep `bun run dev` limited to API, web, worker and bot. [Regression test](../../../scripts/eve-dev.test.ts): `bun test scripts/eve-dev.test.ts`.
- [x] Load `apps/eve/.env` explicitly in both `bun run dev:eve` and `bun run eve:migrate`. Confirm the filtered workspace receives the database setting.
- [x] Include the Eve workspace manifest in all four planner Dockerfiles. Image builds remain unverified.
- [x] Apply 38 backend migrations in a disposable database. Verify `GET /eve/v1/health` returns 200, missing authentication returns 401 and authenticated empty session creation returns 202. Confirm run rows in PostgreSQL.

- [x] Run the [durability proof](../../../apps/eve/README.md#durability-proof). Resume existing approval requests after restarting the same build. Verify one local effect on approval, none on denial or cancellation, distinct dummy model bindings and session access isolation.

The proof does not cover interruption during an effect, credential rotation or expiry, planner team isolation, or live model calls. Treat these as pre-launch checks.

## Next task: reusable credentials and revisions

- [x] Put the Autofactory agent form under the main Workflows tab. Keep planner AI Agents settings separate. The form accepts one provider key and an optional public HTTPS base URL per agent.

The owner enters an OpenAI key when creating an Eve agent. Eve stores an encrypted key per profile and binds the session token to that profile. The [agent](../../../apps/eve/agent/agent.ts) selects the stored model and instructions dynamically. Keep it on loopback.

- [x] Verify the [integration API](../../../apps/api/src/modules/agents/integrations/index.ts) provides team-scoped credential management and the [credential dialog](../../../apps/web/src/features/teams/components/integrations/CredentialDialog.tsx) collects provider keys. The AI Agents model selector applies to internal agents; Eve needs its own credential binding.
- [ ] Authenticate the tenant and deployment server-side. Map one planner team to one Eve tenant. Reject caller-supplied scope changes. Keep standalone tenants independent of planner availability.
- [ ] Add Eve-owned migrations for encrypted provider credentials, agent profiles and revisions. Keep provider credentials separate from Eve's workflow state. Store only credential references in profiles.
- [ ] Add a Credentials tab under Workflows with create, test, rotate and revoke actions. Return masked metadata. Let authorized users select a credential and model in the Autofactory agent form. Manager rank alone grants no blanket edit access.
- [ ] Resolve the published profile with `defineDynamic` and the provider credential with `defineModel` and `auth.getToken`. Scope `authKey` to the binding. Check token caching and revocation against the installed Eve docs under `apps/eve/node_modules/eve/docs`.
- [x] Select the model and key from the authenticated agent. Verify a greeting with a local provider fixture and reject the revoked token.
- [ ] Test two tenants with different credentials in one process. Verify isolation, rotation without rebuild, revocation during a session and redaction. Use a test provider before a paid call.
- [ ] Measure configuration reads over 20 model calls. Memoize only non-secret metadata by revision. Verify an active run retains its revision after a profile edit.

## Local planner smoke test

[Create an agent and say hi](../../../apps/eve/README.md#create-an-agent-and-say-hi). The one-step session workflow uses Eve's PostgreSQL queue. The planner workflow editor and issue triggers are separate tasks.

## Remaining delivery checks

Use the [phase acceptance criteria](README.md#delivery-order-and-acceptance-checks) before marking each phase complete.

- [ ] **0 — Durability:** verify expired access, credential rotation without rebuilding and recovery when interrupted during an effect.
- [ ] **1 — Service:** run the same read-only example through a signed standalone webhook and the planner endpoint. Test duplicate delivery, heartbeats and callback retries. Add the independent Eve image and GHCR release workflow.
- [ ] **2 — Dashboard:** complete delegated administration, credential bindings, tools, MCP configuration and test runs. Preserve native agents.
- [x] Save a team draft from the main Workflows canvas. Connect Trigger, Agent, Model and MCP blocks with reference fields.
- [x] Run a saved Manual Trigger → Agent draft using Autofactory. Show its latest result in the main Workflows tab.
- [ ] Add run history, cancellation, pinned agent revisions and a read-only MCP binding to the workflow slice.
- [ ] **3 — Workflows:** replace both preview registrations with accessible editing, trigger bindings, revision publishing, pause, rollback and live run details. The preview contains sample data only.
- [ ] **4 — Portability:** import a versioned JSON template into another workspace as a disabled draft. Remap all resources locally and prove independence from the source.
- [ ] **5 — Automation:** support explicit project and workflow routing, conditions, multiple agents, approvals and schedules. Never infer project scope from prompt text.
- [ ] **6 — Internal use:** pilot a private company bot with streaming chat, cancellation and session continuity. Keep the native handler available for rollback.
- [ ] **7 — Release:** rehearse upgrades, restore, tenant deletion, least-privilege database access, load limits and independent startup. Complete before client onboarding.

## Decisions for the owner

Confirm the first external event source, model provider, spending limit and retention policy before a live pilot. Decide whether delegated managers can publish read-only workflows directly. Confirm whether company agents require native internal identities or can use managed external bots.
