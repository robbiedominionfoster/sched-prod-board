// Checks the plan's requirements against a running board: node scripts/check.mjs <url>
import { chromium } from 'playwright';

const url = process.argv[2];
if (!url) throw new Error('usage: node scripts/check.mjs <board url>');

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route('**/challenges/show-me-when/api/incidents**', async (route) => {
    await new Promise((r) => setTimeout(r, 600));
    await route.continue();
  });
  await page.goto(url);
  check('R3 loader shows on open', await page.getByTestId('loader').isVisible());
  await page.getByTestId('incident-row').first().waitFor();
  check('R3 loader gone once incidents load', (await page.getByTestId('loader').count()) === 0);
  await page.unrouteAll();

  const sha = await page.locator('meta[name="build"]').getAttribute('content');
  const footer = (await page.getByTestId('build-sha').textContent()).trim();
  check('R6 build sha in meta and footer', /^[0-9a-f]{40}$/.test(sha) && sha === footer, sha);

  const times = await page.locator('[data-testid="incident-row"] time').evaluateAll((els) =>
    els.map((e) => Date.parse(e.getAttribute('datetime'))),
  );
  check('R1 newest first', times.every((t, i) => i === 0 || times[i - 1] >= t), `${times.length} rows`);

  const firstId = await page.getByTestId('incident-row').first().getAttribute('data-id');
  const rowCountBefore = await page.getByTestId('incident-row').count();
  await page.waitForFunction(
    (id) => document.querySelector('[data-testid="incident-row"]')?.dataset.id !== id,
    firstId,
    { timeout: 45000 },
  );
  const newTop = await page.getByTestId('incident-row').first().getAttribute('data-id');
  check('R1/R4 new incident on top without reload', newTop !== firstId, `${firstId} -> ${newTop}`);
  check('R4 older rows kept', (await page.getByTestId('incident-row').count()) > rowCountBefore);

  check('R2 rows carry no ack button', (await page.locator('[data-testid="incident-row"] [data-testid="ack"]').count()) === 0);
  const target = page.getByTestId('incident-row').nth(2);
  const targetId = await target.getAttribute('data-id');
  await target.click();
  const panel = page.getByTestId('incident-panel');
  await panel.waitFor();
  check('R2 row opens its incident panel, naming the id', (await panel.innerText()).includes(targetId), targetId);
  await page.waitForTimeout(4500);
  check('R2 panel stays on its incident across refreshes', (await panel.innerText()).includes(targetId));
  const ackReply = page.waitForEvent('console', (m) => m.text().startsWith('ack '));
  await page.getByTestId('panel-ack').click();
  const logged = (await ackReply).text();
  await page.locator(`[data-testid="incident-row"][data-id="${targetId}"] [data-testid="acked"]`).waitFor();
  check('R2 panel Ack acks that incident', logged.startsWith(`ack ${targetId} `), logged.split(' ').slice(0, 3).join(' '));
  await page.waitForTimeout(4500);
  check(
    'R2 acked mark survives refresh',
    (await page.locator(`[data-testid="incident-row"][data-id="${targetId}"] [data-testid="acked"]`).count()) === 1,
  );

  for (const [locale, timezoneId, pattern] of [
    ['en-NZ', 'Pacific/Auckland', /^\d{2}\/\d{2}\/\d{4}/],
    ['de-DE', 'Europe/Berlin', /^\d{2}\.\d{2}\.\d{4}/],
  ]) {
    const ctx = await browser.newContext({ locale, timezoneId });
    const p = await ctx.newPage();
    await p.goto(url);
    const t = p.locator('[data-testid="incident-row"] time').first();
    await t.waitFor();
    const iso = await t.getAttribute('datetime');
    const shown = (await t.textContent()).trim();
    const expected = new Intl.DateTimeFormat(locale, {
      timeZone: timezoneId, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }).format(new Date(iso));
    check(`R5 ${timezoneId} local time, day first`, shown === expected && pattern.test(shown), `${iso} -> ${shown}`);
    await ctx.close();
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
