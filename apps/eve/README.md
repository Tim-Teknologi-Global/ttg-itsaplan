# Eve local setup

Eve runs independently of the planner on `127.0.0.1:3200`. Use Node.js 26, Bun and a dedicated PostgreSQL database. The database can share the planner's PostgreSQL server.

1. Create a database named `eve` and a login role that owns it. Grant the role no access to planner data.
2. Run `bun install` at the repository root.
3. Copy [`apps/eve/.env.example`](.env.example) to `apps/eve/.env`. Set `WORKFLOW_POSTGRES_URL` to the Eve database. Set `EVE_LOCAL_TOKEN` to a random secret. Set `OPENAI_API_KEY` to send messages to the model.
4. Run `bun run eve:migrate` from the repository root. The Postgres backend creates `workflow`, `workflow_drizzle` and `graphile_worker` schemas.
5. Run `bun run dev:eve`. The command builds the agent, then starts the HTTP server. Restart the command after editing agent files.
6. Check `http://127.0.0.1:3200/eve/v1/health`. The response reports `status: ready`. To start a session, send `POST /eve/v1/session` with `Authorization: Bearer <local-token>`. See the [Eve HTTP API](https://eve.dev/docs/channels/eve).

Use `bun run dev` in a separate terminal for the planner. Planner startup requires no Eve settings.

The local token identifies one caller with access to all its sessions. Keep this server on loopback. This setup has no tenant authentication, planner endpoint adapter or signed event intake.
