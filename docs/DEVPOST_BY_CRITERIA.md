# Devpost text, written against the five judging criteria

Paste these into the description (or use them as the structure of the "what it does" part). Each paragraph makes only claims that `CLAIMS.md` backs. Items marked **(verify live)** must be checked on your site before you keep them.

## Technological Implementation
ModelAudit is a Forge app plus a FastAPI remote. The remote implements A2A 1.0 JSON-RPC and verifies the Forge Invocation Token against Atlassian's JWKS. The Forge side uses `rovo:agentConnector`, `rovo:agent`, `rovo:skill`, `rovo:mcp` and three actions, plus `jira:issuePanel`, `jira:projectPage`, `jira:dashboardGadget` and `confluence:globalSettings`. The analysis is deterministic: PSI, KS, Wasserstein, Chi-squared and Jensen-Shannon drift tests, a cohort slice miner with significance tests, and a transparent five-pillar health score. No paid LLM is used, so every result is reproducible. The detector is benchmarked on planted faults (synthetic: 180/180 flagged, 179/180 localized, 1/30 false alarms; real credit-card rows: 40/40, 40/40, 0/20). Those faults are planted by us, so they test the detector, not real-world accuracy.

## Design
The UI uses Atlassian Design System tokens, so it follows Jira's light and dark themes. One verdict card answers "how bad, why, how much" before any evidence. A three-step lifecycle strip shows where the incident is. The project page has summary tiles, a spotlight on the model that needs attention, and a dashboard gadget. The panel is keyboard operable and passes automated accessibility scans in light and dark (axe: no violations at desktop and phone widths). A no-install replay with recorded sample data is at https://divyani-22.github.io/codegeist/ .

## Potential Impact
ML teams lose hours rebuilding context when a model degrades. Assigning the ticket gives them the failing cohort, the SLA breaches against their own Model Card, what the team decided about this model before, and three remediation options, in minutes. Only after a person approves does it create Jira subtasks, a label, an attachment and a Model Card changelog row. The project page flags a model that breaches its limits while no open ticket mentions it, and a person presses Open incident. **(verify live)** For other teams: a CI gate (`python -m app.ml.gate`) answers "may this model ship?" from the same Model Card limits.

## Innovation
The ideas that are new here: a failing-cohort miner that scores error concentration and reports one clean root cause; a precision-drop interval that refuses a verdict on too little data; evidence receipts that fingerprint the inputs so anyone can replay the analysis; a SHA-256 audit ledger with a read-only tamper drill; refusing an approval if the Model Card limits changed after the analysis; and an "earlier incidents" card that reports recorded facts and never claims a past fix worked.

## Presentation
A 4:27 narrated, subtitled video (https://youtu.be/lHJ7qKaD6J8) walks through the problem, the architecture and the full flow in the real ModelAudit UI: diagnose, evidence, pause, approve, verify the ledger. Its demo footage is the public replay with recorded sample data, and it says so on screen. The README has diagrams and a recorded walkthrough GIF. `JUDGES.md` maps each criterion to files, and `CLAIMS.md` lists every claim with how it was checked, including the ones we could not verify. A live replay needs no install and no login.

## Bonus prizes (say only what you proved)
- **Best Agents:** an assignable `@ModelAudit` agent (A2A 1.0) that pauses for human approval, with a read-only Advisor agent. Proven by the live Jira round trip you ran.
- **Best app with Atlassian MCP:** a `rovo:mcp` module exposing three tools. Keep this claim at "exposes" unless `forge logs` showed a tool call. **(verify live)**
- **Best apps with Teamwork Graph:** curated Teamwork Graph queries with a labelled Jira fallback. Claim data from the graph only if the Blast Radius card says Teamwork Graph. **(verify live)**

## Testing instructions: add this line at the top
"The first run can take about a minute while our free backend wakes up. Later runs are fast." The rest is in `docs/SUBMISSION.md`, section 4.
