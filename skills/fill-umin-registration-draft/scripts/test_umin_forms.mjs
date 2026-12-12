import test from 'node:test';
import assert from 'node:assert/strict';
import {MENU, catalog, planPatch, confirmationIssues, valueDifferences, assertIdentity, createSession} from './umin_forms.mjs';
import {uminBytes, suggestAscii, validateText} from './umin_text.mjs';

const input = (id='progress') => ({...structuredClone(catalog.forms[id]), phase:'input', groups:[], identity:{receipt:'T000000001',scientificTitle:'Fictional test'},
  fields:catalog.forms[id].fields.map(f=>({...structuredClone(f),value:f.kind==='checkbox'?[]:''}))});

test('all six catalogs have unique field names and no case values',()=>{
  assert.equal(Object.keys(catalog.forms).length,6);
  assert.equal(Object.values(catalog.forms).reduce((n,f)=>n+f.fields.length,0),210);
  for(const form of Object.values(catalog.forms)) {
    assert.equal(new Set(form.fields.map(f=>f.name)).size,form.fields.length);
    assert(form.fields.every(f=>!Object.hasOwn(f,'value') && f.paragraph>=0 && f.section));
  }
});
test('unspecified date is empty in confirmation, not fabricated dashes',()=>{
  const p=input(); p.fields=p.fields.filter(f=>f.name.startsWith('enddt_'));
  const actual={groups:[{section:p.fields[0].section,heading:p.fields[0].heading,paragraphs:[{text:'',rows:[]}]}]};
  assert.deepEqual(confirmationIssues(p,actual),[]);
});
test('detects schema drift and invalid choices before any write',()=>{
  const p=input('purpose'); p.fields.find(f=>f.name==='object').options[1][1]='Changed label';
  assert(planPatch(p,'purpose',{object:'99',unmapped:'x'}).issues.some(i=>i.code==='options_changed'));
  assert(planPatch(p,'purpose',{object:'99'}).issues.some(i=>i.code==='unknown_option'));
  assert(planPatch(p,'purpose',{unmapped:'x'}).issues.some(i=>i.code==='unknown_field'));
});
test('partial patches preserve all unrelated fields and reject invalid dates',()=>{
  const p=input();
  const plan=planPatch(p,'progress',{prog:'01'});
  assert.deepEqual(plan.issues,[]); assert.equal(plan.changes.length,1);
  assert.equal(p.fields.find(f=>f.name==='prog').value,'');
  assert(planPatch(p,'progress',{prtdt_yyyy:'2027',prtdt_mm:'02',prtdt_dd:'29'}).issues.some(i=>i.code==='invalid_calendar_date'));
  assert(planPatch(p,'progress',{prtdt_yyyy:'2026'}).issues.some(i=>i.code==='specify_all_date_parts_including_blanks'));
});
test('preflight checks resulting values, including preserved and explicitly cleared fields',()=>{
  const p=input('management');
  const mark=['i_zip','w_zip','irb_orgd','irb_addd'];
  for(const field of p.fields)if(mark.includes(field.name))field.mandatoryGroup=true;
  const missing=patch=>planPatch(p,'management',patch).issues.filter(i=>i.code==='missing_required').map(i=>i.name);
  assert.deepEqual(missing({}),mark);
  const zips={i_zip:'1111111',w_zip:'2222222'};
  assert.deepEqual(missing(zips),['irb_orgd','irb_addd']);
  const filled={...zips,irb_orgd:'Example',irb_addd:'Test'};
  assert.deepEqual(missing(filled),[]);
  for(const f of p.fields)if(f.name in filled)f.value=filled[f.name];
  assert.deepEqual(missing({}),[]);
  assert.deepEqual(missing({w_zip:'',irb_addd:'　 '}),['w_zip','irb_addd']);
});
test('mandatory groups respect name parts, institution choice, one date and a checkbox group',()=>{
  const missing=(page,id,patch={})=>planPatch(page,id,patch).issues.filter(i=>i.code==='missing_required').map(i=>i.name);
  const p=input('management');
  const mark=['i_fnamej','i_mnamej','w_mname','sponsor_nm','sponsorj','fund_nm','fundj',
    'discldt_yyyy','discldt_mm','discldt_dd'];
  for(const f of p.fields)if(mark.includes(f.name))f.mandatoryGroup=true;
  p.fields.find(f=>f.name==='sponsor_nm').value='その他';
  p.fields.find(f=>f.name==='fund_nm').value='架空機関';
  assert.deepEqual(missing(p,'management'),['i_fnamej','sponsorj','discldt_yyyy']);
  assert.deepEqual(missing(p,'management',{i_fnamej:'架空',sponsorj:'架空機関',
    discldt_yyyy:'2031',discldt_mm:'01',discldt_dd:'02'}),[]);
  const basic=input('basic');
  for(const f of basic.fields)if(['titlej','titleb','region'].includes(f.name))f.mandatoryGroup=true;
  assert.deepEqual(missing(basic,'basic'),['titlej','titleb','region']);
  assert.deepEqual(missing(basic,'basic',{titlej:'架空',titleb:'Example',region:['01']}),[]);
  const other=input('progress');
  other.fields[0].mandatoryGroup=true;
  assert.deepEqual(missing(other,'progress'),[],'other forms have different conditional requirements');
});
test('detects external edits to untouched fields',()=>{
  const a=input('design'), b=structuredClone(a); b.fields.find(f=>f.name==='exc').value='1. External edit';
  assert.deepEqual(valueDifferences(a,b),[{name:'exc',code:'value_changed'}]);
});
test('wrong identity and final screen stop without a browser mutation',async()=>{
  assert.throws(()=>assertIdentity(input(),{receipt:'T000000002',scientificTitle:'Fictional test'}),/differs/);
  assert.throws(()=>assertIdentity({heading:'UMIN-CTR データの最終確認'},{}),/Final/);
  const page=input(); let writes=0;
  const session=createSession({url:async()=>`${catalog.origin}${catalog.practicePath}ctr_up_rec_f6.cgi`,playwright:{evaluate:async()=>page,expectNavigation:async()=>{writes++;}}}, {receipt:'T000000001',scientificTitle:'Fictional test'});
  await assert.rejects(session.fill('progress',{prog:'99'}),/unknown_option/);
  await assert.rejects(session.save(),/verified/);
  assert.equal(writes,0);
});
test('byte model counts full-width Japanese, ASCII, and newline',()=>{
  assert.equal(uminBytes('日本A\r\nB'),7);
  const field={name:'titlej',language:'日本語',tag:'textarea'};
  assert.deepEqual(validateText(field,'あ'.repeat(127)+'A').issues,[]);
  assert(validateText(field,'あ'.repeat(128)).issues.some(i=>i.code==='byte_limit_exceeded'&&i.excess===1));
});
test('rejects non-ASCII English, half-width kana, entities, numeric and markup errors',()=>{
  assert(validateText({name:'inc',language:'英語',tag:'textarea'},'Age ≥ 20').issues.some(i=>i.code==='ascii_required'));
  assert(validateText({name:'incj',language:'日本語',tag:'textarea'},'ﾃｽﾄ').issues.some(i=>i.code==='half_width_kana_not_allowed'));
  assert(validateText({name:'inc',language:'英語',tag:'textarea'},'A&nbsp;B').issues.some(i=>i.code==='html_entity_not_allowed'));
  assert(validateText({name:'partno',tag:'input'},'１００').issues.some(i=>i.code==='ascii_digits_required'));
  assert(validateText({name:'oucmes',tag:'textarea'},'<b>Value</b>').issues.some(i=>i.code==='html_not_allowed_in_outcome_measures'));
});
test('replacement is reviewable and never invents units or translations',()=>{
  const source='• Age ≥　２０\nDose 5 μg−10 μg'; const result=suggestAscii(source);
  assert.equal(result.value,'- Age >= 20\nDose 5 μg-10 μg');
  assert.deepEqual(result.unresolved,['μ']); assert(result.replacements.length>0);
  assert.equal(source,'• Age ≥　２０\nDose 5 μg−10 μg');
});
test('confirmation rejects lost numbering while the other language still matches',()=>{
  const p=input('design'); p.fields=p.fields.filter(f=>['incj','inc'].includes(f.name));
  p.fields[0].value='1. 第一条件\n2. 第二条件'; p.fields[1].value='1. First\n2. Second';
  const group={heading:p.fields[0].heading,section:p.fields[0].section,paragraphs:[
    {language:'日本語',text:'日本語 第一条件 第二条件',rawText:'日本語\n第一条件\n第二条件'},
    {language:'英語',text:'英語 1. First 2. Second',rawText:'英語\n1. First\n2. Second'},
  ]};
  assert.deepEqual(confirmationIssues(p,{groups:[group]}).map(i=>i.code),['confirmation_line_mismatch','confirmation_value_mismatch']);
});

test('new sessions reject existing, populated and out-of-scope basic forms',async()=>{
 const page=input('basic');
 const base=catalog.origin+catalog.practicePath;
 let file='ctr_ins_f1.cgi';
 const tab={url:async()=>base+file,playwright:{evaluate:async()=>page}};
 const config={scientificTitle:page.identity.scientificTitle,newBasic:true};
 const fresh=createSession(tab,config);
 await assert.rejects(fresh.inspect());
 const saved=page.identity;
 page.identity={};
 assert.equal((await fresh.inspect()).form,'basic');
 page.fields[0].value='既存の架空値';
 await assert.rejects(fresh.inspect());
 page.fields[0].value='';
 page.identity=saved;
 file='ctr_up_rec_f1.cgi';
 await assert.rejects(fresh.inspect());
 const resume=createSession(tab,saved);
 assert.equal((await resume.inspect()).form,'basic');
 file='ctr_up_reg_f1.cgi';
 await assert.rejects(resume.inspect());
 file='ctr_up_rec_f2.cgi';
 await assert.rejects(resume.inspect());
 assert.throws(()=>createSession(tab,{...saved,baseUrl:catalog.origin+'/cgi-bin/ctr/'}));
});

test('duplicate logical fields and flattened lines stop validation',()=>{
 const page=input('design');
 page.fields.push({...page.fields[0]});
 assert.ok(planPatch(page,'design',{}).issues.some(i=>i.code==='duplicate_field'));
 const f=page.fields.find(f=>f.name==='incj');
 f.value='1. A\n2. B';
 const paragraph={language:'日本語',text:'日本語 1. A 2. B', rawText:'日本語\n1. A 2. B'};
 const actual={groups:[{section:f.section,heading:f.heading,paragraphs:[paragraph]}]};
 assert.ok(confirmationIssues({fields:[f]},actual).length);
 paragraph.rawText='日本語\r\n1. A\r\n2. B';
 assert.deepEqual(confirmationIssues({fields:[f]},actual),[]);
});

test('only the separator after the language label is removed from multiline text',()=>{
 const f=input().fields.find(f=>f.tag==='textarea' && f.language==='日本語');
 const group={section:f.section,heading:f.heading,paragraphs:[]};
 for(const value of ['\n1. A','1. A\n','\n1. A\n']){
  f.value=value;
  const p=group.paragraphs[f.paragraph]={language:'日本語',text:'日本語 1. A',rawText:'日本語\r\n'+value};
  assert.deepEqual(confirmationIssues({fields:[f]},{groups:[group]}),[]);
  p.rawText='日本語\n1. A';
  assert.deepEqual(confirmationIssues({fields:[f]},{groups:[group]}),[{name:f.name,code:'confirmation_line_mismatch'}]);
 }
});

test('confirmation checks the language even when the value is identical',()=>{
 for(const name of ['titlej','title','i_fnamej']){
  const f=input(name==='i_fnamej'?'management':'basic').fields.find(f=>f.name===name);
  f.value='ABC';
  const group={section:f.section,heading:f.heading,paragraphs:[]};
  for(const language of [f.language,f.language==='日本語'?'英語':'日本語','']){
   group.paragraphs[f.paragraph]={language,text:language+' ABC',rawText:language+'\nABC',rows:[[f.rowLabel,'ABC']]};
   const issues=confirmationIssues({fields:[f]},{groups:[group]});
   assert.deepEqual(issues,language===f.language?[]:[{name,code:'confirmation_language_mismatch'}]);
  }
 }
});

test('an individual form action requires the expected POST destination',async()=>{
 const page=input('progress');
 const url=catalog.origin+catalog.practicePath+'ctr_up_rec_f6.cgi';
 const button={label:'確認画面へ',rawValue:'確認画面へ',type:'submit',action:url,rawAction:'ctr_up_rec_f6.cgi',method:'get',overridden:false};
 page.buttons=[button];
 let clicks=0;
 const tab={url:async()=>url,playwright:{evaluate:async()=>page,
   getByRole:()=>assert.fail('must only search inside the verified form'),
   locator:selector=>{
     assert.match(selector,/form\[action="ctr_up_rec_f6\.cgi"\]/);
     assert.match(selector,/input\[type="submit"\]\[value="確認画面へ"\]/);
     for(const a of ['form','formaction','formmethod','formtarget'])assert.ok(selector.includes('['+a+']'));
     return {count:async()=>1,click:async()=>{clicks++;}};
   },
   expectNavigation:async fn=>{await fn();throw Error('test navigation');}}};
 const session=createSession(tab,page.identity);
 await session.fill('progress',{});
 await assert.rejects(session.confirm(),/action/);
 button.method='post';
 button.action=url.replace('rec','reg');
 await assert.rejects(session.confirm(),/action/);
 assert.equal(clicks,0);
 button.action=url;
 page.buttons.push({...button,action:url.replace('rec','reg')});
 await assert.rejects(session.confirm(),/action/);
 assert.equal(clicks,0);
 page.buttons.pop();
 await assert.rejects(session.confirm(),/test navigation/);
 assert.equal(clicks,1);
});

test('the menu can repeat 入力 across forms but only the requested POST is opened',async()=>{
 const base=catalog.origin+catalog.practicePath;
 const next=input('progress');
 const menu={phase:'menu',heading:MENU,identity:next.identity,actions:['ctr_up_rec_f1.cgi','./ctr_up_rec_f6.cgi']};
 menu.buttons=menu.actions.map(a=>({label:'入力',rawValue:'入力',type:'submit',method:'post',action:new URL(a,base).href,rawAction:a,overridden:false}));
 let page=menu,clicks=0;
 const tab={url:async()=>base+(page===menu?'ctr_menu_form.cgi':'ctr_up_rec_f6.cgi'),playwright:{
   evaluate:async()=>page,expectNavigation:fn=>fn(),
   locator:selector=>{
     assert.match(selector,/form\[action="\.\/ctr_up_rec_f6\.cgi"\]/);
     return {count:async()=>1,click:async()=>{clicks++;page=next;}};
   },
 }};
 const session=createSession(tab,next.identity);
 menu.buttons[1].overridden=true;
 await assert.rejects(session.openForm('progress'),/action/);
 assert.equal(clicks,0);
 menu.buttons[1].overridden=false;
 menu.buttons[1].rawAction='/cgi-bin/ctr_test/ctr_up_rec_f6.cgi';
 await assert.rejects(session.openForm('progress'),/action/);
 assert.equal(clicks,0);
 menu.buttons[1].rawAction=menu.actions[1];
 assert.equal((await session.openForm('progress')).form,'progress');
 assert.equal(clicks,1);
});
