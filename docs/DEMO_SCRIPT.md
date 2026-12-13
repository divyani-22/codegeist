# Demo video script (target 4:30, hard limit 5:00)

Record at 1080p, one take per beat, voice-over added after. Show the real product; if something only works in the preview, say "local preview" on screen. Never show a number you have not just seen on screen.

## Pre-flight (do before recording)
- [ ] App deployed with `scripts\setup.ps1 -Deploy`; backend awake (open `/health` once; the free tier sleeps).
- [ ] Project page → **Seed Demo Workspace** done; three Model Cards and three issues exist.
- [ ] Browser zoom 110%, light theme for the main take, one dark-theme cutaway.
- [ ] Close other tabs and notifications. Use a throwaway Atlassian site, not a work one.
- [ ] Run each beat once off-camera first. If the live site fails on a beat, record that beat from the local preview (`npm run dev`) and say "local preview" on screen.

## Shot list

| Time | Show | Say |
|---|---|---|
| 0:00–0:25 | A Jira bug "FraudShield precision dropped" next to the Confluence Model Card | A model degrades silently. The evidence is split between a ticket, a Model Card and a notebook nobody has open. |
| 0:25–0:50 | Project page, fleet health, then the seeded issues | ModelAudit is an assignable Rovo agent. One click seeds a demo workspace, and running it twice duplicates nothing. |
| 0:50–1:40 | Assign the FraudShield ticket to ModelAudit; status goes working → input-required; open the panel verdict | It read the Model Card's SLA limits, ran drift statistics and found the failing cohort, with the share of traffic and the share of excess errors on screen. No paid LLM: this is deterministic numpy and scipy. |
| 1:40–2:10 | Evidence tabs: Failing slices, Over time, Feature drift | The cohort, the day the problem started, and which features moved. Every number comes from the engine, nothing is invented. |
| 2:10–2:50 | Verdict card interval note; Evidence receipt; Run tamper drill | The precision drop has a 95% interval and says "not enough data" rather than guessing. The receipt fingerprints the inputs so anyone can replay the analysis. The audit ledger is a hash chain, and editing one entry is caught. |
| 2:50–3:30 | Approve a remediation; show the subtasks, the label and the Model Card changelog row | Nothing changes until a human approves. If the Model Card limits changed after the analysis, the approval is refused. |
| 3:30–3:55 | Run the CreditRank (healthy) scenario | It stays quiet on a healthy model: no false alarm. |
| 3:55–4:20 | CSV drawer with the real credit-card files, then "Check a fix" | The same engine on real public data. After a fix it only says "verified fixed" on the same baseline and thresholds. |
| 4:20–4:45 | Detector self-test card, then the repo's CI badge or gate summary | It tests itself on planted faults and reports its own misses. The same check runs as a CI gate before a release. |

## Claims to make, and not to make
- Say: "deterministic", "human approves every change", "the audit trail is tamper-evident", "the self-test uses synthetic faults we planted".
- Do not claim: that the app runs at scale, that accuracy on real incidents is proven, a hosted public replay (unless the Pages site is live and you show it), or the workflow validator and JQL search working unless you demonstrated them on the live site in this recording.
- The real credit-card demo uses a model built for the demo, with down-sampled negatives; say so if you show absolute precision.
- The Rovo agent runs on a backend we host outside Atlassian; say that once.

## After recording
Upload to YouTube or Vimeo as public or unlisted, paste the link into Devpost, and add the same link to the README. Then update `CLAIMS.md` (the "demo video" row moves from planned) and `docs/SUBMISSION.md`.
