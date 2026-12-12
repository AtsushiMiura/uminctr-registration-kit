import test from 'node:test';
import assert from 'node:assert/strict';
import {ageParts,nameCandidate,suggestNames,reviewCount,unitIssues} from '../src/review';
import {renderUnit} from '../src/editor';
import {renderPerson} from '../src/person-editor';
import {parseConverted} from '../src/parser';
import {convertDocx} from '../src/docx';
import {dom,docx,p,W} from './helpers';
dom();
const parse=async(edits:Record<string,string>)=>parseConverted(await convertDocx(await docx(edits)));
test('explicit age values retain units and inclusive/exclusive bounds; ambiguity is not resolved',async()=>{
 assert.deepEqual(ageParts('20歳以上','low'),{number:'20',unit:'01',limit:'01'});
 assert.deepEqual(ageParts('6ヶ月未満','up'),{number:'6',unit:'02',limit:'02'});
 for(const source of ['20','20歳前後','20〜30歳','20歳以下'])assert.equal(ageParts(source,'low'),undefined);
 const entries=await parse({'7:1:1':p('20歳以上'),'7:2:1':p('64歳以下')});
 for(const e of entries.filter(e=>/^age/.test(e.field.name)))assert.equal(e.resolved,true);
 const ambiguous=await parse({'7:1:1':p('20')});
 const unit=ambiguous.find(e=>e.field.name==='agelowu')!;
 assert.equal(unit.value,'01');assert.equal(unit.resolved,false);
 const hidden=await parse({'7:1:1':`<w:p><w:r><w:rPr><w:vanish/></w:rPr><w:t>20歳以上</w:t></w:r></w:p>`});
 assert.equal(hidden.find(e=>e.field.name==='agelowu')!.resolved,false);
});
test('two-token names produce candidates only; unsplit, compound and multiline names remain manual',()=>{
 assert.deepEqual(nameCandidate('架空　太郎','ja'),{family:'架空',given:'太郎'});
 assert.deepEqual(nameCandidate('Taro Kakuu','en'),{family:'Kakuu',given:'Taro'});
 for(const source of ['架空太郎','姓: 架空 名: 太郎','架空\n太郎'])assert.equal(nameCandidate(source,'ja'),undefined);
 for(const source of ['Taro Middle Kakuu','Kakuu, Taro','Taro\nKakuu'])assert.equal(nameCandidate(source,'en'),undefined);
});
test('one person needs one explicit confirmation, and subsequent edits invalidate the whole name',async()=>{
 const entries=await parse({'8:1:1':p('架空 太郎'),'8:1:2':p('Taro Kakuu')});suggestNames(entries);
 const person=entries.filter(e=>/^i_(fname|mname|name)j?$/.test(e.field.name));
 assert.equal(person.every(e=>!e.resolved),true);assert.equal(reviewCount(person),1);
 assert.equal(person.find(e=>e.field.name==='i_fnamej')!.value,'太郎');
 let changes=0;const ui=renderPerson(person,'i',()=>changes++);document.body.append(ui);
 assert.match(ui.textContent!,/空欄.*維持/);
 ui.querySelector('button')!.click();assert.equal(person.every(e=>e.resolved),true);assert.equal(reviewCount(person),0);
 const field=ui.querySelector<HTMLInputElement>('input[aria-label="責任研究者 日本語 姓"]')!;
 field.value='別姓';field.dispatchEvent(new document.defaultView!.Event('input'));
 assert.equal(person.every(e=>!e.resolved),true);assert.equal(ui.querySelector('button')!.disabled,false);assert.equal(changes,2);
 ui.remove();
});
test('postal codes show the address without guessing and distinguish blank defaults from explicit keep',async()=>{
 const entries=await parse({'8:4:1':p('架空市 000-0000'),'9:4:1':p('架空町')});
 for(const name of ['i_zip','w_zip']){
   const entry=entries.find(e=>e.field.name===name)!;
   const box=renderUnit([entry],()=>{});document.body.append(box);
   const code=box.querySelector<HTMLInputElement>('#field-'+name)!;
   const confirm=box.querySelector('button')!;
   assert.equal(code.value,'');
   assert.match(box.textContent!,/住所.*半角/);
   assert.equal(box.querySelector('pre')!.textContent,entry.source);
   assert.match(confirm.textContent!,/空欄.*維持/);
   confirm.click();
   assert.equal(reviewCount([entry]),0);
   assert.equal(entry.keep,false);
   assert.match(box.querySelector('.badge')!.textContent!,/空欄.*維持/);
   assert.match(box.querySelector('.hint:not([hidden])')!.textContent!,/照合.*消去/);
   code.value='  ';code.dispatchEvent(new document.defaultView!.Event('input'));
   assert.match(box.querySelector('.badge')!.textContent!,/空欄.*維持/);
   code.value='0000000';code.dispatchEvent(new document.defaultView!.Event('input'));
   assert.doesNotMatch(box.querySelector('.badge')!.textContent!,/維持/);
   box.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
   assert.ok(entry.keep && code.disabled);
   box.remove();
 }
 const basic=renderUnit([entries.find(e=>e.field.name==='titlej')!],()=>{});
 assert.doesNotMatch(basic.textContent!,/維持|消去/);
});
test('name suggestions never replace edited or unsupported values',async()=>{
 const entries=await parse({'8:1:1':p('架空 太郎')});
 const given=entries.find(e=>e.field.name==='i_fnamej')!;given.value='編集済み';suggestNames(entries);assert.equal(given.value,'編集済み');
 given.value='';given.issue='書式を完全に読み取れません';suggestNames(entries);assert.equal(given.value,'');
});

test('only a proposed disclosure before today in Japan needs review',async t=>{
 const entries=await parse({'18:1:1':p('2030年1月1日'),'21:2:1':p('2029年12月31日')});
 const disclosure=entries.filter(e=>e.field.name.startsWith('discldt_'));
 const protocol=entries.filter(e=>e.field.name.startsWith('prtdt_'));
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2030-01-01T14:59:59Z')});
 assert.equal(reviewCount(disclosure),0);
 t.mock.timers.tick(1000); // Midnight in Japan, still January 1 UTC.
 assert.deepEqual(unitIssues(disclosure),[{name:'discldt_yyyy',code:'past_disclosure_date'}]);
 assert.equal(reviewCount(disclosure),1);
 assert.equal(reviewCount(protocol),0);
 for(const entry of disclosure)entry.keep=true;
 assert.equal(reviewCount(disclosure),0);
});

test('calendar fields share a label, confirmation, validation and keep state',async t=>{
 const entries=await parse({'18:1:1':p('2028年2月29日')});
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2024-02-28T00:00:00Z')});
 const unit=entries.filter(e=>e.field.name.startsWith('discldt_'));
 const box=renderUnit(unit,()=>{});document.body.append(box);
 const year=box.querySelector<HTMLInputElement>('#field-discldt_yyyy')!;
 const day=box.querySelector<HTMLInputElement>('#field-discldt_dd')!;
 const confirm=box.querySelector('button')!;
 const keep=box.querySelector<HTMLInputElement>('input[type=checkbox]')!;
 assert.equal(reviewCount(unit),0);
 assert.match(year.getAttribute('aria-label')!,/一般公開日.*年/);
 assert.match(day.getAttribute('aria-label')!,/一般公開日.*日/);
 const setYear=(value:string)=>{year.value=value;year.dispatchEvent(new document.defaultView!.Event('input'));};
 setYear('2027');
 assert.equal(reviewCount(unit),1);assert.equal(confirm.disabled,true);
 assert.equal(year.getAttribute('aria-invalid'),'true');
 keep.click();
 assert.equal(unit.every(e=>e.keep),true);
 assert.equal(box.querySelector('fieldset')!.disabled,true);
 assert.equal(reviewCount(unit),0);
 keep.click();
 assert.equal(reviewCount(unit),1);
 setYear('2024');
 assert.equal(confirm.disabled,false);assert.equal(reviewCount(unit),1);
 confirm.click();assert.equal(reviewCount(unit),0);
 box.remove();
});
