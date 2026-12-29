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
  await expect(page.getByText('10 website actions connected')).toBeVisible();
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

test('the clerk hands a release to the release clerk, which asks the three team sites', async ({ page }) => {
  // A script stands in for the model and only picks which tool to call. The sites and the answer are real.
  const given: string[] = [];
  await page.route('https://api.otari.ai/**', async (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (!route.request().url().endsWith('/chat/completions'))
      return route.fulfill({ status: 200, headers, json: { data: [] } });
    const body = route.request().postDataJSON() as {
      messages: Array<{ role: string; content: string }>;
      tools?: Array<{ function: { name: string } }>;
    };
    const last = body.messages[body.messages.length - 1]!;
    if (last.role === 'tool') given.push(last.content);
    const tools = (body.tools ?? []).map((t) => t.function.name);
    const pick = ['release_clerk', 'website_check_team_sites'].find((t) => tools.includes(t));
    const delta =
      last.role === 'tool' || !pick
        ? { content: last.role === 'tool' ? `The tool said: ${last.content.slice(0, 200)}` : 'No tool.' }
        : {
            tool_calls: [
              {
                index: 0,
                id: `call_${pick}`,
                type: 'function',
                function: {
                  name: pick,
                  arguments: pick === 'release_clerk' ? '{"request":"Ask the three teams."}' : '{}',
                },
              },
            ],
          };
    const chunk = (d: object, f: string | null) =>
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: d, finish_reason: f }] })}\n\n`;
    await route.fulfill({
      status: 200,
      headers: { ...headers, 'Content-Type': 'text/event-stream' },
      body: `${chunk(delta, null)}${chunk({}, 'tool_calls' in delta ? 'tool_calls' : 'stop')}data: [DONE]\n\n`,
    });
  });
  await page.goto('/#/app/court');
  await page.locator('#ns-key').fill('not-a-real-key');
  await page.locator('#ns-apply').click();
  await page.locator('#ns-input').fill('Can what the three teams want to release go out together?');
  await page.locator('#ns-send').click();
  await expect.poll(() => given.length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  expect(given[0]).toContain('100s >= 115s is false');
  expect(given[0]).toContain('"answered":true');
  expect(given[0]).not.toContain('"answered":false');
  expect(given[1]).toContain('STOP');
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

test('the visitor sees the whole message to another site, with what is private marked', async ({ page }) => {
  // A script stands in for the model: it asks the partner, and puts an address where the usual card stops showing.
  let sent = '';
  const tail = 'Reply to sam@example.com.';
  const message = `${'Did the maintainers already decide on default exports? '.repeat(3)}${tail}`;
  let turns = 0;
  await page.route('https://muratbhh222-hub.github.io/**', (r) => {
    sent = r.request().url();
    return r.abort();
  });
  await page.route('https://api.otari.ai/**', async (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (!route.request().url().endsWith('/chat/completions'))
      return route.fulfill({ status: 200, headers, json: { data: [] } });
    const body = route.request().postDataJSON() as {
      tools: Array<{ function: { name: string } }>;
    };
    const name = body.tools.map((t) => t.function.name).find((n) => n.includes('already_decided'))!;
    const delta = turns++
      ? { content: 'The partner was not asked.' }
      : {
          tool_calls: [
            {
              index: 0,
              id: 'c1',
              type: 'function',
              function: { name, arguments: JSON.stringify({ request: message }) },
            },
          ],
        };
    const chunk = (d: object, f: string | null) =>
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: d, finish_reason: f }] })}\n\n`;
    await route.fulfill({
      status: 200,
      headers: { ...headers, 'Content-Type': 'text/event-stream' },
      body: `${chunk(delta, null)}${chunk({}, 'tool_calls' in delta ? 'tool_calls' : 'stop')}data: [DONE]\n\n`,
    });
  });
  await page.goto('/#/app/court');
  await page.locator('#ns-key').fill('not-a-real-key');
  await page.locator('#ns-apply').click();
  await page.locator('#ns-input').fill('Ask Already Decided about default exports.');
  await page.locator('#ns-send').click();
  const card = page.locator('.ns-consent');
  await expect(card).toContainText('contains an email address');
  await expect(card).toContainText(tail);
  await expect(card.locator('mark')).toHaveText('sam@example.com');
  await card.getByRole('button', { name: 'Decline' }).click();
  await expect(page.locator('#ns-msgs')).toContainText('The partner was not asked.');
  expect(sent).toBe('');
});

test('a shop’s journal goes to the court, and a stricter rule is tried on what was agreed to', async ({
  page,
}) => {
  await page.goto('/demo/shop.html');
  await page
    .getByLabel("The shop's rules, one on each line")
    .fill('Orders over $1,000 require approval from finance.');
  await page.getByRole('button', { name: 'Let the agent order' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Place the order' }).click();
  await page.getByRole('button', { name: 'See the usual card' }).click();
  await expect(page.locator('.ns-consent')).not.toContainText('sam@example.com');
  await page.getByRole('button', { name: 'See it with the check on' }).click();
  await expect(page.locator('.ns-consent mark')).toHaveText(['sam@example.com', '+44 7700 900123']);
  await page.locator('.ns-consent').getByRole('button', { name: 'Decline' }).click();
  await page.getByRole('link', { name: 'Try a new rule on this journal' }).click();
  await expect(page.getByText('A journal from the made-up shop: 1 action and 1 message')).toBeVisible();
  await page.getByRole('button', { name: 'Try it', exact: true }).click();
  const would = page.getByRole('status', { name: 'What the rule would do' });
  await expect(would).toContainText('stopped 1 more of 1 action');
  await expect(would).toContainText('A person had agreed to 1');
  await expect(would).toContainText('Replace the old rule');
  // A bad link leaves the journal open and says so, without the old result.
  await page.evaluate(() => void (location.hash = '#/app/court?journal=broken'));
  await expect(would).toHaveText('That link does not hold a whole journal. Ask for it again.');
  await expect(page.getByText('A journal from the made-up shop')).toBeVisible();
});
