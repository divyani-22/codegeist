export function ConfluenceAbout() {
  return (
    <main className="ma-page" style={{ maxWidth: 720 }}>
      <div><h1>ModelAudit</h1>
      <p className="ma-muted">ML drift and failing-cohort diagnostics</p></div>
      <div className="ma-banner ma-banner--info">
        <p style={{ margin: 0 }}>
          ModelAudit reads pages titled <strong>“Model Card: &lt;name&gt; &lt;version&gt;”</strong> to get each model’s SLA thresholds, and writes
          remediation entries to a <strong>ModelAudit changelog</strong> table on those pages. It is installed on Confluence for that reason;
          there is nothing to configure here. On a Model Card page the byline under the title shows the latest result for that model.
        </p>
      </div>
      <p>Use it from Jira: open a project, choose <strong>ModelAudit</strong> in the sidebar, then assign a model-incident issue to ModelAudit.</p>
    </main>
  );
}
