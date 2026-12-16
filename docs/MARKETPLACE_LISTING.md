# Marketplace listing kit (copy, assets and answers)

Everything here is draft text for the Marketplace vendor form. Check each field against the form's current limits before pasting; the limits below are my suggestions, not Atlassian's published numbers. Do not submit anything marked "needs deployed site" until you have seen it work.

**Tagline:** Find which cohort broke your ML model, with evidence you can replay.

## Short description
ModelAudit is an assignable Rovo agent for ML incidents. Give it a Jira ticket and it reads the linked Confluence Model Card, finds the failing cohort with real drift statistics, and asks you how to remediate. Nothing changes until a person approves.

## Full description
When a production model degrades, the evidence is split across a Jira bug, a Confluence Model Card and a notebook nobody has open. ModelAudit pulls it together.

**What it does**
- Reads the Model Card's SLA limits (minimum precision, maximum drift, maximum null rate) and compares them with production.
- Runs PSI, KS, Chi², Wasserstein and Jensen-Shannon drift tests and mines 1- and 2-way cohorts, so the root cause is one clear slice with its share of traffic and of excess errors.
- Shows when the problem started on a per-day timeline.
- Pauses with three remediation options. After approval it creates the Jira subtasks and labels, attaches the report and adds a row to the Model Card's changelog.

**Why you can trust the result**
- Deterministic statistics, no paid language model in the loop.
- A 95% interval on the precision drop, and a plain "not enough data" instead of a guess.
- A SHA-256 evidence receipt per report that anyone can replay, and a tamper-evident audit ledger.
- Approvals are refused if the Model Card limits changed after the analysis.
- A built-in detector self-test, plus an optional CI gate and a Jira workflow validator.

**Honest limits**
- The agent runs on a backend we host outside Atlassian (see Privacy). Analysis happens there.
- The demo scenarios are synthetic; a real credit-card example is included. The self-test measures the detector on faults we plant ourselves, not accuracy on your incidents.

## Feature bullets
1. Assign a bug to the agent; get the failing cohort and SLA breaches.
2. Human approval before any change to Jira or Confluence.
3. Evidence receipts and a hash-chained audit ledger.
4. Searchable incidents in JQL, a Model Card byline, an optional workflow validator, a Jira Automation action and a Teamwork Graph connector (needs deployed site: not yet confirmed on a live Atlassian site).
5. Works on uploaded CSVs for ad-hoc checks.

## Assets
| Asset | File | Note |
|---|---|---|
| Screenshot 1, verdict and options | `docs/marketplace/01-verdict.png` | Recorded sample data |
| Screenshot 2, failing cohorts | `docs/marketplace/02-failing-slices.png` | Recorded sample data |
| Screenshot 3, timeline and earlier incidents | `docs/marketplace/03-over-time.png` | Recorded sample data |
| Screenshot 4, SLA and audit log | `docs/marketplace/04-audit-ledger.png` | Recorded sample data |
| Screenshot 5, fleet overview | `docs/marketplace/05-fleet-overview.png` | Recorded sample data, cropped |
| Screenshot 6, dark theme | `docs/marketplace/06-verdict-dark.png` | Recorded sample data |
| Icon | `forge-app/resources/icons/modelaudit.svg` | Export to the size the form asks for |

These screenshots come from the public-replay build (recorded sample results, the preview bar hidden). Replace them with captures from your deployed site before submitting, and keep the caption "sample data".

## Links to fill in
- Privacy policy: `PRIVACY.md` in the repository (use its GitHub URL).
- Terms: `TERMS.md`. Security contact: `SECURITY.md`.
- Demo video: add after recording (`docs/DEMO_SCRIPT.md`).
- Support: the repository's issue tracker.

## Answers to expect in the data and security questionnaire
- Data leaves Atlassian: yes, to our backend (issue key, summary, Model Card thresholds, uploaded CSVs).
- Data stored: a task record and audit trail in the backend, and a small `modelaudit` issue property in Jira.
- LLM use: none; analysis is deterministic.
- Authentication: Forge Invocation Tokens verified against Atlassian's keys; Jira and Confluence calls use the Forge-forwarded OAuth token.
- Pricing: free.
Answer from `PRIVACY.md` and `SECURITY.md` and keep them in step; do not claim certifications the project does not have.
