import {test,expect} from './coverage-fixture.mjs';
const read=page=>page.evaluate(()=>api.read());
const update=(page,value)=>page.evaluate(value=>api.update(value),value);
async function mount(page,mode,panel=false){
  await page.goto('/tests/browser/search-clear-focus.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  await page.evaluate(({mode,panel})=>mountSearch(mode,panel),{mode,panel});
  await page.keyboard.press('Tab');expect((await read(page)).focus).toBe('before');
  await page.keyboard.press('Tab');expect((await read(page)).focus).toBe('input');
  await page.keyboard.press('Tab');expect(await read(page)).toMatchObject({focus:'clear',focusVisible:true,visible:'alpha',value:'alpha',payload:'alpha',events:[],clearSame:true,inputSame:true,open:panel});
}
for(const mode of ['document','open','closed']){
  for(const [scenario,query,focus,events] of [
    ['external-empty','','input',[]],['activation','','input',[['change',''],['clear']]],['external-nonempty','beta','clear',[]],
    ['outside','','after',[]],['input','','input',[]]
  ])for(const reverse of [false,true])test(`Search Clear focus ${mode}/${scenario}/${reverse?'reverse':'forward'}`,async({page})=>{
    await mount(page,mode);
    if(scenario==='activation')await page.keyboard.press('Space');
    else{
      if(scenario==='outside')await page.keyboard.press('Tab');
      if(scenario==='input')await page.keyboard.press('Shift+Tab');
      await update(page,query);
    }
    const expected={focus,focusVisible:true,visible:query,value:query,payload:query,events,inputSame:true,clearPresent:!!query,clearSame:!!query,open:false};
    expect(await read(page)).toMatchObject(expected);
    // Do not mistake a transient focus loss for successful restoration.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    expect(await read(page)).toMatchObject(expected);
    await page.keyboard.press(reverse?'Shift+Tab':'Tab');
    if(scenario==='outside'&&!reverse)return; // next page/browser chrome is outside the component contract
    const next=focus==='clear'?(reverse?'input':'after'):focus==='after'?'input':reverse?'before':'after';
    expect((await read(page)).focus).toBe(next);
  });
  for(const open of [false,true])test(`silent focus recovery does not change Search panel state ${mode}/${open}`,async({page})=>{
    await mount(page,mode,true);
    if(!open){await page.keyboard.press('Escape');expect(await read(page)).toMatchObject({focus:'clear',open:false});}
    await update(page,'');
    expect(await read(page)).toMatchObject({focus:'input',focusVisible:true,open,visible:'',value:'',payload:'',events:[],clearPresent:false,inputSame:true});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    expect(await read(page)).toMatchObject({focus:'input',open,events:[]});
  });
}

for (const [mode, initial, action] of [
  ['document', '', 'forward'], ['document', 'S', 'reverse'], ['document', 'Select', 'forward'],
  ['open', 'S', 'forward'], ['closed', 'S', 'reverse'], ['document', 'S', 'escape'],
  ['document', 'S', 'handoff'], ['document', 'S', 'outside'],
]) {
  test(`Search result close preserves focus in ${mode} (${initial || 'empty'}, ${action})`, async ({ page }) => {
    await page.goto('/tests/browser/search-clear-focus.html')
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true')
    await page.evaluate(args => window.mountResults(...args), [mode, initial, action])
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    expect(await read(page)).toMatchObject({ focus: 'input', open: true })
    if (initial) await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    expect((await read(page)).focus).toBe('result')
    if (action === 'outside') await page.evaluate(() => window.api.outside())
    else await page.keyboard.press(action === 'escape' ? 'Escape' : 'Enter')
    const selected = action !== 'escape' && action !== 'outside'
    const value = selected ? 'Select' : initial
    const focus = action === 'outside' || action === 'handoff' ? 'after' : 'input'
    await expect.poll(() => read(page)).toMatchObject({
      focus, open: false, value, visible: value, payload: value, inputSame: true,
      events: selected ? [['select', true]] : [],
    })
    if (focus !== 'input') return
    const reverse = action === 'reverse'
    await page.keyboard.press(reverse ? 'Shift+Tab' : 'Tab')
    if (reverse) expect((await read(page)).focus).toBe('before')
    else await expect(page.getByRole('button', { name: 'Clear', exact: true })).toBeFocused()
    expect((await read(page)).open).toBe(false)
  })
}
