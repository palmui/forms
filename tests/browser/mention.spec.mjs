import { test, expect } from './coverage-fixture.mjs';

for (const mode of ['textarea', 'contenteditable']) {
  test('Mention adapter integrates real engine selection and teardown in ' + mode, async ({ page }) => {
    await page.goto('/tests/browser/mention.html?mode=' + mode);
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
    const editor = page.getByRole('textbox', { name: 'Mention input' });
    const dropdown = page.locator('.fixture-mention');
    try {
      await editor.click();
      await editor.pressSequentially('@Al');
      const option = dropdown.locator('.mention-item').filter({ hasText: 'Alex Morgan' });
      await expect(option).toBeVisible();
      // Only the caller class is supplied to the fixture; the adapter owns the Palm token.
      await expect(dropdown).toHaveClass(/(?:^|\s)palm-ui-mention-dropdown(?:\s|$)/);
      const before = await page.evaluate(() => window.api.inputs());
      await option.click();
      await expect.poll(() => page.evaluate(() => window.api.selections)).toEqual(['Alex Morgan']);
      if (mode === 'textarea') await expect(editor).toHaveValue(/@Alex Morgan/);
      else await expect(editor).toContainText('Alex Morgan');
      await expect.poll(() => page.evaluate(() => window.api.inputs())).toBeGreaterThan(before);
      const value = await editor.evaluate(el => el instanceof HTMLTextAreaElement ? el.value : el.textContent);
      await page.evaluate(() => { window.api.destroy(); window.api.destroy(); });
      await expect(dropdown).toHaveCount(0);
      await expect(editor).toBeAttached();
      expect(await editor.evaluate(el => el instanceof HTMLTextAreaElement ? el.value : el.textContent)).toBe(value);
      await editor.fill('');
      await page.evaluate(() => window.api.mount());
      await editor.click();
      await editor.pressSequentially('@Al');
      await expect(option).toBeVisible();
      await option.click();
      await expect.poll(() => page.evaluate(() => window.api.selections)).toEqual(['Alex Morgan', 'Alex Morgan']);
    } finally { await page.evaluate(() => window.api.destroy()); }
  });
}
