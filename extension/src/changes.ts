import {isRequiredField,sameValue} from '../../skills/fill-umin-registration-draft/scripts/umin_forms.mjs';
import {blank,formNames,type Entry,type Field,type Page,type Patch,type Value} from './model';
import {fieldLabel,node,valueText} from './editor';
import {personName,reviewUnits} from './review';

type Kind = '消去'|'変更'|'追加'|'維持';
type Change = {kind:Kind;form:string;field:Field;before:Value;after:Value;eraseKey?:string};

// A deletion is specific to the draft values the user actually saw. Dates
// are atomic. A blank middle name must not erase an existing name implicitly.
export function draftPatch(entries:Entry[], saved:Page, erasures:Set<string>) {
  const patch:Patch={}, choices=new Map<string,string>();
  const original=new Map(saved.fields.map(f=>[f.name,f.value]));
  for(const unit of reviewUnits(entries)) {
    const isDate=!!unit[0].field.datePart;
    const dateKey=isDate ? JSON.stringify(unit.map(e=>[e.field.name,original.get(e.field.name)])) : '';
    for(const {field,value,form,keep} of unit) {
      if(keep || field.readOnly)continue;
      const {name}=field;
      const before=original.get(name)!;
      if(form==='basic'||!blank(value)){patch[name]=value;continue;}
      const key=dateKey || JSON.stringify([name,before]);
      if(erasures.has(key))patch[name]=Array.isArray(value)?[]:'';
      else if(!blank(before))choices.set(name,key);
    }
  }
  return {patch,choices};
}

export function changesFor(form:string,page:Page,patch:Patch,saved?:Page,choices=new Map<string,string>()) {
  const changes:Change[]=[];
  for (const field of page.fields) {
    const {name,value}=field;
    const before=saved?.fields.find(f=>f.name===name)?.value ?? value;
    const assigned=Object.hasOwn(patch,name);
    const after=assigned?patch[name]:field.readOnly?value:before;
    if (sameValue(before,after) && (assigned || blank(before))) continue;
    const kind=sameValue(before,after)?'維持':blank(after)?'消去':blank(before)?'追加':'変更';
    changes.push({kind,form,field,before,after,eraseKey:isRequiredField(page,form,field)?undefined:choices.get(name)});
  }
  return changes;
}

export function renderChanges(parent:HTMLElement, changes:Change[], decide:(name:string,eraseKey?:string)=>void) {
  const totals=node('div','','counts');
  parent.append(totals);
  const actions=new Map<string,HTMLButtonElement[]>();
  let erased=0, changed=0;
  for (const kind of ['消去','変更','追加','維持'] as const) {
    const items=changes.filter(change=>change.kind===kind);
    if (kind==='消去') erased=items.length;
    if (kind!=='維持') changed+=items.length;
    totals.append(node('span',kind+' '+items.length+'件',erased && kind==='消去'?'badge warn':'badge'));
    for (const {form,field,before,after,eraseKey} of items) {
      const detail=node('details','','diff'+(kind==='消去'?' erase':''));
      const label=fieldLabel(field);
      const title=label.startsWith(formNames[form]+' ・ ') ? label : formNames[form]+' / '+label;
      detail.open=kind==='消去';
      detail.append(node('summary',kind+'　'+title+(eraseKey?'（原稿は空欄）':'')));
      if(kind!=='追加')detail.append(node('span','現在の値'),node('pre',valueText(field,before)));
      if(kind==='消去')detail.append(node('strong','転記後は空欄になります'));
      else if(kind!=='維持')detail.append(node('span','転記後の値'),node('pre',valueText(field,after)));
      if((kind!=='維持'||eraseKey) && !field.readOnly && form!=='basic') {
        const date=field.name.replace(/_(yyyy|mm|dd)$/,'');
        const isDate=date!==field.name, person=personName.test(field.name);
        const key=person?field.name[0]+'_person':date;
        const unit=person?'この人の氏名（日英）':isDate?'この年月日':'現在の値';
        const button=eraseKey ? node('button',(isDate?'この年月日':'この項目')+'を消去する','danger') : node('button',unit+'を維持する');
        if(!actions.has(key))actions.set(key,[]);
        actions.get(key)!.push(button);
        button.onclick=()=>{
          decide(field.name,eraseKey);
          for(const other of actions.get(key)!) {
            // Keep a person as a whole. Clear a blank name part individually.
            if(eraseKey && person && other!==button)continue;
            other.disabled=true;
            other.textContent=(eraseKey?'消去':'維持')+'を選択済み（再照合待ち）';
          }
        };
        detail.append(button);
      }
      parent.append(detail);
    }
  }
  if(!changed)parent.append(node('p','転記による変更はありません。','hint'));
  return {changed,erased};
}
