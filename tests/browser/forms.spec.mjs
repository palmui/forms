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

test('native phone formatting, country switch and form reset preserve canonical values',async({page})=>{
 const phone=page.getByLabel('Phone',{exact:true}),country=page.getByLabel('Country',{exact:true});
 await phone.fill('4155552671');
 await expect(page.locator('#phone-value')).toHaveValue('+14155552671');
 expect(await phone.evaluate(el=>el.checkValidity())).toBe(true);
 await country.selectOption('GB');await expect(page.locator('#phone-value')).toHaveValue('+444155552671');
 await phone.fill('2079460018');await expect(page.locator('#phone-value')).toHaveValue('+442079460018');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('phone'))).toBe('+442079460018');
 await page.getByRole('button',{name:'Reset'}).click();await expect(country).toHaveValue('US');await expect(phone).toHaveValue('');
 expect(await phone.evaluate(el=>el.checkValidity())).toBe(false);
 await page.evaluate(()=>window.phone.destroy());await expect(country.locator('option')).toHaveCount(0);
});
test('native currency localizes display and preserves exact step and form value',async({page})=>{
 const amount=page.getByRole('spinbutton',{name:'Amount'});
 await expect(amount).toHaveValue('12.50');await amount.focus();await expect(amount).toHaveValue('12.5');
 await amount.fill('0.2');await page.keyboard.press('ArrowUp');await expect(amount).toHaveValue('0.3');
 await page.getByRole('button',{name:'Increase'}).click();await expect(amount).toHaveValue('0.4');await expect(amount).toBeFocused();
 await amount.fill('105');await expect(amount).toHaveValue('105');
 expect(await page.evaluate(()=>window.amount.getSnapshot())).toMatchObject({value:105,valid:false});
 expect(await amount.evaluate(el=>el.checkValidity())).toBe(false);
 await page.getByRole('button',{name:'Reset'}).click();await expect(amount).toHaveValue('12.50');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('amount'))).toBe('12.5');
 await page.evaluate(()=>window.amount.destroy());await expect(page.locator('#amount')).not.toHaveAttribute('role');
});
test('native password strength is local, visibility resets and teardown restores attributes',async({page})=>{
 const input=page.getByLabel('Password',{exact:true});
 await input.fill('a-long-example-password-2026');
 await expect.poll(()=>page.evaluate(()=>window.password.getSnapshot().status)).toBe('ready');
 expect(await page.evaluate(()=>Object.keys(window.password.getSnapshot()).sort())).toEqual(['score','status']);
 await page.getByRole('button',{name:'Показать пароль'}).click();await expect(input).toHaveAttribute('type','text');
 await page.getByRole('button',{name:'Reset'}).click();await expect(input).toHaveAttribute('type','password');
 await expect(input).toHaveValue('');await expect.poll(()=>page.evaluate(()=>window.password.getSnapshot().status)).toBe('idle');
 await page.evaluate(()=>window.password.destroy());await expect(page.locator('#toggle')).not.toHaveAttribute('aria-controls');
});
