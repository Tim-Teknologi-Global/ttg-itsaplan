# Eve local setup

Team owners create Eve agents in It’s a Plan. Eve accepts messages directly, queues work in PostgreSQL and streams the answer. The planner can be offline during a session.

## Connect the dashboard

Use Bun, Node.js 26 and a dedicated PostgreSQL database, such as `autofactory`. Give its role no access to planner data. Run commands from the repository root.

1. Run `bun install --frozen-lockfile`.
2. Generate two independent secrets with `openssl rand -hex 32`. Keep both out of version control.
3. In the root `.env`, set `EVE_URL=http://127.0.0.1:3200` and `EVE_MANAGEMENT_TOKEN` to the first secret.
4. In `apps/eve/.env`, keep `WORKFLOW_POSTGRES_URL` pointed at `autofactory`. Set `EVE_MANAGEMENT_TOKEN` to the first secret and `EVE_ENCRYPTION_KEY` to the second. Back up the encryption key with the database. See [the example](.env.example).
5. Run `mise exec node@26.14.0 -- bun --no-env-file run eve:migrate`. This creates the workflow backend and the `eve` schema for agents and encrypted credentials.
6. Run `mise exec node@26.14.0 -- bun --no-env-file run dev:eve`. Check `http://127.0.0.1:3200/eve/v1/health` for readiness.
7. Start or restart the planner with `bun run dev` in another terminal.

## Create an agent and say hi

1. As team owner, open **Team settings → AI agents → Eve**. Enter a name, an OpenAI model ID your account supports, instructions and the provider API key. For example, use `gpt-4.1-mini` and `Reply with a short greeting.`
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

## Limits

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
