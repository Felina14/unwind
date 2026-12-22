---
name: unwind
description: Before renaming, removing, retiring or making a breaking change to a shared internal API or service, check Unwind for teams that depend on it. Use when a task changes a field, endpoint, version or whole service that other teams may call.
---

# Check who depends on a shared API before changing it

Unwind keeps owner answers about who depends on which API, scoped by version, environment and field. It runs in Jira, and its tools reach you through the Atlassian MCP server. The tool names may carry a suffix (for example `assess-change_development`), so match on the start of the name.

## Before you change a shared API

1. Call Unwind's **assess-change** tool with the API name, the version, the environment if you know it, and the fields or endpoints you're changing. Leave the fields empty when the whole version is being retired.
2. Read `status` and each team in `consumers`:
   - `blocks`: an owner said their team depends on what you're changing. Stop.
   - `awaiting`: the team was asked and hasn't answered. That's unknown. Stop.
   - `ask`: Unwind has no answer it can use for this change. That's unknown. Stop.
   - `cleared`: an owner's answer rules this team out. Say why, using the `reason`.
   - `no_record` or no teams: nobody has looked yet. Unknown ≠ unused. Stop.
3. If you stopped, don't write the change. Tell the user which teams and why, with the issue keys and links from the reply, for example: "Claims Pilot hasn't answered (KAN-12). Billing Recon is cleared because it uses customer_lookup only."
4. Offer to ask the owners. If the user agrees, call **ask-owners** with the change's Jira issue key (`changeIssues` in the reply lists the reviews Unwind has). If you don't know the key, ask the user for it. ask-owners never asks a team twice: if it reports that the questions are already open, pass that on instead of retrying.

## Rules

- Never say a change is "safe". The most Unwind can say is "eligible for owner approval", and only when every team listed is cleared.
- No answer means unknown, never yes.
- Don't invent teams, answers or issue keys. Quote what the tools return.
- If assess-change returns `no_record`, tell the user to open the change in Jira and run **Who depends on this?** from the apps button under the issue title.
