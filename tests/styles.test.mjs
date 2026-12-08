import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('all form styles are exported and aggregated in cascade order', () => {
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
 const names=["forms","field-effects","currency-input","otp-input","email-input","phone-input","password-input","search-input","native","tag-input","mention-input"];
 const index=readFileSync(new URL('../styles/index.css',import.meta.url),'utf8');
 assert.equal(index,names.map(n=>"@import './"+n+".css';").join('\n')+'\n');
 for(const name of names){assert.equal(pkg.exports['./'+name+'.css'],'./styles/'+name+'.css');const css=readFileSync(new URL('../styles/'+name+'.css',import.meta.url),'utf8');assert.ok(css.includes('.palm-ui-'));assert.doesNotMatch(css,/https?:\/\//);}
});
