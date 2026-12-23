# Autofactory local setup

Team owners create Autofactory agents in It’s a Plan. Autofactory uses Eve to run agents, queue work in PostgreSQL and stream replies. The planner can be offline during a session.

## Connect the dashboard

Use Bun, Node.js 26 and a dedicated PostgreSQL database, such as `autofactory`. Give its role no access to planner data. Run commands from the repository root.

1. Run `bun install --frozen-lockfile`.
2. Generate two independent secrets with `openssl rand -hex 32`. Keep both out of version control.
3. In the root `.env`, set `EVE_URL=http://127.0.0.1:3200` and `EVE_MANAGEMENT_TOKEN` to the first secret.
4. In `apps/eve/.env`, point `WORKFLOW_POSTGRES_URL` at the dedicated `autofactory` database. Set `EVE_MANAGEMENT_TOKEN` to the first secret and `EVE_ENCRYPTION_KEY` to the second. Back up the encryption key with the database. See [the example](.env.example).

## Migrate the database

From the repository root, install Node.js 26 with mise, then run the migrations:

```sh
mise install node@26.14.0
mise exec node@26.14.0 -- bun --no-env-file run eve:migrate
```

The migration command reads `apps/eve/.env` explicitly. It creates the workflow backend and the `eve` schema for agents and encrypted credentials.

## Start Eve

From the repository root, build and start Eve with Node.js 26:

```sh
mise exec node@26.14.0 -- bun --no-env-file run dev:eve
```

Check readiness from another terminal:

```sh
curl -fsS http://127.0.0.1:3200/eve/v1/health
```

To use the dashboard, start or restart the planner with `bun run dev` in a separate terminal. That command starts only the planner services.

## Create an agent and say hi

1. Open **Workflows**, select a team you own, and open **AI Agents**. Enter a name, instructions, a model ID and a provider API key. Autofactory stores the provider key encrypted in its database.
   Leave **Provider base URL** blank for OpenAI, or enter the public HTTPS base URL of an OpenAI-compatible Chat Completions provider. Use a key issued by that provider. For a custom provider, enter its exact model ID and the context window allocated by the provider, in tokens. Recreate any custom agent saved without that value and use the new session token.
2. Create the agent. Copy its session token before closing the dialog. Anyone with this token can use the agent and access its sessions.
3. In Bash, send a message. The configured provider can charge for this call.

   ```bash
   read -rsp 'Eve agent token: ' TOKEN; echo
   BASE=http://127.0.0.1:3200/eve/v1
   SESSION=$(curl -fsS "$BASE/session" -H "Authorization: Bearer $TOKEN" \
     -H 'Content-Type: application/json' -d '{"message":"Hi"}' | \
     bun -e 'console.log((await Bun.stdin.json()).sessionId)')
   curl -fsSN "$BASE/session/$SESSION/stream" -H "Authorization: Bearer $TOKEN"
   ```

4. Look for `content.completed` with `phase: "reply"` and `turn.settled` with `outcome: "completed"`. Press Ctrl+C to stop reading, then `unset TOKEN`.

## Save a workflow draft

Run `bun run eve:migrate` before starting Autofactory. The migration imports each saved team draft and its test runs into a named workflow. It keeps saved Model and MCP references for inspection.

1. Select a team you own under **Workflows**, then open or create a workflow.
2. Add a **Manual** trigger. Use **Add connected step** to attach an **Agent**.
3. Open the Agent settings and select a team agent. Wait for the draft to save.
4. Choose **Test saved draft** to send a fixed greeting prompt.
5. Choose **Refresh result** to check the latest status and reply. Reopen **Runs** after reloading to inspect the same result.

Autofactory rejects saves based on an older draft revision. The editor keeps unsaved edits in the same tab, including after navigation or reload. **Load saved draft** discards the local edits after confirmation. The legacy team draft endpoint is read-only. Open a named workflow to save or start a test.

Each workflow accepts one active test at a time. A second start returns the active run. Publishing, external triggers and MCP execution are unavailable in the editor.

## Limits

- Custom provider responses are buffered before Eve reads them. Autofactory limits provider requests to 120 seconds and response bodies to 8 MiB.
- One planner instance manages one Eve database. Each team has a separate agent list. Deleting an Eve agent revokes its token and removes its provider credential. An in-flight provider call can finish.
- Each agent runs one model step per message. It has no planner tools. Test provider access with a message; creation validates fields only.
- Keep Eve on loopback. The management token grants access to every team. Do not expose internal workflow routes through a proxy.
- Eve stores session history separately from profiles. Deleting a profile does not erase history. Revoke agents before removing a team.

## Durability proof

With Node.js 26 on `PATH`, Docker and a local `postgres:17-alpine` image, run:

```sh
bun --no-env-file apps/eve/test-fixtures/durability/run.ts
```

The proof uses a disposable database. It kills the built server during approval, restarts the same build and checks approval, denial, cancellation and session access. It also creates an agent, verifies a greeting against a local provider fixture and checks token revocation. No paid provider call is required.
