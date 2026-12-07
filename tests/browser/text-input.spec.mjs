import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/text-input.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('masked input submits raw values, validates incomplete data and resets',async({page})=>{
 const input=page.getByRole('textbox',{name:'Code',exact:true});await expect(input).toHaveValue('1234');
 expect(await input.evaluate(el=>el.validity.valid)).toBe(false);
 await input.focus();await input.fill('5678 9012');await expect(input).toHaveValue('5678 9012');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('code'))).toBe('56789012');
 expect(await input.evaluate(el=>el.validity.valid)).toBe(true);
 await page.getByRole('button',{name:'Reset'}).click();await expect.poll(()=>page.evaluate(()=>window.api.input.value)).toBe('1234');await expect(input).toHaveValue('1234');
});
test('input group retains editor and segments through external presentation changes',async({page})=>{
 const input=page.getByRole('textbox',{name:'Website',exact:true});await input.focus();await input.fill('example.org');await input.evaluate(el=>el.dataset.identity='stable');
 await page.evaluate(()=>window.api.group.update({showDividers:false,error:'Invalid',appearance:'subtle'}));
 await expect(input).toHaveValue('example.org');await expect(input).toBeFocused();await expect(input).toHaveAttribute('data-identity','stable');await expect(input).toHaveAttribute('aria-invalid','true');
 await expect(page.locator('.palm-ui-input-group--composed')).toHaveAttribute('data-hide-dividers','true');
 await page.getByRole('button',{name:'Clear'}).click();await expect(input).toHaveValue('');await expect(input).toBeFocused();
 await page.evaluate(()=>{window.api.group.destroy();window.api.input.destroy();});await expect(page.locator('.palm-ui-field')).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
});
