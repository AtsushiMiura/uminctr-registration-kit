import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {convertDocx, type Converted} from '../src/docx';
import {Transport} from '../src/transport';
import {dom, docx, p, input, menu} from './helpers';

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
 await preflight();
 assert.equal(requests,1);assert.equal(queries,0);
 assert.match(get('status').textContent!,/アクセス許可/);
 assert.equal(get('field-titlesj').value,'架空の検証試験');
 change('mode','resume');
 for(const i of [1,2,3,4])toggle(i);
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
 const basic=input();
 basic.fields.find(f=>f.name==='titlesj')!.value='架空の検証試験';
 basic.fields.find(f=>f.name==='region')!.value=['01'];
 const purpose=input('purpose');
 purpose.fields.find(f=>f.name==='cancer')!.value='02';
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
 const approval=doc.querySelector<HTMLInputElement>('#review input[type=checkbox]')!;
 assert.ok(approval);approval.click();assert.equal(get('run').disabled,false);
 keep('field-diseasej').click();
 assert.equal(get('run').disabled,true);
 assert.equal(doc.querySelector('#review input'),null);
 w.close();
});
