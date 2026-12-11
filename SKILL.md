# ModelAudit skill for coding agents

Use ModelAudit when a Jira issue reports a degraded ML model and you need the evidence before proposing a fix. The tools below are **read-only**: they never create, edit or transition anything. Writes (subtasks, labels, Model Card changelog) only happen in Jira after a human approves a remediation option.

The tools are served by the Forge app's `rovo:mcp` module. The endpoint pattern and how to register it are in `README.md`; confirm them against the Forge docs for your site.

## Tools

### `get-model-diagnostics`
Health score (0-100), most drifted features, the worst failing cohort and the failed SLA checks. Give `issueKey` (for example `ML-1`) or `modelName`.

### `get-model-card-sla`
SLA thresholds (minimum precision, maximum PSI, maximum null rate), owner and previous stable version, read from the model's Confluence Model Card. Give `modelName`.

### `verify-audit-ledger`
Checks the SHA-256 hash chain of an issue's audit ledger and returns whether it is intact, its length and the head hash. Give `issueKey`.

## How to use the answers

1. Call `get-model-card-sla` first so you know what "healthy" means for this model.
2. Call `get-model-diagnostics` and quote the numbers as returned. If it returns no data, say so; do not estimate.
3. Treat the precision-drop interval and the "not enough data" state as part of the answer: a drop whose interval includes zero is not confirmed.
4. Before relying on an incident's history, call `verify-audit-ledger`; a broken chain means entries were changed.

## Status

No recorded transcript of an external agent calling these tools exists yet. The tool handlers are covered by unit tests (`forge-app/test/mcpRouter.test.ts`); behaviour on a real Jira site is not yet verified.
