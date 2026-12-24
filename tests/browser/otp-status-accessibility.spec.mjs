import { test, expect } from './coverage-fixture.mjs';

const themes=['carbon','ember','graphite','midnight','paper','porcelain','slate','smoke'];
const appearances=['filled','subtle'];

async function ready(page){
  await page.goto('/tests/browser/otp-field.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready','true');
}
async function update(page,options){
  await page.evaluate(options=>window.api.field.update(options),options);
}
async function visibility(page){
  return page.getByRole('status').evaluate(node=>{
    const rect=node.getBoundingClientRect(),style=getComputedStyle(node);
    return {visible:rect.height>1&&rect.width>1&&style.clipPath==='none',text:node.textContent};
  });
}

for(const [forcedColors,reducedMotion] of [['none','reduce'],['active','reduce'],['active','no-preference']]) {
  test(`OTP exposes distinct non-motion status cues (${forcedColors}/${reducedMotion})`,async({page})=>{
    test.setTimeout(60_000);
    await page.emulateMedia({forcedColors,reducedMotion});
    await ready(page);
    if(forcedColors==='active') expect(await page.evaluate(()=>matchMedia('(forced-colors: active)').matches)).toBe(true);
    const root=page.locator('.palm-ui-otp-input');
    const slots=root.locator('input.palm-ui-otp-input__native');
    for(const theme of themes) for(const appearance of appearances){
      await page.evaluate(theme=>document.documentElement.dataset.palmTheme=theme,theme);
      await update(page,{appearance,value:'1234',status:'success',error:undefined});
      expect(await visibility(page),`${theme}/${appearance}/success`).toEqual({visible:true,text:'Код принят.'});
      await expect(slots.first()).not.toHaveAttribute('aria-invalid','true');
      await update(page,{status:'error'});
      expect(await visibility(page),`${theme}/${appearance}/error`).toEqual({visible:true,text:'Проверьте код подтверждения.'});
      for(const slot of await slots.all()) await expect(slot).toHaveAttribute('aria-invalid','true');
      await update(page,{error:'Code expired'});
      await expect(root.locator('.palm-ui-field__error')).toHaveText('Code expired');
      expect(await visibility(page)).toEqual({visible:false,text:''});
      await update(page,{error:undefined,status:'idle'});
      expect(await visibility(page)).toEqual({visible:false,text:''});
      await expect(root.locator('.palm-ui-otp-input__ring')).toHaveCount(0);
      const state=await page.evaluate(()=>({data:new FormData(document.querySelector('form')).get('code'),events:api.events,complete:api.complete}));
      expect(state).toEqual({data:'1234',events:[],complete:[]});
    }
  });
}

test('OTP retains visually hidden status in ordinary motion mode',async({page})=>{
  await page.emulateMedia({forcedColors:'none',reducedMotion:'no-preference'});
  await ready(page);
  await update(page,{status:'success'});
  expect(await visibility(page)).toEqual({visible:false,text:'Код принят.'});
  await update(page,{status:'error'});
  expect(await visibility(page)).toEqual({visible:false,text:'Проверьте код подтверждения.'});
});

test('OTP forced-color error ring uses a contrasting system color',async({page})=>{
  test.setTimeout(60_000);
  await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
  await ready(page);
  expect(await page.evaluate(()=>matchMedia('(forced-colors: active)').matches)).toBe(true);
  const slot=page.locator('.palm-ui-otp-input__slot').first();
  for(const theme of themes) for(const appearance of appearances){
    await page.evaluate(theme=>document.documentElement.dataset.palmTheme=theme,theme);
    await update(page,{value:'1234',appearance,status:'error'});
    const picture=await slot.screenshot({animations:'disabled'});
    // Matched capture without only the SVG: a coincident system-colored outer
    // border must not satisfy the painted-ring assertion.
    const noRing=await slot.screenshot({animations:'disabled',style:'.palm-ui-otp-input__ring{visibility:hidden!important}'});
    const painted=await page.evaluate(async ({png,hidden})=>{
      async function decode(data){
        const img=await createImageBitmap(await(await fetch('data:image/png;base64,'+data)).blob());
        const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
        const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
        return {width:img.width,pixel:(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3)};
      }
      const image=await decode(png),baseline=await decode(hidden);
      const probe=document.createElement('span');probe.style.color='CanvasText';document.body.append(probe);
      const system=getComputedStyle(probe).color;probe.remove();
      const stroke=getComputedStyle(document.querySelector('.palm-ui-otp-input__ring rect')).stroke;
      const rgb=color=>color.match(/\d+/g).slice(0,3).map(Number);
      const x=Math.floor(image.width/2);
      const surface=image.pixel(x,8),edge=[1,2,3,4].map(y=>image.pixel(x,y)),withoutRing=[1,2,3,4].map(y=>baseline.pixel(x,y));
      const luminance=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
      const a=luminance(rgb(stroke)),b=luminance(surface);
      return {system,stroke,painted:edge.some((p,j)=>p.every((v,i)=>v===rgb(stroke)[i])&&p.some((v,i)=>v!==withoutRing[j][i])),contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),edge,withoutRing,surface};
    },{png:picture.toString('base64'),hidden:noRing.toString('base64')});
    expect(painted.stroke,`${theme}/${appearance}: ${JSON.stringify(painted)}`).toBe(painted.system);
    expect(painted.painted,`${theme}/${appearance}: ${JSON.stringify(painted)}`).toBe(true);
    expect(painted.contrast,`${theme}/${appearance}`).toBeGreaterThanOrEqual(3);
  }
});
