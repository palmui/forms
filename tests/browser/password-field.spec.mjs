import {test,expect} from './coverage-fixture.mjs';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/password-field.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('password composition retains value, focus and selection with visibility, counter and presentation changes',async({page})=>{
 const input=page.getByLabel('Password',{exact:true}),root=page.locator('.palm-ui-password-input');
 await input.fill('example-2026');await expect(root.locator('.palm-ui-field-counter__text')).toHaveText('12 / 12');
 await expect(root.getByRole('meter')).toHaveAttribute('aria-valuenow','3');
 await input.evaluate(el=>el.setSelectionRange(2,5));await root.getByRole('button',{name:'Показать пароль'}).click();
 await expect(input).toHaveAttribute('type','text');await expect(input).toBeFocused();
 expect(await input.evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([2,5]);
 await page.evaluate(()=>window.api.field.update({variant:'underline',underlineOrigin:'left',showIcon:false,strengthVariant:'progress'}));
 await expect(root.locator('.palm-ui-field')).toHaveClass(/palm-ui-field--underline/);await expect(root.locator('.palm-ui-input-adornment--leading')).toHaveCount(0);
 await expect(root.locator('.palm-ui-password-strength__fill')).toHaveCSS('transform','matrix(0.75, 0, 0, 1, 0, 0)');
 await expect(input).toHaveValue('example-2026');await expect(input).toBeFocused();
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('password'))).toBe('example-2026');
 await page.getByRole('button',{name:'Reset'}).click();await expect(input).toHaveValue('');await expect(input).toHaveAttribute('type','password');
 expect(await page.evaluate(()=>window.api.visible)).toEqual([true,false]);
});
test('assessment is canceled when disabled or destroyed and exposes no secret in its snapshot',async({page})=>{
 const input=page.getByLabel('Password',{exact:true}),root=page.locator('.palm-ui-password-input');
 await input.fill('secret');
 await page.evaluate(()=>window.api.field.update({strengthEstimator:(_value,context)=>new Promise(resolve=>{window.resolveStrength=resolve;window.signal=context.signal})}));
 await expect.poll(()=>page.evaluate(()=>Boolean(window.signal))).toBe(true);
 await page.evaluate(()=>window.api.field.update({showStrength:false}));await expect(root.locator('.palm-ui-password-strength')).toHaveCount(0);
 expect(await page.evaluate(()=>window.signal.aborted)).toBe(true);
 await page.evaluate(()=>{window.resolveStrength(4);window.api.field.destroy();window.api.field.destroy()});
 await expect(root).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
 expect(await page.evaluate(()=>window.api.states.every(state=>Object.keys(state).sort().join(',')==='score,status'))).toBe(true);
});
