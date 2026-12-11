// Axe-core scan of the replay build (no agent needed). Fails on any violation
// except page-level landmark rules the Jira host supplies and the dev preview bar.
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const PORT = 4179;
const PAGES = ['?issue=ML-1', '?issue=ML-3', '?view=project', '?view=gadget'];
const HOST_RULES = ['region', 'landmark-one-main', 'page-has-heading-one'];

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const stop = () => server.kill();
process.on('exit', stop);

async function up() {
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(`http://localhost:${PORT}/`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('preview server did not start');
}

await up();
const browser = await chromium.launch();
let failures = 0, scans = 0;
for (const theme of ['light', 'dark']) {
  for (const q of PAGES) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    const sep = q.includes('?') ? '&' : '?';
    await page.goto(`http://localhost:${PORT}/${q}${sep}theme=${theme}`);
    await page.waitForSelector('.ma-root, #root > *', { timeout: 10000 });
    await page.waitForTimeout(600);
    const run = page.getByRole('button', { name: 'Run diagnostics' });
    if (await run.count()) {
      await run.first().click();
      await page.waitForSelector('[role=tab]', { timeout: 15000 });
      await page.waitForTimeout(300);
    }
    const tabs = await page.$$('[role=tab]');
    const states = tabs.length ? tabs : [null];
    for (const tab of states) {
      if (tab) { await tab.click(); await page.waitForTimeout(150); }
      await page.evaluate(axeSource);
      const res = await page.evaluate(() => axe.run(
        { exclude: [['.ma-preview-bar']] },
        { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] } }));
      scans++;
      for (const v of res.violations.filter((x) => !HOST_RULES.includes(x.id))) {
        failures++;
        console.log(`FAIL ${theme} ${q} [${v.id}] ${v.help}\n  ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join('\n  ')}`);
      }
    }
    await page.close();
  }
}
await browser.close();
stop();
console.log(`${scans} scans, ${failures} violation(s)`);
process.exit(failures ? 1 : 0);
