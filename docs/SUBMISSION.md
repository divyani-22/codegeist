# Codegeist 2026 submission kit

Everything to paste into Devpost, the video plan, the production runbook and the final checklist.
Items in **[brackets]** are placeholders for things only a person with the right login can supply.
Items marked **(verify)** describe behaviour that has not yet been confirmed on a live site; confirm each one, or delete the sentence, before submitting.

---

## 1. Form fields

| Field | Value |
|---|---|
| Project name | ModelAudit |
| Category | **Apps for Software Teams** |
| Bonus prizes | **Best Agents (Rovo / Assignable agents)**, **Best app with Atlassian MCP**, **Best apps with Teamwork Graph integration** |
| Not entering | Best Marketplace published app |
| Installation link | **[sharing link from the Developer Console, see section 5]** |
| Demo video | https://youtu.be/lHJ7qKaD6J8 (4:27, public; demo footage is the public replay) |
| No-install demo (extra "Try it out" link) | `https://divyani-22.github.io/codegeist/` (recorded sample data, not connected to Jira; say so in the label) |
| Source code | `https://github.com/divyani-22/codegeist` (branch `claude/great-darwin-op0s7b`) |
| Deadline | **[confirm on the Devpost page; not yet confirmed]** |

### One-line pitch
Assign a model-degradation Jira ticket to ModelAudit and it reads the Confluence Model Card, finds the exact failing cohort with real statistics, recalls what your team already decided about that model, asks you how to remediate, then files the follow-ups and updates the Model Card.

---

## 2. Devpost description (paste)

**Inspiration.** When a production ML model degrades, the evidence is split across Jira (the bug), Confluence (the Model Card with its SLA thresholds) and a notebook nobody has open. Worse, the team's memory is scattered too: last quarter's rollback, the postmortem page, who owns the model. Engineers lose hours rebuilding that context before they can choose between a rollback and a hotfix.

**What it does.** ModelAudit is an assignable Rovo agent for ML incidents.
1. **Assign a Jira ticket to `@ModelAudit`.** It reads the linked Confluence Model Card for the SLA thresholds, then runs real statistics: PSI, KS, Wasserstein, Chi-squared and Jensen-Shannon drift tests, null-rate deltas, and a one- and two-way cohort slice miner with significance tests. A transparent five-pillar health score shows every deduction.
2. **It recalls your team's history.** An "Earlier incidents & decisions" card lists other Jira issues and Confluence pages about the same model, with the decision label ModelAudit applied then and the issue's current status. It reports recorded facts only (including the number of days until the next incident on that model) and never claims a past decision "worked".
3. **It pauses for a human.** The task moves `working → input-required` and offers three options: rollback, schema patch and retrain, or accept and monitor. A person approves in the conversation, in Rovo chat, or with one click in the issue panel.
4. **Only then does it act.** It creates the Jira subtasks and labels, attaches the diagnostic report, and appends an audit row to the Model Card's changelog table.

Around the agent:
- **Forge MCP server** (`rovo:mcp`, "ModelAudit MCP") exposing three read-only tools: `get-model-diagnostics`, `get-model-card-sla`, `verify-audit-ledger`.
- **Reusable `rovo:skill`** (`ml-drift-forensics`) and a companion **`rovo:agent`** ("ModelAudit Advisor") so the same capability is available in Rovo Chat. The Advisor is read-only and never applies changes.
- **Tamper-evident audit ledger:** every diagnostic, breach, approval request, approval and remediation is chained with SHA-256, and a **Verify Integrity** button recomputes the chain.
- **Teamwork Graph "Blast Radius & Owners"** card: owning teams and recommended reviewers, labelled as Teamwork Graph data only when the graph actually returned it.
- **Dashboard gadget** ("ModelAudit Fleet Health"), a **project Control Room** with a one-click demo seeder, and a **CSV upload** that runs the same engine on your own data.
- **Unwatched-breach flag:** the project Control Room highlights a model that breaches its Model Card SLA while no open Jira issue mentions it, with an **Open incident** button. A person presses it; nothing is opened automatically. (verify on a live site)

What makes it trustworthy rather than a chatbot:
- **Uncertainty, not just a number.** The precision drop gets a bootstrap 95% interval and a verdict (confirmed, not confirmed, insufficient data), and incidents are labelled data shift, performance regression, both, or neither.
- **Evidence receipts.** Each report carries SHA-256 fingerprints of the reference data, production data and thresholds. Replaying the same inputs must reproduce the result, and edited data or thresholds are rejected.
- **Stale-approval protection.** If the Model Card thresholds change after the analysis, the approval is refused and nothing is written to Jira or Confluence.
- **Verify the fix.** Upload the post-fix data and it is compared on the same reference and thresholds: verified fixed, improved but not fixed, not fixed, not comparable, or inconclusive.
- **Tamper-evident audit ledger.** A SHA-256 hash chain with a read-only tamper drill and a formula-safe CSV export.
- **A detector self-test.** The real engine is run on planted faults and healthy controls: 180/180 faults flagged (<!--claim:faults_detected-->180/180<!--/claim-->), 179/180 localized to the planted cohort (<!--claim:faults_localized-->179/180<!--/claim-->), 1/30 false alarms on healthy controls (<!--claim:false_alarms-->1/30<!--/claim-->). These data are synthetic and generated by us; they test the detector, not real-world accuracy. A second benchmark plants faults into real credit-card rows from the public ULB data: <!--claim:real_faults_detected-->40/40<!--/claim--> flagged, <!--claim:real_faults_localized-->40/40<!--/claim--> localized, <!--claim:real_false_alarms-->0/20<!--/claim--> false alarms on random real splits. The faults are still planted by us, and writing that benchmark exposed and fixed a real false-alarm bug on rare-positive data.

Built into the Jira and Confluence surfaces (each unit-tested, none yet confirmed on a live site; see `CLAIMS.md`):
- **Searchable incidents.** Each analysis writes a small `modelaudit` issue property that the manifest indexes, so JQL such as `modelAuditSeverity = critical AND modelAuditHealth < 60` works once deployed, and a byline on Model Card pages shows the latest result.
- **Workflow validator.** A Jira admin can attach it to a transition so a degraded incident cannot move to Done until a remediation is approved and run. It fails open on read errors.
- **CI ship gate.** `python -m app.ml.gate` exits 0, 1 or 2 against Model Card limits and writes a Markdown summary and a replayable receipt; a Forge web trigger answers the same question for a Jira issue.

A project page shows fleet health and a per-day timeline, seeds a demo workspace in one click, and runs the same engine on uploaded CSVs. A ULB credit-card dataset demo uses real public data.

**How we built it.** A Forge app (TypeScript; Custom UI in React with Atlassian Design System tokens; `@forge/kvs`) plus a FastAPI remote. The remote verifies Forge Invocation Tokens against Atlassian's JWKS, implements A2A 1.0 JSON-RPC with `GetTask` polling, and acts with the forwarded Forge OAuth token. **No paid LLM is used anywhere:** all analysis is deterministic `numpy` / `pandas` / `scipy`, which makes every result reproducible and explainable.

**Challenges.** Meeting Jira's polling contract (an initial `working` task before any pause), making follow-up replies find the waiting task when Jira sends them with no task or issue id, explaining overlapping cohorts as one clean root-cause slice, moving Confluence writes to the v2 API when the v1 create endpoint started returning `410 Gone`, and never forwarding credentials to caller-supplied webhook URLs.

**What we learned.** Forge only forwards OAuth tokens to a remote when the endpoint module itself asks for them, and the Teamwork Graph needs curated, named queries and careful handling of HTTP-200 responses that carry GraphQL errors.

**What's next.** Connect real inference-log sources, scheduled health checks, per-model dataset mapping on the Model Card, and ranking remediation options using the outcomes of earlier incidents.

---

## 3. "How the project meets the main technology requirement" (paste)

ModelAudit is built on Atlassian Forge and integrates with Jira, Confluence, Rovo and the Teamwork Graph:

- **Jira:** `jira:issuePanel`, `jira:projectPage` and `jira:dashboardGadget` modules (Custom UI); the agent creates subtasks, labels and attachments through the Jira REST API using the forwarded Forge OAuth token.
- **Confluence:** reads Model Card pages for SLA thresholds and appends rows to their changelog table (v2 API); `confluence:globalSettings` lets the app install on Confluence.
- **Rovo (Best Agents):** a `rovo:agentConnector` (`@ModelAudit`, A2A 1.0) that Jira can assign work to, a `rovo:agent` (ModelAudit Advisor), and a reusable `rovo:skill` plus three `action` modules other agents can call as tools.
- **Forge MCP (Best app with Atlassian MCP):** a `rovo:mcp` module exposing the three actions as MCP tools.
- **Teamwork Graph (Best apps with Teamwork Graph):** `api.asUser().requestTeamworkGraph` with curated, named queries and the `read:graph:user:atlassian` / `read:graph:team:atlassian` scopes, with a clearly labelled Jira fallback when the graph returns nothing.
- **Forge storage:** `@forge/kvs` holds the SHA-256 audit ledger and short-lived caches.

---

## 4. Testing instructions for judges (paste into the access field)

> **Install:** use the installation link above on a Jira + Confluence site (a Rovo-enabled Standard trial, or a developer site from `forge site provision`). Install on **both** Jira and Confluence.
>
> **Note:** the analysis runs on our own backend. On the free hosting plan it sleeps when idle, so the very first request after a quiet period can take about a minute; later requests are fast.
>
> 1. In a Jira project open **ModelAudit** in the sidebar and click **Seed Demo Workspace**. It creates three Confluence Model Cards and three Jira issues (running it again duplicates nothing).
> 2. Open the FraudShield issue. In the **ModelAudit** issue panel press **Run diagnostics** (or assign the issue to **ModelAudit**). Within about a minute it stops at *Input required* with health 60/100, three SLA breaches and the failing cohort *Android 14 and zip_code NULL*. This works even if Rovo is not enabled.
> 3. Approve **Option B** in the panel, or reply `Proceed with Option B` in the agent conversation. Two subtasks, a label and an attachment appear, and a new row appears in the Model Card's *ModelAudit changelog* table.
> 4. Open the panel's **SLA & audit log** tab, press **Verify Integrity**, and look for *Chain verified · SHA-256*.
> 5. Check **Earlier incidents & decisions** and **Blast Radius & Owners** in the panel.
> 6. Try the CreditRank issue (a healthy model: no false alarm) and **Upload CSV Check** on the project page.
> 7. **Bonus tracks:** in Rovo Chat pick **ModelAudit Advisor** and ask "Diagnose Jira issue MI-3"; the same tools are exposed by the **ModelAudit MCP** server. Add **ModelAudit Fleet Health** from a dashboard's *Add gadget* picker.

---

## 5. Honest disclosures (include in the submission)

- The agent runs on a backend the team hosts (Render), outside Atlassian. Jira and Confluence data sent to it is processed there, and the install consent screen will show the egress.
- Jira reads the agent's result by polling `GetTask`. Push-notification delivery is implemented and tested but switched off, because Atlassian's callback endpoint rejected every credential we tried.
- On a free hosting plan the backend sleeps when idle, so the first call after a quiet period can take about a minute. Tasks are held in memory, so a restart loses in-flight tasks.
- The three demo scenarios use seeded synthetic datasets. The engine itself is general and accepts real data through the CSV upload.
- The Teamwork Graph card shows the Teamwork Graph label only when the graph returned data; otherwise it says it is derived from Jira and the Model Card.
- The detector benchmarks use faults we planted ourselves (synthetic, plus real credit-card rows from the public ULB dataset); they are not a claim about accuracy on real incidents.
- The UI, engine and workflows were exercised in a local browser preview and automated tests. Behaviour is not verified inside a real Jira or Confluence site beyond what CLAIMS.md marks as tested.
- Receipts replay from the same loaded data; CSV re-parsing can change dtypes (for example leading zeros), which is a documented limit.
- Known dependency advisories are transitive through the Forge SDKs and are listed in SECURITY.md.
- The audit ledger is tamper-**evident**, not tamper-proof: anyone with write access to the app's storage could rebuild a whole chain.

---

## 6. Demo video (under 5 minutes, public on YouTube)

Target length **4:15**. Record at 1080p, narrate over a clean screen recording, add captions. Zoom the browser to 110-125% so text is readable.

| Time | Show | Say |
|---|---|---|
| 0:00-0:25 | Jira bug and the Confluence Model Card side by side | When an ML model degrades, the evidence is split across Jira, Confluence and a notebook nobody has open, and the team's memory of what they did last time is scattered too. |
| 0:25-0:50 | Project page: **Seed Demo Workspace** | One click creates Model Cards and tickets. Running it twice duplicates nothing. |
| 0:50-1:50 | FraudShield issue: assign to **ModelAudit**, status goes *working* then *input required* | It read the Model Card's SLA thresholds, ran real statistics, and found Android 14 with a missing zip code: 14.2% of traffic and 90% of the excess errors. |
| 1:50-2:15 | Panel card **Earlier incidents & decisions** | It also searched Jira and Confluence for earlier incidents on this model and shows what the team decided before. |
| 2:15-3:00 | Reply `Proceed with Option B`; show the subtasks, label, attachment, and the changelog row in Confluence | A human approved. Only then did it act, and every step is audited. The same approval works from the panel button, with no Rovo setup needed. |
| 3:00-3:30 | Panel **SLA & audit log** tab: **Verify Integrity** | Each event is chained with SHA-256. Change one byte and verification fails. |
| 3:30-3:55 | Rovo Chat: **ModelAudit Advisor** ("Diagnose Jira issue MI-3"); mention the MCP server | The same capability is exposed as a reusable Rovo skill and as MCP tools other agents and IDEs can call. |
| 3:55-4:10 | **Blast Radius & Owners** and the dashboard gadget | Owners and reviewers from Jira and the Teamwork Graph, and a fleet view for any dashboard. |
| 4:10-4:15 | Architecture diagram, repo link | Forge plus a deterministic Python engine. No paid LLM. |

**Shots to capture before recording:** a clean site (delete extra subtasks first), MI-3 not yet approved, the Model Card page open in a second tab, and the backend awake (open `/health` a minute earlier).
**Do not show:** API tokens, the Render dashboard environment variables, or the raw account id.
If the Teamwork Graph returns no teams on your site, say so plainly in one sentence and show the labelled fallback rather than hiding it.

---

## 7. Production runbook (owner runs these; needs the Forge login)

Run one command at a time in PowerShell, from the `forge-app` folder, with the app id in the local manifest (see `handover.md` section 5).

1. Make sure the backend on Render is on the latest commit and awake (`https://modelaudit-agent.onrender.com/health`).
2. Build the UI: `cd static\ui; npm run build; cd ..\..`
3. Set the remote URL and lint:

```powershell
$env:REMOTE_BASE_URL = "https://modelaudit-agent.onrender.com"
forge lint
```

4. Deploy to production (add the `--approve` flags the CLI asks for):

```powershell
forge deploy -e production --approve SYSTEM_USER_CHANGE_RULE --approve MAJOR_VERSION_RULE
```

5. In the Atlassian Developer Console open the app, go to **Distribution**, and follow **Start sharing your app** to create the installation link. Fill in what it asks. **(verify which environment the link installs; we believe production)**
6. On a **second, clean test site** (not the dev site) open the installation link and install on **Jira and Confluence**.
7. On that site run section 4 above start to finish, with a stopwatch. Target: under 3 minutes after install.
8. Fix anything that trips you, redeploy to production, and re-test the link.

---

## 8. Claims to verify before submitting

Each item is described in this document as working but was not confirmed on a live site when this was written. Tick, or edit the text.

| Claim | Verified? |
|---|---|
| Earlier incidents card lists real earlier issues and pages |  |
| Ledger shows *Chain verified* and **Verify Integrity** works |  |
| Blast Radius card shows the right owner; Teamwork Graph label only when live |  |
| ModelAudit Advisor answers the three prompts in Rovo Chat |  |
| MCP server can be connected and its three tools called |  |
| Fleet Health gadget can be added to a dashboard |  |
| CSV upload works on a real public dataset |  |
| Production install via the sharing link works on a clean site |  |
| `app.rovo` added to the manifest (required before 5 Jan 2027) |  |

---

## 9. Final checklist

- [ ] Deadline confirmed and written at the top of this file.
- [ ] Code frozen one day before the deadline; tests pass (`pytest`, `npm test`, UI build) and `forge lint` has no errors.
- [ ] Production deployed; installation link tested on a clean site.
- [ ] Backend kept awake for judging (paid instance, or a free monitor pinging `/health` every 5 minutes).
- [ ] Video public on YouTube, under 5 minutes, link tested while logged out.
- [ ] Devpost form complete: category, three bonus prizes, link, video, repo, description, technology explanation, testing instructions, disclosures.
- [ ] No tokens, passwords or `.env` files in the repo.

## Evidence for judges
`JUDGES.md` maps each criterion to evidence and a five-minute path; `CLAIMS.md` tiers every claim (tested, seen-in-preview, needs-deployed-site, planned); `SKILL.md` documents the MCP tools; `PRIVACY.md` explains every Forge scope; `SECURITY.md` lists controls and known limits. CI checks that the numbers quoted here and in JUDGES.md match the benchmark output.
