import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {convertDocx,type Converted} from '../src/docx';
import type {Page,Patch} from '../src/model';
import {Transport} from '../src/transport';
import {dom,docx,input,menu,p,confirmed} from './helpers';

test('a rejected management form identifies the field and stops before save',async t=>{
 const w=dom().window, doc=w.document;
 t.after(()=>w.close());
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
 await import('../src/panel');
 Object.defineProperty(get('file'),'files',{value:[{name:'test.docx',size:bytes.byteLength,arrayBuffer:async()=>bytes}]});
 get('file').dispatchEvent(new w.Event('change'));await settle();
 for(const i of [0,1,3,4])doc.querySelectorAll<HTMLInputElement>('#form-scope input')[i].click();
 for(const el of doc.querySelectorAll<HTMLSelectElement>('#editor select')){
   el.value='';el.dispatchEvent(new w.Event('change'));
 }
 for(const button of doc.querySelectorAll<HTMLButtonElement>('#editor [data-pending] button'))button.click();
 assert.match(get('status').textContent!,/要確認 0件/);

 const basic=input(),management=input('management'),calls:string[]=[];
 const field=(page:Page,name:string)=>page.fields.find(f=>f.name===name)!;
 field(management,'i_zip').value='0000000';
 const zip=get('field-i_zip');
 zip.value='1234567';zip.dispatchEvent(new w.Event('input'));
 basic.fields.find(f=>f.name==='titlesj')!.value=basic.identity.scientificTitle!;
 basic.fields.find(f=>f.name==='region')!.value=['01'];
 for(const field of management.fields)if(field.readOnly)field.value='その他';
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
     if(action==='confirm'&&expected.documentId==='returned-input')page=confirmed(expected);
     else if(action==='save')page=confirmed(expected,'saved');
     else if(action==='confirm')page={...structuredClone(expected),
       documentId:'returned-input',inputErrors:[{name:'discldt_yyyy',code:'past_disclosure_date'}]
     };
     else page=action==='menu'?menu():structuredClone(form==='basic'?basic:management);
     return structuredClone(page);
   }
 });
 get('preflight').click();await settle();
 doc.querySelector<HTMLInputElement>('#review input[type=checkbox]')!.click();
 get('run').click();await settle();
 assert.deepEqual(calls,['open','menu','open','fill','confirm']);
 assert.equal(get('result-management').textContent,'保存前に停止');
 assert.equal(get('recovery').hasAttribute('open'),false);
 const errors=get('input-errors');
 assert.equal(errors.hidden,false);
 assert.match(errors.textContent!,/一般公開日/);
 assert.match(errors.textContent!,/過去/);
 errors.querySelector('button')!.click();
 assert.equal(doc.activeElement?.id,'field-discldt_yyyy');
 calls.length=0;
 const check=async()=>{get('preflight').click();await settle();};
 await check();
 assert.equal(doc.querySelector('#review input'),null,'unchanged rejected value cannot be approved');
 assert.deepEqual(calls,[]);
 const day=get('field-discldt_dd');day.value='02';day.dispatchEvent(new w.Event('input'));
 day.closest('section')!.querySelector('button')!.click();
 const original=structuredClone(page);
 page.documentId='another';await check();
 assert.equal(doc.querySelector('#review input'),null);
 page=structuredClone(original);await check();
 assert.equal(get('run').disabled,true);
 assert.match(get('review').textContent!,/0000000/,'compare with saved draft');
 assert.match(get('review').textContent!,/1234567/);
 assert.deepEqual(calls,[]);
 get('field-i_zip').closest('section')!.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
 await check();
 assert.match(get('review').textContent!,/維持/);
 const approve=doc.querySelector<HTMLInputElement>('#review input[type=checkbox]')!;
 assert.ok(approve && !approve.checked);
 approve.click();get('run').click();await settle();
 assert.deepEqual(calls,['fill','confirm','save','menu']);
 assert.equal(get('result-management').textContent,'保存確認済み');
 assert.equal(get('input-errors').hidden,true);
 assert.equal(get('mode').disabled,false);
});
