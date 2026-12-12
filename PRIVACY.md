# Privacy

ModelAudit analyses ML incidents. This page says what data it touches, where it goes and why each Forge permission exists. It describes the code in this repository; it is not a legal document.

## Where data goes

| Data | Where it is processed | Stored? |
|---|---|---|
| Jira issue summary and description (to find the model name) | Sent to the ModelAudit agent, hosted outside Atlassian (a FastAPI service; the demo uses a free-tier host) | In memory. Task state is written to disk only if the operator sets `DATA_DIR`; the provided Render blueprint does not set it |
| Confluence Model Card thresholds, owner, previous stable version | Read in the Forge app and sent to the agent | Cached in Forge storage |
| CSV files uploaded for a check | Sent to the agent and analysed in memory | Not stored by the agent. The result (aggregate statistics, cohort descriptions) is returned to the browser |
| Diagnostic report (statistics, failing-cohort descriptions, SLA results) | Produced by the agent | Cached in Forge storage; the issue's task record lives in agent memory |
| Audit ledger (event type, actor, timestamp, SHA-256 hashes) | Forge storage | Kept per issue, capped at 500 entries, no raw data values |
| Forge OAuth tokens forwarded to the agent | Used to call Jira and Confluence on the person's behalf | Memory only, never persisted or returned |

Cohort descriptions such as `os_version = Android 14` are derived from the feature names and values in the data you analyse. Do not analyse data whose column values you cannot share with the agent's host.

## What is not done

- No paid LLM is called. All analysis is deterministic Python (`numpy`, `pandas`, `scipy`).
- No third-party analytics or tracking.
- Nothing is written to Jira or Confluence until a person approves a remediation option.

## Retention

Forge storage entries stay until the app is uninstalled or the entries are deleted. The agent keeps task records in memory and loses them on restart (retention on disk applies only when `DATA_DIR` is set). A formal retention and deletion policy for a Marketplace listing is not written yet.

## Why each Forge scope exists

| Scope | Used for |
|---|---|
| `read:jira-work` | Reading the incident issue and finding earlier incidents about the same model |
| `write:jira-work` | After approval: creating subtasks, adding labels, comments and the diagnostic attachment. After each analysis: one small `modelaudit` issue property (severity, health score, SLA breaches, model name, state, one-line cause) so the issue is searchable in JQL |
| `read:jira-user` | Showing who approved a decision and recommending reviewers |
| `read:confluence-content.all` | Reading Model Card pages and related postmortems |
| `write:confluence-content` | After approval: appending a row to the Model Card changelog |
| `search:confluence` | Finding the Model Card and related pages by model name |
| `read:confluence-space.summary` | Resolving the space of a Model Card page |
| `read:space:confluence` | Reading space metadata for page lookups |
| `read:page:confluence` | Reading page content in the granular scope model |
| `write:page:confluence` | Updating a page in the granular scope model |
| `read:graph:user:atlassian` | Teamwork Graph reviewer recommendation (falls back to Jira when unreachable) |
| `read:graph:team:atlassian` | Teamwork Graph owning-team lookup (falls back to Jira when unreachable) |
| `read:pullrequest:bitbucket` | Bitbucket merge check: reads a pull request's title, description and source branch name to find a Jira issue key; nothing in Bitbucket is changed |
| `read:confluence-content.summary` | Page-updated trigger: receives the id, title and status of an edited page so a Model Card edit can be recognised; no page body is read by the trigger |
| `write:object:jira`, `read:object:jira`, `delete:object:jira` | Teamwork Graph connector (only after an admin connects it): writes one summary object per monitored model (model name, severity, health score, breach count, top cause, link to the incident) into Teamwork Graph, visible to everyone in the workspace; training data and CSV rows are never sent. Disconnecting removes the data |
| `storage:app` | The audit ledger and report cache in Forge storage |

If a scope is more than your organisation wants to grant, tell the maintainers; the write scopes are only exercised after a human approval.
