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

// `forge lint` rejects a remote whose baseUrl is not a bare domain URL. The manifest takes it from REMOTE_BASE_URL,
// so it must carry a default that is valid on its own: a fresh machine has no such environment variable.
test('REMOTE_BASE_URL has a default that is a bare https domain URL', () => {
  const block = m.slice(m.indexOf('environment:'), m.indexOf('modules:'));
  const url = block.match(/key:\s*REMOTE_BASE_URL\s*\n\s*default:\s*"?([^"\s]+)"?/)?.[1];
  assert.ok(url, 'REMOTE_BASE_URL needs a default in environment.variables');
  const u = new URL(url!);
  assert.equal(u.protocol, 'https:');
  assert.ok(u.pathname === '/' && !u.search && !u.hash, 'no route path, query or fragment in a remote baseUrl');
});
