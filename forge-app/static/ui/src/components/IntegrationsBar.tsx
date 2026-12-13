import { useEffect, useState } from 'react';
import type { IntegrationStatus } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';
import { StatusLozenge } from './StatusLozenge';
import { ExternalLink } from './ExternalLink';

// Endpoint and command from Atlassian's "Build a Rovo MCP hello world app" guide.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mcpUrl = (appId?: string | null) => `https://mcp.atlassian.com/forge/${appId && UUID.test(appId) ? appId : '<app-uuid>'}`;
const claudeCmd = (url: string) => `claude mcp add --transport http modelaudit ${url}`;

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="ma-btn ma-btn--sm" onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }).catch(() => undefined); }}>
      {done ? 'Copied' : label}
    </button>
  );
}

/** Reports what was actually probed at runtime. A pillar we cannot confirm is shown as such, never as a green check. */
export function IntegrationsBar({ bridge }: { bridge: Bridge }) {
  const [s, setS] = useState<IntegrationStatus | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    bridge.call<IntegrationStatus>('integrations.status').then((r) => live && setS(r)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [bridge]);

  const appId = s?.mcp?.appId && UUID.test(s.mcp.appId) ? s.mcp.appId : null;
  const MCP_URL = mcpUrl(appId);
  const CLAUDE_CMD = claudeCmd(MCP_URL);
  const probe = (ok: boolean | undefined) => (s ? (ok ? <StatusLozenge tone="success">Reachable</StatusLozenge> : <StatusLozenge tone="warning">Not reachable</StatusLozenge>) : <StatusLozenge tone="neutral">{failed ? 'Unknown' : 'Checking'}</StatusLozenge>);
  return (
    <section className="ma-card" aria-label="Platform integrations status" style={{ marginBottom: 24 }}>
      <div className="ma-card__head"><h2>Platform Integrations Status</h2><span className="ma-caption">Live checks run when this page loads</span></div>
      <div className="ma-integrations">
        <div className="ma-integration">
          <div className="ma-label">Assignable Agent</div>
          <div className="ma-row">{probe(s?.agent.reachable)}</div>
          <div className="ma-caption">A2A 1.0 JSON-RPC, polling (push disabled)</div>
        </div>
        <div className="ma-integration">
          <div className="ma-label">Forge MCP Server</div>
          <div className="ma-row"><StatusLozenge tone="info">3 tools declared</StatusLozenge></div>
          <div className="ma-caption">Declared in the manifest; the client-side connection is not probed from here.</div>
          <div className="ma-row" style={{ marginTop: 4 }}>
            <Copy text={MCP_URL} label="Copy endpoint" /><Copy text={CLAUDE_CMD} label="Copy claude mcp add" />
          </div>
          <div className="ma-caption ma-mono" style={{ wordBreak: 'break-all' }}>{MCP_URL}</div>
        </div>
        <div className="ma-integration">
          <div className="ma-label">Teamwork Graph API</div>
          <div className="ma-row">{probe(s?.twg.reachable)}</div>
          <div className="ma-caption">{s ? s.twg.detail : 'Probing…'}</div>
        </div>
        <div className="ma-integration">
          <div className="ma-label">SHA-256 Audit Ledger</div>
          <div className="ma-row">
            {s ? (s.ledger.entries === 0 ? <StatusLozenge tone="neutral">No entries yet</StatusLozenge>
              : s.ledger.allValid ? <StatusLozenge tone="success">Chains verified</StatusLozenge> : <StatusLozenge tone="critical">Chain broken</StatusLozenge>)
              : <StatusLozenge tone="neutral">Checking</StatusLozenge>}
          </div>
          <div className="ma-caption">{s ? `${s.ledger.entries} entries across ${s.ledger.issues} issues` : '—'}</div>
        </div>
      </div>
      <div className="ma-card__body ma-caption" style={{ borderTop: '1px solid var(--ds-border)' }}>
        {appId ? null : <>Replace <span className="ma-mono">&lt;app-uuid&gt;</span> with this app's id (from <span className="ma-mono">app.id</span> in the manifest). </>}
        To use the MCP tools outside Rovo, a site admin first turns them on in Atlassian Administration: Apps, Sites, this site, Connected apps, ModelAudit, Tools. Then add the endpoint to your MCP client and sign in when it asks. In Claude Code, run the command above, then <span className="ma-mono">/mcp</span>. Steps from <ExternalLink href="https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-mcp/">Atlassian's guide</ExternalLink>.
      </div>
    </section>
  );
}
