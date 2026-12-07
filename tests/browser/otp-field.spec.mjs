import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/otp-field.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('OTP status, masked presentation, roving focus and form values',async({page})=>{
 const group=page.getByRole('group',{name:'Code'}),inputs=group.locator('input.palm-ui-otp-input__native');
 await expect(inputs).toHaveCount(4);await expect(inputs.nth(0)).toHaveAttribute('tabindex','0');await expect(inputs.nth(1)).toHaveAttribute('tabindex','-1');
 await inputs.nth(0).fill('１２٣۴');await expect(inputs.nth(3)).toBeFocused();
 expect(await page.evaluate(()=>window.api.complete)).toEqual(['1234']);
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('code'))).toBe('1234');
 await page.evaluate(()=>window.api.field.update({status:'success',mask:true}));
 await expect(group).toHaveAttribute('data-status','success');await expect(group.locator('.palm-ui-otp-input__ring')).toHaveCount(4);
 await expect(group.locator('.palm-ui-otp-input__digit')).toHaveText(['•','•','•','•']);
 await expect(inputs.nth(3)).toBeFocused();await expect(inputs.nth(3)).toHaveAttribute('type','password');
 await page.evaluate(()=>window.api.field.update({status:'error'}));
 await expect(inputs.nth(0)).toHaveAttribute('aria-invalid','true');
 await expect(group.getByRole('status')).toHaveText('Проверьте код подтверждения.');
});
test('length changes preserve focus, original reset baseline and silent external values',async({page})=>{
 const group=page.getByRole('group',{name:'Code'}),inputs=group.locator('input.palm-ui-otp-input__native');
 await inputs.nth(2).focus();
 await page.evaluate(()=>window.api.field.update({length:6,value:'12345'}));
 await expect(inputs).toHaveCount(6);await expect(inputs.nth(2)).toBeFocused();
 expect(await page.evaluate(()=>window.api.events)).toEqual([]);
 await page.getByRole('button',{name:'Reset'}).click();await expect.poll(()=>page.evaluate(()=>window.api.field.value)).toBe('1');
 await expect(inputs.nth(0)).toHaveValue('1');await expect(inputs.nth(1)).toHaveValue('');
 await page.evaluate(()=>window.api.field.update({disabled:true}));await expect(inputs.nth(0)).toBeDisabled();
 await page.evaluate(()=>{window.api.field.destroy();window.api.field.destroy()});await expect(group).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
});
