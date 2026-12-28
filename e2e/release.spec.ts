/**
 * The release check: three team sites on three origins, read and asked through
 * their agent bridges, held against all their rules at once, mended, and put
 * in an order. Nothing here is answered by a fake site.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const TEAMS = {
  checkout: 'http://localhost:4181/',
  messages: 'http://localhost:4182/',
  payments: 'http://localhost:4183/',
};
const NOBODY = 'http://localhost:4199/';

// Each test opens a page of its own, and the sites only answer.
test.describe.configure({ mode: 'parallel' });

/** Open the page with the sites on other origins than the app, as they are for separate teams. */
async function open(page: Page, item = '', list: Record<string, string> = TEAMS): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.route('**/release-sites.json', (r) => r.fulfill({ json: list }));
  await page.goto(`/#/app/release${item}`);
  return errors;
}
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const verdict = (page: Page) => page.locator('.rel-verdict');
const fixes = (page: Page) => page.getByRole('region', { name: 'Ways to fix it' }).getByRole('listitem');

test('three sites on three origins: each change passes, together they do not', async ({ page }) => {
  await page.goto('/');
  await page.route('**/release-sites.json', (r) => r.fulfill({ json: TEAMS }));
  await page.getByRole('link', { name: 'Check a release' }).click();
  await expect(page).toHaveURL(/#\/app\/release$/);
  await expect(h1(page)).toHaveText('Each change passes. Together they charge customers twice.');
  await expect(verdict(page)).toContainText('It takes all 3 changes to break DEDUP-1.');

  // Each part came from a site of its own.
  const sites = page.getByRole('region', { name: 'The sites this release is read from' });
  for (const [team, port] of [
    ['Checkout Engineering', 4181],
    ['Message Infrastructure', 4182],
    ['Payment Engineering', 4183],
  ] as const)
    await expect(sites.getByRole('listitem').filter({ hasText: team })).toContainText(`localhost:${port}`);

  // Seven of the eight ways to release them are fine.
  const ways = page.getByRole('region', { name: 'Every combination' }).getByRole('row');
  await expect(ways).toHaveCount(9);
  await expect(ways.filter({ hasText: 'Clear' })).toHaveCount(7);
  await expect(ways.filter({ hasText: 'Stop' })).toContainText('A + B + C');
  // The run shows what it does to a customer.
  await expect(page.getByText('At 105 s a repeat arrives.')).toContainText('charged again');
});

test('each fix is checked, run, and answered by the site that owns the value', async ({ page }) => {
  const errors = await open(page);
  await expect(fixes(page)).toHaveCount(3);
  await expect(fixes(page).nth(0)).toContainText('Set the retry window to 55s, not 70s');
  await expect(fixes(page).nth(0)).toContainText('Checkout Engineering’s site says yes');
  await expect(fixes(page).nth(1)).toContainText('Set the max queue delay to 20s, not 35s');
  await expect(fixes(page).nth(1)).toContainText('Message Infrastructure’s site says yes');
  // This one works out too, but only the payments site knows why it cannot be had.
  await expect(fixes(page).nth(2)).toContainText('Set the dedup retention to 115s, not 100s');
  await expect(fixes(page).nth(2)).toContainText('Payment Engineering’s site says no');
  for (const i of [0, 1, 2]) await expect(fixes(page).nth(i)).toContainText('none charged twice');

  await fixes(page).nth(1).getByRole('button', { name: 'Show the file change' }).click();
  await expect(fixes(page).nth(1)).toContainText('+ "messages.max_queue_delay": "20s"');
  await fixes(page).nth(0).getByRole('button', { name: 'Try it' }).click();
  await expect(h1(page)).toHaveText('Together, these changes keep every rule.');
  await expect(verdict(page)).toContainText('Clear');
  await expect(page.getByRole('region', { name: 'The order to release them in' })).toContainText('Step 3');
  await expect(page.getByText('Their own files have not changed.')).toBeVisible();
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(verdict(page)).toContainText('Stop');
  expect(errors).toEqual([]);
});

test('what a team keeps to itself never reaches the page', async ({ page }) => {
  const seen: string[] = [];
  await open(page);
  await expect(fixes(page).nth(2)).toContainText('says no');
  await page.getByRole('button', { name: 'Engineering' }).click();
  await page.getByRole('tab', { name: 'What crossed' }).click();
  const crossed = page.getByRole('tabpanel');
  for (const s of await crossed.locator('summary').all()) await s.click();
  seen.push(await crossed.innerText());
  const all = seen.join('\n');
  expect(all).toContain('DEDUP-1');
  for (const team of ['checkout', 'messages', 'payments']) {
    const file = JSON.parse(readFileSync(`sites/${team}/team.json`, 'utf8')) as {
      values: Record<string, { shared?: boolean }>;
      rules: Array<{ id: string; rule: string; shared?: boolean }>;
    };
    const kept = [
      ...Object.entries(file.values).flatMap(([k, v]) => (v.shared ? [] : [k])),
      ...file.rules.flatMap((r) => (r.shared ? [] : [r.id, r.rule])),
    ];
    expect(kept.length).toBeGreaterThan(0);
    for (const k of kept) expect(all).not.toContain(k);
  }
});

test('with one site down nothing is called clear, and it can be found again', async ({ page }) => {
  await open(page, '', { ...TEAMS, payments: NOBODY });
  await expect(h1(page)).toHaveText('Nobody can call this release safe yet.');
  await expect(verdict(page)).toContainText('Not checked');
  const missing = page.getByRole('region', { name: 'What is missing' });
  await expect(missing).toContainText('nothing answers at this address');
  await expect(page.getByRole('row').filter({ hasText: 'Clear' })).toHaveCount(0);

  await page.getByText('Change who is asked').click();
  await page.getByRole('textbox', { name: 'Address of payments' }).fill(TEAMS.payments);
  await page.getByRole('textbox', { name: 'Address of payments' }).press('Enter');
  await expect(h1(page)).toHaveText('Each change passes. Together they charge customers twice.');

  // Leaving a site out on purpose is a missing part too.
  await page.getByRole('switch', { name: 'Ask checkout' }).uncheck();
  await expect(verdict(page)).toContainText('Not checked');
  await expect(missing).toContainText('Checkout: you left this site out.');
});

test('with every site down the page says so and shows its own copy', async ({ page }) => {
  await open(page, '', { checkout: NOBODY, messages: NOBODY, payments: NOBODY });
  await expect(page.getByText('None of the three sites answered.')).toBeVisible();
  await expect(verdict(page)).toContainText('Stop');
  await expect(fixes(page).first()).toContainText('Needs a yes from Checkout Engineering.');
});

test('the sites that come with the app answer from beside it', async ({ page }) => {
  await page.goto('/#/app/release');
  await expect(verdict(page)).toContainText('It takes all 3 changes');
  await expect(page.getByText('None of the three sites answered.')).toHaveCount(0);
  await expect(page.locator('.rel-sites li.here')).toHaveCount(3);
});

test('every value can be moved with the keyboard, and the answer follows', async ({ page }) => {
  await open(page);
  await expect(verdict(page)).toContainText('Stop');
  const handle = page.getByRole('slider', { name: 'Retry window, proposed', exact: true });
  await handle.focus();
  await expect(handle).toHaveAttribute('aria-valuetext', '70s');
  for (let i = 0; i < 14; i++) await page.keyboard.press('ArrowLeft');
  // 56 + 35 + 10 is one more than 100.
  await expect(page.getByText('1s short: 56s + 35s + 10s is more than 100s.')).toBeVisible();
  await expect(verdict(page)).toContainText('Stop');
  await page.keyboard.press('ArrowLeft');
  await expect(verdict(page)).toContainText('Clear');
  await expect(page.getByText('It fits exactly.')).toBeVisible();

  // Typed, and a change switched off.
  await page.getByRole('spinbutton', { name: 'Retry window in full, proposed' }).fill('80');
  await expect(verdict(page)).toContainText('Stop');
  await page.getByRole('switch', { name: 'Release change C, dedup retention' }).uncheck();
  await expect(page.getByText('5s short: 80s + 35s + 10s is more than 120s.')).toBeVisible();
  await page.getByRole('switch', { name: 'Release change B, max queue delay' }).uncheck();
  await expect(verdict(page)).toContainText('Clear');
});

test('the run can be stepped through', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/order');
  const next = page.getByRole('button', { name: 'Next event' });
  await page.getByRole('button', { name: 'Play it' }).click();
  await expect(page.getByText('At 0 s the first message arrives and the card is charged.')).toBeVisible();
  for (let i = 0; i < 4; i++) await next.click();
  await expect(page.getByText('Payments still remembers the first one').first()).toBeVisible();
});

test('the order matters when both ends are fine', async ({ page }) => {
  const errors = await open(page, '/order');
  await expect(verdict(page)).toContainText('Clear');
  const order = page.getByRole('region', { name: 'The order to release them in' });
  await expect(order.getByRole('columnheader').nth(2)).toContainText('retention');
  await expect(order.getByRole('columnheader').nth(3)).toContainText('retry');
  await expect(order).toContainText('Not retry first. DEDUP-1 would break: 60s >= 90s is false.');
  await expect(order).toContainText('Do not undo retention alone');
  expect(errors).toEqual([]);
});

test('a field a third program still reads is found, and mended in parts', async ({ page }) => {
  const errors = await open(page, '/fields');
  await expect(h1(page)).toHaveText('One of these changes would stop the invoice job by itself.');
  await expect(verdict(page)).toContainText('The invoice job failed');
  await fixes(page)
    .filter({ hasText: 'Set worker.reads to customer' })
    .getByRole('button', { name: 'Try it' })
    .click();
  await expect(verdict(page)).toContainText('Clear');
  const order = page.getByRole('region', { name: 'The order to release them in' });
  await expect(order).toContainText('the old and the new way stay side by side until everyone has moved');
  await expect(order.getByRole('cell', { name: 'Both programs ran' })).toHaveCount(5);
  expect(errors).toEqual([]);
});

test('the engineer sees what depends on what, and can check the result again', async ({ page }) => {
  const errors = await open(page);
  await expect(verdict(page)).toContainText('Stop');
  await page.getByRole('button', { name: 'Engineering' }).click();
  const graph = page.getByRole('group', { name: 'What depends on what' });
  await graph.getByRole('button', { name: /^Max queue delay/ }).click();
  await expect(page.locator('.graph-says')).toContainText('Message Infrastructure owns it.');
  await graph.getByRole('button', { name: /^B messages-agent/ }).click();
  await page.locator('.graph-says').getByRole('button', { name: 'Leave it out' }).click();
  await expect(verdict(page)).toContainText('Clear');
  await page.getByRole('button', { name: 'Start again' }).click();

  // The same file gives the same receipt, and one changed number does not.
  const panel = page.getByRole('tabpanel');
  await expect(panel).toContainText(/rel_[0-9a-f]{32}/);
  await panel.getByRole('button', { name: 'Work it out again' }).click();
  await expect(panel.getByRole('status')).toContainText('same');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Download the result' }).click(),
  ]);
  const sealed = readFileSync((await download.path())!, 'utf8');
  const choose = (body: string) =>
    panel
      .locator('input[type=file]')
      .setInputFiles({ name: 'result.json', mimeType: 'application/json', buffer: Buffer.from(body) });
  await choose(sealed.replaceAll('"70s"', '"50s"'));
  await expect(panel.getByRole('status')).toContainText('This is not what it was.');
  await choose('not json');
  await expect(panel.getByRole('status')).toContainText('not JSON');
  expect(errors).toEqual([]);
});

test('a release of your own is read line by line', async ({ page }) => {
  await open(page, '/own');
  const box = page.getByRole('textbox', { name: /^Your release/ });
  const start = JSON.parse(await box.inputValue()) as {
    changes: Array<{ set: Record<string, string> }>;
  };
  await box.fill('{ half');
  await page.getByRole('button', { name: 'Check this release' }).click();
  await expect(page.getByRole('alert')).toContainText('It is not JSON');

  start.changes[0]!.set['checkout.retry_window'] = 'blue';
  await box.fill(JSON.stringify(start));
  await page.getByRole('button', { name: 'Check this release' }).click();
  await expect(page.getByRole('alert')).toContainText('checkout.retry_window');

  start.changes[0]!.set['checkout.retry_window'] = '54s';
  await box.fill(JSON.stringify(start));
  await page.getByRole('button', { name: 'Check this release' }).click();
  await expect(verdict(page)).toContainText('Clear');
  await expect(page.getByText('It fits, with 1s to spare.')).toBeVisible();
});

test('nothing on these pages keeps out a screen reader or a keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const audit = async (what: string) => {
    await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
    const found = await page.evaluate(async () => {
      const { axe } = window as unknown as {
        axe: {
          run: (
            root: Document,
            o: object,
          ) => Promise<{ violations: Array<{ id: string; nodes: Array<{ target: string[] }> }> }>;
        };
      };
      const r = await axe.run(document, {
        runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      });
      return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
    });
    expect(found, what).toEqual([]);
  };
  await open(page);
  await expect(fixes(page).nth(2)).toContainText('says no');
  await audit('overview');
  await page.getByRole('button', { name: 'Engineering' }).click();
  await audit('engineering');
  for (const item of ['order', 'fields', 'own']) {
    await page.goto(`/#/app/release/${item}`);
    await expect(h1(page)).toBeVisible();
    await audit(item);
  }
  await page.goto(TEAMS.checkout);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await audit('a team site');
});

test('a rule in words is read, and a vague one gets a question back', async ({ page }) => {
  await page.goto('/#/app/release/own');
  const read = page.getByRole('status', { name: 'How it was read' });
  await expect(read).toContainText('Approval by finance');
  await expect(read).toContainText('the transaction is covered by an active agreement');
  await expect(read).toContainText('"confirmed": false');
  const box = page.getByRole('textbox', { name: 'The sentence' });
  await box.fill('Large payments need approval.');
  await expect(read).toContainText('What exactly does “Large” mean here?');
  await box.fill('Uploads must not exceed 25 MB.');
  await expect(read).toContainText('at most 25,000,000 bytes');
});
