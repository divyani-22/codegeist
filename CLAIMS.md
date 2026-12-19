# Claims and how each was checked

Tiers: **tested** (an automated test in this repo covers it), **seen-in-preview** (observed in the browser preview, not automated), **needs-deployed-site** (only a real Jira/Confluence site can confirm it; not verified), **planned** (not built).

| Claim | Tier | Evidence |
|---|---|---|
| Drift statistics (PSI, KS, Chi², Wasserstein, JS) are computed deterministically | tested | `agent-backend/tests/test_drift_engine.py` |
| The slice miner isolates the failing cohort and ranks it by error concentration | tested | `agent-backend/tests/test_slice_miner.py` |
| Per-day timeline with onset detection, and no plot when data is too sparse | tested | `agent-backend/tests/test_timeline.py` |
| The engine flags planted faults and stays quiet on healthy controls (synthetic, self-generated) | tested | `agent-backend/tests/test_benchmark.py` |
| On real credit-card rows, planted nulls and shifts are flagged and named, and random real splits do not raise alarms (faults are still planted by us) | tested | `agent-backend/tests/test_real_benchmark.py` |
| The CI gate exits 0 to ship, 1 to block, 2 on unreadable input, and writes a JSON result, Markdown summary and a receipt that the verify CLI accepts (the example workflow in `docs/` has not been run) | tested | `agent-backend/tests/test_gate.py` |
| CSV loading keeps the category "NA" instead of reading it as missing | tested | `agent-backend/tests/test_csvio.py` |
| The ship-gate decision ships only a healthy report with an intact ledger, blocks when no diagnosis exists, and fails closed with no internal error text; the manifest wires it to its handler | tested | `forge-app/test/shipGate.test.ts` |
| The ship-gate web trigger answers on a real Jira site | needs-deployed-site | `forge-app/manifest.yml` |
| The issue property is flat and small, is written after diagnosis and after approval, a failed write never fails the task, and the manifest indexes exactly the paths the builder emits with matching types | tested | `agent-backend/tests/test_badge.py` |
| The Confluence byline text, Model Card detection, fail-neutral behaviour and manifest wiring | tested | `forge-app/test/byline.test.ts` |
| Jira indexes the JQL aliases and the byline renders on a real Confluence site (the manifest passes Forge's offline validator only) | needs-deployed-site | `forge-app/manifest.yml` |
| The workflow validator blocks a degraded, undecided incident, passes healthy, completed and unrelated issues, fails open without leaking errors, and is wired in the manifest | tested | `forge-app/test/workflowValidator.test.ts` |
| The validator blocks a real Jira transition and Jira passes the issue key or id as assumed | needs-deployed-site | `forge-app/manifest.yml` |
| The Automation action returns no errors for a healthy model, an errors list for a blocked one, a usage error for a bad issue key, and fails closed without leaking errors | tested | `forge-app/test/automationAction.test.ts` |
| The action appears and runs inside Jira Automation (including without a custom config form) | needs-deployed-site | `forge-app/manifest.yml` |
| The graph connector maps a model to a documented software-service object with workspace permissions and summary-only data, handles create, update and delete, fails visibly on rejected objects and never leaks errors | tested | `forge-app/test/graphConnector.test.ts` |
| `GET /api/models` returns one latest entry per model and needs authentication | tested | `agent-backend/tests/test_badge.py` |
| The connector ingests into Teamwork Graph and the models appear in Rovo Search | needs-deployed-site | `forge-app/manifest.yml` |
| The page-updated trigger comments once (debounced) for an edited Model Card with an open incident, skips everything else and self-generated edits, and fails without comments or leaks | tested | `forge-app/test/pageUpdated.test.ts` |
| Confluence delivers the update event with the documented payload and `selfGenerated` flag | needs-deployed-site | `forge-app/manifest.yml` |
| Live refresh publishes only the state name, never fails a diagnosis or approval, ignores malformed events, skips while the panel is busy, and uses one channel on both sides | tested | `forge-app/test/realtime.test.ts` |
| Realtime events reach a second open panel in Jira | needs-deployed-site | `forge-app/src/index.ts` |
| The detector self-test endpoint runs the real engine on planted faults and is shipped in the Docker image | tested | `agent-backend/tests/test_selftest.py` |
| The replay's recorded self-test equals the committed benchmark result | tested | `forge-app/test/selftestFixture.test.ts` |
| Evidence receipts replay to the same result and reject edited data, thresholds or receipts | tested | `agent-backend/tests/test_receipt.py` |
| The precision-drop interval confirms real drops and refuses a verdict on too little data | tested | `agent-backend/tests/test_uncertainty.py` |
| Incidents are labelled data shift, performance regression, both or neither | tested | `agent-backend/tests/test_incident_kind.py` |
| The TypeScript report types match the Python schemas | tested | `agent-backend/tests/test_schema_parity.py` |
| SKILL.md lists exactly the MCP tools the manifest exposes, and says no external-agent transcript exists | tested | `agent-backend/tests/test_skill_doc.py` |
| MCP diagnostics include the precision-drop interval and incident kind | tested | `forge-app/test/mcpRouter.test.ts` |
| An approval is refused if the Model Card thresholds changed after the analysis, and nothing is written to Jira or Confluence | tested | `agent-backend/tests/test_stale_approval.py` |
| A fix is called verified only on the same reference data and thresholds with the SLA cleared; otherwise improved, not fixed, not comparable or inconclusive (REST endpoint plus a section in the CSV check drawer; not available in the public replay) | tested | `agent-backend/tests/test_verify_fix.py` |
| PRIVACY.md explains every Forge scope in the manifest; SECURITY.md has a reporting path and known limits | tested | `agent-backend/tests/test_policy_docs.py` |
| The verify-the-fix request is validated (required files, 4 MB combined cap, clamped names and thresholds) | tested | `forge-app/test/verifyFixRequest.test.ts` |
| Every agent call in the preview is guarded, so the replay build makes none | tested | `forge-app/test/replay.test.ts` |
| A security workflow runs CodeQL and dependency audits (the test checks workflow structure; the workflow was observed completing successfully on GitHub for commit a1aab90) | tested | `agent-backend/tests/test_security_workflow.py` |
| The health score equals the sum of its five listed pillars, including on extreme inputs | tested | `agent-backend/tests/test_health_breakdown.py` |
| The audit ledger detects changed, removed or reordered entries; the tamper drill never mutates stored data | tested | `forge-app/test/auditLedger.test.ts` |
| Ledger CSV export neutralises spreadsheet formulas | tested | `forge-app/test/csvExport.test.ts` |
| The public replay build makes no agent calls and labels itself as recorded samples | tested | `forge-app/test/replay.test.ts` |
| The agent verifies Forge Invocation Tokens and rejects bad ones | tested | `agent-backend/tests/test_fit_verifier.py` |
| The A2A task lifecycle runs working, input-required, completed | tested | `agent-backend/tests/test_a2a_lifecycle.py` |
| The UI renders the verdict, evidence tabs, tamper drill and receipt in light and dark | seen-in-preview | `forge-app/static/ui/src/components/Verdict.tsx` |
| An axe-core scan (WCAG 2.x A/AA, best-practice) of the issue panel (every tab), project page and gadget, light and dark, in the replay build reports no violations except page-level landmark rules the Jira host supplies; a planted violation makes it fail. Script: `npm run a11y` in `forge-app/static/ui`; the CI job (which runs it) completed successfully on GitHub for commit a1aab90, and the CSV drawer is not covered by the script | seen-in-preview | `forge-app/static/ui/scripts/a11y.mjs` |
| The ledger CSV download works inside the Jira iframe | needs-deployed-site | `forge-app/static/ui/src/components/LedgerPanel.tsx` |
| The assignable agent, MCP tools and panels work on a real Jira site | needs-deployed-site | `forge-app/manifest.yml` |
| A hosted public replay of the UI (recorded sample data, no Jira, no agent) is published by GitHub Pages at https://divyani-22.github.io/codegeist/ ; loaded in a real browser on 2026-12-15, no failed requests, and Run diagnostics returns the FraudShield sample | seen-in-preview | `.github/workflows/replay.yml` |
| A public demo video (4:27, narrated, subtitled) is on YouTube at https://youtu.be/lHJ7qKaD6J8 ; its demo footage is the public replay (recorded sample data), stated in the narration and an on-screen badge | seen-in-preview | `docs/SUBMISSION.md` |
| A Marketplace listing | planned | `SUBMISSION.md` |
| A model that breaches its SLA while no open issue mentions it is flagged, and the draft incident states only measured facts | tested | `forge-app/test/attention.test.ts` |
| The fleet view shows that flag and an Open incident button; pressing it in the replay updates the table, and the pages pass an axe scan in light and dark | seen-in-preview | `forge-app/static/ui/src/views/ProjectControlRoom.tsx` |
| The Open incident resolver creates (or reuses) a real Jira issue from a person's click, with no new scopes | needs-deployed-site | `forge-app/src/index.ts` |
| Earlier incidents state the date gap to the next incident on the model, with only dates and keys and no verdict on the decision | tested | `agent-backend/tests/test_precedent.py` |
| The date gap appears on the Earlier incidents card of a real Jira site | needs-deployed-site | `agent-backend/app/a2a/precedent.py` |
| The public replay opens on a landing page with a guided path and three sample incidents, shows neutral "Not connected in replay" status instead of warnings, and has no axe violations or horizontal overflow at 1280 and 390 px | seen-in-preview | `forge-app/static/ui/src/views/ReplayLanding.tsx` |
| The project page uses coloured summary tiles, a spotlight card for the lowest-health model and a two-column layout; no axe violations and no horizontal overflow in light and dark at 1360, 1000, 390 and 360 px (replay build) | seen-in-preview | `forge-app/static/ui/src/views/ProjectControlRoom.tsx` |
| The issue panel, empty states, integrations card and dashboard gadget share the coloured look (verdict tiles, lifecycle colours, fleet split bar); the replay shows the gadget framed at real size beside placeholder tiles; no axe violations and no horizontal overflow in light and dark at 1360, 390 and 360 px | seen-in-preview | `forge-app/static/ui/src/styles/app.css`, `forge-app/static/ui/src/views/DashboardGadgetView.tsx` |
| The video script and caption timings in docs/VIDEO_SCRIPT.md and docs/media/modelaudit-demo.srt are an earlier plan for a live recording; the published video follows its own narration and captions | planned | `docs/VIDEO_SCRIPT.md` |
