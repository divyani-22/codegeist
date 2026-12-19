<div align="center">

# 🔍 ModelAudit

### The assignable AI teammate for ML incidents

**Assign a Jira bug to `@ModelAudit`. It reads your Confluence Model Card, finds the exact failing cohort with real statistics, waits for a human decision, then files the follow-ups.**

![Atlassian Forge](https://img.shields.io/badge/Atlassian-Forge-0052CC?logo=atlassian&logoColor=white)
![Rovo Agent](https://img.shields.io/badge/Rovo-Agent%20%C2%B7%20A2A%201.0-6554C0)
![Forge MCP](https://img.shields.io/badge/Forge-MCP%20server-00875A)
![Teamwork Graph](https://img.shields.io/badge/Teamwork-Graph-FF8B00)
![No paid LLM](https://img.shields.io/badge/Paid%20LLM-none-36B37E)
![Human approval](https://img.shields.io/badge/Human-approval%20required-DE350B)

*Built for Atlassian Codegeist 2026 &middot; category: Apps for Software Teams*

<img src="docs/media/modelaudit-replay.gif" alt="ModelAudit issue panel: run diagnostics, findings, human approval, remediation recorded, audit ledger verified" width="640">

<sub>The real ModelAudit UI in its public replay build (recorded sample data, no Jira, no live agent): run diagnostics, read the findings, approve an option, then verify the audit ledger.</sub>

**[🎬 Watch the 4.5-minute demo video](https://youtu.be/lHJ7qKaD6J8)** &middot; **[▶ Try the no-install replay](https://divyani-22.github.io/codegeist/)** &middot; recorded sample data, not connected to Jira

[For judges](JUDGES.md) &middot; [What each claim rests on](CLAIMS.md) &middot; [Submission text](docs/SUBMISSION.md) &middot; [Deploy to your site](#deploy-to-a-real-jira-site)

Licensed under the [MIT License](LICENSE).

</div>

---

## 😩 The problem

A production model degrades. Someone files a Jira bug. Then an engineer hunts for the Confluence Model Card, writes an ad-hoc notebook, searches for the cohort that broke, argues rollback vs. hotfix, and files the follow-ups by hand. The evidence lives in three places and the team's memory of last time lives in none.

## 🗺️ The whole system on one page

<div align="center">

<img src="docs/media/modelaudit-architecture.png" alt="Hand-drawn diagram: an engineer assigns a Jira bug to the Rovo agent; the Forge app forwards a signed task to the Python backend, which reads the Confluence Model Card, runs the analysis, pauses at a human approval gate, then writes subtasks, a label and a changelog row back; every step is logged in a SHA-256 ledger" width="900">

<sub>One incident from start to finish. Nothing is written to Jira or Confluence until a person approves.</sub>

</div>

## ✨ What ModelAudit does

```mermaid
flowchart LR
  A([🐞 Jira bug<br/>assigned to ModelAudit]) --> B[📖 Reads the Confluence<br/>Model Card SLA]
  B --> C[📊 Runs drift + cohort<br/>slice analysis]
  C --> D{{⏸ input-required<br/>findings + 3 options}}
  D -->|👤 human approves| E[✅ Subtasks + labels<br/>+ report attached]
  E --> F[📝 Audit row added to<br/>the Model Card changelog]
  D -. no approval .-> G[🚫 Nothing is written]
  style A fill:#DEEBFF,stroke:#0052CC,color:#172B4D
  style D fill:#FFF0B3,stroke:#FF991F,color:#172B4D
  style E fill:#E3FCEF,stroke:#00875A,color:#172B4D
  style F fill:#E3FCEF,stroke:#00875A,color:#172B4D
  style G fill:#FFEBE6,stroke:#DE350B,color:#172B4D
```

| | Step | What happens |
|---|---|---|
| 1 | **`working`** | Reads the issue and the linked Confluence Model Card (SLA thresholds), then runs real statistical drift and cohort slice-failure analysis |
| 2 | **`input-required`** | Pauses with the quantified findings (health score, drifted features, the exact failing cohort, SLA breaches) and three remediation options |
| 3 | **`completed`** | After a human approves, creates the Jira subtasks, labels and diagnostic attachment, and appends an audit entry to the Model Card's changelog table |

> **No paid LLM is used anywhere.** All analysis is deterministic Python (`numpy`, `pandas`, `scipy`), so every result is reproducible and explainable.

## 🧠 What makes it more than a chatbot

| | |
|---|---|
| 🎯 **Finds the failing cohort** | One- and two-way slice mining with significance tests, scored by error concentration, so the answer is "Android 14 with a missing zip code: 14% of traffic, 90% of the excess errors", not "something drifted". |
| 🤝 **A human decides** | The agent stops at `input-required` with three options. Nothing is written to Jira or Confluence until a person approves, and a stale approval is refused. |
| 📏 **Honest about uncertainty** | The precision drop carries a 95% bootstrap interval. With too little data it says so instead of giving a verdict, and a healthy model gets no false alarm. |
| 🧠 **Remembers your team's history** | An "Earlier incidents &amp; decisions" card lists other issues and Confluence pages about the same model, the label applied then, and the days until the next incident. Recorded facts only; it never says a past fix worked. |
| 🔗 **Verifiable** | A SHA-256 audit ledger with a tamper drill, and evidence receipts that let anyone replay an analysis and get the same result. |
| 👀 **Flags unwatched breaches** | The project page highlights a model that breaches its Model Card limits while no open issue mentions it. A person presses **Open incident**; nothing opens automatically. |

**Judges:** start with [`JUDGES.md`](JUDGES.md) (criteria map, five-minute path, measured results and honest limits).

**Project documents:** [`CLAIMS.md`](CLAIMS.md) (what each claim rests on) · [`SKILL.md`](SKILL.md) (the MCP tools) · [`PRIVACY.md`](PRIVACY.md) · [`TERMS.md`](TERMS.md) · [`SECURITY.md`](SECURITY.md) · [`docs/SUBMISSION.md`](docs/SUBMISSION.md) (Devpost text) · [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) · [`docs/MARKETPLACE_LISTING.md`](docs/MARKETPLACE_LISTING.md).

## 🔄 One incident, end to end

```mermaid
sequenceDiagram
  autonumber
  actor Eng as 👤 Engineer
  participant J as Jira
  participant F as Forge app
  participant B as ModelAudit backend
  participant C as Confluence
  Eng->>J: Assign bug to @ModelAudit
  J->>F: A2A task (signed Forge token)
  F->>B: Forward task + OAuth token
  B->>C: Read Model Card (SLA thresholds)
  B->>B: Drift tests + cohort slice miner
  B-->>J: working, then input-required
  Note over B,J: Findings and 3 options.<br/>Nothing is changed yet.
  Eng->>J: "Proceed with Option B"
  B->>J: Create subtasks, label, attach report
  B->>C: Append changelog row
  B-->>J: completed
```

### 🚦 Task states

```mermaid
stateDiagram-v2
  [*] --> working: assigned or Run diagnostics
  working --> input_required: findings ready
  input_required --> input_required: Model Card changed, stale approval refused, nothing written
  input_required --> completed: human approves an option
  completed --> [*]
  state "input-required" as input_required
```

### 🧭 The three options a human chooses between

```mermaid
flowchart TB
  D{{Human decision}} --> R[⏪ Rollback<br/>revert to the last stable version]
  D --> P[🩹 Patch + retrain<br/>fix the failing cohort upstream]
  D --> M[👁 Accept + monitor<br/>log an SLA exception]
  R --> RO[Rollback subtask<br/>label ml-rollback-approved]
  P --> PO[Patch and retrain subtasks<br/>label ml-remediation-planned]
  M --> MO[Rationale recorded<br/>exception in the Model Card]
  RO & PO & MO --> L[(🔗 SHA-256 audit ledger<br/>+ Confluence changelog row)]
  style D fill:#FFF0B3,stroke:#FF991F,color:#172B4D
  style L fill:#EAE6FF,stroke:#6554C0,color:#172B4D
```

### 📐 How the health score is built

A transparent five-pillar formula. The report shows every deduction, so the number is never a black box.

```mermaid
pie showData title Health score weights (out of 100)
  "Performance" : 35
  "Drift stability" : 25
  "Data quality" : 20
  "Confidence calibration" : 10
  "Class balance" : 10
```

## 🧩 Platform coverage

| Module | What it gives the user | Prize track |
|---|---|---|
| `rovo:agentConnector` | Assign or `@mention` ModelAudit on a Jira issue (A2A 1.0) | Best Agents |
| `rovo:agent` + `rovo:skill` | ModelAudit Advisor in Rovo Chat, a reusable skill with three actions | Best Agents |
| `rovo:mcp` | A Forge MCP server exposing three read-only tools | Best app with Atlassian MCP |
| Teamwork Graph service | Owning teams and reviewers, labelled as Teamwork Graph only when the graph returns data | Best apps with Teamwork Graph |
| `jira:issuePanel` | Findings, evidence tabs, approval buttons, ledger | Apps for Software Teams |
| `jira:projectPage` | Fleet health, demo seeder, CSV upload check | Apps for Software Teams |
| `jira:dashboardGadget` | Fleet health on any dashboard | Apps for Software Teams |
| Forge KVS ledger | Tamper-evident SHA-256 hash chain of every event | Apps for Software Teams |
| Jira and Confluence extras | Searchable issue property, workflow validator, Model Card byline, ship-gate web trigger, Automation action, Teamwork Graph connector, page-update trigger. All tested and accepted by Forge's offline validator; **unverified until deployed** (details below) | Apps for Software Teams |

## 🛡️ Why you can trust it

- 👤 **Human in the loop.** Nothing is written to Jira or Confluence until a person approves an option.
- 🔗 **Tamper-evident audit ledger.** Each event is chained with SHA-256 and a **Verify Integrity** button recomputes the whole chain. It is tamper-*evident*, not tamper-proof; see the limits below.
- ⏱ **Stale-approval protection.** If the Model Card thresholds change after the analysis, the approval is refused and nothing is written.
- 🧪 **Evidence receipts.** Reports carry SHA-256 fingerprints of the data and thresholds, so a replay must reproduce the result.
- 📏 **Uncertainty is shown.** A 95% interval on the precision drop, and "not enough data" instead of a guess.
- 🧠 **Facts, not verdicts, about the past.** Earlier incidents list keys, labels, statuses and dates only; they never claim a past decision worked.
- 🎯 **Honest labels.** The Teamwork Graph label appears only when the graph actually returned data; otherwise the card says it is derived from Jira and the Model Card.

> The synthetic benchmark and the demo scenarios are data we planted ourselves. They test the detector, not real-world accuracy. See [`JUDGES.md`](JUDGES.md) and [`CLAIMS.md`](CLAIMS.md) for exactly what is tested and what is not yet confirmed on a live site.

## Architecture

The hand-drawn overview near the top of this page is also an editable file: [`docs/media/modelaudit-architecture.excalidraw`](docs/media/modelaudit-architecture.excalidraw) (open it at excalidraw.com). The detailed diagrams follow.

```mermaid
flowchart LR
  subgraph Jira["Jira / Confluence (Atlassian cloud)"]
    U[Engineer] -->|assign / @mention / Rovo chat| JI[Jira issue]
    JP[ModelAudit issue panel<br/>+ project page<br/>Custom UI]
    CM[(Confluence<br/>Model Cards)]
  end
  subgraph Forge["Forge app (Node 22)"]
    RES[Resolvers<br/>kvs: seed + cache]
    SEED[Seeder service]
    CONN["rovo:agentConnector<br/>A2A 1.0 JSON-RPC<br/>GetTask polling (push implemented, see below)"]
  end
  subgraph Remote["agent-backend (FastAPI, Docker)"]
    FIT[FIT JWT verifier<br/>Atlassian JWKS]
    A2A[A2A orchestrator<br/>working → input-required → completed]
    ML[ML engine<br/>PSI · KS · Wasserstein · Chi² · JS<br/>slice miner · 5-pillar health]
    ATL[Atlassian client<br/>Jira + Confluence REST]
  end
  JI -->|task| CONN -->|FIT + OAuth headers| FIT --> A2A --> ML
  A2A --> ATL -->|subtasks, labels, changelog| JI
  ATL --> CM
  JP -->|invoke| RES -->|invokeRemote| FIT
  SEED --> CM & JI
  CONN -. GetTask polling .-> A2A
```

### Platform pillars

```mermaid
flowchart TB
  subgraph Clients["Who calls ModelAudit"]
    ENG[Engineer assigns @ModelAudit]
    MCPC[Rovo Studio / Claude Code / Cursor]
    DASH[Jira dashboard]
  end
  subgraph Forge["Forge app"]
    AG[rovo:agentConnector<br/>Assignable agent, A2A 1.0]
    MCP[rovo:mcp ModelAudit MCP<br/>3 read-only actions]
    SK[rovo:skill ml-drift-forensics]
    GAD[jira:dashboardGadget<br/>Fleet Health]
    LED[(SHA-256 audit ledger<br/>Forge KVS)]
    TWG[Teamwork Graph service<br/>live or Jira fallback]
  end
  BE[agent-backend<br/>drift + slice engine]
  ENG --> AG --> BE
  MCPC --> MCP --> BE
  SK -. uses tools .-> MCP
  MCP --> LED
  DASH --> GAD --> BE
  AG --> LED
  TWG --> Panel[Issue panel: Blast Radius and Owners]
```

* The **assignment path** (Jira → connector → agent) and the **panel path** (UI → resolver → `invokeRemote` → agent) share one task store, so approving in a comment or in the panel produces the same result.
* The agent acts with the **forwarded Forge OAuth token** (`x-forge-oauth-user`, falling back to `x-forge-oauth-system`). Forge only forwards these tokens when the **endpoint module itself** has an `auth` block (`appUserToken` / `appSystemToken`); enabling them on the `remotes` entry alone is not enough. The cloud ID and API base URLs come from the signed invocation token, never from a request body. There are no credentials in the repo.

## Repository layout

```
agent-backend/   FastAPI service: A2A 1.0, FIT verification, ML engine, Jira/Confluence client (pytest suite)
forge-app/       Forge app: manifest.yml, resolvers, services, seeder (TypeScript)
  static/ui/     Custom UI (React 18 + Vite, Atlassian Design System tokens, no external assets)
scripts/         dev.ps1 / dev.sh one-command local dev; setup and claim checks
docs/            submission text, video script and captions, CI gate example, media
datasets/        synthetic scenarios and the public ULB credit-card sample
.github/         CI, security scan, the public replay (GitHub Pages), keep-warm
render.yaml      Render blueprint for the agent;  agent-backend/railway.json for Railway
```

## Local development (no Atlassian site needed)

Windows PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
```

macOS/Linux: `./scripts/dev.sh`. This starts the agent on `:8000` (with the auth bypass, which the server **refuses to enable unless `ENVIRONMENT=development`**) and the UI on `:5173`. Outside Jira the UI runs in *preview mode*: `?view=panel&issue=ML-1`, `?view=project`, `?view=confluence`. Preview data comes from the local agent, or from bundled fixtures generated by the same Python engine when it isn't running.

## Deploy to a real Jira site

The order matters: the Forge app ID is needed by the backend, and the backend URL is needed by the Forge app.

1. **Register** (writes `app.id` into `forge-app/manifest.yml`):
   ```powershell
   cd forge-app
   forge register
   ```
2. **Sync the app ID to the backend.** Copy the UUID from `app: id: ari:cloud:ecosystem::app/<UUID>`. The backend accepts the bare UUID or the whole ARI, as env var `FORGE_APP_ID` (alias `APP_ID`). It becomes the required `aud` claim of every invocation token; if it's wrong every call is rejected with 401.
3. **Deploy the backend** (needs a public HTTPS URL):
   * **Render:** New + → Blueprint → this repo (`render.yaml`). Set `FORGE_APP_ID` and `PUBLIC_BASE_URL` (your `https://….onrender.com`).
   * **Railway:** New project → this repo → root directory `agent-backend` (uses the `Dockerfile`). Variables: `ENVIRONMENT=production`, `FORGE_APP_ID`, `PUBLIC_BASE_URL`.
   * Check `https://<your-url>/health` and `/.well-known/agent-card.json`.
   * An always-on instance is best. On a free plan the service sleeps when idle, so the first call can take about a minute: the `Keep the backend warm` workflow in `.github/workflows/keep-warm.yml` pings `/health` every 10 minutes, and a free uptime monitor does the same. Task state is in memory by default (set `DATA_DIR` to a persistent disk to keep it across restarts; if you do, update `PRIVACY.md`).
4. **Build the UI, point the app at the backend, deploy, install on Jira *and* Confluence:**
   ```powershell
   cd forge-app\static\ui; npm install; npm run build; cd ..\..
   npm install
   $env:REMOTE_BASE_URL = "https://<your-backend-url>"
   forge lint
   forge deploy -e development
   forge install -e development --product jira --site <yoursite>.atlassian.net
   forge install -e development --product confluence --site <yoursite>.atlassian.net
   ```
   Both installs are required: the app reads and writes Confluence Model Cards, and Forge only allows product API calls where the app is installed. After any scope or manifest change, run `forge deploy` then `forge install --upgrade` for each product. For production use `-e production`.

`static/ui/dist` is a build artifact (git-ignored) that `forge deploy` packages, so build it first.

## 60-second judge guide

1. Open any Jira project → sidebar **ModelAudit** → **Seed Demo Workspace** → confirm. It creates three Confluence Model Cards (in a space it discovers that you can write to) and three Jira issues linked to them. Clicking it twice creates no duplicates.
2. Open **`[ML-ALERT] FraudShield v2.4 precision dropped 9.2% post-release`** and **assign it to ModelAudit** (or press *Run diagnostics* in the ModelAudit issue panel).
3. Within seconds the task is `INPUT REQUIRED`: health 60/100, root cause **Android 14 · zip_code null** (14.2% of traffic, explains 90% of excess errors), three SLA breaches against the Model Card, three options.
4. Reply `Proceed with Option B` in the conversation, or press **Patch & retrain** in the panel. Two subtasks, a label and an attachment appear on the issue, and a new row appears in the Model Card's *ModelAudit changelog* table.
5. Try `[ML-CHECK] CreditRank` (healthy: no false alarm) and `[ML-DRIFT] ChurnGuard` (moderate APAC covariate shift). **Upload CSV Check** on the project page runs the same engine on your own `reference.csv` / `production.csv` (`y_true`, `y_pred`, optional `y_score`). Add a `timestamp` (or `event_time`) column to `production.csv` (ISO 8601, UTC) to get an **Over time** tab: precision per day (or per hour when the data spans under 3 days), plus when the degradation began. The tab only appears when there are enough predicted positives per bucket to chart precision reliably (10+); the public fraud sample is too sparse per hour, so it has no timeline. The built-in demo scenarios are synthetic and carry a defect that starts on its release day.

## Two agents, two roles

| | **@ModelAudit** (`rovo:agentConnector`) | **ModelAudit Advisor** (`rovo:agent`) |
|---|---|---|
| Role | Assignable Jira teammate | Rovo Chat companion |
| Runs | Async Python forensics in `agent-backend`, pauses for a human decision, then creates subtasks, label, attachment and the Model Card changelog row | Read-only: explains evidence and checks the ledger, never changes anything |
| Built on | A2A 1.0 JSON-RPC | The reusable `rovo:skill` `ml-drift-forensics` and the shared `rovo:mcp` actions |

## Judge Verification Guide (Under 3 Minutes)

The issue panel works on its own, so you can verify everything even before Rovo is enabled.

1. **Install.** Use the app's sharing link on a Rovo-enabled site (a Standard+ trial, or a site made with `forge site provision`). Jira and Confluence both need the app installed.
2. **Seed.** In a Jira project open **ModelAudit** in the sidebar and click **Seed Demo Workspace**. It creates three Model Cards and three issues; clicking again duplicates nothing.
3. **Bonus track 1: Assignable agent.** Open the FraudShield issue and assign it to **ModelAudit** (or press *Run diagnostics* in the panel). It stops at `INPUT REQUIRED` with Options A / B / C. Reply `Proceed with Option B`, or press the button in the panel. Subtasks, a label, an attachment and a changelog row appear.
4. **Bonus track 2: Forge MCP.** In Rovo Chat pick **ModelAudit Advisor** and ask "Diagnose Jira issue MI-3". The same three tools (`get-model-diagnostics`, `get-model-card-sla`, `verify-audit-ledger`) are exposed by the **ModelAudit MCP** server for Rovo Studio or an IDE; take the endpoint and setup steps from the Forge docs (the Control Room card shows a placeholder pattern).
5. **Bonus track 3: Teamwork Graph.** In the issue panel open **Blast Radius & Owners**. A blue `TEAMWORK GRAPH` lozenge means the data came from the graph. If the graph returns nothing, the card says it was derived from Jira and shows why; it never labels fallback data as live.
6. **SHA-256 audit ledger.** Open *SLA & audit log*, press **Verify Integrity**, and look for `CHAIN VERIFIED · SHA-256`.
7. **Dashboard gadget.** On a Jira dashboard choose *Add gadget* and add **ModelAudit Fleet Health**.

Requirement: this manifest uses `rovo:agent.skills` and `rovo:skill.source`, which need `@forge/cli` 13.2.0 or newer (tested with the manifest schema bundled in CLI 16.1.0). Check with `forge --version`; update with `npm install -g @forge/cli@latest`.

### Ledger and platform limits

* The ledger chains `entryHash = SHA-256(index|timestamp|issueKey|actor|eventType|payloadHash|prevHash)` from a genesis hash of 64 zeros. It is tamper-**evident** (any edit, removal or reorder fails verification), not tamper-proof: someone with write access to the app's storage could rebuild a whole chain.
* Events come from state the Forge side observes, so an agent run nobody opens in the panel is recorded the next time it is viewed or when an MCP tool reads the issue state.
* The Teamwork Graph query is best-effort against a schema that is still evolving; the manifest declares `read:graph:user:atlassian` and `read:graph:team:atlassian`, both in the Teamwork Graph scope list shipped with `@forge/manifest` 13.10.0 (they may ask admins for org-wide read access).
* `app.rovo` (tag, description, keywords) is **not** in the manifest schema of any `@forge/manifest` release up to 13.10.0 (bundled in CLI 16.1.0): validation fails with "app should NOT have additional property 'rovo'". It is therefore not set, because it would block `forge lint` and `forge deploy`. Re-check it when Atlassian publishes the schema.

## What is real, and what is not

* The statistics are real: PSI, KS, Wasserstein, Chi², Jensen–Shannon, null-rate deltas, 1- and 2-way slice mining with binomial significance tests, and a transparent 5-pillar health score (35/25/20/10/10) with every deduction shown.
* The three demo scenarios use **seeded synthetic datasets**. The engine is general-purpose; real data goes in through the CSV upload.
* The agent is **not hosted on Atlassian**. Your Atlassian data is sent to the backend you deploy, so declare that egress in the Marketplace/Codegeist submission.
* **Polling, not push (a deliberate trade-off).** The manifest declares `pushNotifications: false`, so Jira polls `GetTask`. Push delivery is implemented and tested, but on the live site Atlassian's callback endpoint (`a2a.atlassian.com`) answered `401` to every credential we tried (system token, user token and the invocation token, under the `ForgeToken` scheme Jira requested), so it is switched off. The notes below describe how that code behaves. Confluence pages are created and updated through the v2 API, because the v1 create endpoint now returns `410 Gone`.
* Push callbacks (implemented, off by default): the agent sends them on blocking/terminal states, with the caller's registered credentials if given; otherwise the Forge OAuth token goes only to `atlassian.com` / `atlassian.net` hosts. The inbound invocation token is never forwarded. Webhook URLs must be public HTTPS (private, loopback and link-local targets are refused; set `PUSH_ALLOWED_HOSTS` to enforce a host allowlist).

## Real-data check (public dataset)

`datasets/real/ulb_creditcard/` holds `reference.csv` and `production.csv` built from the public ULB credit-card fraud dataset (day 1 vs day 2, nothing injected). Upload both in **Upload CSV Check** (Min precision `0.95`) to see the engine on real data: health 60/100, precision 0.975 to 0.879, and real feature drift. Negatives are down-sampled and the features are anonymised; read `datasets/real/ulb_creditcard/README.md` for the caveats and licence.

## Verify

```powershell
cd agent-backend; .\.venv\Scripts\python -m pytest -q       # statistics, protocol, receipts, benchmark guard
cd agent-backend; .\.venv\Scripts\python -m benchmarks.engine_benchmark 30   # planted faults vs healthy controls (synthetic)
cd forge-app; npm run build; npm test                          # tsc + node tests (ledger, CSV, MCP router, Teamwork Graph, replay guard)
cd forge-app\static\ui; npm run build                          # tsc --noEmit + vite build
python scripts\check_claims.py                                 # numbers in JUDGES.md must match the benchmark results
cd forge-app; forge lint                                       # needs `forge login` + `forge register`
```

Replay an evidence receipt against CSV files: `cd agent-backend; python -m app.ml.verify --help`. What each claim rests on is in [`CLAIMS.md`](CLAIMS.md).

## Release gate for CI

`python -m app.ml.gate --ref reference.csv --prod candidate.csv --name MyModel --version v2` runs the same engine against Model Card limits and exits 0 (ship), 1 (block) or 2 (inputs could not be analysed, never a silent pass). It can write a JSON result, a Markdown summary for the GitHub Actions job page, and an evidence receipt that `python -m app.ml.verify` replays. See `docs/ci-gate.example.yml`. This runs offline from a clone; it is not packaged or published anywhere.

<details>
<summary><b>Jira and Confluence extras: how each works and what is still unverified</b> (searchable issue property, workflow validator, Automation action, Teamwork Graph connector, page-update trigger, live refresh, ship-gate web trigger)</summary>

### Searchable in Jira and visible in Confluence

After each analysis the agent writes a small issue property, `modelaudit` (severity, health score, SLA breaches, incident kind, model, state, decision, a one-line cause), and the manifest indexes six of its fields so JQL can search them, for example `modelAuditSeverity = critical AND modelAuditHealth < 60` or `modelAuditState = "input-required"`. A Confluence byline on Model Card pages shows `ModelAudit: critical 41/100` from the latest analysis of that model; on other pages it stays a neutral "ModelAudit". The property is a summary written best-effort (a failed write is logged in the audit trail and never fails the task); it holds no data rows or personal data. Status: the property builder, the manifest-to-builder match, the byline logic and the endpoint are tested, and Forge's own manifest validator accepts the manifest (`cd forge-app && npm run validate:manifest`, offline). **Unverified until deployed:** that Jira indexes the aliases, and how the byline renders on a real site.

### Workflow validator: no "Done" without a decision

The manifest declares a Jira workflow validator, **ModelAudit decision recorded**. A Jira admin adds it to a transition (Project settings → Workflows → the transition → Validators). From then on, moving an ML incident issue through that transition is refused while its `modelaudit` property says the model is degraded and no remediation has been approved and run; the message tells the user what to do. Healthy models, completed remediations and issues without the property (everything unrelated) always pass. It **fails open**: if the property cannot be read the transition is allowed, because a broken validator should not freeze unrelated Jira work. The fail-closed check for releases is the CI gate below. Status: decision logic and manifest wiring tested, manifest accepted by Forge's offline validator; the behaviour inside a real workflow is **unverified until deployed**, including the exact payload Jira passes (the handler accepts the issue key or numeric id).

### Jira Automation action: stop a rule when a model may not ship

The custom action **Check ModelAudit ship gate** (`automation:actionProvider`) takes one input, the issue key (use the smart value `{{issue.key}}`). It applies the same rule as the CI gate: ship only when the latest diagnosis is healthy and the audit ledger is intact. When it blocks, or cannot decide, it returns an `errors` list, which per Atlassian's action contract stops the rule and shows the reason in the Audit Log; it fails closed. Add it to any rule, for example on a status transition. Status: the logic and manifest are tested and Forge's offline validator accepts the manifest; behaviour inside Automation is **unverified until deployed**. Two known gaps: Atlassian recommends `asUser()` for action calls while ModelAudit's issue reads use app permissions, and the docs list a configuration form (`config`) that this action does not provide, so Automation's default input form is expected to apply.

### Teamwork Graph connector: models in Rovo Search

The `graph:connector` module **ModelAudit** ingests every monitored model as an `atlassian:software-service` object (name, severity and health score in the description, tags for severity and incident kind, a link to the incident issue), so Rovo Search and Chat can answer "which of our models are critical right now?" alongside the rest of the work graph. It follows the shape Atlassian documents for apps whose data stays inside Atlassian: no auth provider and no admin form, so objects are visible workspace-wide (`ATLASSIAN_WORKSPACE`), and the capabilities block says so (`replicatesPermissions: false`, `syncFidelity: upsert`, full sync). When an admin connects it under Apps > Connected apps, the connection id is stored and the current fleet is ingested; an hourly scheduled trigger refreshes it, and disconnecting stops the sync (Atlassian deletes the data itself). Only summary fields are sent, never training rows. The agent serves the fleet at `GET /api/models` (one latest entry per model). Status: the object mapping, connection handling and failure paths are tested, and Forge's offline validator accepts the manifest; ingestion and Rovo Search behaviour are **unverified until deployed**. The connector icon points at a raw GitHub URL, which only works while that repository is public.

### Confluence page-update trigger: stale-diagnosis warning

When a Model Card page is edited (`avi:confluence:updated:page`), its thresholds or previous stable version may have changed, so the open incident's diagnosis can be stale. The trigger finds the latest incident for that model and leaves one short comment on it asking for a re-run. It never re-runs the analysis itself, comments at most once per 30 minutes per issue, ignores drafts, trashed pages, other pages and resolved incidents, and ignores edits made by the app itself (it appends changelog rows to Model Cards; Forge's `ignoreSelf` filter is Jira-only, so the code checks the payload's `selfGenerated` flag). If anything fails it posts nothing. Status: logic and manifest are tested; whether Confluence delivers the event and sets `selfGenerated` as documented is **unverified until deployed**.

### Live panel refresh

The issue panel subscribes to a Forge realtime channel (`modelaudit-issue-state`). When someone diagnoses or records a decision from the panel, the resolver publishes the new state name (nothing from the report) and every other open copy of the panel on that issue reloads through its own permissions. It is skipped while a panel's own action is running, and the existing 2-second poll while the agent is `working` stays as the fallback, so a realtime outage only means no live updates. Honest limits from Atlassian's docs: `publish` only works for functions invoked from the app frontend, so changes made from Rovo chat, a Jira comment or the CI gate do not push to the panel (they appear on the next load or poll), and a subscription only receives events from the same module on the same issue. Status: the publish and refresh-decision logic and the channel wiring are tested and the replay still passes the accessibility scan; delivery over the WebSocket is **unverified until deployed**.

### Ship gate as a Forge web trigger

The Forge app also declares a web trigger (`modelaudit-ship-gate`): `GET <trigger-url>?issue=MI-3` answers `200` (latest diagnosis healthy and audit ledger intact), `409` (blocked, with the reason), `400` (bad issue key) or `502` (could not decide; it fails closed). Create the URL after deploying with `forge webtrigger create` and keep it in your CI secrets: the URL is the credential. The logic is unit-tested; the trigger itself is **unverified until deployed** (`forge lint` needs a login and was not run).

</details>

## Troubleshooting

| Symptom | Check |
|---|---|
| Jira shows an error right after assigning | `forge logs`; backend `/health`; `FORGE_APP_ID` equals the manifest's app UUID; `REMOTE_BASE_URL` was set when you ran `forge deploy` |
| Backend log: `audience does not match` | `FORGE_APP_ID` mismatch (or you re-registered the app) |
| Agent finishes but Jira/Confluence writes say *Not applied* | User/system token not forwarded: redeploy and `forge install --upgrade` so the `auth` block takes effect |
| Seeder: `Create Model Card failed (410)` | Old code using the retired Confluence v1 create endpoint: pull the latest, `forge deploy`, then `forge install --upgrade` for both products |
| ModelAudit tab never finishes loading; browser console says `Handshake timeout` and the Network tab shows the `*.cdn.prod.atlassian-dev.net` request failing | Your DNS or network blocks Forge's CDN (some ISP resolvers answer `Query refused`). Check with `nslookup <that host>`; switch to a public resolver such as `1.1.1.1` |
| Agent session stays on *Thinking* | Free Render instance asleep (open `/health` first), or an old session from before a deploy (tasks are in memory): unassign and reassign the agent |
| Reply "Proceed with Option B" gives *could not identify a monitored model* | Backend older than the "resume waiting task" fix: redeploy the backend |
| Seeder: "no permission to add pages in any space" | Ask a space admin for *Add pages*, or create a space |
| Confluence calls fail with 401/403 | Installed on Confluence? `forge install --product confluence`, then `--upgrade` after scope changes |
