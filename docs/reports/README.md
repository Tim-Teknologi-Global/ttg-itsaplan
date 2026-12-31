# Reports: workspace Planner proposal

See [Weekly PM report](weekly-pm-report.md) for utilization, capacity and forecast rules.

## Navigation

Keep **Reports** directly below **Inbox** in Workspace Home and each project. Both entry points use the selected workspace. Opening Reports from a project leaves the project filter set to **All projects**.

| Tab | Data | Actions |
| --- | --- | --- |
| Timesheet (default) | Time logged by worklog author | Date and author filters, **Export Worklog** |
| Planner | Scheduled issues grouped by assignee | Range navigation, search, filters, issue details and card colors |

Keep existing Timesheet links valid. Give Planner a shareable URL that preserves the selected range. Keep the two tabs’ filters separate when switching tabs.

## Access

Planner uses issue assignments. An issue can appear before anyone logs time. A worklog by another person does not change the assignee row.

| Viewer | Proposed Planner scope |
| --- | --- |
| Workspace owner or admin | All readable issues across the workspace, including an **Unassigned** row |
| Other workspace member | Only issues assigned to that member in projects where they can read work items |
| Non-member or locked workspace | No access |

The API scopes issue data before the browser derives cards, project counts, search results and filter choices. Exclude archived issues and projects. Include completed issues by default. Preserve [workspace and project access rules](../dev/access-model.md) and existing Timesheet access.

## Calendar layout

The [two-week reference](../plan/image%20copy%202.png) separates the issue list, assignee names and calendar. Use one shared vertical scroll area for assignees and cards.

- **Toolbar:** project and assignee filters, range selector, previous, Today, next and date picker. Hide the assignee filter for self-only viewers.
- **Issue list:** search by key or summary. Group results by project with expandable counts. Include an **Unscheduled** section for issues without dates. Collapse the list on narrow screens.
- **Calendar:** pin assignee names and date headers. Group days under week labels, shade weekends and mark today. Keep all seven days on the same time scale.
- **Cards:** show issue key, summary and status. Mark completed titles with strikethrough. Open issue details in the correct project from either the list or calendar.

Search and filters apply to both panels. Selecting an issue in the list highlights its visible card. A compact card exposes the full title and dates on focus or hover.

## Range selection

The [range menu reference](../plan/image%20copy%203.png) distinguishes fixed periods from scrollable periods. Start with fixed periods and horizontal overflow when day columns become too narrow.

| Preset | Visible dates |
| --- | --- |
| Week | Monday through Sunday |
| Two weeks (default) | Monday of the selected week through the following Sunday |
| Three weeks | Three consecutive weeks starting Monday |
| Month | First through last calendar day of the selected month |
| Custom | Selected start and end dates, inclusive |

Previous and next move by one preset, one calendar month for Month, or the selected day count for Custom. Today returns to the period containing today. For Custom, Today starts the same duration today. A date picker jumps to a chosen date.

Use local calendar dates without time-of-day arithmetic. Keep headers and cards aligned during resizing and horizontal scrolling. Load scheduled issues for the selected interval. Custom ranges support up to 366 days.

## Card duration and overlap

Use the issue’s start date and due date as inclusive boundaries. Include issues that intersect the selected range, even when both endpoints fall outside it.

| Issue dates | Display |
| --- | --- |
| Both dates | One continuous card spanning both endpoints and every day between them |
| Same start and due date | One day |
| Only one date | One day on the available date |
| Neither date | Unscheduled list only |
| Due date before start | Flag the issue in the list for date correction |
| Partially visible interval | Clip at the calendar edge and mark continuation without changing saved dates |

For example, a Monday–Friday issue occupies five day columns. A Wednesday–Thursday issue for the same assignee occupies two columns below it. A Saturday issue can reuse the first line. Expand each assignee row to fit its overlapping cards.

## Card colors

Each viewer can choose a personal color for each issue. The default is pastel blue. Save overrides per viewer and issue in the browser across sessions and both Reports entry points. Reset removes the override. Preferences do not sync across browsers.

| Blue | Mint | Yellow | Peach | Rose | Lavender |
| --- | --- | --- | --- | --- | --- |
| `#DBEAFE` | `#D1FAE5` | `#FEF3C7` | `#FFEDD5` | `#FFE4E6` | `#EDE9FE` |

Use the same shade in the list and calendar. Provide named keyboard-accessible swatches, a selected indicator and contrasting text in both themes. Changing color leaves project fields, status and other viewers’ preferences unchanged.

## Implementation sequence

1. Add the report tabs and preserve existing Timesheet links, filters and export. Verify both sidebar entry points.
2. Add the workspace issue query with access checks, date overlap and separate unscheduled results. Keep list pagination independent of calendar coverage.
3. Reuse the Work items timeline date calculations and header styling. Add assignee rows, stacked spans, range controls and project search.
4. Add persistent color preferences. Refresh visible issues after edits, reassignment and permission changes using the [revision engine](../dev/revision-engine.md).
5. Verify range boundaries, overlapping cards, access and saved colors with multiple projects and accounts.

## Acceptance checks

- Compare both entry points using two projects with identical issue numbers. Each card opens the correct issue.
- Verify self-only access with another assignee’s filter, unassigned issues and a project the viewer cannot read. Check counts and search results too.
- Test month boundaries, leap day, daylight-saving changes, single dates, missing dates and spans covering the entire range.
- Check that overlapping cards remain readable after resizing, filtering, scrolling and switching periods. Include more issues than one list page.
- Change a card color, reload, switch projects and reset it. Verify a second viewer retains their own color.
- Confirm Timesheet still exports the selected worklogs and Planner displays issues without worklogs.

## Scope for approval

The proposed first release supports viewing schedules and choosing colors. Drag-to-reschedule, capacity calculations, issue creation, continuous scrolling and quarterly or yearly zoom require separate decisions.
