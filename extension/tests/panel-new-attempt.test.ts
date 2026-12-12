import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {convertDocx,type Converted} from '../src/docx';
import {Stop,type Page,type Patch} from '../src/model';
import {BASE} from '../src/policy';
import {Transport} from '../src/transport';
import {confirmed,docx,dom,input,menu,p} from './helpers';

const cases={
 access:'a successful inspection of the new form clears only the resolved tab access warning',
 required:'blank mandatory basic fields block approval before submission and can be filled from the checklist',
 manual:'a rejected new title can be corrected manually and resumed on the matching draft',
 unknown:'an unidentified new rejection stays locked until the manually saved basic information is verified',
 uncertain:'switching to resume after an uncertain new save preserves the warning and prevents duplicate creation',
};
for(const [scenario,name] of Object.entries(cases))test(name,async t=>{
 const w=dom().window,doc=w.document;
 t.after(()=>{w.close();Reflect.deleteProperty(globalThis,'window');});
 const bytes=await docx({'0:3:1':p('架空の検証試験'),'0:5:1':p('■日本/Japan')});
 const result=await convertDocx(bytes);
 doc.open();doc.write(readFileSync(new URL('../static/panel.html',import.meta.url),'utf8'));doc.close();
 const get=(id:string)=>doc.getElementById(id) as HTMLInputElement;
 const settle=()=>new Promise(r=>setImmediate(r));
 const mode=(value:string)=>{get('mode').value=value;get('mode').dispatchEvent(new w.Event('change'));};
 Object.assign(globalThis,{window:w,Worker:class{
   onmessage!:(event:{data:{ok:boolean;result:Converted}})=>void;
   postMessage(){this.onmessage({data:{ok:true,result}});}
   terminate(){}
 },chrome:{permissions:{request:async()=>true},tabs:{query:async()=>[{id:1}]}}});
 let page:Page={...input(),identity:{},url:BASE+'ctr_ins_f1.cgi'};
 if(scenario==='required')for(const field of page.fields)if(['titlej','titleb'].includes(field.name))field.mandatoryGroup=true;
 const calls:string[]=[];
 let readable=scenario!=='access';
 Object.assign(Transport.prototype,{
   read:async()=>{if(!readable)throw new Stop('tab_access_required');return structuredClone(page);},
   request:async(action:string,{patch}:{patch:Patch})=>{
     calls.push(action);
     for(const field of page.fields)if(Object.hasOwn(patch,field.name))field.value=patch[field.name];
     return {page:structuredClone(page)};
   },
   navigate:async(action:string,{expected,form}:{expected:Page;form:string})=>{
     calls.push(action);
     if(scenario==='unknown'){
       if(action==='confirm')return {...structuredClone(expected),documentId:'unknown'};
       if(action==='menu')return menu();
       if(action==='open'){
         const inspected=input(form);
         if(form==='basic'){
           inspected.fields.find(f=>f.name==='titlesj')!.value=inspected.identity.scientificTitle!;
           inspected.fields.find(f=>f.name==='region')!.value=['01'];
           inspected.fields.find(f=>f.name==='titlej')!.value='手動修正';
         }
         return inspected;
       }
     }
     if(scenario==='manual' && action==='confirm'){
       page={...structuredClone(expected),documentId:'rejected',inputErrors:[{name:'titlesj',code:'invalid_input'}]};
       return structuredClone(page);
     }
     if(action==='save')throw new Stop('connection_lost');
     return confirmed(expected);
   }
 });
 // A separate panel instance for each scenario.
 await import('../src/panel.ts?scenario='+scenario);
 mode('new');
 Object.defineProperty(get('file'),'files',{value:[{name:'test.docx',size:bytes.byteLength,arrayBuffer:async()=>bytes}]});
 get('file').dispatchEvent(new w.Event('change'));await settle();
 get('preflight').click();await settle();
 if(scenario==='access'){
   assert.equal(get('stop-context').hidden,false);
   assert.match(get('status').textContent!,/拡張アイコン.*再照合/);
   assert.equal(doc.querySelector('#review input'),null);
   assert.ok(get('run').disabled);
   readable=true;
   get('preflight').click();await settle();
   assert.ok(get('stop-context').hidden);
   assert.equal(get('mode').value,'new');
   assert.ok(doc.querySelector('#review input'));
   assert.deepEqual(calls,[]);
   return;
 }
 if(scenario==='required'){
   const list=get('required-check');
   assert.equal(doc.querySelector('#review input'),null);
   assert.match(get('word-count').textContent!,/0件/);
   assert.match(get('umin-count').textContent!,/0件/);
   assert.match(get('required-count').textContent!,/事前照合.*2件/);
   assert.equal(doc.activeElement,list.querySelector('h3'));
   assert.match(list.textContent!,/基本情報.*一般向け試験名.*日本語/);
   assert.match(list.textContent!,/一般向け試験名略称.*英語/);
   for(const [key,value] of [['titlej','架空の試験'],['titleb','Example']]){
     get('next').click();
     const control=get('field-'+key);
     assert.equal(doc.activeElement,control);
     assert.ok(control.closest('.field')?.querySelector('.required-note'));
     control.value=value;control.dispatchEvent(new w.Event('input'));
     assert.ok(get('run').disabled);
   }
   assert.equal(get('next').textContent,'再照合');
   get('next').click();await settle();
   assert.ok(get('required-count').hidden && list.hidden);
   assert.ok(doc.querySelector('#review input[type=checkbox]'));
   assert.deepEqual(calls,[]);
   return;
 }
 doc.querySelector<HTMLInputElement>('#review input[type=checkbox]')!.click();
 get('run').click();await settle();
 if(scenario==='unknown'){
   assert.equal(get('preflight').disabled,true);
   const title=get('field-titlej');title.value='手動修正';title.dispatchEvent(new w.Event('input'));
   assert.doesNotMatch(get('status').textContent!,/進めます/);
   assert.match(get('status').textContent!,/手動.*途中再開/);
   assert.equal(get('preflight').disabled,true);
   assert.equal(get('next').hidden,true);
   assert.match(get('umin-count').textContent!,/項目未特定/);
   page=menu();get('resume').click();
   assert.equal(get('stop-context').hidden,false,'the menu alone is insufficient');
   for(const i of [1,2,3,4])doc.querySelectorAll<HTMLInputElement>('#form-scope input')[i].click();
   for(const el of doc.querySelectorAll<HTMLSelectElement>('#editor select')){
     el.value='';el.dispatchEvent(new w.Event('change'));
   }
   for(const button of doc.querySelectorAll<HTMLButtonElement>('#editor [data-pending] button'))button.click();
   get('preflight').click();await settle();
   assert.deepEqual(calls,['fill','confirm','open','menu','open','menu']);
   assert.equal(get('stop-context').hidden,true);
   assert.match(get('umin-count').textContent!,/0件/);
   assert.equal(doc.querySelector<HTMLOptionElement>('#mode option[value=new]')!.disabled,true);
   return;
 }
 if(scenario==='manual'){
   assert.equal(get('mode').disabled,true);
   assert.match(get('input-errors').textContent!,/基本情報 ＞ 科学的試験名 ＞ 日本語/);
   assert.doesNotMatch(get('input-errors').textContent!,/基本情報 ＞ 基本情報/);
   const title=get('field-titlesj');title.value='変更後の架空試験';title.dispatchEvent(new w.Event('input'));
   get('preflight').click();await settle();
   assert.match(get('status').textContent!,/手動保存/);
   page=menu();get('preflight').click();await settle();
   assert.equal(get('mode').value,'new','mismatched title');
   page.identity.scientificTitle=title.value;
   get('preflight').click();await settle();
   assert.equal(get('mode').value,'resume');
   assert.equal(get('run').disabled,true);
   assert.deepEqual(calls,['fill','confirm']);
   return;
 }
 assert.equal(get('result-basic').textContent,'結果不明');
 get('field-titlej').dispatchEvent(new w.Event('input'));
 assert.doesNotMatch(get('status').textContent!,/進めます/);
 assert.match(get('status').textContent!,/保存状態/);
 assert.ok(get('recovery').hasAttribute('open'));
 assert.equal(get('run').disabled,true);
 mode('resume');
 assert.equal(doc.querySelector<HTMLOptionElement>('#mode option[value=new]')!.disabled,true);
 assert.equal(get('outcome').hidden,true);
 assert.doesNotMatch(get('outcome').textContent!,/結果不明/);
 assert.equal(get('previous-outcome').hidden,false);
 assert.match(get('previous-outcome').textContent!,/結果不明/);
 assert.equal(get('recovery').hasAttribute('open'),false);
 mode('new');
 assert.equal(get('mode').value,'resume');
 get('run').click();await settle();
 assert.deepEqual(calls,['fill','confirm','save']);
});
