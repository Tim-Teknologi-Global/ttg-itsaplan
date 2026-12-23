# Revise and continue: Workflows feature

## Where we are
The current Workflows page is a proof of concept, far from what I need. Keep what is sound (route, React Flow, saving, the Manual Trigger → Agent run path) and rebuild the UI, then complete the features. Earlier rules still apply: original code only (no itsaplan Pro or n8n code, no license check changes), reuse repo conventions, no secrets in the browser or logs, no production deploys without asking.

I have attached two screenshots: the current page, and a reference for the level of polish and structure I want. Use the reference for direction, not as a pixel copy.

## Problems with the current page
1. Team selector, "AI agents", node buttons and Save are stacked loosely above the canvas.
2. The canvas is a small box in a scrolling page. Run output is pushed below the fold.
3. Handles are top and bottom. The flow must run left to right.
4. Nodes are plain boxes: no icon, name, summary or status.
5. Clicking a node gives no settings panel.
6. "Trigger reference" is a raw text field detached from its trigger.
7. There is no way to manage credentials, models, MCP servers or skills.
8. Only Manual Trigger → Agent runs.
9. There is no workflow list and no real run history.

## First step
Reply with: what exists now (files, tables, endpoints), what you will keep or replace, how the Eve connection works today and what is unverified (dynamic model, dynamic MCP, custom auth). Then continue with Milestone 1 without waiting, unless something would destroy saved data or contradict this brief.

## Page structure
- `/workflows`: list. Columns: name, trigger icons, active switch, last run, cost, updated, menu (rename, duplicate, delete). Search, "New workflow", and templates in the empty state. Team selector goes here.
- `/workflows/:id`: full-height editor with no page scroll.
  - Header (one row): back, editable name, Draft/Published badge, save state, Undo, Redo, Test run, Publish, Active switch. Tabs: Editor, Runs.
  - Left: collapsible node palette (240px) with search, grouped into Triggers, Agents, Logic, Actions.
  - Center: canvas filling all remaining space, with zoom controls and minimap.
  - Right: settings panel (380px, resizable), shown when a node is selected.
  - Bottom: resizable run drawer, collapsed by default.
- `/workflows/settings`: tabs for Credentials, Models, MCP servers, Skills, Eve instances.

## Canvas behavior
- Input handle on the left, output on the right. Smooth step edges with arrows.
- A `+` on each unconnected output opens a searchable node picker and connects the new node.
- Drag from palette, snap to 16px grid, multi-select, copy, paste, delete key, undo, redo, auto-layout.
- Hover an edge to insert a node or delete the edge.
- Reject invalid connections and explain why. Cycles are allowed only through a Send back edge (dashed, amber, labelled with max rounds).
- Autosave the draft. Warn before losing unsaved changes.

## Node cards
About 240 × 88px: type icon, editable name, one-line summary, status area.
- Trigger: "When an issue is assigned", "Every day at 09:00".
- Agent: name, model name, chips for MCP and skill counts.
- States: needs setup (amber with reason on hover), queued, running (spinner), waiting for approval, done (green check), failed (red), skipped (faded).

Model, MCP and Skill are **not** steps in the flow. Show them as small attachments under the Agent card, each with `+`, as n8n does. Migrate or remove any saved Model and MCP blocks.

## Settings panel
Common: name, description, delete, validation errors beside fields. Generate forms from each node's Zod schema, with custom widgets for pickers, cron, variables and Markdown.

| Node | Fields |
| --- | --- |
| Manual | Input fields (name, type, required) |
| Issue event | Project, event, filters for state, label, assignee |
| @mention | Agent name, project |
| Schedule | Presets or cron, timezone, next 3 run times |
| Webhook | URL with copy, signing secret, sample payload |
| Eve agent | Eve instance, model, instructions, task with variables, MCP servers and tools, skills, structured output fields, timeout, retries, max cost |
| If / Switch | Field picker, operator, value, branch names |
| Send back | Target agent, condition, notes template, max rounds (default 3) |
| Approval | Who may approve, message, timeout action |
| Update issue / Comment | Target issue, fields or body |
| HTTP request | Method, URL, credential, headers, body |
| MCP tool | Server, tool, arguments form from its schema |

Variable picker: list outputs of earlier steps and insert `{{steps.<id>.output.<field>}}` on click. Store stable IDs so renaming a node breaks nothing.

## Setup screens
- **Credentials:** API key, bearer or custom headers. Create, test, replace, delete (blocked while in use, showing where). Never return the saved secret.
- **Models:** provider (Anthropic, OpenAI, Google, OpenRouter, OpenAI-compatible), credential, model ID, base URL, context window, test call. Say which provider packages the Eve deployment is missing.
- **MCP servers:** URL, credential, test, discover tools, per-tool enabled and needs-approval.
- **Skills:** name, description, Markdown editor, GitHub import.
- **Eve instances:** URL, auth, health check, version and capabilities.

Every picker in the node panel has "Create new" that opens a dialog without leaving the editor.

## Runs
- Test run asks for trigger input, opens the drawer and lights up the canvas live.
- Write actions are previewed in test runs. Warn that agent tools can still have side effects, and require approval for tools marked so.
- Drawer and Runs tab, three columns: run list (status, trigger, time, duration, cost); step timeline (tokens, cost, duration, rounds); step detail ("What it got", "What it returned", tool calls, errors, full log).
- Actions: approve, reject, answer the agent's question, stop, retry from a step (warn about repeated side effects).
- Reload or server restart must not lose a run.

## Quality bar
- Use itsaplan's shadcn components, spacing, typography, dark mode and translations.
- Loading, empty and error states on every screen. Errors say what to do next.
- Usable with keyboard, and no broken layout at 1280 × 720.
- Unfinished node types are labelled "Coming soon" and cannot be added. No fake data or fake success.
- Validate on the server too, and check workspace and project permissions on every endpoint.

## Milestones
Stop after each one with screenshots (light and dark), test results and manual check steps.

1. **Editor shell and canvas:** list, full-height layout, palette, node cards, `+`, settings panel. Manual → Agent still runs.
2. **Setup and real agent config:** the five setup screens, attachments, Eve pulls model, instructions, MCP and skills per run without redeploy.
3. **Runs:** durable multi-step execution, live status, run drawer and history, stop, retry.
4. **Triggers:** issue event, @mention, schedule, signed webhook, with duplicate and loop protection.
5. **Logic and actions:** If/Switch, joins, Send back, Approval, issue actions, HTTP, MCP tool, draft/publish versions.

## Final acceptance test
Three triggers (issue event, webhook, schedule), each with its own agent, feed Plan → Build → Review. Review can send back to Build at most 3 times, then asks a person. I set all of it up in the UI without editing JSON or redeploying Eve, and can inspect every step afterwards.
