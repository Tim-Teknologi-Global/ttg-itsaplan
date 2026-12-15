# Reports and timesheet implementation plan

Status: proposal for review. Application code and database remain unchanged.

## Scope and decisions

Add a Reports sidebar entry directly below Dashboards, with Timesheet as the first report type.
The reference is [the Jira timesheet example](jira-timesheet.png).

Use a separate table for each log author. Each table contains issue rows, daily hours, and totals.
Keep report types as code-defined pages under Reports. A report builder, plugin framework, and saved report definitions are outside scope.

### Confirmed access and scope

Workspace owners and admins can view timesheets for all log authors across their workspace's teams and projects.
Check the requesting user's `owner` or `admin` role in `workspace_manager` for the requested workspace.
Direct team or project membership is unnecessary for these readers.

A project owner, team manager, or global `god` role alone does not grant this workspace report access.
Ordinary-user self-service timesheets require a separate access decision; this plan implements only the owner/admin report.

### Proposed display defaults

| Decision | Proposed default | Reason |
| --- | --- | --- |
| Initial period | Current calendar month | Daily columns fit a month-sized view. |
| Maximum period | 31 calendar days, inclusive | Bounds table width and aggregation results. |
| People without logs | Omit | The report measures recorded work, without attendance or capacity assumptions. |
| Time display | Decimal hours, up to two decimal places | Matches the reference; calculations retain whole minutes. |

The Reports link stays below Dashboards in project navigation, but opens the active workspace's report.
Label the report with its workspace name and show that all projects are included.
Changing projects within that workspace does not change report scope.

## Verified foundation

The schema already contains the source data needed for a timesheet.

| Source to inspect | Verified behavior |
| --- | --- |
| `packages/db/src/schema/app.ts`, `issueWorklog` | Stores issue, author, positive integer minutes, work date, optional note, and creation timestamp. |
| `packages/db/src/schema/app.ts`, `issue` | Stores project ownership, issue number, title, assignee, and archive timestamp. |
| `packages/db/src/schema/app.ts`, `workspaceManager` | Stores workspace administrators, keyed by workspace and user, with `owner` or `admin` roles. |
| `apps/api/src/modules/workspaces/service.ts` | Resolves workspace roles and rejects non-managers or locked workspaces through `requireWorkspaceManager`. |
| `apps/api/src/shared/guards.ts` | Provides the `workspaceManager` route guard; project MCP and agent restrictions need separate checks on cross-project reads. |
| `apps/web/src/hooks/useCurrentWorkspace.ts` | Supplies the active workspace ID, role, and lock state from the workspace list. |
| `apps/api/src/modules/issues/worklogs.ts` | Reads and changes individual entries; future work dates are rejected against the server's UTC day. |
| `apps/api/src/modules/issues/index.ts` | Worklog reads require `work_items.read`; creating entries requires `work_items.edit`. |
| `apps/api/src/modules/cycles/report-time.ts` | Aggregates logged time by issue assignee for cycle reports. |
| `packages/db/drizzle/0218_board_rev_on_worklogs.sql` | Worklog writes advance the project's board revision. |
| `apps/web/src/components/layout/SidebarWorkNav.tsx` | Supports additional work sections positioned after Dashboards. |
| `apps/web/src/ce/useProjectSettingsSections.ts` | Provides the self-hosted build's section registration hook. |

A worklog's author and an issue's assignee can differ.
The timesheet groups by worklog author, issue, and work date.
The cycle report's assignee grouping cannot supply this report's totals.

### Data limits

- Deleting an issue or account cascades to its worklogs. The report cannot recover those entries.
- Moving an issue changes its project ownership. Workspace reports use the issue's project and workspace at report time.
- Author names and issue titles reflect their values at report time.
- Work dates are PostgreSQL dates. They contain no time or timezone.
- The schema has an issue-and-date index. It has no report-specific index.

Treat this report as an operational view of retained logs, without payroll retention guarantees.
Historical snapshots and retention changes require separate requirements.

## Timesheet behavior

### Filters and navigation

The report offers an inclusive date range and an optional log-author filter.
The default author filter includes everyone with matching logs.
Store filters and page number in URL search parameters so links and reloads preserve the view.
Reset pagination when filters change.

Reports opens Timesheet by default at the workspace destination `/<workspaceSlug>/-/reports`.
The nested path `/<workspaceSlug>/-/reports/timesheet` identifies the report type explicitly.
Unknown report types return a not-found page.
Additional types receive their own route segment and navigation entry when implemented.

### Tables and totals

Each author table contains:

- Author name and total logged hours for the filtered period.
- One row per issue with matching logs by that author.
- Issue identifier and title linked through the existing issue path helper.
- One column per calendar day, including weekends and days without logs.
- Issue-period totals and author-daily totals.

Multiple entries for the same author, issue, and day contribute to one cell.
Include completed and archived issues when their retained logs match the period.
Do not filter by issue creation date, completion date, cycle, or assignee.
Include authors who left the project when their accounts and matching worklogs remain.

Show empty cells as a dash. Show an explicit empty state when no logs match.
Shade weekends without assuming working hours, holidays, or an eight-hour target.
Sum integer minutes before converting to displayed hours.
For example, 90 minutes displays as 1.5 hours; 20 minutes displays as 0.33 hours.
Rounded cells can differ from rounded totals; exact-duration tooltips use the existing minutes formatter.

Keep issue labels and headers visible while horizontally scrolling.
Use semantic table headers, keyboard-accessible filters, translated dates and numbers, and logical layout properties for right-to-left languages.

### Result size

Page the grouped author-and-issue rows with the existing page envelope: 25 rows by default, at most 100 rows per page.
Sort by author name, author ID, project reference, issue number, and issue ID for stable ordering.
Rows from one author stay together where the page boundary permits.

An author's table can continue onto another page. Label partial tables so visible issue rows are not mistaken for the full period.
Author totals and report totals cover every filtered row, independent of pagination.
The response identifies both the total grouped-row count and the reported period.

## API implementation

Create a Reports module following the API's route, validation-model, and service structure.

### Access and validation

Use `workspaceManager: true` on every workspace report and author-options request.
The guard checks the caller's workspace role and lock state; non-managers receive 404, and locked workspaces receive 403.
Declare and validate the workspace ID in route parameters.
Do not infer workspace administration from project permissions, team rank, global role, or client-supplied author IDs.

Select projects through their owning team's workspace ID, including archived projects for retained historical logs.
The workspace-manager role authorizes all users' retained logs in that workspace, without requiring per-project permissions.
For MCP requests, exclude projects whose project or team MCP switch is disabled.
Apply `boundProjectIds` when an agent run binds the request to particular projects.
The workspace guard alone does not apply project MCP switches or agent project bindings.
Use the resulting project scope for every report query, including author options and totals.

Validate real calendar dates, start before or equal to end, and a maximum inclusive span of 31 days.
Future report dates are valid and produce empty days; worklog creation keeps its existing future-date rule.
Validate pagination through the shared paging fields.
Treat author IDs as filters within the guarded workspace and permitted projects, never as authorization.
An author without matching logs yields an empty report.

Reports remain available when Dashboards or time-logging UI is disabled, so retained logs remain readable.
Do not add a Reports feature flag or a permission resource for this initial read-only scope.
Archived projects contribute retained logs; the report introduces no write operation.

### Query and response

Provide a workspace-scoped timesheet read and a whole-list author-options read for the selected date range.
The web client must not fetch each issue's worklogs separately.

Aggregate in PostgreSQL with the resolved workspace/project scope and direct comparisons against the stored work date.
Group by author, issue, and date. Retain minute units in all response calculations.
Use safe numeric conversion for PostgreSQL aggregate results; an integer sum can exceed a single entry's range.

Return paged author-and-issue rows with sparse daily minute values and issue link metadata.
Include author-daily, author-period, report-daily, and report-period totals calculated over the complete filtered result.
Use identical workspace, permitted-project, date, and author predicates for rows, counts, and totals.
Avoid joins that multiply worklogs through memberships, labels, or assignees.

Derive author options from distinct authors of matching worklogs within the resolved workspace/project scope.
Return only the identity fields needed by the picker; include former project members with retained logs.
Do not return worklog notes, user emails, or unrelated profile fields.

### Storage and query cost

Keep worklogs as the source of truth. Report tables, materialized summaries, worker jobs, and backfills are unnecessary for this scope.

Measure the aggregation with representative company data using `EXPLAIN (ANALYZE, BUFFERS)` in a safe development database.
The existing issue-and-date index is the starting point.
Add an index only when the measured query needs one, using a generated migration and both migration checks.
Do not change account deletion or issue movement behavior as part of reporting.

## Web implementation

Register the project-sidebar Reports entry through the self-hosted section hook after Dashboards.
Return that entry only when `useCurrentWorkspace()` reports `owner` or `admin` for an unlocked workspace.
Use the existing work-section metadata and `work_items` resource for sidebar compatibility; the workspace role supplies the required gate.
The API independently enforces the workspace role.

Make the project Reports entry redirect to the workspace Reports destination.
Reuse the existing work-section route for that redirect and the workspace home-section route for the report pages.
Register the workspace destination for the same workspace roles, with loading and denied states for direct links.
Reuse existing section placement, titles, and command-menu navigation.
Keep Timesheet-specific components, hooks, services, and utilities under the Reports feature.

Add a flat reports API client, shared query keys, and feature-local React Query reads.
Include workspace ID, period, author filter, and pagination in cache keys.
Render loading, empty, error/retry, forbidden, and partial-page states explicitly.
A failed request must not render cached results for another workspace or filter.
Revalidate workspace access on report fetches; clear visible report data after access is revoked.

Subscribe to existing board revisions for every included project through the shared sync subscription mechanism.
Worklog changes already advance those revisions, including changes made by another client.
Resolve the report's project list independently of worklog matches, so a project's first matching log also refreshes the report.
Include archived projects in that list and refresh subscriptions when the workspace's project set changes.
Do not add a workspace report revision scope.
Keep the issue worklog mutation service unchanged unless tests show a same-client cache gap.
Do not import issue feature services into Reports or add a separate polling timer.

Add Reports section labels and a reports translation namespace in every supported language.
Register the namespace in the core message loader.
Reuse existing date controls, table primitives, pagination, avatar rendering if used, and issue links.

## Files to create or change

Paths identify implementation entry points, not application changes included with this proposal.

| Area | Files |
| --- | --- |
| API feature | Create `apps/api/src/modules/reports/index.ts`, `model.ts`, and `service.ts`. |
| API registration | Update `apps/api/src/planner.ts` and the documentation tag list in `apps/api/src/app.ts`. |
| API tests | Create `apps/api/src/modules/reports/__tests__/integration/timesheet.test.ts`. |
| Sidebar registration | Update `apps/web/src/ce/useProjectSettingsSections.ts` for the role-gated project link and redirect. |
| Workspace destination | Update `apps/web/src/ce/useHomeSections.ts`; add workspace Reports routes or extend its existing section routing as required. |
| Reports UI | Create `apps/web/src/features/reports/ReportsPage.tsx` and feature-local parts. |
| HTTP client | Create `apps/web/src/lib/api/endpoints/reports.ts`. |
| Query keys | Update `apps/web/src/services/queryKeys.ts`. |
| Navigation tests | Extend `apps/web/src/components/layout/SidebarWorkNav.test.tsx`; cover section deep links and command navigation. |
| Translations | Add reports messages and section labels under `apps/web/messages/<locale>/`; update `apps/web/src/i18n/messages.ts`. |
| Optional measured index | Update `packages/db/src/schema/app.ts` and generate a migration only if query measurements justify an index. |

No dependency, environment, deployment, or workspace-package changes are required by the proposed scope.

## Implementation sequence

1. Define workspace-scoped report inputs and reuse the workspace-manager guard.
2. Add workspace/project-scoped aggregation and author options with API integration tests.
3. Register Reports and implement the Timesheet route, filters, grouped tables, and pagination.
4. Add live refresh, translations, and UI tests.
5. Measure query cost and add an index only if needed.
6. Run focused tests, then `bun run typecheck`, `bun run lint`, and `bun run format:check`.
7. Run `bun run test` with database suites serialized by the root command.
8. Run `tidy`, `code-review`, and focused `security-audit` on the implementation.

Use real test PostgreSQL and the existing test helpers, as described in [API test setup](../dev/api-tests.md).

## Acceptance tests

### API and calculations

- Two authors logging on the same issue appear in separate author tables.
- An author differs from the assignee; time belongs to the author.
- Multiple entries on one issue and day sum once; another day remains separate.
- Work date controls inclusion when creation date differs.
- First and last selected dates count; adjacent dates do not.
- A 31-day range succeeds; 32 days, reversed dates, and invalid calendar dates fail.
- Month boundaries and leap days retain their calendar dates across browser timezones.
- Empty dates, an empty period, and an author without matches produce defined empty results.
- Row, daily, author, and report totals agree in minutes, including rounding and totals above 24 hours.
- Pagination preserves complete totals and labels author tables that span pages.
- Completed issues, archived issues, archived projects, and former project members retain matching logs.
- One author logging across several projects appears in one table with distinct project-qualified issue rows.
- Moving an issue within a workspace preserves the workspace total; moving it outside removes its logs from that workspace report.
- Editing a work date and deleting a log change the matching report results.
- Account or issue deletion follows the documented cascade limitation.

### Access and interface

- Workspace owners and admins can see all authors across the requested workspace without direct project membership.
- Ordinary members, project owners, and team managers without a workspace-manager role cannot read the all-user report or author options.
- A global `god` role without workspace-manager standing grants no report access.
- An owner/admin of another workspace cannot use that role to read the requested workspace.
- Another workspace's logs never affect rows, totals, counts, or author options, even for authors who work in both workspaces.
- Locked workspaces remain denied; disabled MCP projects and projects outside an agent binding are excluded.
- Removing an admin role blocks subsequent report requests and removes visible cached report data.
- Reports stays readable with Dashboards and time-logging UI disabled.
- Reports appears below Dashboards for workspace owners/admins and opens the workspace report; direct links survive reloads.
- Ordinary members have no all-user Reports entry; changing projects within a workspace preserves report scope.
- The command menu, shell title, browser title, translations, and right-to-left layout include Reports.
- Filter changes reset the page; previous requests cannot overwrite results for the selected filters.
- A worklog change from another client refreshes totals through the existing revision engine.
- Keyboard navigation, narrow screens, loading, retry, empty, and forbidden states remain usable.

## Excluded scope

Excel/CSV export, inline time entry, approvals, billing rates, attendance, capacity targets, saved filters, scheduled reports, and additional report types require separate requests.
The report uses the Jira example's author/issue/day structure without reproducing its unrelated controls.
