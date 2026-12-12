import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {convertDocx,type Converted} from '../src/docx';
import type {Page,Patch} from '../src/model';
import {Transport} from '../src/transport';
import {dom,docx,input,menu,p,confirmed} from './helpers';

const cases={
 required:'preflight finds four empty management fields and keeps blocking until both pairs are filled',
 basic:'resume requires a saved value for an empty mandatory basic field even when the draft and panel match',
 menu:'returning to the menu retains both UMIN errors until each correction is verified',
 stopped:'stopping after a correction is sent marks the save as unknown in every view',
 direct:'a rejected management form identifies the field and stops before save',
};
for(const [scenario,name] of Object.entries(cases))test(name,async t=>{
 const viaMenu=scenario==='menu';
 const w=dom().window, doc=w.document;
 t.after(()=>{w.close();Reflect.deleteProperty(globalThis,'window');});
 const bytes=await docx({'0:3:1':p('架空の検証試験'),'0:5:1':p('■日本/Japan'),'18:1:1':p('2031年1月1日')});
 const result=await convertDocx(bytes);
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2030-12-30T00:00:00Z')});
 doc.open();doc.write(readFileSync(new URL('../static/panel.html',import.meta.url),'utf8'));doc.close();
 const get=(id:string)=>doc.getElementById(id) as HTMLInputElement;
 const settle=()=>new Promise(r=>setImmediate(r));
 Object.assign(globalThis,{window:w,Worker:class{
   onmessage!:(event:{data:{ok:boolean;result:Converted}})=>void;
   postMessage(){this.onmessage({data:{ok:true,result}});}
   terminate(){}
 },chrome:{permissions:{request:async()=>true},tabs:{query:async()=>[{id:1}]}}});
 await import('../src/panel.ts?management='+scenario);
 Object.defineProperty(get('file'),'files',{value:[{name:'test.docx',size:bytes.byteLength,arrayBuffer:async()=>bytes}]});
 const load=async()=>{get('file').dispatchEvent(new w.Event('change'));await settle();};
 await load();
 for(const i of [0,1,3])doc.querySelectorAll<HTMLInputElement>('#form-scope input')[i].click();
 for(const el of doc.querySelectorAll<HTMLSelectElement>('#editor select')){
   el.value='';el.dispatchEvent(new w.Event('change'));
 }
 for(const button of doc.querySelectorAll<HTMLButtonElement>('#editor [data-pending] button'))button.click();
 assert.match(get('status').textContent!,/要確認 0件/);

 const basic=input(),management=input('management'),progress=input('progress'),calls:string[]=[];
 const field=(page:Page,name:string)=>page.fields.find(f=>f.name===name)!;
 const edit=(key:string,value:string)=>{
   const control=get('field-'+key);
   control.value=value;control.dispatchEvent(new w.Event('input'));
 };
 if(scenario!=='required'){
   field(management,'i_zip').value='0000000';
   edit('i_zip','1234567');
 }
 basic.fields.find(f=>f.name==='titlesj')!.value=basic.identity.scientificTitle!;
 basic.fields.find(f=>f.name==='region')!.value=['01'];
 for(const field of management.fields)if(field.readOnly)field.value='その他';
 const inputErrors:Page['inputErrors']=[{name:'discldt_yyyy',code:'past_disclosure_date'}];
 if(viaMenu)inputErrors.push({name:'i_zip',code:'invalid_input'});
 let page=menu();
 Object.assign(Transport.prototype,{
   read:async()=>structuredClone(page),
   request:async(action:string,{patch}:{patch:Patch})=>{
     calls.push(action);
     for(const field of page.fields)if(Object.hasOwn(patch,field.name))field.value=patch[field.name];
     if(page.documentId==='returned-input'){
       assert.equal(field(page,'i_zip').value,'0000000');
       assert.equal(field(page,'discldt_dd').value,'02');
     }
     return {page:structuredClone(page)};
   },
   navigate:async(action:string,{form,expected}:{form:string;expected:Page})=>{
     calls.push(action);
     if(action==='save' && scenario==='stopped'){
       get('stop').click();
       throw new Error('disconnected after dispatch');
     }
     if(action==='confirm'&&expected.documentId==='returned-input')page=confirmed(expected);
     else if(action==='save')page=confirmed(expected,'saved');
     else if(action==='confirm')page={...structuredClone(expected),documentId:'returned-input',inputErrors};
     else page=action==='menu'?menu():structuredClone(form==='basic'?basic:form==='progress'?progress:management);
     return structuredClone(page);
   }
 });
 const switchMode=(next:string)=>{get('mode').value=next;get('mode').dispatchEvent(new w.Event('change'));};
 const scope=()=>[...doc.querySelectorAll('#form-scope input:checked')].map(e=>e.parentElement!.textContent);
 const keepZip=()=>get('field-w_zip').closest('section')!.querySelector<HTMLInputElement>('input[type=checkbox]')!;
 keepZip().click();
 if(scenario==='basic'){
   doc.querySelectorAll<HTMLInputElement>('#form-scope input')[2].click();
   const title=field(basic,'titlej');
   title.mandatoryGroup=true;
   const inspect=async()=>{get('preflight').click();await settle();};
   await inspect();
   assert.equal(doc.querySelector('#review input'),null);
   assert.ok(get('run').disabled);
   assert.deepEqual(calls,['open','menu'],'stop before opening other forms');
   assert.match(get('required-check').textContent!,/基本情報.*UMIN.*保存/);
   assert.match(get('required-count').textContent!,/1件/);
   get('required-check').querySelector('button')!.click();
   assert.equal(doc.activeElement,get('field-titlej'));
   edit('titlej','架空の一般向け試験名');
   assert.match(get('required-count').textContent!,/1件/);
   assert.equal(get('next').textContent,'再照合');
   await inspect();
   assert.equal(doc.querySelector('#review input'),null,'editing the panel cannot update saved basic information');
   title.value='架空の一般向け試験名';
   await inspect();
   assert.ok(get('required-check').hidden);
   assert.ok(doc.querySelector('#review input'));
   assert.ok(calls.every(action=>['open','menu'].includes(action)));
   return;
 }
 if(scenario==='required'){
   doc.querySelectorAll<HTMLInputElement>('#form-scope input')[4].click();
   for(const key of ['i_zip','w_zip','irb_orgd','irb_addd'])field(management,key).mandatoryGroup=true;
   const gaps=get('required-check'),count=get('required-count');
   const recheck=async(n:number)=>{
     get('preflight').click();await settle();
     assert.match(get('word-count').textContent!,/0件/);
     assert.match(get('umin-count').textContent!,/0件/);
     assert.match(count.textContent!,new RegExp(n+'件'));
     assert.equal(gaps.querySelectorAll('button').length,n);
     assert.equal(doc.querySelector('#review input'),null);
     assert.ok(get('run').disabled);
   };
   await recheck(4);
   assert.match(gaps.textContent!,/責任研究者.*郵便番号.*試験問い合わせ窓口.*郵便番号/);
   assert.match(gaps.textContent!,/IRB等連絡先（公開）.*組織名.*英語.*住所.*英語/);
   const links=[...gaps.querySelectorAll('button')];
   assert.deepEqual(links.map(b=>b.querySelector('strong')?.textContent),['郵便番号','郵便番号','組織名 ・ 英語','住所 ・ 英語']);
   assert.equal(new Set(links.map(b=>b.getAttribute('aria-label'))).size,4);
   gaps.querySelector('button')!.click();
   assert.equal(doc.activeElement,get('field-i_zip'));
   assert.equal(get('field-i_zip').getAttribute('aria-describedby'),'required-i_zip');
   edit('i_zip','1111111');
   assert.equal(get('field-i_zip').hasAttribute('aria-describedby'),false);
   assert.match(count.textContent!,/3件/);
   count.click();assert.equal(doc.activeElement,gaps.querySelector('h3'));
   get('next').click();
   assert.equal(doc.activeElement,keepZip());
   assert.equal(keepZip().getAttribute('aria-describedby'),'required-w_zip');
   assert.match(keepZip().closest('section')!.textContent!,/維持する.*外して/);
   keepZip().click();edit('w_zip','2222222');
   await recheck(2);
   assert.doesNotMatch(gaps.textContent!,/郵便番号/);
   edit('irb_orgd','Example');edit('irb_addd','Test');
   assert.equal(get('next').textContent,'再照合');
   assert.ok(get('run').disabled);
   get('next').click();await settle();
   assert.ok(count.hidden && gaps.hidden);
   assert.equal(doc.querySelector('.required-note'),null);
   assert.ok(doc.querySelector('#review input'));
   assert.deepEqual(calls,['open','menu','open'],'no extra navigation or writes');
   edit('i_zip','');await recheck(1);
   switchMode('new');assert.ok(count.hidden && gaps.hidden);
   switchMode('resume');assert.ok(count.hidden && gaps.hidden);
   assert.deepEqual(scope(),['管理情報等']);
   assert.ok(get('run').disabled);
   field(management,'i_fnamej').mandatoryGroup=true;
   field(management,'i_namej').mandatoryGroup=true;
   page=menu();
   await recheck(3);
   const person=get('field-i_fnamej').closest('section')!;
   assert.equal(person.querySelectorAll('.required-note').length,1);
   assert.match(person.querySelector('.required-note')!.textContent!,/日本語.*名/);
   assert.match(person.querySelector('.required-note')!.textContent!,/姓/);
   return;
 }
 get('all').click();
 switchMode('new');assert.deepEqual(scope(),['基本情報']);
 switchMode('resume');assert.deepEqual(scope(),['管理情報等','進捗等']);
 assert.equal(get('all').getAttribute('aria-pressed'),'true');
 assert.ok(keepZip().checked);
 assert.equal(get('field-i_zip').value,'1234567');
 if(viaMenu){
   field(management,'fund_nm').value='架空機関';
   get('preflight').click();await settle();
   assert.equal(get('stop-context').hidden,false);
   assert.match(get('stop-context').textContent!,/機関の選択/);
   assert.match(get('stop-context').textContent!,/研究費提供組織/);
   assert.match(get('status').textContent!,/研究費提供組織/);
   assert.equal(doc.querySelector('#review input'),null);
   const institution=get('field-fund_nm');
   institution.value='manual';institution.dispatchEvent(new w.Event('change'));
   assert.equal(get('stop-context').hidden,false,'selecting manual alone is not verification');
 }
 get('preflight').click();await settle();
 assert.equal(get('stop-context').hidden,true,'a verified choice clears the stale instruction');
 doc.querySelector<HTMLInputElement>('#review input[type=checkbox]')!.click();
 assert.equal(get('run').disabled,false);
 assert.deepEqual(calls,['open','menu','open','menu','open']);
 switchMode('new');
 assert.equal(get('run').disabled,true);
 assert.equal(doc.querySelector('#review input'),null);
 assert.equal(doc.querySelector('nav [aria-current]')?.getAttribute('data-step'),'start');
 get('preflight').click();await settle();
 assert.match(get('status').textContent!,/途中再開/);
 switchMode('resume');
 assert.deepEqual(scope(),['管理情報等','進捗等']);
 assert.match(get('compare-note').textContent!,/入力画面を開いたまま/);
 get('preflight').click();await settle();
 assert.deepEqual(calls,['open','menu','open','menu','open'],'same page is rechecked without navigation');
 calls.length=0;
 doc.querySelector<HTMLInputElement>('#review input[type=checkbox]')!.click();
 get('run').click();await settle();
 assert.deepEqual(calls,['fill','confirm']);
 assert.equal(get('mode').disabled,true);
 assert.equal(get('result-progress').textContent,'未処理');
 assert.equal(get('result-management').textContent,'保存前に停止');
 assert.equal(get('recovery').hasAttribute('open'),false);
 const errors=get('input-errors');
 assert.equal(errors.hidden,false);
 assert.match(errors.textContent!,/一般公開日/);
 assert.match(errors.textContent!,/過去/);
 calls.length=0;
 const check=async()=>{get('preflight').click();await settle();};
 if(viaMenu){
   const bothErrors=()=>{
     assert.match(get('pending').textContent!,/Word.*0/);
     assert.match(get('word-count').textContent!,/Word.*0/);
     assert.equal(get('umin-count').closest('[hidden]'),null);
     assert.match(get('umin-count').textContent!,/UMIN.*2/);
     assert.equal(errors.hidden,false);
     for(const text of ['管理情報等','一般公開日','郵便番号','過去','確認画面','保存前'])assert.ok(errors.textContent!.includes(text),text);
     get('umin-count').click();
     assert.equal(doc.activeElement,errors.querySelector('h3'));
     assert.equal(get('run').disabled,true);
   };
   bothErrors();
   const corrected=get('field-i_zip');
   corrected.value='7654321';corrected.dispatchEvent(new w.Event('input'));
   await check();
   assert.match(get('umin-count').textContent!,/入力エラー 1件/);
   assert.match(errors.textContent!,/保存待ち 1件/);
   assert.match(errors.querySelector('.umin-error')!.textContent!,/一般公開日/);
   assert.match(get('field-i_zip').closest('section')!.querySelector('.umin-note')!.textContent!,/保存待ち/);
   assert.equal(doc.querySelector('#review input[type=checkbox]'),null);
   assert.equal(get('run').disabled,true);
   const unrelated=get('field-i_orgj');
   unrelated.value='架空';unrelated.dispatchEvent(new w.Event('input'));
   assert.match(get('umin-count').textContent!,/入力エラー 1件/,'an unrelated edit does not reopen the postal code');
   assert.match(errors.textContent!,/保存待ち 1件/);
   corrected.value='1234567';corrected.dispatchEvent(new w.Event('input'));
   bothErrors();
   corrected.value='7654321';corrected.dispatchEvent(new w.Event('input'));
   page=menu();await check();
   bothErrors();
   assert.deepEqual(scope(),['管理情報等','進捗等']);
   assert.deepEqual(calls,[],'a menu alone does not establish a save');
   assert.match(errors.textContent!,/その他の管理情報/);
   assert.doesNotMatch(errors.textContent!,/UMINの該当欄を見る/);
   assert.match(errors.textContent!,/保存内容を再照合（保存しません）/);
   const notes=errors.querySelectorAll<HTMLButtonElement>('button');
   notes[1].click();
   assert.equal(doc.activeElement,get('field-i_zip'));
   assert.ok(get('field-i_zip').closest('[data-umin-error]'));
   assert.ok(get('field-discldt_yyyy').closest('[data-umin-error]'));
   get('word-count').click();
   bothErrors();

   // The recovery shortcut must restore the same identity as the mode switch.
   switchMode('new');get('resume').click();
   assert.equal(get('mode').value,'resume');
   page.identity.receipt='T000000002';
   await check();
   assert.deepEqual(calls,[],'do not open any form of another draft with the same title');
   assert.equal(doc.querySelector('#review input'),null);
   bothErrors();
   page=menu();

   // Only the corrected postal code is present in both the draft and the panel.
   field(management,'i_zip').value='7654321';
   assert.equal(get('field-i_zip').value,'7654321');
   assert.match(get('umin-count').textContent!,/UMIN.*2/,'an unverified edit cannot clear a rejection');
   errors.querySelector<HTMLButtonElement>('button.primary')!.click();await settle();
   assert.deepEqual(calls,['open','menu','open','menu','open']);
   assert.match(get('umin-count').textContent!,/UMIN.*1/);
   assert.equal(errors.hidden,false);
   assert.match(errors.textContent!,/一般公開日/);
   assert.match(errors.textContent!,/過去/);
   assert.doesNotMatch(errors.textContent!,/郵便番号/);
   assert.equal(get('field-i_zip').closest('[data-umin-error]'),null);
   assert.ok(get('field-discldt_yyyy').closest('[data-umin-error]'));
   assert.equal(doc.querySelector('#review input[type=checkbox]'),null,'the rejected date cannot be resubmitted');
   assert.equal(get('run').disabled,true);
   calls.length=0;
   await load();
   assert.equal(errors.hidden,true);
   assert.doesNotMatch(errors.textContent!,/一般公開日|郵便番号/);
   assert.ok(get('umin-count').closest('[hidden]') || /UMIN.*0/.test(get('umin-count').textContent!));
   assert.deepEqual(calls,[]);
   return;
 }
 errors.querySelector('button')!.click();
 assert.equal(doc.activeElement?.id,'field-discldt_yyyy');
 await check();
 assert.equal(doc.querySelector('#review input'),null,'unchanged rejected value cannot be approved');
 assert.deepEqual(calls,[]);
 const day=get('field-discldt_dd');day.value='02';day.dispatchEvent(new w.Event('input'));
 assert.match(get('word-count').textContent!,/Word.*1/,'editing the date reopens its Word review');
 assert.match(get('umin-count').textContent!,/UMIN.*1/);
 day.closest('section')!.querySelector('button')!.click();
 assert.match(get('word-count').textContent!,/Word.*0/);
 assert.match(get('umin-count').textContent!,/UMIN.*1/,'confirming a Word date cannot clear a UMIN rejection');
 const original=structuredClone(page);
 page.documentId='another';await check();
 assert.equal(doc.querySelector('#review input'),null);
 page=structuredClone(original);await check();
 assert.equal(get('run').disabled,true);
 assert.match(get('review').textContent!,/0000000/,'compare with saved draft');
 assert.match(errors.textContent!,/保存待ち/,'preflight alone cannot prove acceptance');
 assert.match(get('umin-count').textContent!,/保存待ち 1件/);
 assert.doesNotMatch(errors.textContent!,/本日（日本時間）以降の日付を指定/);
 assert.match(get('review').textContent!,/1234567/);
 assert.deepEqual(calls,[]);
 get('field-i_zip').closest('section')!.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
 await check();
 assert.match(get('review').textContent!,/維持/);
 const approve=doc.querySelector<HTMLInputElement>('#review input[type=checkbox]')!;
 assert.ok(approve && !approve.checked);
 approve.click();get('run').click();await settle();
 if(scenario==='stopped'){
   assert.deepEqual(calls,['fill','confirm','save']);
   assert.equal(get('result-management').textContent,'結果不明');
   assert.match(get('umin-count').textContent!,/保存結果不明/);
   assert.match(errors.textContent!,/保存結果不明/);
   assert.doesNotMatch(errors.textContent!,/保存前|保存待ち/);
   assert.match(get('stop-context').textContent!,/管理情報等.*保存結果不明/);
   assert.equal(get('run').disabled,true);
   return;
 }
 assert.deepEqual(calls,['fill','confirm','save','menu']);
 assert.equal(get('result-management').textContent,'保存確認済み');
 assert.equal(get('input-errors').hidden,true);
 assert.equal(get('mode').disabled,false);
 assert.deepEqual(scope(),['進捗等']);
 calls.length=0;await check();
 assert.deepEqual(calls,['open','menu','open','menu']);
 assert.equal(page.phase,'menu');
 assert.equal(get('run').disabled,true);
});
