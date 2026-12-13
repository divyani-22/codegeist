# ModelAudit: Teammate Handover

Read this top to bottom once. Section 6 is your to-do list. Do not skip section 8 (rules that prevent expensive mistakes).

Last updated: 2026-12-11. Branch: `claude/great-darwin-op0s7b` (it is the repo's default branch, no PR needed).

---

## 1. What this project is

**ModelAudit** is our entry for **Atlassian Codegeist 2026** (Devpost). It is an assignable Rovo agent for machine-learning incidents.

The story in one paragraph: an engineer assigns a Jira bug (for example "FraudShield v2.4 precision dropped 9.2%") to `@ModelAudit`. The agent reads the model's **Confluence Model Card** (the SLA thresholds the owning team agreed to), runs **real statistical analysis in Python** (feature drift and failing-cohort/slice analysis), and then **pauses and asks a human** to choose one of three remediation options: Rollback, Patch and retrain, or Accept and monitor. Only after approval does it create Jira subtasks, a label and an attachment, and append a row to the Model Card's changelog table in Confluence.

Design rules we chose on purpose:
- **No paid LLM anywhere.** All analysis is deterministic numpy/pandas/scipy.
- **A human always approves** before anything is changed.
- **Honesty over polish.** If a data source (for example Teamwork Graph) returns nothing, the UI says so. It never shows fake "live" data.
- The three demo scenarios (FraudShield, ChurnGuard, CreditRank) use **synthetic seeded data**. Real data goes in through the **CSV upload** on the project page.

### Hackathon facts (from the Devpost page text we were given)
- Hackathon: Atlassian Codegeist 2026, `https://codegeist2026.devpost.com/`.
- **We have not confirmed the deadline.** The text we pasted did not include it and mentions a Dec 3 build session and a `codegeist_25` tag, so part of it may be copied from last year. **First task for you: read the live page and write the deadline into section 9.**
- Our category: **Apps for Software Teams**.
- Bonus prizes we are entering ($1,500 each, 6 winners per bonus):
  1. **Best Agents (Rovo / Assignable agents):** we have `rovo:agentConnector`, `rovo:agent`, and a reusable `rovo:skill` plus `action` modules.
  2. **Best app with Atlassian MCP:** we have a `rovo:mcp` server with 3 tools.
  3. **Best apps with Teamwork Graph:** we consume the Teamwork Graph API. This is our weakest bonus.
  4. Marketplace published app: **we are not entering** (needs a listing or review ticket).
- **Judging: five criteria, 20% each:** Technological Implementation, Design, Potential Impact, Innovation/Idea, Presentation (the demo video).
- **Submission needs:** an installation link judges can use (Forge "Start sharing your app"), a **public YouTube demo video under 5 minutes**, the category and bonus selections, and an explanation of how we meet the main technology requirement.

---

## 2. How it is built

```
Jira / Confluence (Atlassian cloud)
   |  assign issue / Rovo chat / issue panel / project page / dashboard gadget
   v
Forge app  (forge-app/, Node 22, TypeScript, Custom UI = React + Vite)
   - rovo:agentConnector  "@ModelAudit"    -> A2A 1.0 JSON-RPC to the backend (Jira polls GetTask)
   - rovo:agent           "ModelAudit Advisor" (Rovo Chat companion, read-only)
   - rovo:skill           ml-drift-forensics   (forge-app/skills/ml-drift-forensics/SKILL.md)
   - rovo:mcp             "ModelAudit MCP" with 3 actions (get-model-diagnostics, get-model-card-sla, verify-audit-ledger)
   - jira:issuePanel, jira:projectPage ("Control Room"), jira:dashboardGadget ("ModelAudit Fleet Health")
   - confluence:globalSettings (exists only so the app can install on Confluence)
   - SHA-256 audit ledger (Forge KVS), Teamwork Graph service (live or Jira fallback)
   |  invokeRemote / A2A, with a signed Forge Invocation Token (FIT)
   v
agent-backend/  (Python FastAPI on Render, free plan)
   - verifies the FIT (RS256, Atlassian JWKS)
   - A2A state machine: working -> input-required -> completed
   - ML engine: PSI, KS, Wasserstein, Chi2, Jensen-Shannon, null-rate deltas, slice mining, 5-pillar health score
   - Atlassian client: Jira + Confluence REST using the forwarded Forge OAuth token
   - "Earlier incidents & decisions": searches Jira and Confluence for earlier incidents on the same model
```

### Repository map
| Path | What is in it |
|---|---|
| `README.md` | Architecture diagrams, judge guide, what is real vs. not, troubleshooting |
| `docs/SUBMISSION.md` | Notes for the Devpost submission |
| `agent-backend/app/` | FastAPI app: `a2a/` (router, orchestrator, remediation, precedent), `atlassian/` (REST client), `ml/` (analysis), `datasets/` (synthetic scenarios), `auth/` (FIT verifier) |
| `agent-backend/tests/` | pytest suite (58 tests) |
| `forge-app/manifest.yml` | Every Forge module, scope and remote |
| `forge-app/src/index.ts` | Resolvers used by the UI |
| `forge-app/src/mcpActions.ts`, `src/mcp/mcpRouter.ts` | The 3 MCP tools |
| `forge-app/src/services/` | `auditLedger*`, `teamworkGraph*`, `confluenceService`, `jiraService`, `seederService`, `backendClient`, `principal` |
| `forge-app/skills/ml-drift-forensics/SKILL.md` | The Rovo skill text |
| `forge-app/static/ui/src/` | React UI: `views/` (IssuePanelView, ProjectControlRoom, DashboardGadgetView), `components/` |
| `forge-app/test/` | Node tests (19) |

---

## 3. Accounts, sites and identifiers (no secrets here)

| Thing | Value / where |
|---|---|
| GitHub repo | `divyani-22/codegeist`, branch `claude/great-darwin-op0s7b` |
| Atlassian dev site | `one-atlas-bjlf.atlassian.net` (created with `forge site provision`; active until 2027-03-10) |
| Jira project for demos | "ML Incidents", key **MI** |
| Forge app ID | `68065da4-dde1-4f4d-9cc4-92ed095e0988` (not a secret; see the manifest rule in section 8) |
| Backend | Render, free plan, service `modelaudit-agent`, `https://modelaudit-agent.onrender.com` |
| Render environment variables | `ENVIRONMENT=production`, `FORGE_APP_ID`, `PUBLIC_BASE_URL`. `PUSH_FIT_FALLBACK` is no longer read and can be deleted. `PUSH_NOTIFICATIONS=true` only when push is turned on (README, "Turning on instant updates") |
| Forge environment in use | `development` only. **Production has never been deployed.** |

**What you need access to** (ask the project owner, Divyani, for each):
1. The GitHub repo (collaborator access).
2. The Atlassian dev site as an admin user (invite from `admin.atlassian.com`), so you can open Jira, Confluence and install the app.
3. **Render stays with the owner.** The workspace is a personal free one, which cannot add members. Ask Divyani for log lines or a redeploy when you need them, or run the backend locally for backend work (section 5 of the README covers local dev). You push to GitHub; the owner redeploys.
4. The Forge app itself. To run `forge deploy` or `forge install` for this app ID, your Atlassian account must be allowed to manage it. Check the Atlassian developer console for how to add a contributor. If that is not possible, the owner runs the Forge commands and you do everything else.

**Never ask for, paste, commit or share:** API tokens, passwords, `.env` files, the Forge Invocation Token. Use `forge login` interactively on your own machine.

---

## 4. What was done (history, in order)

1. **Built the project:** Forge app plus Python backend, tests, UI in Atlassian Design System style.
2. **Environment setup (Windows, PowerShell 5.1):** installed Node and the Forge CLI, logged in, created the dev site (`forge site provision`), created the Jira project (key MI), registered the app (`forge register`), deployed the backend on Render (free plan), deployed the Forge app to `development` and installed it on Jira and Confluence.
3. **Verified end to end on the real site:** assigned MI-3 to `@ModelAudit`; analysis showed health 60, 3 SLA breaches, cohort "Android 14 + zip_code NULL"; replied "Proceed with Option B for MI-3"; subtasks MI-6 and MI-7, the label `ml-remediation-planned`, a `.md` attachment and a changelog row on the Confluence Model Card all appeared. The seeder created 3 Model Cards and issues MI-3, MI-4, MI-5.
4. **Problems we hit and fixed:**
   - The user's ISP DNS refused `*.cdn.prod.atlassian-dev.net`, so the Custom UI showed "Handshake timeout". Fix: set Windows DNS to 1.1.1.1 and 8.8.8.8.
   - Confluence v1 page-create returns **410 Gone**. We use the v2 API.
   - Forge only forwards OAuth tokens to the backend if the **`endpoint` module itself** has an `auth` block. This is in the manifest now.
   - Atlassian's push-callback endpoint always answered 401. We turned push off (`pushNotifications: false`); Jira **polls** `GetTask`. The push code is still in the repo, tested and disabled. Dec 12: the likely cause was found in Atlassian's docs (missing `read:app-system-token` / `read:app-user-token` scopes, `ForgeToken` instead of `Bearer`, and trying several tokens). Fixed in code and manifest; still needs one live test, see README "Turning on instant updates".
   - Jira follow-up replies arrive without a task ID or issue key. The backend resolves the issue and resumes the waiting task.
5. **Phase B upgrades (pushed, deployed to development):**
   - Forge MCP server (`rovo:mcp`, 3 actions), the `ml-drift-forensics` skill, and a companion `rovo:agent` ("ModelAudit Advisor").
   - SHA-256 hash-chain audit ledger with a "Verify Integrity" button.
   - Teamwork Graph "Blast Radius & Owners" card (live data only if the graph really answers; otherwise labelled `jira-fallback`).
   - "ModelAudit Fleet Health" dashboard gadget.
   - "Platform Integrations Status" bar on the Control Room.
   - "Earlier incidents & decisions" card (Jira and Confluence history for the same model).
   - Valid Teamwork Graph scopes `read:graph:user:atlassian` and `read:graph:team:atlassian`.
6. **Latest state:** `forge lint` shows 0 errors and 1 warning (`app.rovo`, see section 7). The latest code was deployed to `development` and the app upgraded on Confluence (we saw "now the latest in Confluence"). **The Jira upgrade and the Render redeploy were not explicitly confirmed. Redo both (step 6.0).**

### Automated test status (run these before you push)
```powershell
cd agent-backend; .\.venv\Scripts\python -m pytest -q                 # 58 pass
cd forge-app; npm run build; npm test                                  # tsc + 19 node tests
cd forge-app\static\ui; npm run build                                  # tsc --noEmit + vite build
```
These tests use fakes. **None of them proves the live Atlassian behaviour.** That is what section 6 is for.

---

## 5. Local setup for a new machine (Windows, PowerShell)

Run one command at a time. Pasting several lines at once has merged commands before.

```powershell
git clone https://github.com/divyani-22/codegeist.git
cd codegeist
git checkout claude/great-darwin-op0s7b
```

Install **Node 22 LTS** (the CLI warns on other versions), Python 3.11+ and then the Forge CLI. The manifest needs a recent CLI (skills need 13.2.0 or newer, we validated against the schema in 16.1.0):

```powershell
npm install -g @forge/cli@latest
forge login
```

Install dependencies and build:

```powershell
cd forge-app
npm install
cd static\ui
npm install
npm run build
cd ..\..
```

Put the app ID in your **local** manifest (it is a commented placeholder in git, see rule 8.1):

```powershell
(Get-Content manifest.yml) -replace '^\s*# id: ari:cloud:ecosystem::app/REPLACE.*$','  id: ari:cloud:ecosystem::app/68065da4-dde1-4f4d-9cc4-92ed095e0988' | Set-Content manifest.yml
Get-Content manifest.yml -TotalCount 8
```

The `id:` line must sit at the same indent as `runtime:` under `app:`.

Deploy and install (needs access to the app, see section 3):

```powershell
$env:REMOTE_BASE_URL = "https://modelaudit-agent.onrender.com"
forge lint
forge deploy -e development --approve SYSTEM_USER_CHANGE_RULE --approve MAJOR_VERSION_RULE
forge install --upgrade -p Jira -s one-atlas-bjlf.atlassian.net -e development
forge install --upgrade -p Confluence -s one-atlas-bjlf.atlassian.net -e development
```

Run the UI locally without Atlassian (uses bundled fixtures):

```powershell
cd forge-app\static\ui
npm run dev
```
Open `http://localhost:5173/?view=panel`, `?view=project`, or `?view=gadget&seeded=1`.

---

## 6. THINGS YOU NEED TO DO: verification that is still left

Nobody has verified these on the real site yet. Work in this order. For each item write the result (PASS / FAIL + what you saw) in the table at the end of this section, and send failures to the project owner with screenshots and exact error text.

### 6.0 Get the site and backend to the latest code
- [ ] Render: open the `modelaudit-agent` service, confirm the latest commit of the branch is deployed (the "earlier incidents" feature lives in the backend). If not, **Manual Deploy**.
- [ ] Wake it up: open `https://modelaudit-agent.onrender.com/health` in a browser. On the free plan the first call takes about 50 seconds.
- [ ] Run section 5's deploy and both `forge install --upgrade` commands. Confirm both say the app is the latest.
- [ ] Hard-refresh Jira (Ctrl+Shift+R). If a panel shows "Handshake timeout", the DNS problem is back (set DNS to 1.1.1.1 / 8.8.8.8).
- [ ] After the deploy, check that the panel can still reach the backend. The lint output showed an `egress` change (`FETCH_BACKEND_SIDE` removed) that we do not fully understand. If "Run diagnostics" fails with a backend error, report it immediately.

### 6.1 Core workflow (re-verify, because the code changed)
- [ ] Open MI-3 -> **ModelAudit** panel -> **Run diagnostics**. Expect: health 60/100, 3 SLA breaches, root cause "Android 14 · zip_code null", Options A/B/C.
- [ ] Assign MI-4 (ChurnGuard, moderate drift) and MI-5 (CreditRank, healthy) to **ModelAudit**. MI-5 must say the model is healthy (no false alarm). MI-4 should show moderate APAC drift.
- [ ] Approve an option **from the panel** and, on another issue, **by typing a reply in the agent chat** ("Proceed with Option B"). Both must create subtasks, the label, an attachment and a new row at the top of the Model Card's "ModelAudit changelog" table.
- [ ] Try the ambiguous reply ("do something") on a waiting task. Expect it to ask again and stay in `input-required`.

### 6.2 Project page (never verified)
- [ ] Jira project sidebar -> **ModelAudit** (Control Room). Expect four KPI tiles, the model table with health bars and lozenges, and the **Inspect** drawer.
- [ ] **Seed Demo Workspace**: click twice. The second click must create no duplicates.
- [ ] **Upload CSV Check**: upload a `reference.csv` and a `production.csv` (columns `y_true`, `y_pred`, optional `y_score`, plus feature columns; max 2 MB each). Expect a full report. Also test a file over 2 MB and a file missing `y_true` (expect a clear error, not a crash).
- [ ] Use one **real public dataset** for the CSV test (for example a credit-card-fraud dataset split by time). This is for the demo video: judges score "not a hardcoded demo path".

### 6.3 New features (never verified on the real site)
- [ ] **Earlier incidents & decisions** card: after MI-3 has been approved, run MI-4 or MI-5 or re-run diagnostics on another FraudShield ticket. The card must list MI-3 with its decision lozenge and status. The agent message should contain "Context from your Jira history". If the card is empty with an error note, the Jira/Confluence search call failed: check Render logs.
- [ ] **Audit ledger**: on an issue with a report open **SLA & audit log** -> bottom section. It should show entries and the green `CHAIN VERIFIED · SHA-256` lozenge. Press **Verify Integrity**. Note: entries are written when the panel observes the agent state, so open the panel after an agent run.
- [ ] **Blast Radius & Owners**: expect the owner team from the Model Card and the assignee/reporter. The blue `TEAMWORK GRAPH` lozenge appears **only** if the graph really returned teams. On a fresh site we expect the Jira fallback with the text "Teamwork Graph: ...". Record exactly which message appears. If the lozenge never appears, the curated query shape may need fixing (see 7.4).
- [ ] **Platform Integrations Status** bar on the Control Room: four pillars with real probes. "Assignable Agent" must be Reachable, "Teamwork Graph API" shows the real probe result, the ledger shows the real entry count.
- [ ] **Dashboard gadget**: Jira -> Dashboards -> create or open a dashboard -> **Add gadget** -> "ModelAudit Fleet Health". Expect mean health ring, SLA breaches, open drift tickets and the model list with `CRITICAL DRIFT` / `MODERATE DRIFT` / `HEALTHY` lozenges and ticket links. Check it in a narrow (half-width) column: no scrollbars.
- [ ] **ModelAudit Advisor** (Rovo Chat): open Rovo Chat, pick **ModelAudit Advisor**, ask "Diagnose Jira issue MI-3", "What SLA does the FraudShield Model Card set?" and "Verify the audit ledger for MI-3". Confirm each tool call works and that it never claims to have changed anything.
- [ ] **MCP server**: find out how to connect the `ModelAudit MCP` server in Rovo Studio and, if possible, from an IDE client. Dec 12: the endpoint and steps are now taken from Atlassian's guide (README "Connect the MCP server") and the Control Room card shows the real app id. Still to do: try it once on the dev site.
- [ ] **Rovo not enabled**: on a site without Rovo, check the issue panel still works alone (Run diagnostics, approve A/B/C). Judges may test this way.

### 6.4 Production, sharing and a fresh-judge test (required for submission)
Everything so far runs on the **development** environment. Judges need a **sharing link**, which is tied to production.
- [ ] `forge deploy -e production` (same `--approve` flags if asked), then `forge install -e production -p Jira -s <site>` and the same for Confluence on a **second, clean test site** (not our dev site).
- [ ] In the Atlassian developer console follow "Start sharing your app" and create the **installation link**. Confirm which environment it installs (we believe production, not verified).
- [ ] Install from that link on the clean second site and run the "Judge Verification Guide" in `README.md` end to end, as a stranger would. Time it (target: under 3 minutes).
- [ ] Note anything a judge would trip over (cold start, missing seed step, unclear empty state) and fix it.
- [ ] Check what the install consent screen says about data egress to our backend and make sure the Devpost text discloses that the analysis runs on our Render backend (not on Atlassian infrastructure).

### 6.5 Verification results table (fill in)

| Item | Result (PASS/FAIL) | Notes / screenshot link | Who | Date |
|---|---|---|---|---|
| 6.0 backend + site on latest | | | | |
| 6.1 core workflow | | | | |
| 6.2 project page and CSV | | | | |
| 6.3 earlier incidents | | | | |
| 6.3 ledger | | | | |
| 6.3 blast radius | | | | |
| 6.3 integrations bar | | | | |
| 6.3 gadget | | | | |
| 6.3 Advisor + MCP | | | | |
| 6.4 production + sharing link | | | | |

---

## 7. AFTER VERIFICATION: roadmap and changes to make

Do these only after section 6 is mostly green, in this order. Items marked **(parallel)** can be done by a second person at the same time.

### 7.1 Make the demo reliable (highest priority)
- Keep the backend awake from the start of judging until results: either a paid always-on Render instance, or a free monitor (for example UptimeRobot) pinging `https://modelaudit-agent.onrender.com/health` every 5 minutes. Turn it on shortly before judging to stay inside Render's free monthly hours. The free plan sleeps and the first call takes about 50 seconds.
- Render free also has a **disk that is wiped on every restart**. The backend saves tasks to `tasks.json` in `DATA_DIR`, but that only survives restarts on a paid disk or an external database. Since Dec 12 the backend also saves every waiting or finished task on its Jira issue (issue property `modelaudit.task`) and rebuilds it after a restart when the panel, a panel approval or a chat reply for that issue arrives. Still lost: a task that was mid-analysis at the restart, and a Jira `GetTask` poll that names only a task id the restarted server has never seen. A Render persistent disk with `DATA_DIR` is now optional.
- Add a friendly "waking up, about a minute" message in the UI when the first backend call is slow.

### 7.2 `app.rovo` manifest field (deadline: 5 Jan 2027)
`forge lint` warns: "The `app.rovo` field is now required when using `rovo:skill` or `rovo:mcp` modules. Update your manifest before 5 Jan 2027 to avoid future deployment failures."
- The installed CLI schema (and every published `@forge/manifest` up to 13.10.0 and the 13.11 pre-release) **rejects** `app.rovo`, so adding a guessed block can break `forge lint` and `forge deploy`. **Do not guess.**
- Dec 12: the exact syntax is now in Atlassian's manifest reference (`tag` up to 8 characters, `description` up to 100, `keywords` together up to 50). A ready block is in README. 13.10.0 and 13.11.0-next.4 still reject it, so it is not in the manifest yet.
- Find the exact syntax in the Forge manifest reference (`developer.atlassian.com`, the `app` entry) or the Forge changelog, test it on a copy of the manifest with `forge lint`, then add it. Update the README note that currently says it is not set.
- Practical safety: get the production deploy and sharing link done **before 5 Jan 2027** so judges install a version that already exists.

### 7.3 Strengthen the Innovation and Impact story (parallel)
- Make "organizational memory" the headline: the incident card that shows what the team already decided about this model.
- Add one realistic public-dataset walkthrough to the README (see 6.2).
- Optional only if time allows: rank the remediation options using earlier outcomes. Keep it to recorded facts. **Never claim a past decision "worked"** unless Jira data says so.

### 7.4 Teamwork Graph (parallel, after reading the Forge docs)
- Dec 12: the curated query was fixed to the documented shape: `userId` is now an identity ARI (`ari:cloud:identity::user/<accountId>`, it was a bare account id), results are read from `edges { node { ... on AtlassianTeam { id displayName } } }` (it asked for `nodes` and `members.totalCount`, which the docs do not list), and the reporter is tried when the assignee (often the agent) has no teams. Still to do on the live site: create an Atlassian team with the demo reporter in it and check the blue lozenge appears. Original note: the curated query `atlassianUserInTeams` and its fields in `forge-app/src/services/teamworkGraphParser.ts` were a best guess. Check the real schema in the Forge Teamwork Graph docs, fix the query, and extend the unit tests.
- The brief allows only curated queries with `first` at most 25 and a valid operation name (`<prefix3+>_<op4+>`, for example `modelAudit_userTeams`). Do not use raw `cypherQuery`, and do not use `confluencePageOwners` or `confluencePageContributors` (known to return null nodes in Preview). The tests in `forge-app/test/teamworkGraph.test.ts` enforce this.
- Goal: get **one real live Teamwork Graph result** on camera. If the graph returns nothing on a fresh site, say so honestly in the video and keep the labelled fallback.

### 7.5 Demo video and Devpost text (parallel with 7.1 to 7.4)
A full draft (description, technology explanation, judge testing steps, disclosures, a timed video script and the production runbook) is in `docs/SUBMISSION.md`. Do not rewrite it from scratch: tick the "Claims to verify" table there as you go.

- Video: **under 5 minutes, public on YouTube**. Suggested ~4 min: problem in the first 20 seconds; the main flow (assign `@ModelAudit` -> diagnosis -> approve Option B -> subtasks and the Confluence changelog row); then about 30 seconds each for the earlier-incidents card, MCP/Advisor, Teamwork Graph, ledger, gadget. Use clean recording and captions.
- Devpost form: category (Apps for Software Teams), the three bonus prizes, the installation link, the explanation of the main technology requirement, and honest disclosures: polling instead of push, backend hosted outside Atlassian on Render, synthetic demo data.
- A draft lives in `docs/SUBMISSION.md`. Update it for the new features.

### 7.6 Polish checklist (last)
- First-run checklist or clear empty states on the project page ("Seed -> assign -> approve").
- Check every screen at narrow widths (420 px and 600 px) for overflow and console errors.
- Re-run all tests and `forge lint`, then deploy to production a final time and re-test the sharing link.
- **Freeze the code** a day before the deadline. After the freeze, no new features.

### 7.7 Things we decided NOT to do
- No more Forge modules or gadgets (each one is something that can break).
- No fake Teamwork Graph labels or fake "live" data.
- No Marketplace listing for this hackathon.

---

## 8. Rules and guidelines (important, please read)

1. **The manifest app ID is local-only.** In git, `forge-app/manifest.yml` has the app id as a commented placeholder. After every `git pull` the file is overwritten, so: `git checkout -- forge-app/manifest.yml`, `git pull`, then re-add the id with the one-liner in section 5. **Never `git stash`** for this. Never commit a manifest with a wrong or duplicated id, and check the indentation (`id:` must line up with `runtime:`).
2. **Secrets:** never put tokens, passwords, `.env` files, Atlassian API tokens or the Forge Invocation Token in code, commits, chat or Devpost. Use `forge login` interactively. If you set `$env:FORGE_EMAIL` / `$env:FORGE_API_TOKEN`, do it only for the current PowerShell window.
3. **After any scope or module change in `manifest.yml`** you must run `forge deploy` **with** `--approve SYSTEM_USER_CHANGE_RULE --approve MAJOR_VERSION_RULE` and then `forge install --upgrade` for **both** Jira and Confluence. Always set `$env:REMOTE_BASE_URL` first.
4. **PowerShell:** run one command at a time. Do not paste a multi-line block, it has merged commands before.
5. **Validate the manifest in full mode.** If you check it offline with `@forge/manifest`, call `validate(false)` from the folder containing `manifest.yml`. Passing a directory argument silently runs the weaker basic check. This once gave us a false "all good". `forge lint` is the real authority because part of the validation runs on Atlassian's servers.
6. **Git:** work on `claude/great-darwin-op0s7b` (or short-lived branches off it, merged back). Pull before you start and push often so two people do not edit the same file. Tell each other before touching `manifest.yml`, `forge-app/src/index.ts` or `agent-backend/app/a2a/orchestrator.py`, which are the hot files. Do not force-push. Do not rewrite history.
7. **Honesty rule:** the UI must never present fallback or synthetic data as live Atlassian data. This is a product rule, not just a style rule: judges test it.
8. **Backend CORS/DNS/network:** if the Custom UI shows "Handshake timeout", it is DNS (`*.cdn.prod.atlassian-dev.net` blocked by the ISP). Use 1.1.1.1 / 8.8.8.8.
9. **Do not remove the disabled push code** (`pushNotifications: false` in the manifest). It is tested and documented, and may be re-enabled later.
10. **Do not commit** `node_modules`, `dist/`, `_references/`, `.venv`, `.env`.
11. The **Render free plan** has no persistent disk and sleeps after about 15 minutes (see 7.1).
12. After any change, run the three test commands in section 4 before pushing.

---

## 9. Open questions (fill in as you learn)

| Question | Answer |
|---|---|
| Devpost submission deadline (with timezone) | _read it from the live page and write it here_ |
| Exact `app.rovo` syntax and limits | `tag` (max 8), `description` (max 100), `keywords` (max 50 total). Block in README. Not accepted by @forge/manifest 13.10.0 or 13.11.0-next.4 yet (Dec 12) |
| Real MCP endpoint and client setup steps | `https://mcp.atlassian.com/forge/<app-uuid>`, admin turns tools on under Connected apps; steps in README "Connect the MCP server" (Dec 12) |
| Which Forge environment the sharing link installs | |
| Why `egress: FETCH_BACKEND_SIDE` showed as "removed" in the lint output | |
| Whether the Teamwork Graph curated query returns data on a Standard+ trial site | |

---

## 10. Quick reference

- Judge-facing guide (kept up to date): `README.md`, section "Judge Verification Guide (Under 3 Minutes)".
- A2A task states: `working` -> `input-required` -> `completed` (or `failed`, `canceled`). The poll must show `working` before `input-required`.
- Decision labels the agent adds to Jira: `ml-rollback-approved`, `ml-remediation-planned`, `ml-monitor-accepted`.
- Health score: 5 pillars (35 / 25 / 20 / 10 / 10), every deduction is shown in the "SLA & audit log" tab.
- MCP tools: `get-model-diagnostics` (input `issueKey` or `modelName`), `get-model-card-sla` (`modelName`), `verify-audit-ledger` (`issueKey`).
- Dev site demo issues: MI-3 FraudShield (critical), MI-4 ChurnGuard (moderate), MI-5 CreditRank (healthy).
