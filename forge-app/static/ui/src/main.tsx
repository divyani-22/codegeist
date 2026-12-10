import { Component, StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/ads-tokens.css';
import './styles/app.css';
import { getBridge, type Bridge } from './api/forgeBridge';
import { IssuePanelView } from './views/IssuePanelView';
import { ProjectControlRoom } from './views/ProjectControlRoom';
import { DashboardGadgetView } from './views/DashboardGadgetView';
import { ConfluenceAbout } from './views/ConfluenceAbout';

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
          Local preview — data from {`${import.meta.env.VITE_AGENT_URL ?? 'bundled fixtures / local agent'}`}. Switch view:&nbsp;
          <a href="?view=panel">issue panel</a> · <a href="?view=project">project page</a> · <a href="?view=gadget">dashboard gadget</a>
        </div>
      )}
      {bridge.context.kind === 'dashboardGadget' ? <DashboardGadgetView bridge={bridge} />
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
