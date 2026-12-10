# Codegeist 2026 submission kit

## One-line pitch
Assign a model-degradation Jira ticket to ModelAudit and it reads the Confluence Model Card, finds the exact failing cohort with real statistics, asks you how to remediate, then files the follow-ups and updates the Model Card.

## Devpost description (paste)
**Inspiration.** When a production ML model degrades, the evidence is split across Jira (the bug), Confluence (the Model Card with its SLA thresholds) and a notebook nobody has open. Engineers lose hours finding *which* cohort broke before they can decide between rollback and hotfix.

**What it does.** ModelAudit is an assignable Rovo agent connector (A2A 1.0). Assign it a ticket and it moves `working → input-required → completed`. It reads the linked Confluence Model Card, runs PSI / KS / Wasserstein / Chi² / Jensen–Shannon drift tests and a 1- and 2-way cohort slice miner, scores model health with a transparent 5-pillar formula, and pauses with three remediation options. After a human approves (in a comment, Rovo chat, or the issue panel), it creates the Jira subtasks and labels, attaches the diagnostic report, and appends an audit row to the Model Card's changelog table. A project page shows fleet health, seeds a demo workspace in one click, and runs the same engine on uploaded CSVs.

**How we built it.** Forge app (TypeScript, Custom UI on Atlassian Design System tokens, `@forge/kvs`) plus a FastAPI remote that verifies Forge Invocation Tokens against Atlassian's JWKS, implements A2A 1.0 JSON-RPC with GetTask polling (push-notification delivery is implemented and tested but disabled: Atlassian rejected every credential we tried on its callback), and acts with the forwarded Forge OAuth token. No paid LLM is used: all analysis is deterministic `numpy` / `pandas` / `scipy`.

**Challenges.** Keeping the Jira polling contract (an initial `working` task before any pause), explaining away overlapping cohorts so the root cause is one clean slice, and never forwarding credentials to caller-supplied webhook URLs.

**What's next.** Connect real inference-log sources, scheduled health checks, and per-model dataset mapping on the Model Card.

## Honest disclosures (include in the submission)
- The agent runs on a backend the team hosts, outside Atlassian; Jira/Confluence data sent to it is processed there.
- Jira reads the agent's result by polling `GetTask`; push-notification delivery is implemented and tested but switched off, because Atlassian's callback endpoint rejected every credential we tried.
- On a free hosting plan the backend sleeps when idle, so the first call after a quiet period can take about a minute.
- The three demo scenarios use seeded synthetic datasets; the engine itself is general and accepts real data via CSV upload.

## Demo video script (under 4:30)
| Time | Show | Say |
|---|---|---|
| 0:00–0:35 | Jira bug + Confluence Model Card side by side | Model degrades silently; the evidence lives in silos and takes hours to assemble. |
| 0:35–1:05 | Project page → **Seed Demo Workspace** | One click creates Model Cards and tickets; running it twice duplicates nothing. |
| 1:05–2:15 | Open the FraudShield ticket → assign to ModelAudit → `working` → `input-required` | It read the Model Card SLAs, ran real statistics, and found Android 14 + missing zip_code: 14.2% of traffic, 90% of excess errors. |
| 2:15–3:20 | Reply "Proceed with Option B"; show subtasks, label, Model Card changelog, panel tabs | A human approved; every action is audited. Same result from the issue panel button. |
| 3:20–4:15 | CreditRank (healthy, no false alarm); CSV upload; architecture diagram | A2A 1.0 over Forge Invocation Token verification, forwarded Forge OAuth for Jira and Confluence writes, zero LLM cost. |
