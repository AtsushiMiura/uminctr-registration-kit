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

export function errorItem(record:UminError, entries:Entry[], onEdit:()=>void, onLocate?:()=>void) {
  const {form,issue,rejected,state}=record;
  const field=entries.find(e=>e.form===form && e.field.name===issue.name)!.field;
  const date=!!field.datePart;
  const label=date || issue.sectionGroup
    ? [...new Set([field.section,field.heading,issue.language??''].map(s=>s.split('/')[0]).filter(Boolean))].join(' ＞ ')
    : fieldLabel(field).replaceAll(' ・ ',' ＞ ');
  const item=node('section','','umin-error');
  item.dataset.state=state;
  const status=state==='reviewed'?'修正内容を照合済み・保存待ち':state==='unknown'?'保存結果不明':'修正・再照合が必要';
  const prefix=formNames[form]+' ＞ ';
  const message=validationMessages[issue.code];
  item.append(node('strong',label.startsWith(prefix)?label:prefix+label),
    node('p','確認画面への移動時に停止（保存前）　'+status,'hint'),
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
