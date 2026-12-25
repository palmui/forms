import {test,expect} from './coverage-fixture.mjs';

test('narrow Email suggestions reveal the distinguishing domain suffix',async({page})=>{
  await page.setViewportSize({width:320,height:700});
  await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  const domains=['departmentoperationsandservice.example.alpha','departmentoperationsandservice.example.beta'];
  await page.evaluate(async(domains)=>{
    const {mountEmailInput}=await import('/dist/index.js');
    const form=document.createElement('form'),anchor=document.createElement('div'),input=document.createElement('input');
    form.style.cssText='position:fixed;top:24px;left:24px;width:260px;background:white';
    input.type='email';input.name='address';input.style.cssText='width:100%;box-sizing:border-box';
    anchor.append(input);form.append(anchor);document.body.append(form);
    const changes=[];const binding=mountEmailInput({input,domains,suggestionPopup:{anchor},onChange:s=>changes.push(s.value)});
    window.emailLongDomain={binding,form,changes};input.focus();
  },domains);
  await page.keyboard.type('pat@dep');
  const list=page.getByRole('listbox',{name:'Домен email'});
  await expect(list).toBeVisible();
  for(const domain of domains){
    const option=list.getByRole('option',{name:'pat@'+domain,exact:true});
    const suffix=domain.split('.').at(-1);
    await expect.poll(()=>option.evaluate((el,suffix)=>{
      const label=el.querySelector('.option-label'),text=label.firstChild,range=document.createRange();
      range.setStart(text,text.textContent.length-suffix.length);range.setEnd(text,text.textContent.length);
      const list=el.closest('[role=listbox]'),bounds=list.getBoundingClientRect(),box=label.getBoundingClientRect();
      const fragments=[...range.getClientRects()];return fragments.length>0&&fragments.every(r=>r.left>=Math.max(bounds.left,box.left)-1&&r.right<=Math.min(bounds.left+list.clientWidth,box.right)+1&&r.top>=Math.max(bounds.top,box.top)-1&&r.bottom<=Math.min(bounds.top+list.clientHeight,box.bottom)+1);
    },suffix)).toBe(true);
  }
  expect(await list.evaluate(el=>el.scrollWidth)).toBe(await list.evaluate(el=>el.clientWidth));
  await page.evaluate(()=>emailLongDomain.changes.length=0);
  await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
  await expect(list).toHaveCount(0);
  expect(await page.evaluate(()=>({value:emailLongDomain.binding.getSnapshot().value,payload:new FormData(emailLongDomain.form).get('address'),changes:emailLongDomain.changes}))).toEqual({value:'pat@'+domains[1],payload:'pat@'+domains[1],changes:['pat@'+domains[1]]});
  await page.evaluate(()=>emailLongDomain.binding.destroy());
});
