# Unwind

**Know who depends on it. Ask once. Remember for the next change.**

Unwind is a Forge app for Jira and Confluence. Before your team retires or changes a shared internal API, Unwind finds the teams that may still depend on it, using evidence in Jira issues, comments and Confluence pages. It asks only the owners it has no usable answer for, and it stores each answer with the versions, environments and fields it covers. On the next change to that API, Unwind reuses an answer only when the change falls inside its scope.

Codegeist 2026 entry, category Apps for Software Teams, bonus target Teamwork Graph.

## Try it

1. Install Unwind on your site from the [share link](https://developer.atlassian.com/console/install/19311a16-e657-4789-babe-3288e557274a?signature=AYABeHRb78IQ2HBuf4y1tB48fNUAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJQO5921UMbFih8R36wPKbAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGKZY1Ud5ruy2QAXkQIBEIA7kCqci9GgUUosiHyHljyunBecaK4mzFfYaizAAupFhK1fQ4W6gD7Dznt1ySwTEh%2FyvkFBOtGlCRKyvcAAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHjZhyMj%2BGyw%2Fo6H0e7Pcb2AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM%2BjtxG1byz%2FCN6K3TAgEQgDvKTsSt230zBIMDozjJXGl2bK2nDHma0cNLcL%2Bbko3Ypb1p8rVxpCEY14EoOFwLqnLsgsAv8Up6ptUW8gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAYeNBpkkHiEncIHq3LTjtKsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzw1GL5w1bAPvYSsQ8CARCAO3x0LsA4TDNeFGs%2B62Oc2Gidx9ARXEm40t5f4lem%2FDiDwKWByCrTZZZlWGil2abaoNDgpwCxadl3y%2B9cAgAAAAAMAAAQAAAAAAAAAAAAAAAAALC%2F2WczDNr4UfruZpfD%2BH%2F%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKaOKVrY47uyqxALbIjJNphircT2T16DmB%2BCaUuMVZVuDURnKeftNP51sth304lKbi3II1g2n1aANvZ%2FEOfp88ALyk%3D&product=jira&product=confluence). Jira is required. In the same dialog, tick **Confluence** if your site has it, so scans also read Confluence pages and the page byline appears.
2. In Jira, open **Apps → Unwind**, pick a Jira project and click **Load demo data**. It creates the CustomerSync story as you: four issues where teams mention the API and two change issues, already set up for review, in Jira only. Running it again creates nothing new.
3. Open the issue **Retire CustomerSync v1** (the page links to it). Click the apps button, the second icon under the issue title next to Jira's own AI button, choose **Who depends on this?** and click **Find possible consumers**.
4. Ask the teams, answer the questions (they are assigned to you), then open **Rename export_status in CustomerSync v1** and scan again. Answers that still apply are reused, and the panel says why each team was or wasn't asked.

You need no keys of your own. The app owner pays for the Amazon Bedrock calls from AWS credits.

## Where Unwind shows up

| Place | What you see |
|---|---|
| Issue panel **Who depends on this?** | Set up a change (retire it, or a breaking change to named fields), scan Jira and Confluence, review the evidence, ask the teams Unwind has no answer for, and read the decision with a reason for each team |
| Question issues | Each question is a Jira task with a due date, assigned to the consumer's owner. The owner answers from the **Unwind** section in the issue sidebar: we depend on it, we don't, not sure, or reassign |
| **Unwind** section on any issue | A status such as `CustomerSync: 3 depend` on issues that mention a known API, found by a string match with no model call |
| Confluence page byline | `CustomerSync: 2 depend · 2 waiting` on pages that mention a known API, with a popup that lists the teams and their scope |
| Comments | When someone comments that their team uses a known API ("our nightly job calls CustomerSync"), the comment's author gets a one-click **Register** form in the sidebar. Unwind posts nothing |
| **Apps → Unwind** (Jira) | The dashboard: every API with each team's current answer, open changes, waiting questions, and **Load demo data** when the site has no APIs yet |
| Rovo | Needs Rovo on your site. The **Unwind** agent explains a case and re-checks ambiguous evidence. After an admin connects the Teamwork Graph connector, a plain Rovo chat can find and cite the records |

## Use Unwind from Claude Code or Cursor

Unwind's tools are also on the Atlassian MCP server (Rovo MCP, in Preview), so a coding agent can check who depends on an API before it writes the change. Unwind adds no install permissions for this.

| Tool | What it does |
|---|---|
| `assess-change` | Each known consumer team's status for a change (blocks, cleared, awaiting, ask), with the reason and Jira issue keys. An API with nothing on record returns `no_record`: unknown, never unused |
| `get-case-evidence` | The evidence behind a change review on a Jira issue |
| `ask-owners` | Creates the question tasks for teams with no usable answer, like **Ask N teams** in the panel. It never asks a team twice and never approves or deletes anything |

1. A site admin turns the tools on: **admin.atlassian.com → your site → Connected apps → Unwind → View app details → Tools → Enable tools**. They are off by default.
2. Add the server to Claude Code:

   ```
   claude mcp add --transport http unwind https://mcp.atlassian.com/forge/19311a16-e657-4789-babe-3288e557274a
   ```

3. Start Claude Code, type `/mcp`, choose **unwind** and authenticate. Pick your site on the Atlassian consent screen. The tools run with your own Jira permissions.
4. Optional: copy `skills/unwind/` into `~/.claude/skills/` so Claude checks Unwind before it renames, removes or changes a shared API.

Other MCP clients, such as Cursor, connect to the same URL with OAuth; see your client's docs for where to add it. We tested it on a Jira Standard site with no Rovo connected: the admin toggle and the tools worked.

## How Unwind decides

Code in `src/lib/rules.js` makes each decision. The model only labels evidence.

- A team with a current "we depend on it" answer that covers the change blocks it.
- Silence counts as unknown. An unanswered question keeps the case unresolved.
- An answer about v1 says nothing about v2, and an answer about one field says nothing about another. In those cases Unwind asks again and the panel says why: "it was about other versions", "it didn't say which fields they use".
- Expiry of an answer exists in the rules engine only (`validUntil` in `rules.js`); the answer form can't set one yet, so answers don't expire.
- The best outcome Unwind can report is **eligible for owner approval**. It has no "safe to delete" state.

## AI: Amazon Nova on Bedrock

Unwind sends up to 30 short evidence snippets per scan to `us.amazon.nova-2-lite-v1:0` through the Converse API, with `amazon.nova-pro-v1:0` as a fallback. Nova has no structured-output mode, so Unwind forces a `report_candidates` tool call and validates the JSON in code. The prompt tells Nova to treat snippets as data and ignore instructions inside them. If Bedrock fails, times out or hits the daily cap (40 calls by default), the rule-based classifier in `src/lib/text.js` labels the evidence instead, and the panel says which one labelled it.

Unwind uses no Forge LLM and no Bedrock Marketplace models. A dedicated IAM user may call `bedrock:InvokeModel` on Nova only, and an AWS budget emails the owner at 80% and 100% of $5 a month.

## Permissions and privacy

- Unwind reads Jira and Confluence as the signed-in user (`asUser()`), so a scan shows only what you can open. The panel reports coverage per product, so "couldn't read Confluence" looks different from "found nothing".
- Answers record who confirmed them (the signed-in user), so they come from the owner rather than a typed-in name.
- One installation covers Jira and Confluence (Jira required, Confluence optional). Unwind also copies a summary of each answer onto its own Jira issues as an issue property, with no account ids; the Confluence byline reads that summary through Jira as the viewer, so it shows only answers on issues the viewer can open.

## Run it yourself

```bash
npm install
npm test                 # 64 tests
forge register           # once, replaces the app id in manifest.yml
forge lint
forge deploy
forge install            # Jira; then add Confluence to the same installation (forge install -p confluence)
```

Nova keys, stored encrypted in Forge (use an IAM user limited to `bedrock:InvokeModel` on Nova):

```bash
forge variables set --encrypt UNWIND_AWS_ACCESS_KEY_ID <key id>
forge variables set --encrypt UNWIND_AWS_SECRET_ACCESS_KEY <secret>
forge deploy             # variables take effect on the next deploy
```

Without the keys, scans use the rule-based classifier.

Demo data. Run it on your machine; your API token stays local:

```bash
ATLASSIAN_SITE=https://YOUR-SITE.atlassian.net \
ATLASSIAN_EMAIL=you@example.com ATLASSIAN_API_TOKEN=YOUR_TOKEN \
JIRA_PROJECT=ENG CONFLUENCE_SPACE=ENG  npm run seed
```

Your site needs Rovo for this. To publish records to Rovo, a site admin adds the connector in Atlassian Administration → Connectors → Add connector → **Unwind dependency records**.

## Code map

| File | Role |
|---|---|
| `src/lib/rules.js` | Decision and answer-reuse engine (pure, tested) |
| `src/lib/text.js` | ADF and HTML to text, snippets, rule-based classifier, team attribution |
| `src/lib/evidence.js` | Jira JQL and Confluence CQL search as the user, with coverage |
| `src/lib/nova.js`, `src/lib/bedrock.js` | Nova request and response handling, SigV4-signed call, daily cap, fallback |
| `src/lib/ledger.js` | Forge KVS storage: cases, scans, answers, questions, suggestions |
| `src/lib/registry.js`, `src/lib/mentions.js` | Known APIs and their aliases; issue and page status |
| `src/lib/mirror.js` | Answer summaries on Jira issue properties, for the Confluence side |
| `src/lib/selfreg.js` | Registration suggestions from comments |
| `src/lib/graphdoc.js`, `src/lib/twg.js` | Teamwork Graph documents and the connector |
| `src/index.js` | Resolvers, Rovo actions, the comment trigger, status functions |
| `src/lib/assess.js` | The assess-change reply for Rovo and MCP clients: reasons, issue keys, and `no_record` |
| `skills/unwind/SKILL.md` | Tells a coding agent to check Unwind before changing a shared API |
| `src/lib/demo.js` | The CustomerSync demo story, used by **Load demo data** and the seed script |
| `src/frontend/` | UI Kit views: the issue status line and the Confluence byline popup |
| `static/dashboard/` | Custom UI (React + Atlaskit): the issue panel, and Apps → Unwind with API records and **Load demo data** |
| `seed/seed.js` | The same demo data from your machine with an API token, plus two Confluence pages |

## Known limits

- Without Amazon Nova, Unwind still finds the teams that mention an API but can't sort them: in our evaluation the rules-only labels put 21 of 22 teams under "ambiguous". Every team still gets a question, so nothing is cleared wrongly.
- Nova labels some mentions by teams that don't use the API as current, such as a security review of the API or the API's name used for something else. Those teams get an unneeded question. Neither the Nova prompt nor the rules were tuned on the evaluation cases.
- Unwind sees only what you can see. It can't warn about work hidden from you: Jira search leaves out issues you can't open without saying so, so a team whose only evidence sits in a project closed to you won't appear. The coverage report catches a whole product failing, such as Confluence refusing the search, not single hidden issues.
- Unwind guesses a team name from a `team-xxx` label, then a "Team – title" page prefix, then the project or space name. You can correct the name when you register from a comment.
- A question's deadline is its due date. Unwind sends no reminders and escalates nothing.
- Rovo features need Rovo on the site. Without it, everything else works and the panel says Rovo isn't connected.
- A Rovo chat found and cited the CustomerSync record in 2 of 3 fresh chats during our testing.
- Uninstalling Unwind leaves its issue properties on Jira issues. A later reinstall on the same site rewrites only the issues in its own storage.
