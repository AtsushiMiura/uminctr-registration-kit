import {sameValue} from '../../skills/fill-umin-registration-draft/scripts/umin_forms.mjs';
import {type InputRejected,type OperationTarget,type Page,type Patch} from './model';
import {assertInput,assertTarget,assertUnchanged} from './policy';
import {personName} from './review';

export interface Correction {
  error:InputRejected;
  saved:Page;
  remaining:string[];
}

export function checkCorrection({error}:Correction, page:Page, target:OperationTarget) {
  assertTarget(page,target);
  assertInput(page,error.form);
  assertUnchanged(error.page,page);
}

function group(name:string) {
  return personName.test(name) ? name[0]+'_person' : name.replace(/_(yyyy|mm|dd)$/,'');
}

// A rejected page contains unsaved edits. Review against the original draft, but
// apply against the live page. "Keep" must undo any earlier, rejected write.
export function correctionPlan({saved,error}:Correction, proposed:Patch) {
  const patch={...proposed};
  const changed=new Set<string>();
  for(const field of saved.fields) {
    if(field.readOnly)continue;
    const name=field.name;
    const current=error.page.fields.find(f=>f.name===name)!.value;
    const desired=proposed[name] ?? field.value;
    if(sameValue(desired,current))continue;
    changed.add(group(name));
    if(!Object.hasOwn(proposed,name)) {
      for(const part of saved.fields) {
        if(group(part.name)===group(name) && !part.readOnly && !Object.hasOwn(proposed,part.name))patch[part.name]=part.value;
      }
    }
  }
  const unresolved=error.page.inputErrors!.filter(issue=>{
    if(!issue.sectionGroup)return !changed.has(group(issue.name));
    const anchor=error.page.fields.find(f=>f.name===issue.name)!;
    return !error.page.fields.some(f=>f.section===anchor.section && f.heading===anchor.heading && changed.has(group(f.name)));
  });
  return {patch,unresolved};
}
