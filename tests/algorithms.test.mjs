import test from 'node:test';
import assert from 'node:assert/strict';
import { stepNumber, snapNumberToStep, parseNumber, limitText, textLimit, createCurrencyFormat, parseCurrency, emailDomains, emailDomain, validEmail, readPhone, phoneCountries, createNumberController } from '../dist/index.js';
test('exact stepping, clamping, wrapping and incomplete numeric drafts', () => {
  let n = 0;
  for (let i=0;i<10;i++) n=stepNumber(n,0.1,1);
  assert.equal(n,1);
  assert.equal(stepNumber(1,.1,1,0,1,true),0);
  assert.equal(snapNumberToStep(.25,0,1,.1),.3);
  assert.equal(snapNumberToStep(.99,0,.95,.1),.9);
  assert.equal(parseNumber('1,2'),1.2);
  assert.equal(parseNumber('-'),undefined);
  assert.equal(parseNumber('1e999'),undefined);
  assert.equal(parseNumber(' '),null);
  assert.throws(()=>stepNumber(1,0,1),RangeError);
  assert.throws(()=>snapNumberToStep(1,2,1,.1),RangeError);
});
test('UTF-16 limits never split a pair and allow recovery from external overlength values', () => {
  assert.equal(textLimit(-1),undefined);
  assert.equal(textLimit(2.8),2);
  assert.equal(limitText('A😀B',2),'A');
  assert.equal(limitText('abc',2,'abcd'),'abc');
  assert.equal(limitText('abcde',2,'abcd'),'abcd');
});
test('currency supports local digits, group validation and explicit decimal precision', () => {
  const f=createCurrencyFormat({currency:'USD',locale:'en-US',precision:2});
  assert.equal(parseCurrency('$1,234.50',f).value,1234.5);
  assert.equal(parseCurrency('1,23,4.50',f),undefined);
  assert.equal(parseCurrency('1#234.50',f),undefined);
  assert.equal(parseCurrency('-1.00',f,false),undefined);
  assert.equal(parseCurrency('1.001',f),undefined);
  const ar=createCurrencyFormat({currency:'USD',locale:'ar-EG',precision:2});
  assert.equal(parseCurrency('١٢٫٥٠',ar).value,12.5);
});
test('email suggestions canonicalize only domains and reject URL escapes', () => {
  assert.deepEqual(emailDomains(['@EXAMPLE.com','example.com','bad/path']),['example.com']);
  assert.equal(emailDomain('example.com\\evil.com'),'');
  assert.equal(emailDomain('%65xample.com'),'');
  assert.equal(validEmail('A+tag@example.com'),true);
  assert.equal(validEmail('a@@example.com'),false);
});
test('phone state derives from country metadata and invalid locale falls back', () => {
  const state=readPhone('+14155552671','US',true);
  assert.equal(state.value,'+14155552671');
  assert.equal(state.isPossible,true);
  assert.equal(phoneCountries('invalid_locale',['US'])[0].code,'US');
});
test('number controller retains incomplete draft, bounds, authoritative model and reset', () => {
  const changes=[]; const c=createNumberController({value:2,min:0,max:5,step:.5,onChange:v=>changes.push(v)});
  const first=c.getSnapshot(); assert.equal(c.getSnapshot(),first);
  c.edit('-'); assert.equal(c.getSnapshot().value,2); assert.equal(c.getSnapshot().error,'number');
  c.commit(); assert.equal(c.getSnapshot().draft,'2');
  c.edit('7'); assert.equal(c.getSnapshot().error,'max');
  c.commit(); assert.equal(c.getSnapshot().value,5);
  c.step(-1); assert.equal(c.getSnapshot().value,4.5);
  c.setValue(3); c.reset(); assert.equal(c.getSnapshot().value,2);
  assert.deepEqual(changes,[7,5,4.5,2]);
  c.destroy(); c.destroy(); c.edit('10'); assert.equal(c.getSnapshot().value,2);
});
