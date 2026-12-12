# Terms of use

These terms cover ModelAudit, the Forge app and its agent backend in this repository. They are written in plain language for a hackathon-stage project and are not legal advice; have them reviewed before commercial use.

## What you get
ModelAudit analyses machine-learning incident data you provide (Jira issues, Confluence Model Cards, and CSV files you upload) and reports drift, failing cohorts and SLA breaches. It changes Jira or Confluence only after a person approves a remediation in the app.

## As is
The software is provided "as is", without warranty of any kind. Its statistics are deterministic checks, not a guarantee that a model is safe or that a problem has been found. You remain responsible for decisions you make with its output.

## Acceptable use
Do not use ModelAudit to upload data you have no right to process, to attack or probe Atlassian or third-party services, or to bypass its approval step. Do not upload personal data you are not allowed to share; the analysis needs feature columns and prediction labels, not identities.

## Your data
The agent runs on a backend operated outside Atlassian. What it receives and keeps, and why each Forge permission is requested, is listed in `PRIVACY.md`. Security controls and known limits are in `SECURITY.md`.

## Availability
The backend may run on a free hosting tier and can be slow to wake or unavailable. Features that depend on it fail with a visible error rather than silently.

## Changes and ending
These terms may change; the version in this repository is the current one. You can stop using the app at any time by uninstalling it from your Atlassian site.

## Contact
Open an issue in the repository, or follow the private reporting path in `SECURITY.md` for security matters.
