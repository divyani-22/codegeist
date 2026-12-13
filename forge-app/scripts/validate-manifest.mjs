// Offline manifest check with Forge's own schema validator (@forge/manifest). No login, no network.
// Works on a temporary copy with a placeholder app id, so the committed manifest stays unregistered.
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const root = resolve(new URL('..', import.meta.url).pathname);
// Prefer the validator bundled with the installed Forge CLI (newest schema); fall back to the project's copy.
const req = createRequire(import.meta.url);
const candidates = [process.env.FORGE_MANIFEST_PKG, '/opt/node22/lib/node_modules/@forge/cli/node_modules/@forge/manifest', '@forge/manifest'].filter(Boolean);
let validate;
for (const c of candidates) { try { ({ validate } = req(c)); console.log(`validator: ${c}`); break; } catch { /* try next */ } }
if (!validate) throw new Error('no @forge/manifest validator found');
const dir = mkdtempSync(join(tmpdir(), 'forge-manifest-'));
const text = readFileSync(join(root, 'manifest.yml'), 'utf8').replace(
  /^\s*# id: ari:cloud:ecosystem::app\/REPLACE.*$/m, '  id: ari:cloud:ecosystem::app/00000000-0000-0000-0000-000000000000');
writeFileSync(join(dir, 'manifest.yml'), text);
for (const d of ['src', 'resources', 'skills', 'static/ui/dist']) {
  if (existsSync(join(root, d))) cpSync(join(root, d), join(dir, d), { recursive: true });
}
mkdirSync(join(dir, 'static/ui/dist'), { recursive: true });
process.env.REMOTE_BASE_URL ??= 'https://example.com';
process.chdir(dir);
const res = await validate(false);
const errs = (res.errors ?? []).map((e) => `error: ${e.message}${e.reference ? ` (${e.reference})` : ''}`);
const warns = (res.warnings ?? []).map((w) => `warning: ${w.message ?? w}`);
[...errs, ...warns].forEach((l) => console.log(l));
console.log(res.success ? `manifest valid (${warns.length} warning(s))` : `manifest INVALID (${errs.length} error(s))`);
process.exit(res.success ? 0 : 1);
