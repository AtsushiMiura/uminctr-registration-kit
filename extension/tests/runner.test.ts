import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectAll,inspectNew,runAll,createNew,type BrowserPort,type Operation} from '../src/runner';
import {assertAction,assertUrl,BASE,ENTRY} from '../src/policy';
import type {Page,Patch} from '../src/model';
import {input,menu,confirmed} from './helpers';
const target={tabId:1,receipt:'T000000001',scientificTitle:'架空の検証試験'};
const signal=()=>new AbortController().signal;
class Fake implements BrowserPort {
 page=menu(); log:string[]=[]; saved:Record<string,Page>={}; uncertain=false; changed=false; badConfirmation=false;
 async read(){return structuredClone(this.page);}
 async request(action:string,data:any){
  this.log.push(action);
  if(action==='fill')for(const f of this.page.fields)if(Object.hasOwn(data.patch,f.name))f.value=data.patch[f.name];
  return {page:await this.read()};
 }
 async navigate(action:string,data:any,_signal:AbortSignal){
  this.log.push(action);
  if(action==='open'){
   this.page=structuredClone(this.saved[data.form]||input(data.form));
   if(this.changed)this.page.fields[0].value='外部変更';
  }
  else if(action==='menu')this.page=menu();
  else if(action==='confirm'){
   this.page=confirmed(data.expected);
   if(this.badConfirmation)this.page.groups[0].paragraphs[0].text='欠落';
  }else if(action==='save'){
   if(this.uncertain)throw new Error('response lost');
   this.saved[data.form]=structuredClone(data.expected);this.page=confirmed(data.expected,'saved');
  }else throw new Error('unexpected command');
  return this.read();
 }
}
test('preflight never fills or saves; complete run stops at menu',async()=>{
 const port=new Fake(); const before=await inspectAll(port,target,['basic'],signal(),()=>{});
 assert.deepEqual(port.log,['open','menu']); port.log=[];
 const stages:string[]=[];
 await runAll(port,target,before,{basic:{titlej:'架空タイトル'}},signal(),()=>{},undefined,(id,state)=>stages.push(id+' '+state));
 assert.deepEqual(stages,['basic editing','basic saving','basic saved']);
 assert.deepEqual(port.log,['open','fill','confirm','save','menu']); assert.equal(port.page.phase,'menu');
});
test('identical values do not save; wrong trial and final pages do not mutate',async()=>{
 const port=new Fake(); const baseline={basic:input()};
 await runAll(port,target,baseline,{basic:{titlej:''}},signal(),()=>{});
 assert.deepEqual(port.log,['open','menu']); port.log=[];
 port.page.identity.receipt='T999999999';
 await assert.rejects(runAll(port,target,baseline,{basic:{}},signal(),()=>{}),/wrong_trial_or_final/);assert.equal(port.log.length,0);
 port.page=menu();port.page.heading='UMIN-CTR データの最終確認';
 await assert.rejects(runAll(port,target,baseline,{basic:{}},signal(),()=>{}),/wrong_trial_or_final/);assert.equal(port.log.length,0);
});
test('changed baseline or invalid patch stops before fill',async()=>{
 const port=new Fake();port.changed=true;
 await assert.rejects(runAll(port,target,{basic:input()},{basic:{titlej:'架空'}},signal(),()=>{}),/verification_failed/);
 assert.deepEqual(port.log,['open']);
 port.log=[];
 await assert.rejects(runAll(port,target,{basic:input()},{basic:{region:['99']}},signal(),()=>{}),/verification_failed/);
 assert.deepEqual(port.log,[]);
});
test('confirmation mismatch and uncertain save never trigger a save retry',async()=>{
 const port=new Fake();port.badConfirmation=true;
 await assert.rejects(runAll(port,target,{basic:input()},{basic:{titlej:'架空'}},signal(),()=>{}),/verification_failed/);
 assert.equal(port.log.includes('save'),false);
 const other=new Fake();other.uncertain=true;
 const stages:string[]=[];
 await assert.rejects(runAll(other,target,{basic:input(),purpose:input('purpose')},{basic:{titlej:'架空'},purpose:{}},signal(),()=>{},undefined,(id,state)=>stages.push(id+' '+state)),/response lost/);
 assert.deepEqual(stages,['basic editing','basic saving']);
 assert.equal(other.log.filter(x=>x==='save').length,1);assert.equal(other.log.at(-1),'save');
});
test('abort prevents next navigation; production, foreign and final URLs are rejected',async()=>{
 const port=new Fake(),controller=new AbortController();controller.abort();
 await assert.rejects(runAll(port,target,{basic:input()},{basic:{}},controller.signal,()=>{}));assert.deepEqual(port.log,[]);
 for(const url of ['https://example.com/cgi-bin/ctr_test/ctr_menu_form.cgi','https://center6.umin.ac.jp/cgi-bin/ctr/ctr_menu_form.cgi',BASE+'ctr_final.cgi',BASE+'nested/ctr_menu_form.cgi'])assert.throws(()=>assertUrl(url),/outside_scope/);
 assert.throws(()=>assertAction('https://invalid.example/submit','ctr_up_rec_f1.cgi',BASE),/unexpected_action/);
});
test('a swapped language label stops an otherwise identical confirmation before save',async()=>{
 const port=new Fake();
 const original=port.navigate.bind(port);
 port.navigate=async(action,data,s)=>{
  const result=await original(action,data,s);
  if(action==='confirm')Object.assign(result.groups[0].paragraphs[0],{language:'英語',text:'英語 ABC',rawText:'英語\nABC'});
  return result;
 };
 await assert.rejects(runAll(port,target,{basic:input()},{basic:{titlej:'ABC'}},signal(),()=>{}),/verification_failed/);
 assert.deepEqual(port.log,['open','fill','confirm']);
});
test('confirmation rejects missing line breaks even if words are identical',async()=>{
 const port=new Fake();
 const original=port.navigate.bind(port);
 port.navigate=async(action,data,s)=>{
  const result=await original(action,data,s);
  if(action==='confirm')result.groups[0].paragraphs[0].rawText='日本語\n一行目 二行目';
  return result;
 };
 await assert.rejects(runAll(port,target,{basic:input()},{basic:{titlej:'一行目\n二行目'}},signal(),()=>{}),/verification_failed/);
 assert.equal(port.log.includes('save'),false);
});
test('preflight leaves management open for institution selection and execution saves it before navigating away',async()=>{
 const port=new Fake();const base=await inspectAll(port,target,['management','purpose'],signal(),()=>{},true);
 assert.deepEqual(port.log,['open','menu','open']);assert.equal(port.page.documentId,'input-management');
 for(const f of port.page.fields.filter(f=>f.readOnly))f.value='その他';
 base.management=await port.read();port.log=[];
 await runAll(port,target,base,{purpose:{diseasej:'架空'},management:{i_fnamej:'架空'}},signal(),()=>{});
 assert.deepEqual(port.log.slice(0,4),['fill','confirm','save','menu']);
 assert.equal(port.page.phase,'menu');
});
test('changed institution selection after review stops before any mutation',async()=>{
 const port=new Fake();const base=await inspectAll(port,target,['management'],signal(),()=>{},true);
 port.page.fields.find(f=>f.readOnly)!.value='別の選択';port.log=[];
 await assert.rejects(runAll(port,target,base,{management:{i_fnamej:'架空'}},signal(),()=>{}));assert.deepEqual(port.log,[]);
});

test('only unsaved picker changes require confirmation and one save',async()=>{
 for(const changed of [true,false]){
  const port=new Fake();
  const saved=input('management');
  if(!changed)for(const field of saved.fields.filter(f=>f.readOnly))field.value='その他';
  port.page=structuredClone(saved);
  for(const field of port.page.fields.filter(f=>f.readOnly))field.value='その他';
  const stages:string[]=[];
  await runAll(port,target,{management:await port.read()},{management:{}},signal(),()=>{},saved,(_,state)=>stages.push(state));
  assert.deepEqual(stages,changed?['editing','saving','saved']:['editing','unchanged']);
  assert.deepEqual(port.log,changed?['confirm','save','menu']:['menu']);
 }
});

function rejectedPurpose() {
 const page=input('purpose');
 page.documentId='returned-input';
 page.inputErrors=[{name:'diseasej',code:'invalid_input'}];
 page.fields.find(f=>f.name==='diseasej')!.value='架空の修正';
 return page;
}

test('resume only the reviewed rejection and confirm even when the correction is already on screen',async()=>{
 for(const alreadyCorrected of [false,true]){
  const port=new Fake();port.page=rejectedPurpose();
  const value=alreadyCorrected?'架空の修正':'別の架空の修正';
  await runAll(port,target,{purpose:await port.read()},{purpose:{diseasej:value}},signal(),()=>{},input('purpose'));
  assert.deepEqual(port.log,alreadyCorrected?['confirm','save','menu']:['fill','confirm','save','menu']);
  assert.equal(port.saved.purpose.fields.find(f=>f.name==='diseasej')!.value,value);
 }
});

test('a different document, trial, form, error or missing saved snapshot cannot be resumed',async()=>{
 for(const kind of ['document','other trial','other form','cleared','unmarked','no snapshot','extra form']){
  const port=new Fake();port.page=rejectedPurpose();
  if(kind==='unmarked')delete port.page.inputErrors;
  const baseline={purpose:await port.read(),design:input('design')};
  const patches:Record<string,Patch>={purpose:{diseasej:'架空の修正'}};
  const saved=input(kind==='other form'?'management':'purpose');
  if(kind==='document')port.page.documentId='different';
  if(kind==='other trial')saved.identity.receipt='T000000002';
  if(kind==='cleared')delete port.page.inputErrors;
  if(kind==='extra form')patches.design={};
  await assert.rejects(runAll(port,target,baseline,patches,signal(),()=>{},kind==='no snapshot'?undefined:saved),
    /stale_page|start_at_menu|wrong_trial_or_final|verification_failed/,kind);
  assert.deepEqual(port.log,[],kind);
 }
});

test('an unchanged response must agree with the saved values, not the rejected input page',async()=>{
 for(const restore of [false,true]){
  const port=new Fake();port.page=rejectedPurpose();
  const navigate=port.navigate.bind(port);
  port.navigate=async(action,data,s)=>{
   if(action==='back'){port.log.push(action);return port.read();}
   if(action==='confirm'){port.log.push(action);return confirmed(data.expected,'unchanged');}
   return navigate(action,data,s);
  };
  const operations:Operation[]=[];
  const run=runAll(port,target,{purpose:await port.read()},{purpose:{diseasej:restore?'':'架空の修正'}},signal(),()=>{},
   input('purpose'),undefined,(form,op)=>{assert.equal(form,'purpose');operations.push(op);});
  if(restore){
   await run;
   assert.deepEqual(port.log,['fill','confirm','back','menu']);
  }else{
   await assert.rejects(run,/verification_failed/);
   assert.deepEqual(port.log,['confirm']);
  }
  assert.deepEqual(operations,['inspect',...port.log]);
 }
});

test('a rejection-like page after a save is never offered for correction or resubmitted',async()=>{
 const port=new Fake();port.page=rejectedPurpose();
 const navigate=port.navigate.bind(port);
 port.navigate=async(action,data,s)=>{
  if(action==='save'){port.log.push(action);return rejectedPurpose();}
  return navigate(action,data,s);
 };
 await assert.rejects(runAll(port,target,{purpose:await port.read()},{purpose:{}},signal(),()=>{},input('purpose')),/wrong_phase/);
 assert.deepEqual(port.log,['confirm','save']);
});

test('the last operation identifies an unexpected stop before, during or after a save',async()=>{
 for(const failure of ['inspect','open','fill','confirm','save','menu']){
  const port=new Fake();
  const operations:Operation[]=[],stages:string[]=[];
  const navigate=port.navigate.bind(port);
  if(failure==='inspect')port.read=async()=>{throw new Error('unexpected');};
  if(failure==='fill')port.request=async()=>{throw new Error('unexpected');};
  port.navigate=async(action,data,s)=>{
   if(action===failure)throw new Error('unexpected');
   return navigate(action,data,s);
  };
  await assert.rejects(runAll(port,target,{purpose:input('purpose')},{purpose:{diseasej:'架空'}},signal(),()=>{},
    undefined,(_,stage)=>stages.push(stage),(form,op)=>{
     assert.equal(form,op==='inspect'?'':'purpose');
     operations.push(op);
    }),/unexpected/);
  assert.equal(operations.at(-1),failure);
  assert.equal(operations.filter(op=>op==='save').length,['save','menu'].includes(failure)?1:0);
  if(failure==='menu')assert.equal(stages.at(-1),'saved');
 }
});

test('preflight and new creation report only the operations attempted before a failure',async()=>{
 const port=new Fake(),operations:[string,Operation][]=[];
 const record=(form:string,op:Operation)=>operations.push([form,op]);
 const navigate=port.navigate.bind(port);
 port.navigate=async(action,data,s)=>{
  if(action==='menu')throw new Error('unexpected');
  if(action==='open-new'){
   port.page={...input(),identity:{},url:BASE+'ctr_ins_f1.cgi'};
   return port.read();
  }
  return navigate(action,data,s);
 };
 await assert.rejects(inspectAll(port,target,['purpose','design'],signal(),()=>{},false,record),/unexpected/);
 assert.deepEqual(operations,[['','inspect'],['purpose','open'],['purpose','menu']]);
 operations.length=0;
 const fresh={newBasic:true as const,tabId:1,scientificTitle:target.scientificTitle};
 port.page={...menu(),url:ENTRY,phase:'unknown',identity:{}};
 const before=await inspectNew(port,fresh,signal(),record);
 port.uncertain=true;
 await assert.rejects(createNew(port,fresh,before,{titlesj:fresh.scientificTitle},signal(),undefined,record),/response lost/);
 assert.deepEqual(operations,[['basic','inspect'],['basic','open'],['basic','inspect'],['basic','fill'],['basic','confirm'],['basic','save']]);
});
