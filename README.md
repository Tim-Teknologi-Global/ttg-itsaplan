# It's a Plan — TTG fork

Self-hosted project tracker with Planner, Timesheet, and Project Manager reports.

## Run locally

Requires Bun 1.3+, Docker with Compose, and Git. Run commands from the repository root.

```bash
bun install
bun run setup   # Select Develop
bun run dev
```

Setup generates local environment files, starts PostgreSQL and object storage, and applies database migrations. The dev command starts the web app, API, worker, and bot. The default URLs are [web on port 3001](http://localhost:3001) and [API on port 3000](http://localhost:3000). If setup changes the ports, use the URLs it prints.

For a Docker-only local instance, select **Try it** in `bun run setup`. See [local development](docs/development.md) for environment files and tests.

## Build without starting the app

After installing dependencies, run the production build tasks:

```bash
bun run build
```

To build and push the API, web, worker, and bot images to GHCR, export `GHCR_TOKEN` with `write:packages` access. Run the publishing script with an explicit image tag:

```bash
./scripts/publish-images.sh 1.10.0
```

The script prompts for your GitHub username unless `GHCR_USERNAME` is set. It builds `linux/amd64` images from the local checkout and pushes them. It does not run CI checks or start the app. Use a new tag to avoid replacing an existing multi-architecture image with an AMD64-only image.

## Deploy and maintain

- [Self-hosting](docs/self-hosting.md) · [Coolify](docs/coolify.md) · [Deploy stack and migrations](docs/dev/deploy-stack.md)
- [Jira migration](docs/jira-migration.md)
- [Contributing](CONTRIBUTING.md) · [Security reporting](SECURITY.md)

## License

Copyright © 2026 Andrii Poluosmak.

[AGPL-3.0](LICENSE), except `packages/runner`, which is [Apache-2.0](packages/runner/LICENSE).
