import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');

// `forge lint` rejects "Workspace scopes can not be used with site scopes". Bitbucket is workspace-level; Jira,
// Confluence and Teamwork Graph are site-level, so this app must stay on the site side.
test('no Bitbucket (workspace) scopes or modules next to the site scopes', () => {
  assert.ok(!/^\s*-\s*\S+:bitbucket\s*$/m.test(m), 'a *:bitbucket scope is declared');
  assert.ok(!/^\s*bitbucket:/m.test(m), 'a bitbucket:* module is declared');
});
