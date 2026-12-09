import { test, expect } from './coverage-fixture.mjs';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/browser/password-worker.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
});
test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.api?.dispose());
});

test('worker-backed field sends only the latest waiting job and ignores superseded scores', async ({ page }) => {
  const input = page.getByLabel('Worker password', { exact: true });
  const state = () => page.evaluate(() => window.api.field.strength);
  const requests = () => page.evaluate(() => window.api.requests.map(({ value, userInputs }) => ({ value, userInputs })));
  await expect.poll(() => page.evaluate(() => window.api.workerCount())).toBe(0);
  await input.fill('first fixture');
  await expect.poll(requests).toEqual([{ value: 'first fixture', userInputs: ['fixture-account'] }]);
  await expect.poll(state).toEqual({ status: 'pending', score: null });
  await input.fill('middle fixture');
  await input.fill('final fixture');
  await expect.poll(state).toEqual({ status: 'pending', score: null });
  expect(await requests()).toHaveLength(1);
  await page.evaluate(() => window.api.reply(0, 1));
  await expect.poll(requests).toEqual([
    { value: 'first fixture', userInputs: ['fixture-account'] },
    { value: 'final fixture', userInputs: ['fixture-account'] },
  ]);
  expect(await state()).toEqual({ status: 'pending', score: null });
  await page.evaluate(() => window.api.reply(1, 4));
  await expect.poll(state).toEqual({ status: 'ready', score: 4 });
  await expect(page.getByRole('meter')).toHaveAttribute('aria-valuenow', '4');
  const ready = await page.evaluate(() => window.api.states.filter(s => s.status === 'ready'));
  expect(ready).toEqual([{ status: 'ready', score: 4 }]);
  expect(await page.evaluate(() => window.api.workerCount())).toBe(1);
  expect(await page.evaluate(() => window.api.terminations)).toEqual([]);
});

test('worker execution failure becomes an error state and a later request creates a fresh worker', async ({ page }) => {
  const input = page.getByLabel('Worker password', { exact: true });
  const state = () => page.evaluate(() => window.api.field.strength);
  await input.fill('first fixture');
  await expect.poll(() => page.evaluate(() => window.api.requests.length)).toBe(1);
  await page.evaluate(() => window.api.fail());
  await expect.poll(state).toEqual({ status: 'error', score: null });
  expect(await page.evaluate(() => window.api.terminations)).toEqual([0]);
  await input.fill('second fixture');
  await expect.poll(() => page.evaluate(() => window.api.requests.length)).toBe(2);
  expect(await page.evaluate(() => window.api.workerCount())).toBe(2);
  await page.evaluate(() => window.api.reply(1, 2));
  await expect.poll(state).toEqual({ status: 'ready', score: 2 });
  await expect(page.getByRole('meter')).toHaveAttribute('aria-valuenow', '2');
  await page.evaluate(() => { window.api.dispose(); window.api.dispose(); });
  expect(await page.evaluate(() => window.api.terminations)).toEqual([0, 1]);
  await expect(input).toHaveCount(0);
  await expect(page.locator('#keep')).toHaveText('Caller content');
});

test('disposing the field with a running worker cancels pending publication and terminates the real worker once', async ({page}) => {
  const input = page.getByLabel('Worker password', {exact:true});
  await input.fill('active fixture');
  await expect.poll(() => page.evaluate(() => window.api.requests.length)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.api.field.strength)).toEqual({status:'pending',score:null});
  const before = await page.evaluate(() => window.api.states.slice());
  expect(await page.evaluate(() => window.api.terminations)).toEqual([]);
  await page.evaluate(() => { window.api.dispose(); window.api.dispose(); });
  await expect(input).toHaveCount(0);
  expect(await page.evaluate(() => window.api.terminations)).toEqual([0]);
  expect(await page.evaluate(() => window.api.states)).toEqual(before);
  await expect(page.locator('#keep')).toHaveText('Caller content');
});
