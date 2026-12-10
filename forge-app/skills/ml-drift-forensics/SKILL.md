---
name: ml-drift-forensics
description: Investigate a machine-learning incident in Jira using ModelAudit's tools. Reads the Confluence Model Card SLA, drift and cohort failure evidence, and the tamper-evident audit ledger, then explains the root cause and proposes remediation options for a human to approve.
allowed-tools: get-model-diagnostics get-model-card-sla verify-audit-ledger
---

# ML drift forensics

Use this skill when someone asks why a model got worse, whether a model breaches its SLA, or whether the
record of an ML incident can be trusted.

## Workflow

1. Identify the target: a Jira issue key (for example `MI-3`) or a model name (for example `FraudShield`).
2. Call `get-model-card-sla` with the model name to learn the thresholds the owning team agreed to
   (minimum precision, maximum PSI, maximum null rate), the owner, and the previous stable version.
3. Call `get-model-diagnostics` with the issue key (or the model name) to get the health score,
   the most drifted features, the worst failing cohort, and the SLA checks that failed.
4. Call `verify-audit-ledger` with the issue key when the user asks about history, approvals or integrity.
5. Summarise the evidence, then offer the options below. Never apply a remediation yourself.

## Reading the evidence

- **PSI (Population Stability Index)**: below 0.10 is stable, 0.10 to 0.20 is moderate drift,
  0.20 or more is critical drift. Compare against the Model Card's own maximum PSI, not only these defaults.
- **Null rate**: a feature whose null rate jumped (for example a field a new app version stopped sending) is
  usually an upstream data fault, not a model fault.
- **Cohort error concentration**: the share of the excess errors explained by one slice. When one cohort holds
  most of the excess errors, the cause is local (an OS version, a region, a missing field), and a
  targeted patch is usually better than a full rollback.
- **SLA breaches**: report each failed check with its observed value and its threshold.
- **Health score**: a 0 to 100 composite of precision, drift, nulls and cohort failures. It is a triage aid,
  not a verdict.

## Recommending a remediation

Offer these as options with the evidence for each, and ask the human to choose before anything changes:

- **Rollback** to the previous stable version: fastest, best when breaches are broad or the owner has no patch.
- **Patch and retrain**: best when one cohort or one feature explains most of the damage.
- **Monitor**: only when severity is low and no SLA check has failed.

Always ask for explicit human approval before recommending that anyone proceeds with a rollback or a patch.
If a tool returns `ok: false` or a message that data is missing, say so plainly instead of estimating.
