import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {convertDocx,type Converted} from '../src/docx';
import {Stop,type Page,type Patch} from '../src/model';
import {BASE} from '../src/policy';
import {Transport} from '../src/transport';
import {confirmed,docx,dom,input,menu,p} from './helpers';

for(const manual of [false,true])test(manual
 ? 'a rejected new title can be corrected manually and resumed on the matching draft'
 : 'switching to resume after an uncertain new save preserves the warning and prevents duplicate creation',async t=>{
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
 const calls:string[]=[];
 Object.assign(Transport.prototype,{
   read:async()=>structuredClone(page),
   request:async(action:string,{patch}:{patch:Patch})=>{
     calls.push(action);
     for(const field of page.fields)if(Object.hasOwn(patch,field.name))field.value=patch[field.name];
     return {page:structuredClone(page)};
   },
   navigate:async(action:string,{expected}:{expected:Page})=>{
     calls.push(action);
     if(manual && action==='confirm'){
       page={...structuredClone(expected),documentId:'rejected',inputErrors:[{name:'titlesj',code:'invalid_input'}]};
       return structuredClone(page);
     }
     if(action==='save')throw new Stop('connection_lost');
     return confirmed(expected);
   }
 });
 // A separate panel instance for each scenario.
 await import('../src/panel.ts?manual='+manual);
 mode('new');
 Object.defineProperty(get('file'),'files',{value:[{name:'test.docx',size:bytes.byteLength,arrayBuffer:async()=>bytes}]});
 get('file').dispatchEvent(new w.Event('change'));await settle();
 get('preflight').click();await settle();
 doc.querySelector<HTMLInputElement>('#review input[type=checkbox]')!.click();
 get('run').click();await settle();
 if(manual){
   assert.equal(get('mode').disabled,true);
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
