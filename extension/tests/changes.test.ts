import test from 'node:test';
import assert from 'node:assert/strict';
import {changesFor,draftPatch} from '../src/changes';
import {unitIssues} from '../src/review';
import type {Entry,Value} from '../src/model';
import {input} from './helpers';

const page=input('management');
function proposal(name:string,before:Value,value:Value):Entry {
 const field=page.fields.find(f=>f.name===name)!;
 field.value=before;
 return {form:'management',field,value,source:'',keep:false,issue:'',resolved:true};
}
test('postal codes and blank name parts keep saved data until a specific deletion is chosen',()=>{
 const entries=[proposal('i_zip','0000000','　 '),proposal('w_zip','1111111',''),
   proposal('i_mname','X',''),proposal('i_fname','Old','New')];
 const decisions=new Set<string>();
 const {patch,choices}=draftPatch(entries,page,decisions);
 assert.deepEqual(patch,{i_fname:'New'});
 assert.equal(choices.size,3);
 assert.equal(changesFor('management',page,patch,page,choices).filter(c=>c.eraseKey).length,3);
 decisions.add(choices.get('i_zip')!);
 assert.deepEqual(draftPatch(entries,page,decisions).patch,{i_fname:'New',i_zip:''});
 entries[0].field.value='2222222';
 assert.deepEqual(draftPatch(entries,page,decisions).patch,patch,'new value requires a fresh choice');
 entries[0].field.value='0000000';entries[0].keep=true;
 assert.deepEqual(draftPatch(entries,page,decisions).patch,patch);
});
test('an empty date keeps or explicitly clears all three parts, never a mixture',()=>{
 const entries=[proposal('discldt_yyyy','2030',''),proposal('discldt_mm','01',''),proposal('discldt_dd','02','')];
 const {patch,choices}=draftPatch(entries,page,new Set());
 assert.deepEqual(patch,{});
 assert.equal(new Set(choices.values()).size,1);
 const selected=new Set([choices.get('discldt_mm')!]);
 assert.deepEqual(draftPatch(entries,page,selected).patch,{discldt_yyyy:'',discldt_mm:'',discldt_dd:''});
 entries[2].field.value='04';
 assert.deepEqual(draftPatch(entries,page,selected).patch,{});
 entries[2].value='03';
 assert.equal(unitIssues(entries)[0].code,'incomplete_date');
});
test('an empty draft preserves a saved required value without offering deletion',()=>{
 const saved=input('management');
 const field=saved.fields.find(f=>f.name==='i_zip')!;
 field.value='1234567';field.mandatoryGroup=true;
 const {patch,choices}=draftPatch([proposal('i_zip',field.value,'')],saved,new Set());
 const [change]=changesFor('management',saved,patch,saved,choices);
 assert.deepEqual(patch,{});
 assert.equal(change.kind,'維持');
 assert.equal(change.eraseKey,undefined);
});
test('an empty multi-select keeps the selection and deletion uses the right value type',()=>{
 const saved=input('purpose');
 const field=saved.fields.find(f=>f.name==='dcatg')!;
 field.value=['01'];
 const entries=[{field,value:[],form:'purpose',source:'',issue:'',keep:false,resolved:true}];
 const {patch,choices}=draftPatch(entries,saved,new Set());
 assert.deepEqual(patch,{});
 assert.deepEqual(draftPatch(entries,saved,new Set(choices.values())).patch,{dcatg:[]});
});
