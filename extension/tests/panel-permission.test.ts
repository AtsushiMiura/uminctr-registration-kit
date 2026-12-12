import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {convertDocx, type Converted} from '../src/docx';
import {Transport} from '../src/transport';
import {Stop,type Page,type Patch} from '../src/model';
import {dom, docx, p, input, menu,confirmed} from './helpers';

test('panel keeps uncertainty separate from keeping a value, and asks permission only when ready',async()=>{
 const browser=dom(), w=browser.window, doc=w.document;
 const bytes=await docx({'0:3:1':p('架空の検証試験'),'0:5:1':p('■日本/Japan')});
 const result=await convertDocx(bytes);
 doc.open();doc.write(readFileSync(new URL('../static/panel.html',import.meta.url),'utf8'));doc.close();
 const get=(id:string)=>doc.getElementById(id) as HTMLInputElement;
 const toggle=(index:number)=>doc.querySelectorAll<HTMLInputElement>('#form-scope input')[index].click();
 const keep=(id:string)=>get(id).closest('section')!.querySelector<HTMLInputElement>('input[type=checkbox]')!;
 const change=(id:string,value:string)=>{get(id).value=value;get(id).dispatchEvent(new w.Event('change'));};
 let allowed=false,requests=0,queries=0;
 Object.assign(globalThis,{window:w,Worker:class{
   onmessage!:(event:{data:{ok:boolean;result:Converted}})=>void;
   postMessage(){this.onmessage({data:{ok:true,result}});}
   terminate(){}
 },chrome:{
   permissions:{request:async(arg:unknown)=>{
     assert.deepEqual(arg,{origins:['https://center6.umin.ac.jp/*']});
     requests++;return allowed;
   }},
   tabs:{query:async()=>{queries++;return [{id:1}];}}
 }});
 await import('../src/panel');
 const preflight=async()=>{get('preflight').click();await new Promise(r=>setImmediate(r));};
 change('mode','new');
 Object.defineProperty(get('file'),'files',{value:[{name:'sample.docx',size:bytes.byteLength,arrayBuffer:async()=>bytes}]});
 get('file').dispatchEvent(new w.Event('change'));
 await new Promise(r=>setImmediate(r));
 assert.match(get('status').textContent!,/要確認 0件/);
 assert.equal(get('institutions').hidden,true);
 assert.equal(get('pending').getAttribute('aria-pressed'),'true');
 assert.equal(get('field-titlesj').closest('section')!.hidden,true);
 get('all').click();
 assert.equal(get('field-titlesj').closest('section')!.hidden,false);
 const title=get('field-titlej');
 title.value='あ'.repeat(128); title.dispatchEvent(new w.Event('input'));
 assert.equal(title.getAttribute('aria-invalid'),'true');
 assert.match(title.closest('section')!.textContent!,/256 \/ 255 バイト（1 バイト超過）/);
 await preflight();assert.equal(requests,0);
 title.value=''; title.dispatchEvent(new w.Event('input'));
 assert.equal(title.getAttribute('aria-invalid'),'false');
 get('pending').click();
 await preflight();
 assert.equal(requests,1);assert.equal(queries,0);
 assert.match(get('status').textContent!,/アクセス許可/);
 assert.equal(get('field-titlesj').value,'架空の検証試験');
 change('mode','resume');
 assert.equal(get('institutions').hidden,false);
 assert.equal(doc.querySelectorAll('.date-parts').length,9);
 const labels=[...doc.querySelectorAll('#editor [aria-label]')].map(el=>el.getAttribute('aria-label'));
 assert.equal(new Set(labels).size,labels.length);
 for(const i of [1,2,3,4])toggle(i);
 assert.equal(get('institutions').hidden,true);
 assert.equal(get('field-cancer').closest('section')!.hidden,false);
 keep('field-cancer').click();keep('field-cancer').click();
 assert.equal(get('field-cancer').value,'__unresolved');
 keep('field-diseasej').click();toggle(1);toggle(1);
 assert.ok(keep('field-diseasej').checked && get('field-diseasej').disabled);
 await preflight();
 assert.equal(requests,1);
 assert.equal(doc.querySelector('#review input'),null);

 // Resolve the other choices explicitly. An empty choice differs from the placeholder.
 for(const el of doc.querySelectorAll<HTMLSelectElement>('#editor select:not([multiple])'))change(el.id,'');
 for(const button of doc.querySelectorAll<HTMLButtonElement>('#editor button'))button.click();
 get('field-dcatg').querySelector<HTMLInputElement>('input[value="01"]')!.click();
 const basic=input();
 basic.fields.find(f=>f.name==='titlesj')!.value='架空の検証試験';
 basic.fields.find(f=>f.name==='region')!.value=['01'];
 const purpose=input('purpose');
 purpose.fields.find(f=>f.name==='cancer')!.value='02';
 purpose.fields.find(f=>f.name==='disease')!.value='Example';
 get('field-disease').value='Updated';get('field-disease').dispatchEvent(new w.Event('input'));
 let page=menu();
 Object.assign(Transport.prototype,{
   read:async()=>structuredClone(page),
   navigate:async(action:string,{form}:{form:string})=>{
     page=action==='menu'?menu():form==='basic'?basic:purpose;return structuredClone(page);
   }
 });
 allowed=true;
 await preflight();
 assert.equal(queries,1);
 // A blank confirmed choice preserves existing data until deletion is explicitly selected.
 assert.equal(doc.querySelector('#review .erase'),null);
 const optional=doc.querySelector<HTMLButtonElement>('#review .diff button.danger')!;
 assert.match(optional.closest('details')!.textContent!,/悪性腫瘍以外/);
 doc.querySelector<HTMLInputElement>('#review input')!.click();
 const count=doc.querySelectorAll('#review .diff').length;
 optional.click();
 assert.equal(get('run').disabled,true);
 assert.equal(doc.querySelectorAll('#review .diff').length,count);
 get('next').click();await new Promise(r=>setImmediate(r));
 const approval=doc.querySelector<HTMLInputElement>('#review input[type=checkbox]')!;
 const erase=doc.querySelector<HTMLDetailsElement>('#review .diff')!;
 assert.ok(erase.open && erase.classList.contains('erase'));
 assert.match(erase.textContent!,/悪性腫瘍以外/);
 assert.match(erase.textContent!,/空欄/);
 assert.match(get('review').textContent!,/内科学一般/);
 assert.match(approval.parentElement!.textContent!,/消去1件/);
 assert.ok(approval);approval.click();assert.equal(get('run').disabled,false);
 get('all').click();get('pending').click();
 assert.equal(get('run').disabled,false);
 erase.querySelector('button')!.click();
 assert.equal(get('run').disabled,true);
 assert.equal(doc.querySelector('#review input'),null);
 assert.ok(keep('field-cancer').checked);
 const second=[...doc.querySelectorAll<HTMLDetailsElement>('#review .diff')].find(d=>d.textContent!.includes('Updated'))!;
 second.querySelector('button')!.click();
 assert.ok(keep('field-disease').checked);
 assert.equal(doc.querySelectorAll('#review .diff').length,count);
 assert.equal(get('run').disabled,true);
 assert.match(get('status').textContent!,/再照合/);
 await preflight();
 assert.equal(doc.querySelector('#review .erase'),null);
 assert.match(get('review').textContent!,/維持/);
 assert.doesNotMatch(get('review').textContent!,/Updated/);
 doc.querySelector<HTMLInputElement>('#review input')!.click();
 assert.equal(get('run').disabled,false);
 keep('field-diseasej').click();
 assert.equal(get('run').disabled,true);
 assert.equal(doc.querySelector('#review input'),null);
 // Distinguish a failed transition before save from an unknown save result.
 await preflight();
 const calls:string[]=[];
 let rejectConfirmation=true;
 Object.assign(Transport.prototype,{
   request:async(action:string,{patch}:{patch:Patch})=>{
     calls.push(action);
     for(const field of page.fields)if(Object.hasOwn(patch,field.name))field.value=patch[field.name];
     return {page:structuredClone(page)};
   },
   navigate:async(action:string,{form,expected}:{form:string;expected:Page})=>{
     calls.push(action);
     if(action==='save')throw new Stop('server_busy_page');
     if(action==='open')page=structuredClone(form==='basic'?basic:purpose);
     else if(action==='menu')page=menu();
     else if(rejectConfirmation)page={...structuredClone(expected),documentId:'unrecognized-input'};
     else page=confirmed(expected);
     return structuredClone(page);
   }
 });
 const checkStop=(operation:RegExp,...messages:RegExp[])=>{
   const context=get('stop-context');
   assert.ok(context && !context.hidden,'the stop context should be visible');
   const location=context.querySelector('strong')!.textContent!;
   assert.match(location,/目的/);assert.match(location,operation);
   for(const message of messages)assert.match(context.textContent!,message);
 };
 doc.querySelector<HTMLInputElement>('#review input')!.click();
 get('run').click();await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,['open','fill','confirm']);
 assert.equal(get('result-purpose').textContent,'保存前に停止');
 checkStop(/確認画面/,/保存前/,/項目を特定できません/);
 assert.match(get('umin-count').textContent!,/項目未特定/);
 assert.doesNotMatch(get('umin-count').textContent!,/0件/);
 get('umin-count').click();
 assert.equal(doc.activeElement,get('stop-context').querySelector('h3'));
 assert.equal(get('run').disabled,true);

 // After deliberately returning to the menu, recheck and approve a new attempt.
 rejectConfirmation=false;page=menu();calls.length=0;
 await preflight();
 assert.deepEqual(calls,['open','menu','open','menu']);
 calls.length=0;
 doc.querySelector<HTMLInputElement>('#review input')!.click();
 get('run').click();assert.equal(get('stop').hidden,false);
 await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,['open','fill','confirm','save']);
 assert.equal(get('result-purpose').textContent,'結果不明');
 assert.match(get('umin-count').textContent!,/入力エラー\s*0件/);
 checkStop(/保存/,/結果不明/,/混雑/);
 assert.equal(get('stop').hidden,true);assert.equal(get('run').disabled,true);
 assert.ok(get('recovery').hasAttribute('open'));
 get('resume').click();
 checkStop(/保存/,/結果不明/,/混雑/);
 assert.equal(queries,1);assert.equal(get('field-titlesj').value,'架空の検証試験');
 page=menu();page.identity.receipt=page.identity.receipt!.replace(/.$/,'2');
 await preflight();
 assert.equal(queries,2);assert.equal(get('run').disabled,true);
 assert.match(get('status').textContent!,/対象試験が一致しない/);
 assert.deepEqual(calls,['open','fill','confirm','save']);
 w.close();
});
