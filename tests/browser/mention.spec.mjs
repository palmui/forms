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

for(const mode of ['textarea','contenteditable'])for(const emit of ['default','false']){
  test('Mention programmatic input events in '+mode+' with '+emit,async({page})=>{
    await page.goto('/tests/browser/mention.html?mode='+mode+'&emit='+emit+'&two');
    await expect(page.locator('body')).toHaveAttribute('data-ready','true');
    const editor=page.getByRole('textbox',{name:'Mention input'}),dropdown=page.locator('.fixture-mention');
    const read=()=>editor.evaluate(el=>({text:el instanceof HTMLTextAreaElement?el.value:el.textContent,inputs:window.api.inputs(),mentions:window.api.mentions(),selections:[...window.api.selections]}));
    try{
      const before=await read();
      await page.evaluate(()=>window.api.push({id:42,name:'Sam Lee'}));
      const pushed=await read();
      expect(pushed.text).toContain('@Sam Lee');
      expect(pushed.mentions).toEqual([{id:'42',name:'Sam Lee'}]);
      expect(pushed.inputs-before.inputs).toBe(emit==='default'?1:0);
      expect(pushed.selections).toEqual([]);
      await page.evaluate(()=>window.api.clear());
      const cleared=await read();
      expect(cleared.text).toBe('');
      expect(cleared.mentions).toEqual([]);
      expect(cleared.inputs-pushed.inputs).toBe(emit==='default'?1:0);
      expect(cleared.selections).toEqual([]);
      // Ordinary user selection emits an input regardless of the programmatic flag.
      await editor.click();await editor.pressSequentially('@Ale');
      // Earlier query results also contain Alex, but only the final query excludes Alice.
      const options=dropdown.getByRole('option');
      await expect(options).toHaveCount(1);
      await expect(options.first()).toContainText('Alex Morgan');
      await expect(options.first()).toHaveAttribute('aria-selected','true');
      await expect(editor).toHaveAttribute('aria-activedescendant',await options.first().getAttribute('id'));
      const typed=await read();
      await editor.press('ArrowDown');await editor.press('Enter');
      await expect.poll(()=>read()).toMatchObject({inputs:typed.inputs+1,mentions:[{id:'1',name:'Alex Morgan'}],selections:['Alex Morgan']});
      expect((await read()).text).toContain('@Alex Morgan');
      await expect(editor).toBeFocused();
    }finally{await page.evaluate(()=>window.api.destroy());}
    await expect(dropdown).toHaveCount(0);await expect(editor).toBeAttached();
  });
}

async function comparePaint(page, before, after) {
  return page.evaluate(async ({ before, after }) => {
    async function decode(data) {
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob());
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
      return { width: image.width, height: image.height, pixels: ctx.getImageData(0, 0, image.width, image.height).data };
    }
    const a = await decode(before), b = await decode(after);
    const luminance = (pixels, offset) => [0, 1, 2].reduce((sum, i) => {
      const v = pixels[offset + i] / 255;
      return sum + (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i];
    }, 0);
    if (a.width !== b.width || a.height !== b.height) throw new Error('Suggestion geometry changed');
    let changed = 0, contrasting = 0;
    for (let i = 0; i < a.pixels.length; i += 4) {
      if (![0, 1, 2].some(j => a.pixels[i + j] !== b.pixels[i + j])) continue;
      changed++;
      const x = luminance(a.pixels, i), y = luminance(b.pixels, i);
      if ((Math.max(x, y) + .05) / (Math.min(x, y) + .05) >= 3) contrasting++;
    }
    return { changed, contrasting };
  }, { before: before.toString('base64'), after: after.toString('base64') });
}

for (const mode of ['textarea', 'contenteditable']) for (const theme of ['midnight', 'paper']) for (const forcedColors of ['active', 'none']) {
  test(`Mention keyboard active suggestion is visibly distinct: ${mode}/${theme}/${forcedColors}`, async ({ page }) => {
    await page.emulateMedia({ forcedColors, reducedMotion: 'reduce' });
    await page.goto('/tests/browser/mention.html?mode=' + mode + '&two');
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
    await page.evaluate(theme => { document.documentElement.dataset.palmTheme = theme; }, theme);
    const editor = page.getByRole('textbox', { name: 'Mention input' });
    const dropdown = page.locator('.fixture-mention');
    const options = dropdown.getByRole('option');
    const capture = () => Promise.all([0, 1].map(i => options.nth(i).screenshot({ animations: 'disabled', caret: 'hide' })));
    const state = () => editor.evaluate(el => ({ text: el instanceof HTMLTextAreaElement ? el.value : el.textContent, inputs: window.api.inputs(), selections: [...window.api.selections] }));
    async function active(index) {
      await expect(editor).toBeFocused();
      await expect(options.nth(index)).toHaveAttribute('aria-selected', 'true');
      await expect(options.nth(1 - index)).toHaveAttribute('aria-selected', 'false');
      await expect(editor).toHaveAttribute('aria-activedescendant', await options.nth(index).getAttribute('id'));
    }
    await page.keyboard.press('Tab'); await expect(editor).toBeFocused();
    await editor.pressSequentially('@Al');
    await expect(options).toHaveCount(2);
    await expect(options.nth(0)).toContainText('Alex Morgan');
    await expect(options.nth(1)).toContainText('Alice Jordan');
    await page.mouse.move(0, 0);
    await active(0);
    const initial = await state(), first = await capture();
    await page.keyboard.press('ArrowDown'); await active(1);
    expect(await state()).toEqual(initial);
    const second = await capture();
    for (let i = 0; i < 2; i++) {
      const diff = await comparePaint(page, first[i], second[i]);
      expect(diff.changed, JSON.stringify(diff)).toBeGreaterThan(30);
      if (forcedColors === 'active') expect(diff.contrasting, JSON.stringify(diff)).toBeGreaterThan(30);
    }
    await page.keyboard.press('ArrowUp'); await active(0);
    expect(await state()).toEqual(initial);
    const restored = await capture();
    for (let i = 0; i < 2; i++) expect((await comparePaint(page, first[i], restored[i])).changed).toBe(0);
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await expect.poll(state).toMatchObject({ inputs: initial.inputs + 1, selections: ['Alice Jordan'] });
    expect((await state()).text).toContain('@Alice Jordan');
    await expect(editor).toBeFocused();
    await page.keyboard.press('Tab'); await expect(page.getByRole('button', { name: 'After' })).toBeFocused();
  });
}
