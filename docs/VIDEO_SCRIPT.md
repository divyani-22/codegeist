# Demo video: spoken script and captions

Target **4:45** (hard limit 5:00; leave 15 seconds of margin). About 502 spoken words, which is slow on purpose: the rest is screen action and pauses. Record on a **fresh** issue, not one with duplicate subtasks.

**Why this order.** It follows the judging criteria: a clear problem and a live demo first (Presentation, Impact), the engine and the evidence (Technological Implementation), honesty about uncertainty and no false alarms (Innovation), a human gate with real Jira and Confluence changes (Impact), and proof of trust. The weakest or riskiest claims are conditional and marked.

`docs/media/modelaudit-demo.srt` has captions timed to this script. Timings are estimates: after recording, upload the SRT to YouTube (Subtitles, Upload file, With timing) and nudge any cue that drifts.

## Before you press record

- [ ] Latest build deployed and checked in Jira; backend awake (open `/health` a minute earlier).
- [ ] A **fresh** FraudShield issue (summary contains FraudShield), not yet diagnosed.
- [ ] The CreditRank issue and the Model Card page open in other tabs. Cookie banner dismissed. Browser zoom 110 to 125 percent. Notifications off.
- [ ] Not on screen: API tokens, the Render dashboard, account ids.
- [ ] Rehearse once with a stopwatch. If you run past 4:50, shorten the self-test beat first.

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00 to 0:25 | **Hook and promise.** Jira bug 'FraudShield precision dropped' next to the Model Card page | A model's precision fell. The ticket says so, and nobody knows why, which customers are hit, or what to do about it. In the next four minutes, ModelAudit will find the cause, ask a person to decide, make the changes in Jira and Confluence, and prove what it did. |
| 0:25 to 1:05 | **Assign and diagnose.** Assign the fresh issue to ModelAudit (or press Run diagnostics). Status: working, then input required. Open the verdict card. | I assign the bug to ModelAudit, an agent that lives in Jira. It reads the limits from the team's own Confluence Model Card, runs drift statistics, and stops with a verdict. Health sixty out of one hundred. Root cause: Android 14 with a missing zip code. That slice is fourteen percent of traffic and ninety percent of the excess errors. There is no paid language model here. It is deterministic, so the same data always gives the same answer. |
| 1:05 to 1:35 | **Evidence.** Evidence tabs: Failing slices, Over time, Feature drift | Every claim has evidence. Which cohort fails and how concentrated the errors are. The day the problem started. And which features moved. An engineer can check each number instead of trusting a chat answer. |
| 1:35 to 1:55 | **It does not cry wolf.** Show the interval note, then open the CreditRank (healthy) issue: 'No action needed' | It is also honest about uncertainty. The precision drop has a ninety-five percent interval, and with too little data it refuses to give a verdict. On a healthy model it stays quiet. CreditRank passes every limit, so there is no false alarm. |
| 1:55 to 2:15 | **Team memory.** Back on the FraudShield issue: Earlier incidents and decisions card | It also remembers. It searches Jira and Confluence for earlier incidents on this model, and shows what the team decided before and how many days passed until the next one. Facts only. It never claims an old fix worked. |
| 2:15 to 3:00 | **Human decides, then it acts.** Three options, pick Option B, press Approve. Then show: subtasks, label, attachment in Jira; the new row in the Model Card changelog in Confluence. | Now it pauses and asks me. Roll back, patch and retrain, or accept and monitor. Nothing changes until a person approves. If the Model Card limits changed after the analysis, the approval is refused. I choose Option B. Two subtasks, a label and the report appear in Jira, and a new row is added to the Confluence changelog. One decision, recorded with my name. |
| 3:00 to 3:30 | **Proof, not trust.** SLA and audit log tab: Verify Integrity, Run tamper drill; point at the Evidence receipt | Every step goes into a SHA-256 hash chain. Verify Integrity recomputes it, and the tamper drill shows one edited entry being caught. It is tamper-evident, not tamper-proof, and we say so. The evidence receipt fingerprints the inputs, so anyone can replay the analysis and get the same result. |
| 3:30 to 3:55 | **How it fits together.** Tab 6, the README. Scroll to the diagram under 'One incident, end to end' and use the expand icon so it fills the screen. Move the mouse along it: Jira, Forge app, backend, Confluence. | Here is how it fits together. In Jira, the Forge app adds the agent, the issue panel, the project page and the dashboard gadget. When you assign a bug, Jira calls our agent over the A2A protocol with a signed token. The agent runs on a small Python service we host. It reads the Model Card from Confluence, runs the statistics, and waits for approval. Only then does it write back to Jira and Confluence, using the token Atlassian forwards to it. |
| 3:55 to 4:15 | **Fleet view.** Project page tiles and spotlight; the Open incident button only if it worked on your site; then the dashboard gadget | On the project page, one glance shows fleet health. A model that breaches its limits with no open ticket is flagged, and a person decides whether to open an incident. The same view is a gadget for any Jira dashboard. |
| 4:15 to 4:35 | **It tests itself.** Detector self-test card, then the README benchmark table | We test the detector on faults we planted ourselves. One hundred eighty of one hundred eighty flagged, one seventy-nine located, and one false alarm in thirty healthy controls. These are synthetic faults, so this tests the detector, not real-world accuracy, and we say so. |
| 4:35 to 4:45 | **Close.** Architecture diagram, then the title card with the replay link | ModelAudit. A Rovo agent, Jira and Confluence, and a deterministic engine. A person approves every change, and every step is on the record. There is a no-install replay in the description. |

## Alternative for 3:30 to 3:55 (only if proven live)

| Time | On screen | Say |
|---|---|---|
| 3:30 to 3:55 | In Rovo Chat, open the ModelAudit Advisor and ask it to explain the evidence for this issue. | In Rovo Chat, the ModelAudit Advisor explains the same evidence, read-only. The same tools are exposed through our MCP server, so other agents can call them. It runs on a backend we host outside Atlassian. |

Use it only if `forge logs -e development --since 10m` showed a tool call right after you asked in Rovo Chat. Never say Rovo Chat ran a fresh analysis otherwise. If it did run, you can say so, and this alternative is a stronger beat for the Best Agents and MCP prizes than the CSV beat.

## Conditional lines

- **Teamwork Graph:** add "Owners and reviewers come from the Teamwork Graph" to the fleet beat only if the Blast Radius card says Teamwork Graph. Otherwise say "owners come from Jira and the Model Card".
- **Open incident:** show it only if you saw it work on your site.
- **Earlier incidents with a date gap:** show it only after the latest build is deployed.

## Never say

- That accuracy on real incidents is proven (the benchmarks use faults we planted).
- That it runs at scale.
- That the workflow validator or JQL search works, unless you showed it live.

## After recording

Upload as **public** on YouTube, add captions, put the link in Devpost and the README, then update `CLAIMS.md`.
