# Security

## Reporting a vulnerability

Open a private security advisory on this repository's GitHub Security tab, or, if that is unavailable, open an issue that says only that you have a security report and ask for a private channel. Do not post exploit details publicly.

## What is in place

- **Forge Invocation Token verification.** The agent requires a valid Forge invocation token on every API and A2A call: RS256 signature checked against Atlassian's keys, audience pinned to this app's id, expiry enforced. HS256 "algorithm confusion" tokens are rejected (`agent-backend/tests/test_fit_verifier.py`).
- **Human approval gate.** No write to Jira or Confluence happens before a person chooses a remediation option. A stale approval is refused when the Model Card thresholds changed after the analysis (`agent-backend/tests/test_stale_approval.py`).
- **Tamper-evident audit ledger.** SHA-256 hash chain per issue; changed, removed or reordered entries are detected, and a read-only tamper drill demonstrates it (`forge-app/test/auditLedger.test.ts`).
- **Push-notification SSRF guard.** Callback URLs are validated before the agent connects (`agent-backend/tests/test_a2a_lifecycle.py`).
- **Upload limits.** CSV endpoints enforce a size limit and a column limit.
- **CSV export hardening.** Ledger exports neutralise spreadsheet formulas (`forge-app/test/csvExport.test.ts`).
- **Secrets.** No tokens or keys are committed; the Forge app id in `manifest.yml` is a placeholder in the repository.

## Known limits

- The ledger is **tamper-evident, not tamper-proof**: anyone who can rewrite the whole stored chain consistently, or who controls the app's storage, can replace it. The evidence receipt is a reproducibility check, not a signature.
- No independent penetration test or third-party audit has been done.
- The demo agent runs on a free hosting tier; treat it as a demo host, not a hardened production service.
- Behaviour inside a real Jira site (permissions, the iframe sandbox, downloads) is not yet verified; see `CLAIMS.md`.
- Dependency scanning: a CI workflow runs CodeQL (Python, JavaScript/TypeScript) and `pip-audit` (clean at the time of writing, blocking). `npm audit` currently reports moderate and high findings in the Forge SDK's transitive dependencies (`@forge/bridge`, `@forge/api`, `@forge/kvs`: 9 in the app, 12 in the UI at the time of writing). Fixing them needs major SDK upgrades that are not verified here, so they are reported but not blocking. The workflow has not been observed running on GitHub yet.
