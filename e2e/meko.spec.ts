/**
 * Meko Court: "why did the agent do that?" from the recorded court runs. The
 * landing hero opens it; a run can be switched; each plan explains its
 * verdict with both sides quoted, a receipt and a replay; the maths and
 * physics run shows how a ruling changed across dated eras of the record.
 */
import { expect, test } from '@playwright/test';
import { enterApp } from './gate';

test('the landing hero leads to the past rulings, with no sign-in', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('they broke it');
  await page.getByRole('button', { name: 'See why plans were stopped' }).first().click();
  await expect(page).toHaveURL(/#\/app\/meko$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Why did the agent');
});

test('Past rulings: summary, docket, a ruling explained, run switch, Planck timeline', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await enterApp(page, 'meko');

  // Summary of the team run.
  const summary = page.getByRole('region', { name: 'Run summary' });
  await expect(summary).toContainText('less context read');
  await expect(summary).toContainText('same verdict as baseline');
  await expect(summary).toContainText('replays match');
  const team = page.getByRole('button', { name: /Northwind team decisions/ });
  await expect(team).toHaveAttribute('aria-pressed', 'true');

  // The docket lists every plan with its verdict.
  const docket = page.getByRole('table');
  await expect(docket.locator('tbody tr')).toHaveCount(14);
  await expect(docket).toContainText('claude-code');

  // Open a REVIEW ruling: plain words, both sides, receipt, replay.
  await page.getByRole('button', { name: 'Why plan_10: Review' }).click();
  const why = page.getByRole('complementary');
  await expect(why.getByRole('heading', { name: /Why review/ })).toBeFocused();
  await expect(why).toContainText('claude-code proposed');
  const sides = why.getByRole('region', { name: 'The conflict, both sides' });
  await expect(sides).toContainText('The plan says');
  await expect(sides).toContainText('DEC-109');
  await expect(why.getByRole('region', { name: 'Receipt' })).toContainText('pc_286334057d26f619');
  await expect(why.getByRole('status')).toContainText('Replayed from its trace');
  await why.getByRole('button', { name: 'Replay it now' }).click();
  await expect(why.getByRole('status')).toContainText('same receipt pc_286334057d26f619');

  // A stop says what would change it, and the way through was checked on this page.
  await page.getByRole('button', { name: 'Why plan_02: Stop' }).click();
  const change = why.getByRole('region', { name: 'What would change it' });
  await expect(change).toContainText('Without DEC-102');
  await expect(change).toContainText('The approval threshold for refund is $5,000.');
  await expect(change).toContainText('comes to Clear');

  // Filter the docket to the stops only.
  await page.getByRole('button', { name: /^Stop 9$/ }).click();
  await expect(docket.locator('tbody tr')).toHaveCount(9);

  // Switch to the maths and physics run.
  await page.getByRole('button', { name: /Maths and physics/ }).click();
  await expect(page.getByRole('button', { name: /Maths and physics/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(docket.locator('tbody tr')).toHaveCount(20);
  await expect(docket).toContainText('Planck constant');

  // The Planck plan: stopped now, but clear while the 2014 value stood.
  await page.getByRole('button', { name: 'Why sci_plan_01: Stop' }).click();
  const history = why.getByRole('region', { name: 'How the ruling changed over time' });
  await expect(history).toBeVisible();
  await expect(history.getByRole('button', { name: /to now: Stop/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(history).toContainText('SCI-H-EXACT');
  await history.getByRole('button', { name: '2015 to 2019: Clear' }).click();
  await expect(history).toContainText('which is what decision SCI-H-2014 says');
  expect(errors).toEqual([]);
});

test('a visitor rules on their own plan and sees what a changed decision flips', async ({ page }) => {
  await page.goto('/#/app/meko');
  const own = page.getByRole('status', { name: 'Your ruling' });
  await page.getByRole('textbox', { name: 'Your plan' }).fill('The ledger service is owned by @zoe.');
  await page.getByRole('button', { name: 'Rule on it' }).click();
  await expect(own).toContainText('Stop');
  await expect(own).toContainText('DEC-103');
  // The way through it is offered goes back through the same check.
  await own.getByRole('button', { name: 'Rule on this plan' }).click();
  await expect(own).toContainText('Clear');
  await expect(own).toContainText('Agrees with DEC-103');
  await page.getByRole('button', { name: 'Loosely worded' }).click();
  await expect(own).toContainText('That is not a pass');
  await expect(own).toContainText('DEC-101');

  // A decision that arrives late: the plan it breaks never read it.
  const flips = page.getByRole('status', { name: 'What flips' });
  await page.getByRole('button', { name: 'See what flips' }).click();
  await expect(flips).toContainText('1 of 14 past rulings would flip');
  await expect(flips).toContainText('finds 0 of them');
  await expect(flips).toContainText('plan_12');
  await page.getByRole('button', { name: 'Withdraw one' }).click();
  await page.getByRole('button', { name: 'See what flips' }).click();
  await expect(flips).toContainText('plan_01');
});

test('every block is visible after going back to a view', async ({ page }) => {
  await enterApp(page, 'meko');
  await page.getByRole('button', { name: 'Plan check', exact: true }).first().click();
  await page.goBack();
  const card = page.getByRole('heading', { name: 'Try your own plan' });
  await expect(card).toBeVisible();
  await expect.poll(() => card.evaluate((el) => getComputedStyle(el.closest('.card')!).opacity)).toBe('1');
});
