// Records the board in use (open-board, watch-board, ack-incident): node scripts/record.mjs <url> <out.webm> [step1|step2]
// A caption bar and a pointer dot are drawn over the page for the viewer; the board itself is untouched.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from 'playwright';

const [url, out = 'recordings/step1.webm', mode = 'step1'] = process.argv.slice(2);
mkdirSync(dirname(out), { recursive: true });

const overlay = () => {
  const add = () => {
    const bar = document.createElement('div');
    bar.id = '__caption';
    bar.style.cssText =
      'position:fixed;left:0;right:0;bottom:0;padding:8px 16px;background:#111c;color:#fff;font:14px system-ui;z-index:99999;pointer-events:none';
    const clock = document.createElement('div');
    clock.id = '__clock';
    clock.style.cssText =
      'position:fixed;right:12px;bottom:44px;padding:2px 8px;background:#111c;color:#fff;font:12px ui-monospace,monospace;z-index:99999;pointer-events:none';
    const dot = document.createElement('div');
    dot.style.cssText =
      'position:fixed;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:#e0245e99;border:2px solid #e0245e;z-index:99999;pointer-events:none;left:-50px;top:-50px';
    document.body.append(bar, clock, dot);
    addEventListener('mousemove', (e) => { dot.style.left = `${e.clientX}px`; dot.style.top = `${e.clientY}px`; }, true);
    const t0 = performance.timeOrigin;
    setInterval(() => { clock.textContent = new Date().toISOString().slice(11, 19) + 'Z'; }, 200);
  };
  if (document.body) add(); else addEventListener('DOMContentLoaded', add);
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: dirname(out), size: { width: 1280, height: 720 } },
  locale: 'en-US',
  timezoneId: 'America/Chicago',
});
await context.addInitScript(overlay);
const started = Date.now();
const page = await context.newPage();
const marks = [];
const mmss = () => {
  const s = Math.floor((Date.now() - started) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const caption = async (text) => {
  marks.push({ at: mmss(), text });
  console.log(mmss(), text);
  await page.evaluate((t) => { const c = document.getElementById('__caption'); if (c) c.textContent = t; }, text).catch(() => {});
};
const acks = [];
page.on('console', (m) => {
  const [kind, id, ackedAt, receipt] = m.text().split(' ');
  if (kind === 'ack') acks.push({ at: mmss(), id, ackedAt, receipt });
});
const topId = () => page.getByTestId('incident-row').first().getAttribute('data-id');
const waitForNewTop = async (id) =>
  page.waitForFunction((x) => document.querySelector('[data-testid="incident-row"]')?.dataset.id !== x, id, { timeout: 60000 });

// open-board
await page.goto(url);
await caption('open-board: board opened — loader shows until incidents load');
await page.getByTestId('incident-row').first().waitFor();
await caption('open-board: incidents loaded, newest first, times in viewer local time; build sha in footer');
await page.waitForTimeout(3000);

// watch-board
let top = await topId();
await caption(`watch-board: board left open; top incident is ${top}; waiting for a new one (no reload)`);
await waitForNewTop(top);
top = await topId();
await caption(`watch-board: ${top} appeared at the top without a reload`);
await page.waitForTimeout(2500);

let summary;
if (mode === 'step2') {
  // ack-incident (new build): aim at a row while a refresh lands, read the panel, Ack from the panel
  const aimedRow = page.getByTestId('incident-row').nth(2);
  const intendedId = await aimedRow.getAttribute('data-id');
  const rb = await aimedRow.boundingBox();
  await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2, { steps: 15 });
  top = await topId();
  await caption(`ack-incident: on-call aims at ${intendedId} (row 3) and clicks as the board refreshes`);
  await waitForNewTop(top);
  await page.mouse.down();
  await page.mouse.up();
  const clickAt = mmss();
  const panel = page.getByTestId('incident-panel');
  await panel.waitFor();
  const firstPanel = (await panel.locator('h2').textContent()).trim();
  await page.waitForTimeout(1500);
  if (firstPanel !== intendedId) {
    await caption(`ack-incident: the list moved — the panel names ${firstPanel}, not ${intendedId}; nothing is acked yet`);
    await page.waitForTimeout(2500);
    const again = page.locator(`[data-testid="incident-row"][data-id="${intendedId}"]`);
    const ab = await again.boundingBox();
    await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2, { steps: 15 });
    await page.mouse.down();
    await page.mouse.up();
    await caption(`ack-incident: on-call picks ${intendedId} again; the panel now names ${intendedId}`);
  } else {
    await caption(`ack-incident: the panel names ${intendedId}`);
  }
  await page.waitForTimeout(2500);
  const pa = await page.getByTestId('panel-ack').boundingBox();
  await page.mouse.move(pa.x + pa.width / 2, pa.y + pa.height / 2, { steps: 15 });
  await caption(`ack-incident: Ack in the panel (bound to ${intendedId}) while the list keeps updating`);
  await page.waitForTimeout(1500);
  await page.mouse.down();
  await page.mouse.up();
  const ackAt = mmss();
  await page.locator(`[data-testid="incident-row"][data-id="${intendedId}"] [data-testid="acked"]`).waitFor();
  const got = acks.at(-1)?.id;
  await caption(`ack-incident: expected ${intendedId}, got ${got} — acked; new incidents still arrive at the top`);
  await page.waitForTimeout(6000);
  summary = { intendedId, firstPanel, ackedId: got, clickAt, ackAt };
} else {
// ack-incident, deliberate: aim at the 3rd row and click
const aimed = page.getByTestId('incident-row').nth(2);
const aimedId = await aimed.getAttribute('data-id');
const box = await aimed.getByTestId('ack').boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 15 });
await caption(`ack-incident: on-call aims at Ack on ${aimedId}`);
await page.waitForTimeout(800);
await page.mouse.down();
await page.mouse.up();
await page.waitForTimeout(1500);
await caption(`ack-incident: ${aimedId} acked`);
await page.waitForTimeout(2000);

// ack-incident while the board refreshes: pointer rests on Ack of row 2, a new incident arrives
const row2 = page.getByTestId('incident-row').nth(1);
const intendedId = await row2.getAttribute('data-id');
const box2 = await row2.getByTestId('ack').boundingBox();
await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2, { steps: 15 });
top = await topId();
await caption(`ack-incident: on-call aims at Ack on ${intendedId} (row 2) and clicks as the board refreshes`);
await waitForNewTop(top);
await page.mouse.down();
await page.mouse.up();
const clickAt = mmss();
await page.waitForTimeout(1200);
const ackedRowId = await page
  .locator('[data-testid="incident-row"]:has([data-testid="acked"])')
  .evaluateAll((els) => els.map((e) => e.dataset.id));
const got = acks.at(-1)?.id;
await caption(`ack-incident: aimed at ${intendedId}, but the list moved under the pointer — ${got} was acked`);
await page.waitForTimeout(4000);
summary = { intendedId, ackedId: got, clickAt, ackedRows: ackedRowId };
}

const video = page.video();
await context.close();
await browser.close();
renameSync(await video.path(), out);

const sha = await (async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(url);
  const s = await p.locator('meta[name="build"]').getAttribute('content');
  await b.close();
  return s;
})();
const result = { url, sha, out, marks, acks, summary };
writeFileSync(out.replace(/\.webm$/, '.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result.summary));
