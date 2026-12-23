# Autofactory integration plan

[Implementation status, TODOs and handoff](TODO.md)

**Proposal for the fork:** manage Autofactory in the main Workflows tab. Deploy Autofactory independently with Eve as its runtime. Start with one team, one project and one read-only agent.

## What the fork can reuse

| Area | Evidence in the checkout | Decision |
| --- | --- | --- |
| Workflows | [Home](../../../apps/web/src/ce/useHomeSections.ts) and [project settings](../../../apps/web/src/ce/useProjectSettingsSections.ts) mount the same [preview](../../../apps/web/src/features/settings/components/workflows/SettingsWorkflowsPreview.tsx). Project navigation uses schedule access. | Reuse both entry points and the page layout. Give workflows separate authorization. |
| Editor and history | The [stage](../../../apps/web/src/features/settings/components/workflows/SettingsWorkflowsPreviewStage.tsx) and [run list](../../../apps/web/src/features/settings/components/workflows/SettingsWorkflowsPreviewRunList.tsx) use fixed examples. The page hides the preview from assistive technology. | Build accessible forms and live run details. Removing the banner cannot enable editing or execution. No workflow engine surfaced in the API, worker or database search. |
| AI agents | [Agents](../../dev/agents.md) belong to a team. Project membership and roles constrain each agent. Runs and schedules belong to projects. | Keep AI Agents as the identity, membership and access editor. Offer Eve as a managed external connection. |
| Credentials | [Integrations](../../../apps/api/src/modules/agents/integrations/index.ts) checks team permissions. The web app has a [credential dialog](../../../apps/web/src/features/teams/components/integrations/CredentialDialog.tsx). | Reuse the controls and supported integrations. Keep existing secrets with their owner. |
| Dispatch | The [external endpoint](../../agent-endpoint.md) supports runs, mentions, schedules, delegation, field and status triggers, and chat. | Implement the endpoint protocol once. Keep native triggers and their scheduling in It's a Plan. |

The checkout uses [AGPL-3.0](../../../LICENSE). Build the workflow feature from the available source and public interfaces. Exclude paid implementation files. Review source availability obligations before giving clients network access.

## Service boundary

It's a Plan authenticates people and authorizes dashboard operations. Eve executes published configurations and accepts events from other applications without requiring an It's a Plan user session.

```text
Workspace dashboard → It's a Plan API → private Eve management API
It's a Plan agent endpoint delivery ──→ Eve adapter ─┐
Other app / signed webhook ───────────→ Eve adapter ─┴→ published workflow → Eve session
                                                         ↓
                                                step history + result
```

| Owner | Data and responsibilities |
| --- | --- |
| It's a Plan | Users, team and project access, bot identities, native triggers, existing integrations, native run and chat results. Store the mapping to Eve tenant, profile and deployment IDs. |
| Eve service | Tenant-scoped profiles, workflow revisions, trigger bindings, Eve-only credentials, event receipts, sessions and step history. Provide authenticated start and status operations for other applications. |
| Operator | Approved service origins, connector implementations, model choices, encryption keys, database roles and deployment policy. |

Use an opaque Eve tenant per connected team. The dashboard groups accessible teams by workspace. A separate application can provision a tenant without any It's a Plan IDs. Give callers access only to named deployments and their own results. Keep management credentials server-side.

Use a dedicated database on the same PostgreSQL server. The pinned [Postgres Workflow world](https://eve.dev/docs/guides/deployment/workflow-worlds) creates fixed schemas for workflow data, migrations and its queue. Give Eve a separate migration owner and restricted runtime role for deployment. Deny access to planner tables. Test backup and restore before rollout.

## Dashboard configuration without rebuilding Eve

Eve's [dynamic capabilities](https://eve.dev/docs/guides/dynamic-capabilities) resolve instructions, models, tools and connections at runtime. Ship one reviewed agent template with the image. Load the published profile through `defineDynamic` using authenticated tenant and deployment context.

- **Developers** implement connector types, custom event adapters, tool policies and supported workflow steps in project files.
- **Managers with grants** choose a model, instructions, approved tools, MCP connections, credential references, limits and trigger mappings in forms.
- **Eve** validates the configuration against its supported types. Reject uploaded code, shell commands, arbitrary MCP executables and unapproved destinations. Disable shell, filesystem access and shared memory for the pilot.

Pin each run to a published revision. Recheck permissions and credential validity before tool use, including resumed runs. Scope session lookup by tenant, deployment and conversation. Start fresh sessions after a profile change. Keep secrets outside prompts, workflow state and model-visible tool arguments.

## Access and credentials

The Workflows tab sends provider credentials through the planner API after a team access check. Autofactory stores them encrypted. The planner does not persist provider keys.

[Team managers inherit read access](../../../apps/api/src/shared/workspace-roles.ts). The [agent routes](../../../apps/api/src/modules/agents/core/index.ts) check specific actions. A manager title alone cannot authorize every setup action. See [access model](../../dev/access-model.md).

1. Let a workspace or team owner connect a team and delegate workflow management to selected team managers. Keep credential administration a separate grant.
2. Require matching agent, integration and project permissions for linked resources. Show missing grants during setup. Keep existing permissions unchanged for other users.
3. Filter Home by authorized team and project. Check scope on every API request, including test runs, history, import, export and activation. Reject locked workspaces and archived projects.
4. Treat permission to edit prompts or bind tools as permission to use their data. Require owner approval for new credential bindings and write access. Audit changes and activations.
5. Disable affected bindings on revocation or disconnect. Recheck access before queued work starts. Fail closed if the source cannot confirm access.

The **Credentials** tab lists type, owner, status and dependent workflows. Support create, test, replace and revoke. Return masked metadata only. Show affected deployments before revocation and pause them on revocation.

Use existing integrations through It's a Plan tools where possible. Store Eve-only provider keys, webhook secrets and agent callback keys encrypted in Eve. Follow [tenant-scoped outbound authentication](https://eve.dev/docs/patterns/multi-tenant-auth). Resolve secrets only within the authorized connector. Route supplied URLs through `@repo/net` and restrict runtime egress.

## First workflow

A project owner wants a summary when an issue enters review. A second application needs the same summary for a signed event.

1. In **AI Agents**, create an Eve-backed bot with read access to one project. Select a profile and test the connection.
2. In **Workflows**, create a draft. Select the project's status trigger, filter for review, map issue text to the agent and return the summary.
3. Test with sample input and disabled writes. Inspect sanitized step output. Publish an immutable revision and enable its binding explicitly.
4. In **Runs**, show source, revision, status, timestamps, failed step and result. Link native runs to their existing history. Keep raw payloads out of default logs.
5. Bind a signed external webhook to the same definition with a different input mapping. Return a run ID for status checks. Grant no planner access to this binding by default.

Start with ordered steps: trigger → optional condition → agent → result. The service evaluates conditions and step order deterministically. A failed condition skips the agent. A failed step stops the run. Pause blocks new starts. Rollback selects an earlier compatible revision for future runs.

### Native delivery constraints

The documented endpoint payload lacks a project ID and workflow ID. Use one dedicated bot per project and active workflow for the pilot. Reject ambiguous bindings and prevent adding that bot to another project. Require explicit signed routing identifiers before sharing bots across workflows. Never infer scope from prompt text.

- Provision the endpoint, signing secret and callback key server-side. Pin the callback origin. Verify the signature over the raw request and enforce timestamp freshness. Handle `ping` without starting a run.
- Persist the receipt before acknowledging delivery. Deduplicate by tenant, source instance, agent, event kind and run or message ID. Track attempts separately. Replay the saved result on redelivery without repeating completed steps.
- Send heartbeats through completion. Honor cancellation and retry callback failures independently. Follow the [lease and result contract](../../agent-endpoint.md#answer). Keep chat disabled until streaming and cancellation pass integration tests.
- For external sources, require authenticated bindings, event IDs, payload limits and rate limits. Treat event text as untrusted data. Prevent trigger loops. Require idempotent writes or manual recovery after uncertain outcomes.

## Portable workflows

Export a versioned JSON template. Use logical slots for agents, credentials and project resources. Example proposed format:

```json
{
  "schemaVersion": 1,
  "name": "Review summary",
  "trigger": { "type": "issue.status", "statusSlot": "review" },
  "steps": [
    { "type": "agent", "profileSlot": "reviewer", "input": "issue.description" },
    { "type": "result" }
  ],
  "credentialSlots": [{ "name": "model", "type": "provider" }]
}
```

Export allowlisted fields only. Exclude secrets, live IDs, endpoint URLs, prompt contents, event samples, sessions, permissions and history. Require separate export and destination creation permissions.

Import into a disabled draft with a fresh ID. Limit size and step count. Reject unknown versions, fields, unsupported steps and invalid references. Show required mappings before saving. Require local profile, status and credential selection, a test and explicit activation. Never overwrite a matching name or copy trigger registrations.

## Local development contract

Eve is opt-in. Keep the root `dev` script as `turbo run dev`. The workspace glob includes `apps/eve`, so give that package a `serve:dev` script and **no `dev` script**. Check the generated scaffold for an implicit `dev` script before merging.

| Proposed root command | Expected behavior |
| --- | --- |
| `bun run dev` | Start API, web, worker and bot without Eve credentials, migrations or network calls. |
| `bun run eve:migrate` | Apply only Eve migrations using the Eve migration connection. |
| `bun run dev:eve` | Load `apps/eve/.env` explicitly and start Eve on loopback without starting planner apps. |

See [Eve local setup](../../../apps/eve/README.md) for the loopback service and credentials. The command builds and starts Eve because `eve dev` stores sessions in memory. Add webhook intake with the standalone adapter.

1. Document standalone setup with Bun, supported Node, PostgreSQL and a test provider. Include a repeatable local tenant, profile and signed event fixture without planner IDs.
2. Start Eve alone. Submit the fixture and retrieve the result. Restart Eve and confirm history persists. Require no planner database grants, auth service or object store.
3. Start the planner separately in another terminal. Connect one test team explicitly. Stop Eve and verify ordinary planner features work while connected screens report unavailability.
4. Add a CI check using `bun run turbo run dev --dry=json` to detect Eve in the default task graph. Smoke-test each startup mode independently.

Keep Eve out of default [local development](../../development.md) setup and Compose startup. An optional standalone deployment can share the Postgres server.

## Pre-launch design work

Use the development period to test the full lifecycle with disposable tenants. Change draft formats and internal contracts before freezing version 1. Preserve existing planner data and migration history.

### Configuration and execution

- Resolve the authenticated tenant, deployment and published revision before opening a session. Persist the revision independently of Eve's memo cache.
- Eve evaluates dynamic definitions before each ordinary model call. Memoize non-secret configuration reads by revision. Separate definitions have separate caches. Measure reads across 20 calls and a restart before adding shared state.
- Compile durable operations at build time. Test one predefined executor against validated JSON steps. Keep branching, approvals and timeouts under service control. Never evaluate imported code or rely on the model to enforce required steps.
- Prove approval, denial, expiry, cancellation and restart with a pending step. Recheck permissions inside execution even after approval. If Eve cannot resume the sequence, persist step progress in the service before adding more step types.

### Shared agents and routing

Replace the pilot's dedicated-bot constraint before general use. Add an explicit signed binding identifier and project context to workflow deliveries. Preserve the existing payload for unbound external agents. Resolve each binding against its tenant, project, bot and published revision before accepting work.

Test two workflows sharing one bot, two projects with different roles and two teams with matching agent names. Reject mismatched bindings, stale grants and cross-project session reuse. Keep direct chat separate from workflow routing.

## Delivery order and acceptance checks

| Phase | Work | Exit check |
| --- | --- | --- |
| 0. Runtime proof | Follow [Eve setup](https://eve.dev/docs/getting-started) in isolation. Pin Eve and a supported Node runtime. Check installed docs against the public examples. Verify Bun installation, dynamic profiles, authenticated routes and Postgres isolation. | Two tenants run different profiles in one image. Changing one profile requires no rebuild. A restart resumes work without crossing tenant boundaries. |
| 1. Independent service | Add `apps/eve`, migrations, a container, private management calls, external start and status, and the native endpoint adapter. | One manual planner run returns a result. A separate client completes a run with the planner offline. Duplicate delivery starts one logical run. |
| 2. Dashboard | Add delegated access, managed agent setup, Credentials and a test action. Keep existing internal and external agents available. | An authorized manager completes setup without editing files or copying secrets. A different team cannot list, bind or execute those resources. |
| 3. Workflows | Implement drafts, revisions, ordered steps, status trigger, signed webhook, pause, rollback and run history. Replace both preview registrations when enabled. | Both sources run the review example. Test invalid signatures, revoked access, callback outages, cancellation and restart mid-run. |
| 4. Portability | Add JSON export, validation and mapping. | Import from workspace A into B. Delete access to A. B runs independently with B's credentials. Malformed imports create no active bindings. |
| 5. Automation | Add explicit routing, branching, chained agents, approvals, timeout handling and a scheduled example. Reuse native schedules for planner events. Give standalone schedules one Eve-side owner. | Run a two-agent flow from both sources. Restart during approval. Reject unauthorized approvals and prevent duplicate writes after retries. |
| 6. Internal use | Add chat event streaming and session continuity. Pilot a company agent in a private team. Compare output, permissions, latency and cost with the native agent. | Switch one trigger after approval. Keep one active handler. Restore the native handler without losing history. |
| 7. Release rehearsal | Exercise standalone and integrated installs, upgrade, rollback, tenant deletion, backup restore and credential rotation. Freeze the first public API and template format after rehearsal. | Restore two isolated tenants. Confirm revoked access stays blocked. Run concurrent workloads within configured budgets and verify cancellation under load. |

For company-managed agents, use the external endpoint even when both services share infrastructure. A requirement to preserve native internal-agent identity, tool rules and chat behavior needs a separate executor design. Do not convert existing bots automatically.

## First client release criteria

Complete phases 0–7 before onboarding clients. Build and publish the independent test image in phase 1. Use company workflows for the remaining rehearsals.

- Owners and delegated managers can configure, test, publish, pause, export and restore workflows without shell access.
- A second application can use a documented authenticated API and signed webhook example while the planner is stopped.
- Every run identifies its trigger, revision, initiator, step outcomes, duration and available usage data. Test redaction across logs, traces, exports and error responses.
- Operators can disable one tenant, limit concurrency and spend, and expire stored payloads without interrupting other tenants.
- CI covers planner-only and Eve-only startup, the connected flow and migration isolation. Verify the supported image architectures before tagging a stable release.

## Independent release and rollback

The [image workflow](../../../.github/workflows/publish-images.yml) publishes four services together. Add `.github/workflows/publish-eve.yml` with independent `eve-v*` tags and manual release dispatch. Keep general checks in existing CI.

1. Build the [self-hosted Eve server](https://eve.dev/docs/guides/deployment/self-hosting) in a dedicated Dockerfile. Use Bun for workspace tasks and the supported Node runtime for the server. Update dependency-copy steps in all four existing Dockerfiles.
2. Test the image against PostgreSQL before publishing. Reuse the GHCR architecture and manifest pattern. Publish `ttg-itsaplan-eve` with version and commit tags. Deploy by digest.
3. Supply a standalone deployment example with private management networking, HTTPS ingress, health checks and separate migrations. Keep planner integration optional. Document planner settings across environment examples, Compose variants and Helm.
4. Start with one replica. Monitor queue age, failed callbacks, run duration and per-tenant spend. Set concurrency, cost and retention limits before enabling clients.
5. Pause intake and drain incompatible runs before changing builds. Keep migrations backward compatible. Rehearse restoring the prior digest and workflow revision separately.

## Decisions before implementation

- **Delegation:** can selected managers publish read-only flows directly, or must an owner approve every publish? Recommend direct publication within approved bindings.
- **Portability:** is remapping to an existing profile enough? Recommend workflow-only exports first. Add reviewed prompt templates only if clients need full agent copies.
- **Internal agents:** does company use require the native internal-agent type? Recommend a private Eve-backed bot first.
- **Pilot:** confirm the first external source, model provider, data retention period and monthly spend limit. These determine the first adapter and production checks.
