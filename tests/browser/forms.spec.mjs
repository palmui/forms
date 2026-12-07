import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('native OTP handles Unicode input, paste, form validation, reset and teardown',async({page})=>{
 const first=page.getByRole('textbox',{name:'Code 1'}),second=page.getByRole('textbox',{name:'Code 2'});
 await first.fill('１２٣۴');await expect(page.locator('#code')).toHaveValue('1234');
 expect(await page.evaluate(()=>window.completed)).toEqual(['1234']);
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('code'))).toBe('1234');
 await second.focus();await page.keyboard.press('Backspace');await expect(page.locator('#code')).toHaveValue('134');
 expect(await page.evaluate(()=>document.querySelector('#form').checkValidity())).toBe(false);
 await page.getByRole('button',{name:'Reset'}).click();await expect(first).toHaveValue('');
 await expect(page.locator('#code')).toHaveValue('');
 await page.evaluate(()=>{window.otp.destroy();window.otp.destroy();});
 await expect(first).toHaveAttribute('maxlength','1');
});
test('email suggestions preserve case and canonical form values, with native reset',async({page})=>{
 const plain=page.getByLabel('Plain email');await plain.fill('Case@ex');
 await expect(page.locator('datalist option')).toHaveCount(2);
 await plain.fill('Case@example.net');
 await page.getByLabel('Account').fill('User');
 await page.getByLabel('Domain').selectOption('example.net');
 await expect(page.locator('#address')).toHaveValue('User@example.net');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('address'))).toBe('User@example.net');
 await page.getByLabel('Account').fill('Other@example.org');
 await expect(page.locator('#address')).toHaveValue('Other@example.org');
 await page.getByRole('button',{name:'Reset'}).click();await expect(page.locator('#address')).toHaveValue('');
 await expect(page.getByLabel('Domain')).toHaveValue('example.com');
 await page.evaluate(()=>{window.email.destroy();window.combined.destroy();});
 await expect(page.locator('datalist')).toHaveCount(0);await expect(plain).not.toHaveAttribute('list');
});
