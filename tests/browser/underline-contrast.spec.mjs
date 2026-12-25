import {test,expect} from './coverage-fixture.mjs';
async function paint(page,control){
  const picture=await control.screenshot({animations:'disabled',caret:'hide'});
  return page.evaluate(async png=>{
    const img=await createImageBitmap(await(await fetch('data:image/png;base64,'+png)).blob());
    const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
    const pixel=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3);
    const l=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const contrast=(a,b)=>(Math.max(l(a),l(b))+.05)/(Math.min(l(a),l(b))+.05);
    const xs=[.2,.35,.5,.65,.8].map(x=>Math.floor(img.width*x));
    const rows=Array.from({length:7},(_,i)=>xs.map(x=>pixel(x,img.height-7+i)));
    const surface=xs.map(x=>pixel(x,img.height-8));
    const visible=rows.filter(row=>row.every((p,i)=>contrast(p,surface[i])>=3));
    const line=document.querySelector('.palm-ui-field__underline');const background=getComputedStyle(line).backgroundColor;
    const probe=document.createElement('span');probe.style.color='CanvasText';document.body.append(probe);
    const canvasText=getComputedStyle(probe).color;probe.style.color='var(--palm-field-invalid)';line.parentNode.append(probe);const invalid=getComputedStyle(probe).color;probe.remove();
    const lineRgb=background.match(/\d+/g).slice(0,3).map(Number);
    return {visible:visible.length,painted:visible.some(row=>row.every(p=>p.every((v,i)=>v===lineRgb[i]))),background,canvasText,invalid,rows,surface};
  },picture.toString('base64'));
}
for(const theme of ['midnight','paper'])for(const forcedColors of ['active','none'])test(`underline keeps painted invalid focus boundary ${theme}/${forcedColors}`,async({page})=>{
  await page.emulateMedia({forcedColors,reducedMotion:'reduce'});
  await page.goto('/tests/browser/underline-contrast.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  await page.evaluate(theme=>document.documentElement.dataset.palmTheme=theme,theme);
  const control=page.locator('.palm-ui-field__control'),input=page.getByRole('textbox',{name:'Code'}),error=page.locator('.palm-ui-field__error');
  await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Before'})).toBeFocused();
  if(forcedColors==='active')expect((await paint(page,control)).visible).toBeGreaterThanOrEqual(1);
  await page.keyboard.press('Tab');await expect(input).toBeFocused();
  const neutral=await paint(page,control);expect(neutral.visible,JSON.stringify(neutral)).toBeGreaterThanOrEqual(2);
  if(forcedColors==='active')expect(neutral.background).toBe(neutral.canvasText);
  await page.evaluate(()=>api.update('Code expired'));
  await expect(input).toBeFocused();await expect(input).toHaveAttribute('aria-invalid','true');await expect(error).toHaveText('Code expired');
  expect(await input.evaluate(el=>document.getElementById(el.getAttribute('aria-describedby'))?.textContent)).toBe('Code expired');
  async function checkError(){
    const painted=await paint(page,control);expect(painted.visible,JSON.stringify(painted)).toBeGreaterThanOrEqual(2);
    expect(painted.background,JSON.stringify(painted)).toBe(forcedColors==='active'?painted.canvasText:painted.invalid);
    expect(painted.painted,JSON.stringify(painted)).toBe(true);
  }
  await checkError();
  await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'After'})).toBeFocused();
  expect((await paint(page,control)).visible).toBeGreaterThanOrEqual(1);
  await page.keyboard.press('Shift+Tab');await expect(input).toBeFocused();await checkError();
  await page.evaluate(()=>api.update(undefined));await expect(input).not.toHaveAttribute('aria-invalid','true');await expect(error).toHaveCount(0);
  await expect(input).toBeFocused();await page.evaluate(()=>api.invalidOnly());await checkError();
  const state=await page.evaluate(()=>({value:api.value(),payload:new FormData(document.querySelector('form')).get('code'),events:api.events}));expect(state).toEqual({value:'abcdef',payload:'abcdef',events:[]});
  await page.keyboard.press('End');await page.keyboard.press('x');await expect(input).toHaveValue('abcdefx');
  expect(await page.evaluate(()=>api.events)).toEqual(['abcdefx']);
});
