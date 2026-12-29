# Jira migration

## Import rules

The importer creates missing projects and issues. It reuses destination projects whose key and `[2026]` name match. A conflicting project name stops the import.

| Jira site | Destination team | Project keys |
| --- | --- | --- |
| Timtekno | TTG (#1) | Keep Jira project keys. |
| Bitzania | Bitzania (#2) | Keep Jira project keys except `UFI`, which imports as `BZUFI`. |

The native Bitzania `UFI` project stays untouched. New project names start with `[2026]`. New issue titles include both the year and the original Jira key, such as `[2026] [UFI-123] Fix export`. It's a Plan assigns its own issue numbers.

The importer looks for the Jira key at the start of issue titles in the destination project. Both `[UFI-123]` and `[2026] [UFI-123]` count as matches. The importer skips matching issues before downloading comments, worklogs, history or attachment files. It leaves existing issues and their attachments untouched. The importer takes no `--replace` flag and needs no mapping table.

### Limitations

- Removing the Jira key prefix or moving the issue to another project can cause a duplicate on rerun.
- A rerun skips issues whose creation succeeded but whose details or attachments failed. Use the error report to identify records for manual repair.
- Attachment uploads use generated object keys. The importer avoids duplicate uploads by skipping existing issues; it does not deduplicate files across issues.
- ActivityTimeline events are outside the import scope.

## Run the import

Run commands from the repository root. Use one migration process at a time.

1. Set `JIRA_EMAIL` and `JIRA_API_TOKEN` in `.env` for an account with access to both Jira sites.
2. Set `ITSAPLAN_EMAIL` and `ITSAPLAN_API_KEY` for an instance owner with access to both destination teams. Mapped assignees need active membership in their destination team.
3. Start the local API on port `3000` with the destination database and object storage. Set `DATABASE_URL` to the same database for both commands. Leave `JIRA_UPLOAD_API_URL` unset to send uploads through the local API and avoid the Cloudflare request limit.
4. Run the read-only check. Review the team routes, project matches, issue counts and attachment validation before applying.

   ```bash
   API_URL=http://127.0.0.1:3000 bun run scripts/jira-migrate.ts \
     --check --all --skip-attachment-errors --skip-issue-errors
   ```

5. Confirm the destination backup, then apply the import.

   ```bash
   API_URL=http://127.0.0.1:3000 bun run scripts/jira-migrate.ts \
     --apply --all --skip-attachment-errors --skip-issue-errors
   ```

6. Review the import totals and `.temp/jira-migration-errors-<timestamp>.jsonl`. Keep the report private. Check both teams, including `BZUFI`, and open a sample of imported attachments.

`--all` scans all issue history in visible projects. Without it, the importer checks issues updated in the last seven days. The skip flags let the importer continue after individual attachment or issue failures. Destination validation errors stop the import. Local uploads still follow the API's attachment size and MIME type limits.
