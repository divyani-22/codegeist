# Demo video: spoken script and captions
Target **4:15** (hard limit 5:00). About 370 spoken words. That is far below 150 words a minute on purpose: the rest of the time is screen action and pauses, so do not rush. This is the live-site version of `DEMO_SCRIPT.md`: record on a **fresh** issue, not the one with duplicate subtasks.
`docs/media/modelaudit-demo.srt` has captions timed to this script. The timings are estimates: after recording, upload the SRT to YouTube (Subtitles, Upload file, With timing) and nudge any cue that drifts, or let YouTube auto-sync from the plain text.
## Before you press record
- [ ] Deployed and checked on your site; backend awake (open `/health` a minute earlier).
- [ ] A fresh FraudShield issue that has not been diagnosed. Delete extra subtasks first.
- [ ] Model Card page open in a second tab. Browser zoom 110 to 125 percent. Notifications off.
- [ ] Hidden: API tokens, the Render dashboard, account ids.
- [ ] Do each beat once off camera.
## Script
| Time | On screen | Say |
|---|---|---|
| 0:00 to 0:20 | **Hook.** Jira bug + Confluence Model Card side by side | When a machine-learning model degrades, the evidence is scattered. The bug is in Jira, the thresholds are in a Confluence Model Card, and the analysis is in a notebook nobody has open. ModelAudit pulls it together, and a person stays in charge. |
| 0:20 to 0:40 | **Setup.** Project page, Seed Demo Workspace | ModelAudit is an assignable Rovo agent. One click seeds a demo workspace: three Model Cards and three linked Jira issues. Running it twice creates no duplicates. |
| 0:40 to 1:20 | **Diagnose.** Fresh FraudShield issue, assign to ModelAudit or press Run diagnostics; status working, then input required; open the verdict card | I assign this FraudShield bug to ModelAudit. It reads the SLA limits from the Model Card, runs drift statistics, and finds the failing cohort: Android 14 with a missing zip code. That is fourteen percent of traffic and ninety percent of the excess errors. There is no paid language model here. It is deterministic numpy and scipy, so the same data always gives the same answer. |
| 1:20 to 1:45 | **Memory.** Earlier incidents and decisions card | It also searches Jira and Confluence for earlier incidents on this model and shows what the team decided before. It reports facts only, and never claims an old fix worked. |
| 1:45 to 2:10 | **Evidence.** Evidence tabs: Failing slices, Over time, Feature drift | The tabs show the failing cohort, the day the problem started, and which features moved. Every number comes from the engine. |
| 2:10 to 2:40 | **Trust.** Interval note under the verdict, then Evidence receipt | The precision drop comes with a ninety-five percent interval, and with too little data it says so instead of guessing. The receipt fingerprints the inputs, so anyone can replay the analysis and get the same result. |
| 2:40 to 3:20 | **Approve.** Pick Option B, press Approve; show subtasks, label, attachment, Confluence changelog row | Now it pauses and asks me. Rollback, patch and retrain, or accept and monitor. Nothing changes until I approve. I choose Option B. Two subtasks, a label and the report appear in Jira, and a new row is added to the Model Card changelog. If the Model Card limits had changed after the analysis, this approval would be refused. |
| 3:20 to 3:45 | **Audit.** SLA and audit log tab: Verify Integrity, then Run tamper drill | Every step is chained with SHA-256. Verify Integrity recomputes the chain. In the tamper drill, one edited entry is caught. It is tamper-evident, not tamper-proof, and we say so. |
| 3:45 to 4:00 | **Platform.** Project page tiles and spotlight, dashboard gadget; add Advisor and MCP only if verified live | The project page and dashboard gadget show fleet health at a glance, and flag a model that breaches its limits with no open ticket. The agent runs on a backend we host outside Atlassian. |
| 4:00 to 4:15 | **Close.** Architecture diagram, repo link | ModelAudit is Forge, Jira, Confluence and Rovo, with a deterministic Python engine behind them. A person approves every change, and every step is on the record. |

## Only if you proved it live
- **Rovo Advisor and MCP:** only if `forge logs` showed a tool call. Then add at 3:45: "In Rovo Chat, the ModelAudit Advisor explains the same evidence, and the same tools are exposed through our MCP server." If not, leave it out. Never say Rovo Chat ran a fresh analysis unless a tool call is in the logs.
- **Teamwork Graph:** say "Teamwork Graph" only if the Blast Radius card says so. If it says it is derived from Jira, say that in one sentence.
- **Unwatched-breach flag and Open incident:** show only if you saw it work on the live site.

## Do not say
- That accuracy on real incidents is proven (the benchmarks use faults we planted).
- That it runs at scale.
- That the workflow validator or JQL search works, unless you showed it on the live site.

## After recording
Upload as **public** on YouTube, add captions, put the link in Devpost and the README, then update `CLAIMS.md` (demo video row).
