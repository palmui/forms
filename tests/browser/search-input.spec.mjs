import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/search-input.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('search panel tracks query, loading, Escape and external updates',async({page})=>{
 const input=page.getByRole('searchbox',{name:'Search',exact:true}),panel=page.getByRole('region',{name:'Results',exact:true});
 await input.focus();await expect(panel).toBeVisible();await expect(panel.getByRole('button')).toHaveText('Result abc');
 await input.fill('new');await expect(panel.getByRole('button')).toHaveText('Result new');await input.press('Enter');
 await page.evaluate(()=>window.api.field.update({loading:true}));await expect(input).toHaveAttribute('aria-busy','true');await expect(page.getByRole('status')).toHaveText('Loading');
 await input.press('Escape');await expect(input).toHaveValue('');await expect(panel).toHaveCount(0);await expect(input).toBeFocused();
 expect(await page.evaluate(()=>window.api.events)).toEqual([['change','new'],['search','new'],['change',''],['clear']]);
 await page.evaluate(()=>window.api.field.update({value:'external',loading:false}));await expect(input).toHaveValue('external');await expect(panel).toHaveCount(0);
});
test('outside closes, readonly prevents opening, and teardown leaves the host',async({page})=>{
 const input=page.getByRole('searchbox',{name:'Search',exact:true}),panel=page.getByRole('region',{name:'Results',exact:true});
 await input.click();await expect(panel).toBeVisible();await page.getByRole('button',{name:'Outside'}).click();await expect(panel).toHaveCount(0);
 await page.evaluate(()=>window.api.field.update({readonly:true}));await input.click();await expect(panel).toHaveCount(0);
 await page.evaluate(()=>{window.api.field.destroy();window.api.field.destroy()});await expect(input).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
});

test('retained panel updates preserve focused controls and close with focus without reopening',async({page})=>{
 const input=page.getByRole('searchbox',{name:'Stable search'}),panel=page.getByRole('region',{name:'Stable results'}),button=panel.getByRole('button',{name:'Filter'});
 await input.focus();await expect(panel).toBeVisible();await button.focus();await button.evaluate(el=>el.dataset.identity='retained');
 await page.evaluate(()=>window.api.stable.update({value:'after',loading:true}));await expect(panel).toContainText('after');
 await expect(button).toBeFocused();await expect(button).toHaveAttribute('data-identity','retained');
 await page.evaluate(()=>window.api.stable.close(true));await expect(input).toBeFocused();await expect(panel).toHaveCount(0);
 expect(await page.evaluate(()=>window.api.stableEvents)).toEqual(['mount','update','destroy']);
});
