import {test,expect} from './coverage-fixture.mjs';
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
 await page.evaluate(()=>window.api.field.update({readonly:true}));await expect(input).toHaveAttribute('readonly','');
 await input.click();await expect(panel).toHaveCount(0);
 expect(await page.evaluate(()=>window.api.field.open)).toBe(false);
 await page.evaluate(()=>window.api.field.update({readonly:false}));
 await input.click();await expect(panel).toBeVisible();
 const original=await panel.elementHandle();
 try{
  await page.evaluate(()=>{window.api.field.destroy();window.api.field.destroy()});
  await expect(input).toHaveCount(0);await expect(panel).toHaveCount(0);
  expect(await original.evaluate(el=>el.isConnected)).toBe(false);
  await expect(page.locator('#keep')).toHaveText('Keep');
 }finally{await original.dispose();}
});

test('retained panel updates preserve focused controls and close with focus without reopening',async({page})=>{
 const input=page.getByRole('searchbox',{name:'Stable search'}),panel=page.getByRole('region',{name:'Stable results'}),button=panel.getByRole('button',{name:'Filter'});
 await input.focus();await expect(panel).toBeVisible();await button.focus();await expect(button).toBeFocused();
 const original=await button.elementHandle(),originalPanel=await panel.elementHandle();
 try{
  await page.evaluate(()=>window.api.stable.update({value:'after',loading:true}));await expect(panel).toContainText('after');
  await expect(button).toBeFocused();
  expect(await button.evaluate((el,node)=>el===node,original)).toBe(true);
  expect(await panel.evaluate((el,node)=>el===node,originalPanel)).toBe(true);
  await expect(panel).toHaveAttribute('aria-busy','true');
  await page.evaluate(()=>window.api.stable.close(true));await expect(input).toBeFocused();await expect(panel).toHaveCount(0);
  await expect(input).not.toHaveAttribute('aria-controls');
  expect(await originalPanel.evaluate(el=>el.isConnected)).toBe(false);
  expect(await page.evaluate(()=>window.api.stableEvents)).toEqual(['mount','update','destroy']);
  await input.click();await expect(panel).toBeVisible();await expect(panel).toContainText('after');
  expect(await button.evaluate((el,node)=>el!==node,original)).toBe(true);
  await page.evaluate(()=>{window.api.stable.destroy();window.api.stable.destroy()});
  await expect(panel).toHaveCount(0);await expect(input).toHaveCount(0);
  expect(await page.evaluate(()=>window.api.stableEvents)).toEqual(['mount','update','destroy','mount','destroy']);
 }finally{await original.dispose();await originalPanel.dispose();}
});

for (const mode of ['open','closed']) {
 test('search results retain focus and distinguish outside events in '+mode+' nested shadow roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {mountSearchInput}=await import('/dist/search-input.js');
   const outer=document.createElement('div');document.body.prepend(outer);
   const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);
   const tree=inner.attachShadow({mode}),host=document.createElement('div'),sibling=document.createElement('button');
   tree.append(host,sibling);let result;
   const field=mountSearchInput(host,{value:'abc',renderPanel(panel){result=document.createElement('button');result.textContent='Result';panel.append(result);}});
   const pointer=target=>target.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true}));
   try {
    field.focus();const opened=field.open;
    pointer(field.input);const inputInside=field.open;
    pointer(result);result.focus();const popupInside=field.open&&tree.activeElement===result;
    pointer(sibling);const siblingClosed=!field.open;
    field.show();pointer(document.body);const documentClosed=!field.open;
    field.show();result.focus();sibling.focus();const focusClosed=!field.open;
    return {opened,inputInside,popupInside,siblingClosed,documentClosed,focusClosed};
   } finally {field.destroy();outer.remove();}
  },mode);
  expect(result).toEqual({opened:true,inputInside:true,popupInside:true,siblingClosed:true,documentClosed:true,focusClosed:true});
 });
}

test('native search popup follows its anchor during closed shadow scrolling',async({page})=>{
 const result=await page.evaluate(async()=>{
  const {mountSearchInput}=await import('/dist/search-input.js');
  const outer=document.createElement('div');outer.style.cssText='position:fixed;top:24px;left:24px;width:280px';document.body.append(outer);
  const root=outer.attachShadow({mode:'closed'}),scroll=document.createElement('div'),space=document.createElement('div'),host=document.createElement('div');
  scroll.style.cssText='height:240px;overflow:auto';space.style.cssText='height:500px;padding-top:100px';space.append(host);scroll.append(space);root.append(scroll);
  const binding=mountSearchInput(host,{value:'abc',renderPanel(panel){const button=document.createElement('button');button.textContent='Result';panel.append(button)}});
  const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  try{
   binding.show();await frames();const popup=host.querySelector('.palm-ui-search-input__dropdown');
   const read=()=>({top:Number.parseFloat(popup.style.top),anchor:binding.input.getBoundingClientRect().bottom,scroll:scroll.scrollTop,connected:popup.isConnected,controls:binding.input.getAttribute('aria-controls')===popup.id});
   const before=read();
   scroll.scrollTop=30;await frames();
   const after=read();
   return {open:binding.open,before,after};
  }finally{binding.destroy();outer.remove();}
 });
 expect(result.open).toBe(true);
 expect(result.before).toMatchObject({scroll:0,connected:true,controls:true});
 expect(result.after).toMatchObject({scroll:30,connected:true,controls:true});
 expect(result.after.anchor-result.before.anchor).toBeCloseTo(-30,4);
 expect(result.after.top-result.before.top).toBeCloseTo(-30,4);
 expect(result.before.top-result.before.anchor).toBeCloseTo(8,4);
 expect(result.after.top-result.after.anchor).toBeCloseTo(8,4);
});

test('search close stays coherent when panel cleanup requests a synchronous reopen',async({page})=>{
 const results=await page.evaluate(async()=>{
  const {mountSearchInput}=await import('/dist/search-input.js');
  const results=[];
  for(const mode of ['document','open','closed'])for(const kind of ['cleanup','binding','throwing cleanup']){
   const outer=document.createElement('div');outer.style.cssText='position:fixed;top:24px;left:24px;width:280px';document.body.append(outer);
   const tree=mode==='document'?outer:outer.attachShadow({mode}),host=document.createElement('div');tree.append(host);
   let mounts=0,cleanups=0;
   const field=mountSearchInput(host,{renderPanel(panel){
    mounts++;panel.textContent='Rendered results';
    const dispose=()=>{if(++cleanups===1){field.show();if(kind==='throwing cleanup')throw Error('cleanup failed');}};
    return kind==='binding'?{update(){},destroy:dispose}:dispose;
   }});
   const read=()=>{
    const panels=[...host.querySelectorAll('.palm-ui-search-input__dropdown')],controls=field.input.getAttribute('aria-controls');
    return {open:field.open,panels:panels.length,popovers:panels.filter(panel=>panel.matches(':popover-open')).length,
     controlsOwned:panels.length===1&&controls===panels[0].id,hasControls:controls!==null,mounts,cleanups};
   };
   try{
    field.show();const before=read();
    let error=null;try{field.close(true);}catch(cause){error=cause.message;}
    const closed=read();field.show();const reopened=read();field.destroy();
    results.push({mode,kind,before,closed,reopened,error,destroyed:read()});
   }finally{field.destroy();outer.remove();}
  }
  return results;
 });
 expect(results).toHaveLength(9);
 for(const {mode,kind,before,closed,reopened,error,destroyed} of results){
  expect(before).toEqual({open:true,panels:1,popovers:1,controlsOwned:true,hasControls:true,mounts:1,cleanups:0});
  expect(closed,`${mode}/${kind}`).toEqual({open:false,panels:0,popovers:0,controlsOwned:false,hasControls:false,mounts:1,cleanups:1});
  expect(reopened).toEqual({...before,mounts:2,cleanups:1});
  expect(error).toBe(kind==='throwing cleanup'?'cleanup failed':null);
  expect(destroyed).toEqual({...closed,mounts:2,cleanups:2});
 }
});

for (const mode of ['document', 'open', 'closed']) {
 for (const retirement of ['reopen', 'replace']) {
  test(`a retired search renderer cannot close the ${mode} panel after ${retirement}`, async ({page}) => {
   const state = await page.evaluate(async ({mode, retirement}) => {
    const {mountSearchInput} = await import('/dist/search-input.js');
    const outer = document.createElement('div');
    outer.style.cssText = 'position:fixed;top:24px;left:24px;width:280px';
    document.body.append(outer);
    const tree = mode === 'document' ? document : outer.attachShadow({mode});
    const host = document.createElement('div');
    const callerChild = document.createElement('span');
    (mode === 'document' ? outer : tree).append(host);
    host.append(callerChild);
    const contexts = [], cleaned = [];
    const renderer = () => (panel, context) => {
     const mount = contexts.push(context);
     const button = document.createElement('button');
     button.textContent = `Result ${mount}`;
     panel.append(button);
     return {
      update(updated) { button.textContent = `Result ${mount}: ${updated.query}`; },
      destroy() { cleaned.push(mount); },
     };
    };
    const binding = mountSearchInput(host, {renderPanel:renderer()});
    const read = () => {
     const id = binding.input.getAttribute('aria-controls');
     const popup = id && tree.getElementById(id);
     return {open:binding.open, controls:!!id, topLayer:!!popup && popup.matches(':popover-open'),
      content:popup ? popup.textContent : null, cleaned:[...cleaned]};
    };
    try {
     binding.show();
     if (retirement === 'reopen') {
      binding.close();
      binding.show();
     } else binding.update({renderPanel:renderer()});
     binding.update({value:'updated', loading:true});
     const before = read();
     await Promise.resolve().then(contexts[0].close);
     const afterRetired = read();
     contexts[1].close();
     const afterCurrent = read();
     binding.show();
     binding.close();
     const afterBinding = read();
     binding.destroy();
     return {before, afterRetired, afterCurrent, afterBinding, keptChild:callerChild.parentNode === host};
    } finally { binding.destroy(); outer.remove(); }
   }, {mode, retirement});
   const active = {open:true, controls:true, topLayer:true, content:'Result 2: updated', cleaned:[1]};
   const closed = {open:false, controls:false, topLayer:false, content:null};
   expect(state.before).toEqual(active);
   expect(state.afterRetired).toEqual(active);
   expect(state.afterCurrent).toEqual({...closed, cleaned:[1, 2]});
   expect(state.afterBinding).toEqual({...closed, cleaned:[1, 2, 3]});
   expect(state.keptChild).toBe(true);
  });
 }
}
