/** The court agents ask: the runtime starts, the page works with no key, and an agent's change waits for a person. */
import { expect, test } from '@playwright/test';

test('the landing page leads to the court, and a plan is ruled on by hand', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Ask the court' }).first().click();
  await expect(page).toHaveURL(/#\/app\/court$/);
  await expect(page.locator('#assistant-status')).toContainText('AI provider key');
  await expect(page.getByText('6 website actions connected')).toBeVisible();
  await page.getByRole('button', { name: 'Rule on it', exact: true }).click();
  const ruling = page.getByRole('status', { name: 'Latest ruling' });
  await expect(ruling).toContainText('Stop');
  await expect(ruling).toContainText('DEC-101');
  await ruling.getByRole('button', { name: 'Rule on this plan' }).click();
  await expect(ruling).toContainText('Clear');
  expect(errors).toEqual([]);
});

test('a decision an agent wants withdrawn waits for the visitor, and Escape keeps it', async ({ page }) => {
  await page.goto('/#/app/court');
  await expect(page.locator('#assistant-status')).toContainText('AI provider key');
  const ask = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __nsweb: { engine: any } }).__nsweb;
      return engine
        .onActionConfirm([
          {
            action: 'withdraw_decision',
            origin: location.origin,
            effect: 'irreversible',
            arguments: { id: 'DEC-101' },
          },
        ])
        .catch((e: Error) => e.message);
    });
  const answer = ask();
  const dialog = page.getByRole('dialog', { name: 'Withdraw this decision?' });
  await expect(dialog).toContainText('DEC-101');
  await expect(dialog).toContainText('plan_01 STOP to');
  await page.keyboard.press('Escape');
  expect(await answer).toBe(false);
  await page.getByText('All decisions in force').click();
  await page.getByRole('button', { name: 'Withdraw DEC-101' }).click();
  await dialog.getByRole('button', { name: 'Withdraw the decision' }).click();
  await expect(page.getByRole('status', { name: 'What changed' })).toContainText('plan_01');
  expect(await ask()).toContain('DEC-101');
});

test('an agent asks for a ruling, and only the visitor’s own words stop a plan', async ({ page }) => {
  const PLAN = 'This merchant payout does not require additional approval.';
  // A script stands in for the model: it asks for a ruling, then answers. No key is real and nothing leaves the browser.
  const asked: string[] = [];
  await page.route('https://api.otari.ai/**', async (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (!route.request().url().endsWith('/chat/completions'))
      return route.fulfill({ status: 200, headers, json: { data: [] } });
    const body = route.request().postDataJSON() as {
      messages: Array<{ role: string; content: string }>;
    };
    const last = body.messages[body.messages.length - 1]!;
    if (last.role === 'tool') asked.push(last.content);
    const delta =
      last.role === 'tool'
        ? { content: 'The court has ruled.' }
        : {
            tool_calls: [
              {
                index: 0,
                id: `call_${asked.length}`,
                type: 'function',
                function: { name: 'website_rule_on_plan', arguments: JSON.stringify({ plan: PLAN }) },
              },
            ],
          };
    const finish = last.role === 'tool' ? 'stop' : 'tool_calls';
    const chunk = (d: object, f: string | null) =>
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: d, finish_reason: f }] })}\n\n`;
    await route.fulfill({
      status: 200,
      headers: { ...headers, 'Content-Type': 'text/event-stream' },
      body: `${chunk(delta, null)}${chunk({}, finish)}data: [DONE]\n\n`,
    });
  });
  await page.goto('/#/app/court');
  await page.locator('#ns-key').fill('not-a-real-key');
  await page.locator('#ns-apply').click();
  const ruling = page.getByRole('status', { name: 'Latest ruling' });

  // The visitor never said it, so the agent's sentence can only ask for a person.
  await page.locator('#ns-input').fill('Can my agent pay the merchant?');
  await page.locator('#ns-send').click();
  await expect(ruling).toContainText('R-1');
  await expect(ruling).toContainText('an agent’s wording');

  // Typed by the visitor, the same sentence is stopped.
  await expect.poll(() => asked.length).toBe(1);
  await page.locator('#ns-input').fill(`May it do this? ${PLAN}`);
  await page.locator('#ns-send').click();
  await expect(ruling).toContainText('R-2');
  await expect(ruling).toContainText('A way through');
  expect(asked[0]).toContain('REVIEW');
  await expect.poll(() => asked[1] ?? '').toContain('STOP');
});

test('a visitor’s own rules stop a plan, and the ruling checks out in someone else’s browser', async ({
  page,
  browser,
}) => {
  await page.goto('/#/app/court');
  await page.getByText('Use your own rules instead').click();
  await page
    .getByRole('textbox', { name: 'Your own rules' })
    .fill('# Rules\n- The refund limit is $500.\n2. All pull requests must be reviewed by two people.');
  await page.getByRole('button', { name: 'Rule by these' }).click();
  const changed = page.getByRole('status', { name: 'What changed' });
  await expect(changed).toContainText('2 of your rules');
  await expect(changed).toContainText('cannot read these');
  await page.getByRole('textbox', { name: 'The plan' }).fill('The refund limit is $800.');
  await page.getByRole('button', { name: 'Rule on it', exact: true }).click();
  const ruling = page.getByRole('status', { name: 'Latest ruling' });
  await expect(ruling).toContainText('RULE-1');
  // With no clipboard the page shows the link instead.
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await ruling.getByRole('button', { name: 'Copy a link to this ruling' }).click();
  const link = await page.getByRole('textbox', { name: 'Link to this ruling' }).inputValue();

  const other = await browser.newPage();
  await other.goto(link);
  const sent = other.getByRole('region', { name: 'A ruling someone sent you' });
  await expect(sent).toContainText('same receipt');
  await expect(sent).toContainText('RULE-1');
  await expect(other).toHaveURL(/#\/app\/court$/);
  await expect(other.getByText('decisions of a made-up payments team')).toBeVisible();
  await sent.getByRole('button', { name: 'Close it' }).click();
  await expect(sent).toHaveCount(0);
  await other.close();
});

test('the gate refuses an agent’s order on another page, and lets the site ask about a small one', async ({
  page,
}) => {
  await page.goto('/demo/shop.html');
  const said = page.getByRole('status', { name: 'What happened' });
  await page.getByRole('button', { name: 'Let the agent order' }).click();
  await expect(said).toContainText('Refused before you were asked');
  await page.getByRole('spinbutton').fill('50');
  await page.getByRole('button', { name: 'Let the agent order' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Place the order' }).click();
  await expect(said).toContainText('$50');
  await page.getByRole('button', { name: 'Let the agent order' }).click();
  await page.keyboard.press('Escape');
  await expect(said).toContainText('You said no');
});
