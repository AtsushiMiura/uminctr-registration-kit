import {fieldLabel,node,validationMessages,valueText} from './editor';
import {formNames,type Entry} from './model';
import type {Operation} from './runner';
import type {UminError} from './umin-errors';

const operations:Record<Operation|'institution',string>={
  open:'入力画面を開く',inspect:'入力内容の照合',fill:'入力欄への転記',confirm:'確認画面への移動',
  save:'保存と保存結果の照合',menu:'フォーム選択画面へ戻る',back:'入力画面へ戻る',institution:'機関の選択',
};
export function displayStop(box:HTMLElement,form:string,operation:keyof typeof operations,reason:string,status:string) {
  const title=node('h3','直前の停止位置');
  title.tabIndex=-1;
  box.replaceChildren(title,node('strong',(formNames[form]??'対象画面')+' ＞ '+operations[operation]),node('p',status),node('p',reason));
  box.hidden=false;
}

export function requiredChecklist(box:HTMLElement, count:HTMLButtonElement, missing:Entry[], jump:(name:string)=>void, basicOnly=false) {
  for(const control of document.querySelectorAll('#editor [aria-describedby^="required-"]'))control.removeAttribute('aria-describedby');
  for(const note of document.querySelectorAll('.required-note'))note.remove();
  box.replaceChildren();
  box.hidden=count.hidden=!missing.length;
  count.textContent=missing.length?`事前照合　必須欄の未入力 ${missing.length}件`:'';
  if(!missing.length)return;
  const heading=node('h3','未入力の必須欄を確認');
  heading.tabIndex=-1;
  const instruction=basicOnly?'途中再開では基本情報は照合のみです。UMINで基本情報を修正・保存し、パネルも同じ内容にして、フォーム選択画面から再照合してください。':
    '保存先も空欄です。項目を選び、パネルで補ってから再照合してください。';
  box.append(heading,node('p',instruction,'issue'));
  for(const {field,form,keep} of missing) {
    const context=[...new Set([formNames[form],field.section.split('/')[0]])].join(' ＞ ');
    const label=[field.heading.split('/')[0],field.language,field.rowLabel].filter(Boolean).join(' ・ ');
    const button=node('button');
    button.setAttribute('aria-label',context+' ＞ '+label.replaceAll(' ・ ',' ＞ ')+'　入力欄へ');
    button.append(node('span',context,'hint'),node('strong',label),node('span','入力欄へ','required-link'));
    button.onclick=()=>jump(field.name);
    box.append(button);
    const control=document.getElementById('field-'+field.name)!;
    const unit=control.closest('.field')!;
    let note=unit.querySelector('.required-note');
    if(!note){
      const message=basicOnly?'UMINで基本情報を保存し、パネルの内容と再照合してください。':
        keep?'維持する値がありません。「維持する」を外して入力してください。':
        /^[iw]_zip$/.test(field.name)?'原稿の住所や補足を確認し、郵便番号を半角で入力してください。':
        field.options?'選択してください。':'原稿や補足を確認して入力してください。';
      note=node('p','必須欄の未入力　'+message,'issue required-note');
      note.id='required-'+field.name;
      unit.querySelector('.field-head')!.after(note);
    }
    if(field.rowLabel)note.append('　'+field.language+'の'+field.rowLabel);
    const target=keep?unit.querySelector(':scope > label > input[type=checkbox]')!:control;
    if(!target.hasAttribute('aria-describedby'))target.setAttribute('aria-describedby',note.id);
  }
}

export function errorItem(record:UminError, entries:Entry[], onEdit:()=>void, onLocate?:()=>void) {
  const {form,issue,rejected,state}=record;
  const field=entries.find(e=>e.form===form && e.field.name===issue.name)!.field;
  const date=!!field.datePart;
  const label=date || issue.sectionGroup
    ? [...new Set([field.section,field.heading,issue.language??''].map(s=>s.split('/')[0]).filter(Boolean))].join(' ＞ ')
    : fieldLabel(field).replaceAll(' ・ ',' ＞ ');
  const item=node('section','','umin-error');
  item.dataset.state=state;
  const status=state==='unknown'?'保存結果の照合中に停止　保存結果不明':
    '確認画面への移動時に停止（保存前）　'+(state==='reviewed'?'修正内容を照合済み・保存待ち':'修正・再照合が必要');
  const prefix=formNames[form]+' ＞ ';
  const message=validationMessages[issue.code];
  item.append(node('strong',label.startsWith(prefix)?label:prefix+label),
    node('p',status,'hint'),
    state==='rejected' ? node('p',message,'error') : node('p','指摘時の理由　'+message.split('。')[0]+'。','hint'));
  const value=node('details');
  const lines=Object.entries(rejected).map(([name,v])=>{
    const f=entries.find(e=>e.form===form && e.field.name===name)!.field;
    return (issue.sectionGroup ? fieldLabel(f)+'　':'')+valueText(f,v);
  });
  if(date)item.append(node('p','指摘時の日付　'+lines.join(' / ')));
  else {
    value.append(node('summary','指摘時の入力値を見る'),node('pre',lines.join('\n')));
    item.append(value);
  }
  const edit=node('button','パネルの該当欄へ');
  edit.onclick=onEdit;
  item.append(edit);
  if(onLocate){
    const locate=node('button','UMINの該当欄を見る');
    locate.onclick=onLocate;
    item.append(locate);
  }
  return item;
}
