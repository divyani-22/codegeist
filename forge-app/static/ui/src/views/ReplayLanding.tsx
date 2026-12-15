/** First screen of the public replay (`VITE_REPLAY=1`, no view chosen): says what this is and how to try it. */
const REPO = 'https://github.com/divyani-22/codegeist';

const SCENARIOS = [
  { id: 'ML-1', name: 'FraudShield v2.4', tag: 'Critical drift', tone: 'critical', text: 'Precision fell after a release. One cohort, Android 14 with a missing zip_code, explains most of the errors.' },
  { id: 'ML-2', name: 'ChurnGuard v1.8', tag: 'Moderate drift', tone: 'warning', text: 'A regional covariate shift in APAC. One SLA limit is breached; the rest holds.' },
  { id: 'ML-3', name: 'CreditRank v3.1', tag: 'Healthy', tone: 'success', text: 'No incident. ModelAudit confirms the model is within its Model Card and raises no false alarm.' },
] as const;

export function ReplayLanding() {
  return (
    <main className="ma-page ma-landing">
      <header className="ma-hero">
        <h1>ModelAudit</h1>
        <p className="ma-hero__lead">An assignable AI teammate for ML incidents, built on Atlassian Forge.</p>
        <p className="ma-muted">Assign a Jira bug to ModelAudit. It reads the Confluence Model Card, finds the exact failing cohort with real statistics, waits for a human decision, then files the follow-ups. No paid LLM is used.</p>
        <p className="ma-caption">This is a no-install replay of the real app UI using recorded sample data. It is not connected to Jira or a live agent, and nothing you click changes any data.</p>
      </header>

      <section className="ma-card" aria-labelledby="try-h">
        <div className="ma-card__head"><h2 id="try-h">Try it in 60 seconds</h2></div>
        <div className="ma-card__body"><ol className="ma-landing__steps">
          <li><strong>Pick an incident</strong> below.</li>
          <li>Press <strong>Run diagnostics</strong>. It reads the sample Model Card and shows the failing cohort and the SLA breaches.</li>
          <li>Approve <strong>Option B</strong>. The follow-up actions appear.</li>
          <li>Open <strong>SLA &amp; audit log</strong> and press <strong>Verify Integrity</strong> to check the SHA-256 audit chain.</li>
        </ol></div>
      </section>

      <section aria-labelledby="inc-h">
        <h2 id="inc-h" className="ma-landing__h">Choose a sample incident</h2>
        <div className="ma-scenarios">
          {SCENARIOS.map((s) => (
            <a key={s.id} className="ma-scenario" href={`?view=panel&issue=${s.id}`}>
              <span className={`ma-lozenge ma-lozenge--${s.tone}`}>{s.tag}</span>
              <strong>{s.name}</strong>
              <span className="ma-muted">{s.text}</span>
              <span className="ma-scenario__go">Open the issue panel &rarr;</span>
            </a>
          ))}
        </div>
      </section>

      <section aria-labelledby="more-h">
        <h2 id="more-h" className="ma-landing__h">More of the app</h2>
        <div className="ma-row" style={{ gap: 'var(--ds-space-100)' }}>
          <a className="ma-btn" href="?view=project&seeded=1">Project page (fleet health, CSV check)</a>
          <a className="ma-btn" href="?view=gadget&seeded=1">Dashboard gadget</a>
          <a className="ma-btn ma-btn--subtle" href={REPO}>Source code</a>
          <a className="ma-btn ma-btn--subtle" href={`${REPO}/blob/claude/great-darwin-op0s7b/JUDGES.md`}>Judges' guide</a>
        </div>
      </section>

      <p className="ma-caption">The sample scenarios use synthetic data with faults we planted, so they test the detector and say nothing about accuracy on real incidents. The installed app runs the same engine on your own Jira and Confluence data.</p>
    </main>
  );
}
