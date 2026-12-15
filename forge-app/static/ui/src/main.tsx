import { IS_REPLAY, previewBarText } from './api/replay';
import { Component, StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/ads-tokens.css';
import './styles/app.css';
import { getBridge, type Bridge } from './api/forgeBridge';
import { IssuePanelView } from './views/IssuePanelView';
import { ProjectControlRoom } from './views/ProjectControlRoom';
import { DashboardGadgetView } from './views/DashboardGadgetView';
import { ConfluenceAbout } from './views/ConfluenceAbout';
import { ReplayLanding } from './views/ReplayLanding';

class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="ma-section" role="alert">
          <div className="ma-banner ma-banner--critical">
            <strong>ModelAudit could not render this view.</strong>
            <div className="ma-muted">{this.state.error.message}</div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function link(change: Record<string, string>): string {
  const p = new URLSearchParams(window.location.search);
  Object.entries(change).forEach(([k, v]) => p.set(k, v));
  return `?${p.toString()}`;
}

function App() {
  const [bridge, setBridge] = useState<Bridge>();
  useEffect(() => {
    getBridge().then(setBridge);
  }, []);
  if (!bridge) return <div className="ma-section ma-muted" aria-busy="true">Loading…</div>;
  return (
    <>
      {bridge.context.mode === 'preview' && (
        <div className="ma-preview-bar">
          <span>{previewBarText(IS_REPLAY, import.meta.env.VITE_AGENT_URL as string | undefined)}</span>
          <span>View: <a href={link({ view: 'panel' })}>issue panel</a> · <a href={link({ view: 'project', seeded: '1' })}>project page</a> · <a href={link({ view: 'gadget', seeded: '1' })}>dashboard gadget</a></span>
          <span>Theme: <a href={link({ theme: 'light' })}>light</a> · <a href={link({ theme: 'dark' })}>dark</a></span>
        </div>
      )}
      {IS_REPLAY && !new URLSearchParams(window.location.search).has('view') && !new URLSearchParams(window.location.search).has('issue') ? <ReplayLanding />
        : bridge.context.kind === 'dashboardGadget' ? (bridge.context.mode === 'preview'
          ? <div className="ma-stage">
            <p className="ma-stage__cap">Illustration of a Jira dashboard. The ModelAudit gadget is real; the two neighbouring tiles are placeholders.</p>
            <div className="ma-board">
              <div className="ma-board__bar" aria-hidden="true"><span>Dashboards</span><span>/</span><span>ML team overview</span></div>
              <div className="ma-board__grid">
                <div className="ma-board__tile" aria-hidden="true"><span className="ma-skel" style={{ width: '45%', height: 14 }} /><span className="ma-skel" style={{ width: '90%', height: 10 }} /><span className="ma-skel" style={{ width: '70%', height: 10 }} /><span className="ma-skel" style={{ width: '80%', height: 10 }} /></div>
                <div className="ma-stage__frame"><DashboardGadgetView bridge={bridge} /></div>
                <div className="ma-board__tile" aria-hidden="true"><span className="ma-skel" style={{ width: '55%', height: 14 }} /><span className="ma-skel" style={{ width: '100%', height: 56 }} /><span className="ma-skel" style={{ width: '60%', height: 10 }} /></div>
              </div>
            </div>
          </div>
          : <DashboardGadgetView bridge={bridge} />)
        : bridge.context.kind === 'projectPage' ? <ProjectControlRoom bridge={bridge} />
        : bridge.context.kind === 'confluenceAbout' ? <ConfluenceAbout />
        : <IssuePanelView bridge={bridge} />}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
