# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary: the **on-call ML engineer** handling a model-degradation incident in Jira. They are under time pressure and need the verdict, the cause and the decision in seconds; the supporting evidence (drift tables, cohort charts, SLA checks, audit trail) sits one click deeper.
Secondary: the engineering manager or model owner who approves remediation and later reviews the audit trail, and hackathon judges who install the app on a clean site and evaluate it in a few minutes.

## Product Purpose
ModelAudit is an assignable Rovo agent and a set of Jira surfaces for ML incidents. Assign a Jira bug to it and it reads the model's Confluence Model Card (SLA thresholds), runs deterministic statistical drift and failing-cohort analysis, pauses for a human decision (Rollback, Patch and retrain, Accept and monitor), and only after approval writes Jira subtasks, a label, an attachment and a Model Card changelog row. Success: an engineer goes from alert to an approved, audited decision without leaving Jira.

## Positioning
Deterministic, auditable forensics (PSI, KS, Wasserstein, Chi², Jensen-Shannon, slice mining, a transparent 5-pillar health score), no paid LLM, a human approval gate before any change, and a SHA-256 tamper-evident ledger. It acts inside the team's existing Jira and Confluence records rather than a separate monitoring tool.

## Operating Context
Runs as Forge Custom UI inside Jira: an issue panel (narrow, beside the issue), a project page ("Control Room"), a dashboard gadget (often half-width), and an admin page in Confluence. It must follow the Jira light or dark theme. The backend is a FastAPI service on a free Render plan that can take about a minute to wake.

## Capabilities and Constraints
- Surfaces: `jira:issuePanel`, `jira:projectPage`, `jira:dashboardGadget`, `confluence:globalSettings`; plus the `@ModelAudit` agent connector, the `ModelAudit Advisor` Rovo agent and a `rovo:mcp` server (3 read-only tools).
- Agent states: `working` -> `input-required` -> `completed` (or `failed`, `canceled`).
- No external fonts or assets may be loaded at runtime (Forge CSP). Everything ships in the bundle.
- Terminology: Model Card, SLA breach, health score, drift, cohort / slice, Option A/B/C, audit ledger, Teamwork Graph.

## Brand Commitments
Must look and behave like a first-party Atlassian feature: Atlassian Design System tokens, lozenges, buttons and type, light and dark mode following Jira. One signature moment is allowed: the diagnosis verdict.

## Evidence on Hand
- Three synthetic demo scenarios (FraudShield, ChurnGuard, CreditRank), clearly labelled synthetic.
- One real public dataset: ULB credit-card fraud, day 1 vs day 2 (`datasets/real/ulb_creditcard/`), with documented caveats.
- No customer testimonials, usage numbers or benchmarks exist. Do not invent any.

## Product Principles
1. Verdict first, evidence one click deeper.
2. A human decides; the UI never implies something changed before approval.
3. Honesty over polish: fallback or synthetic data is labelled, never presented as live.
4. Native to Jira: familiar patterns beat novelty.
5. Every number is explainable from the evidence tabs.

## Accessibility & Inclusion
WCAG 2.2 AA: keyboard-operable tabs, drawers and dialogs, visible focus, 4.5:1 text contrast in both themes, reduced-motion respected.
