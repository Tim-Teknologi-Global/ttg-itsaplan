# Next round: manage agents and credentials inside Workflows

The new editor is a good base. Keep it and extend it. Earlier rules still apply: original code only, no license check changes, reuse repo conventions, secrets never reach the browser after saving or appear in logs, no production deploys without asking.

Where this conflicts with the earlier brief, this one wins. In particular, model, instructions, MCP and skills now belong to the **agent**, not the node.

## Before coding
Tell me: how agents are stored today (the "Autofactory agent" in the picker and itsaplan's own AI agents), which tables and endpoints you will reuse, and how existing saved workflows will be migrated. Do not create a second agent concept if the existing one can be extended. Then continue unless data would be lost.

## Workflows home
One header: title, team selector, primary button that changes with the tab. Remove the "AI agents" button. Tabs have their own URLs.

| Tab | List columns | Button |
| --- | --- | --- |
| Workflows | Name, status, trigger, last run, updated, menu | New workflow |
| Agents | Name, Eve instance, model, MCP and skill counts, used by | New agent |
| Credentials | Name, type, last tested and result, used by | Add credential |
| Models | Name, provider, model ID, credential, used by | Add model |
| MCP & Skills | Two sections: servers (health, tool count) and skills, both with used by | Add server / Add skill |
| Runs | Workflow, status, trigger, started, duration, cost | none |

Eve instances sit behind a settings icon in the header.

Every list has search, loading, empty and error states. Show unfinished tabs as "Coming soon", with no fake data.

## Create and edit
Use a right-side sheet, the same component from a tab or from the editor.

- **Credential:** name, type (API key, bearer, custom headers), value, Test. On edit, show "Saved" with a Replace button, never the value.
- **Model:** provider, credential, model ID, base URL, context window, Test.
- **Agent:** name, Eve instance, model, instructions, MCP servers and tools, skills.
- **MCP server:** name, URL, credential, discover tools, per-tool enabled and needs approval.
- **Skill:** name, description, Markdown content.

Rules:
- Pickers include "Create new". After saving, the new item is selected. Cancelling loses nothing in the parent form or canvas.
- Avoid stacking more than one sheet: switch views inside the sheet, with a Back button.
- Editing a shared item shows "Used by N" with names before saving.
- Deleting an item in use is blocked and lists where it is used.
- Runs record the configuration they started with (never the secret), so later edits don't rewrite history.

## Editor changes
- Agent node panel: agent picker with Create new and Edit, a read-only summary (model, MCP, skills), task text with variable insertion, timeout and retries.
- Fix broken setup where it shows: if the model's credential is missing or failed its test, show a warning with a "Fix" button that opens that credential.
- Node card shows agent name and model.
- Agent node needs an output handle with a `+` button. Only the input is visible now.
- Autosave the draft with "Saving / Saved / Save failed". Rename "Test saved draft" to "Test run". If it is disabled, say why on hover.
- Replace the instruction strip with validation messages that appear only when relevant.
- Fix the nearly blank minimap.

## First visit
On an empty Workflows tab, show a checklist with real completion state: add credential, add model, create agent, build workflow. Each step opens the right sheet. Hide it once all are done.

## Acceptance test
Starting with nothing configured, I can:
1. Follow the checklist to a successful test run without leaving Workflows.
2. Open the editor, find a bad credential, replace it from there and run again, with my canvas intact.
3. Edit an agent used by two workflows and see both named first.
4. Switch its model and run again without redeploying Eve.

If step 4 is not possible with the current Eve connection, say what is missing instead of simulating it.

## Delivery
Do it in two parts, stopping after each with light and dark screenshots, test results and manual check steps:
1. Tabs, lists, sheets and migration.
2. Editor changes, checklist and acceptance test.
