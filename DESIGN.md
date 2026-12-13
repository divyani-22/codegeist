# Design

ModelAudit's UI is a first-party-looking Atlassian surface with one signature moment. Product truth lives in `PRODUCT.md`.

## World
- **Mode:** Operate. The tool disappears into the incident; familiarity is a feature.
- **System:** Atlassian Design System tokens by their real names (`--ds-*`, from `@atlaskit/tokens`), in `forge-app/static/ui/src/styles/ads-tokens.css`.
- **Theme:** follows Jira. `view.theme.enable()` injects Atlassian's theme CSS and sets `html[data-color-mode]`; our file only holds the light and dark fallback values for local preview. Preview: `?theme=light|dark`.
- **Rule:** components never use a hex colour. Text on tinted surfaces uses `--ds-text-subtle` or stronger (subtlest falls below 4.5:1 on danger in light mode). Chart colours (`--ds-chart-*`) are for marks, never for text (`healthText()` exists for that).

## Type
Atlassian type tokens (`--ds-font-heading-*`, `--ds-font-body*`, `--ds-font-metric-*`). Atlassian Sans is not loaded in the iframe (Forge CSP); the token stack falls back to the platform UI face. Numbers are tabular. Monospace only for code, column names and cohort predicates in tables.

## Shape and depth
Refreshed ADS radii: controls `--ds-radius-small`, choices `--ds-radius-medium`, cards and callouts `--ds-radius-large`, dialogs `--ds-radius-xlarge`. Cards sit on `--ds-surface-raised` with `--ds-shadow-raised`; drawers and dialogs on `--ds-surface-overlay` with `--ds-shadow-overlay`.

## Signature: the verdict
`components/Verdict.tsx`. One card answers "how bad, why, how much" before any evidence: health ring, severity lozenge, the root cause as the heading, and three facts (precision, impacted traffic or "none isolated", SLA breaches). The surface is tinted with the severity's semantic background. It is keyed on `report_id` so its reveal plays once per diagnosis.

Supporting pieces: `LifecycleStepper` (A2A states as Analyse, Your decision, Applied) and `RemediationBanner` (radio choices plus one "Approve <option>" action, so a write never comes from a stray click).

## Motion
Atlassian motion tokens only (`--ds-duration-*`, `--ds-easing-*`).
- Drawer: `panel` motion (out-expo in, out-quart out), CSS transitions so it reverses from where it is. `usePresence` keeps it mounted while closing and cancels the unmount if it reopens.
- Dialog: `modal` motion (scale 0.95 to 1, blanket fade).
- Tabs: a sliding ink bar (transform only).
- Expressive moment: the verdict reveal (ring draw, count-up, 60 ms stagger). Nothing else animates on load.
- Reduced motion: movement removed, short fades kept for state changes.

## States
Every async surface has skeleton, empty (teaches the next step), error (names the problem, offers Try again) and slow ("waking the analysis service", after 8 s) states.

## Don't
- No hex colours in components; no new colour tokens outside ADS.
- No side-stripe borders, gradient text, hero-metric tiles or decorative motion.
- Never label fallback or synthetic data as live.
