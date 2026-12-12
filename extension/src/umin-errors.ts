import {sameValue} from '../../skills/fill-umin-registration-draft/scripts/umin_forms.mjs';
import {blank,type InputRejected,type Page,type Patch} from './model';

type Issue = NonNullable<Page['inputErrors']>[number];
export type UminError = {
  form:string;
  issue:Issue;
  rejected:Patch;
  state:'rejected'|'reviewed'|'unknown';
};

// Keep just the affected values in panel memory. The live page reference belongs
// to a correction session and must not survive a return to the menu.
export function captureErrors(error:InputRejected):UminError[] {
  const {form,page}=error;
  return page.inputErrors!.map(issue=>{
    const anchor=page.fields.find(f=>f.name===issue.name)!;
    const rejected:Patch={};
    for(const field of page.fields) {
      const related=issue.sectionGroup
        ? field.section===anchor.section && field.heading===anchor.heading && (!issue.language || field.language===issue.language)
        : /_(yyyy|mm|dd)$/.test(anchor.name) && field.name.replace(/_(yyyy|mm|dd)$/,'')===anchor.name.replace(/_(yyyy|mm|dd)$/,'');
      if(field===anchor || related)rejected[field.name]=field.value;
    }
    return {form,issue,rejected,state:'rejected'};
  });
}

// No red text on a fresh input screen is not proof that UMIN accepted an edit.
// Require a different value, matching the reviewed draft, for this exact group.
export function recheckError(record:UminError, saved:Page, patch:Patch) {
  let changed=false, matches=true;
  const missing=record.issue.code==='missing_input'||record.issue.code==='missing_selection';
  for(const [name,old] of Object.entries(record.rejected)){
    const field=saved.fields.find(f=>f.name===name);
    if(!field)return 'rejected';
    const desired=patch[name]??field.value;
    if(missing ? blank(old)&&!blank(desired) : !sameValue(old,desired))changed=true;
    if(!sameValue(desired,field.value))matches=false;
  }
  if(!changed)return 'rejected';
  if(!matches || saved.inputErrors?.some(i=>Object.hasOwn(record.rejected,i.name)))return 'reviewed';
  return 'saved';
}
