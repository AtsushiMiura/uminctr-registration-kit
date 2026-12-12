import {sameValue} from '../../skills/fill-umin-registration-draft/scripts/umin_forms.mjs';
import {formNames,type Field,type Page,type Patch,type Value} from './model';
import {fieldLabel,node,valueText} from './editor';
import {personName} from './review';

type Kind = '消去'|'変更'|'追加'|'維持';
type Change = {kind:Kind;form:string;field:Field;before:Value;after:Value};
const empty=(v:Value)=>v.length===0;

export function changesFor(form:string,page:Page,patch:Patch,saved?:Page) {
  const changes:Change[]=[];
  for (const field of page.fields) {
    const {name,value}=field;
    const before=field.readOnly ? saved?.fields.find(f=>f.name===name)?.value ?? value : value;
    const assigned=Object.hasOwn(patch,name);
    const after=assigned?patch[name]:value;
    if (assigned && sameValue(before,after)) continue;
    const kind=sameValue(before,after)?'維持':empty(after)?'消去':empty(before)?'追加':'変更';
    changes.push({kind,form,field,before,after});
  }
  return changes;
}

export function renderChanges(parent:HTMLElement, changes:Change[], keep:(name:string)=>void) {
  const totals=node('div','','counts');
  parent.append(totals);
  let erased=0, changed=0;
  for (const kind of ['消去','変更','追加','維持'] as const) {
    const items=changes.filter(change=>change.kind===kind);
    if (kind==='消去') erased=items.length;
    if (kind!=='維持') changed+=items.length;
    totals.append(node('span',`${kind} ${items.length}件`,erased && kind==='消去'?'badge warn':'badge'));
    for (const {form,field,before,after} of items) {
      const detail=node('details','','diff'+(kind==='消去'?' erase':''));
      const label=fieldLabel(field);
      const title=label.startsWith(formNames[form]+' ・ ') ? label : formNames[form]+' / '+label;
      detail.open=kind==='消去';
      detail.append(node('summary',`${kind}　${title}`));
      if(kind!=='追加')detail.append(node('span','現在の値'),node('pre',valueText(field,before)));
      if(kind==='消去')detail.append(node('strong','転記後は空欄になります'));
      else if(kind!=='維持')detail.append(node('span','転記後の値'),node('pre',valueText(field,after)));
      if(kind!=='維持' && !field.readOnly && form!=='basic') {
        const unit=personName.test(field.name)?'この人の氏名（日英）':/_(yyyy|mm|dd)$/.test(field.name)?'この年月日':'現在の値';
        const button=node('button',unit+'を維持して再照合へ');
        button.onclick=()=>keep(field.name);
        detail.append(button);
      }
      parent.append(detail);
    }
  }
  if(!changed)parent.append(node('p','転記による変更はありません。','hint'));
  return {changed,erased};
}
