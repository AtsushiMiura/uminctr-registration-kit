import {captureErrors,recheckError,type UminError} from './umin-errors';
import {errorItem,displayStop,requiredChecklist} from './error-view';
import {correctionPatch,checkCorrection,type Correction} from './correction';
import {parseConverted, forms} from './parser';
import {suggestNames,reviewCount,reviewUnits} from './review';
import {renderUnit,node,fieldLabel,validationMessages} from './editor';
import {changesFor,draftPatch,renderChanges} from './changes';
import type {Converted} from './docx';
const MAX_FILE = 10 * 1024 * 1024;
import {Stop, InputRejected, fail, blank, formNames as names, type Entry, type Page, type Patch, type Target, type NewTarget} from './model';
import {Transport} from './transport';
import {inspectAll, runAll, inspectNew, createNew, type Baselines, type SaveStage, type Operation} from './runner';
import {isRequiredField,planPatch,sameValue} from '../../skills/fill-umin-registration-draft/scripts/umin_forms.mjs';
import {BASE,ENVIRONMENT_LABEL,PRODUCTION,assertTarget,assertInput} from './policy';
import {selectOtherInstitution} from './institution';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const messages: Record<string,string> = {
 new_title_changed:'新規の科学的試験名は対象の照合に使います。変更する場合はUMINで基本情報を手動保存し、同じタブでフォーム選択画面を開いて再照合してください。',
 resume_pending:'このタブは途中再開の管理情報等を表示中です。開始位置を「途中再開」に戻すと、この画面のまま再照合できます。',
 management_pending:'管理情報の未保存の選択が破棄されます。内容を確認して「フォームの選択」で戻り、もう一度事前照合してください。',
 no_forms:'入力対象のフォームを選んでください。',file_size:'ファイルサイズが上限を超えています（圧縮前10MB・展開後40MB）。',not_docx:'DOCXを読み込んでください。Wordで「名前を付けて保存」→「Word文書（.docx）」を選びます。',
 zip_unsupported:'このDOCXの圧縮形式には対応していません。',active_content:'マクロ・埋め込みファイル・外部エンティティを含む文書には対応していません。',
 docx_parse_failed:'原稿を解析できません。Wordで保存し直し、対応テンプレートか確認してください。',
 revision_or_embedded_content:'変更履歴または埋め込みコンテンツがあります。原稿を確認して確定してから読み込んでください。',
 template_changed:'対応テンプレート（Version 1.2.0）の項目・表構造と一致しません。',unmapped_content:'「主な結果入力日」に転記先が定義されていない記載があります。内容を確認してから再読込してください。',
 outside_scope:`この拡張は${ENVIRONMENT_LABEL}専用です。対応する案内・新規基本情報・登録途中のフォーム選択画面を開いてください。登録済み試験の更新には対応していません。`,
 new_form_not_empty:'新規画面に入力済みの値があります。重複作成を防ぐため停止しました。保存済みなら、開始位置で「途中再開（基本情報入力済み）」を選んでください。',
 new_attempted:'新規作成を一度実行しています。自動で作り直しません。入力中の臨床試験一覧で保存状態を確認し、保存済みなら開始位置で「途中再開（基本情報入力済み）」を選んでください。',
 basic_mismatch:'入力済みの基本情報と原稿が一致しません。対象試験と原稿を確認してください。',
 permission_required:'UMINへのアクセス許可が必要です。対象のUMINタブを開き、もう一度「事前照合」を押してChromeの確認画面で許可してください。原稿と確認済みの入力は保持しています。',
 tab_access_required:'照合先のタブを読み取れません。対象のUMINタブでツールバーの拡張アイコンをもう一度押し、パネルを閉じずに再照合してください。',
 wrong_trial_or_final:'対象試験が一致しないか、操作対象外の画面です。操作を停止しました。',
 start_at_menu:'UMINのフォーム選択画面から開始してください。',verification_failed:'入力制約・画面構造・値の照合に失敗しました。再送せず、画面の状態を確認してください。',
 stale_page:'事前照合後に画面が変わりました。もう一度事前照合してください。',wrong_phase:'想定した画面へ進みませんでした。画面上のエラーと保存状態を確認してください。',
 unidentified_input:'UMINの入力画面に戻りました。項目を特定できません。画面上の指摘を確認してください。再送はしていません。',
 timeout_no_retry:'応答を確認できませんでした。自動再送はしません。保存状態を確認してから事前照合をやり直してください。',
 connection_lost:'画面との接続が切れました。保存状態を確認してから事前照合をやり直してください。',
 operation_failed:'操作を停止しました。画面の状態を確認してください。',unexpected_action:'保存先または画面の操作構造が想定と異なります。',
 ambiguous_button:'操作するボタンを特定できません。',unresolved:'未確定の項目があります。',missing_title:'科学的試験名（日本語）を原稿で確定してください。',
 readonly_field:'機関選択はUMIN画面で行ってください。',preflight_required:'事前照合をやり直してください。',
 institution_manual:'機関を自動選択できませんでした。開いている管理情報画面で機関を選び、もう一度事前照合してください。自動で開き直すことはしません。',
 server_busy_page:'UMINが混雑中です（Server is busy）。再送せず停止しました。保存状況と再開手順を確認してください。',
 server_busy:'UMINが「Server is busy」と応答したため、処理を停止しました。自動再送はしません。原稿と確認済みの入力は保持しています。少し時間を置き、機関選択ウインドウを閉じ、管理情報画面の「フォームの選択」で戻ってから、事前照合をやり直してください。',
 institution_popup_missing:'機関選択ウインドウを検出できませんでした。Chromeでポップアップがブロックされている場合は、center6.umin.ac.jp だけを許可してください。開いている機関選択ウインドウがあれば閉じ、管理情報画面の「フォームの選択」で戻ってから、もう一度事前照合してください。原稿の再読込は不要です。',
 institution_popup_incomplete:'機関選択ウインドウの読み込みを5秒以内に確認できませんでした。自動で開き直しません。ウインドウの状態を確認し、管理情報画面で機関を手動選択して、もう一度事前照合してください。',
 institution_popup_ambiguous:'対象の機関選択ウインドウを特定できませんでした。自動選択は停止しました。管理情報画面で機関を手動選択して、もう一度事前照合してください。',
 institution_selection_unverified:'機関選択ウインドウは開きましたが、「その他」の選択・反映を確認できませんでした。自動再操作はしません。管理情報画面で選択結果を確認し、必要なら機関を手動選択して、もう一度事前照合してください。',
 institution_conflict:'UMINに別の機関が選択されています。機関の選択欄を手動選択に切り替えるか、UMIN画面で選択内容を確認してください。自動では上書きしません。',
};
function validationText(form:string, issue:{code:string;name?:string;sectionGroup?:boolean}) {
  const labels=(issue.name||'').split(',').filter(Boolean).map(name=>{
    const field=entries.find(e=>e.form===form&&(e.field.name===name||e.field.name===`${name}_yyyy`))?.field;
    if(!field)return name;
    if(issue.sectionGroup || issue.code==='past_disclosure_date')return field.heading.split('/')[0];
    return fieldLabel(field);
  });
  return `${names[form]}${labels.length?' / '+labels.join('・'):''}：${validationMessages[issue.code]||`入力内容を確認できませんでした（${issue.code}）。`}`;
}
let mode: 'new' | 'resume' = 'resume';
let newAttempted = false;
let resumeForms = forms.filter(id=>id!=='basic');
let selectedForms = resumeForms;
let resumeTarget:Target|undefined;
let entries: Entry[] = [], transport: Transport | undefined, target: Target | NewTarget | undefined;
let baseline: Baselines = {}, patches: Record<string,Patch> = {}, busy = false, controller = new AbortController();
let parseWorker: Worker | undefined;
let correction:Correction|undefined;
let uminErrors:UminError[]=[];
// Only the fields found blank in the last comparison, never an executable plan.
let requiredGaps:Entry[]=[];
const needsValue=(e:Entry)=>e.keep || blank(e.value);
const stillBlank=()=>requiredGaps.filter(e=>needsValue(e) || (mode==='resume' && e.form==='basic'));
let operation:{form:string;step:Operation|'institution';field?:string}|undefined;
let lastStage:SaveStage|undefined;
function track(form:string,step:Operation|'institution'){operation={form,step};}
let pendingInstitutions: {target:Target;baseline:Baselines} | undefined;
const steps=['start','edit','compare','save'];
let pendingOnly=true;
const erasures=new Set<string>();
let decisionsPending=false;
const progress = (text:string) => {
  $('status').classList.remove('status-error');
  $('status').textContent=text;
  $('status').scrollTop=0;
};
function errorText(error: unknown) {
  if(error instanceof DOMException && error.name==='AbortError')return '停止しました。保存済みの内容は取り消されません。';
  const message=messages[error instanceof Stop ? error.code : 'operation_failed'] || messages.operation_failed;
  return operation?.field?`「${operation.field}」　${message}`:message;
}
// Chrome may expose only the first line of a focused multiline field.
const viewport=document.querySelector('main')!;
viewport.addEventListener('focusin',event=>{
  const control=event.target as HTMLElement;
  if (!control.matches('input,select,textarea,button,summary'))return;
  // Check after focus scrolling and footer reflow, including rapid Tab navigation.
  window.requestAnimationFrame?.(()=>{
    if(document.activeElement!==control)return;
    const {top,bottom}=viewport.getBoundingClientRect();
    const rect=control.getBoundingClientRect();
    if(rect.top<top+6 || rect.bottom>bottom-6)control.scrollIntoView?.({block:'nearest'});
  });
});
function focusAt(element:HTMLElement) {
  if (element.closest('[inert]') && window.requestAnimationFrame) {
    window.requestAnimationFrame(()=>element.focus({preventScroll:true}));
  } else element.focus({preventScroll:true});
  element.scrollIntoView?.({block:'start'});
}
function visit(step:string, move=true) {
  for(const button of document.querySelectorAll<HTMLButtonElement>('nav button')) {
    if(button.dataset.step===step)button.setAttribute('aria-current','step');
    else button.removeAttribute('aria-current');
  }
  if(move)focusAt($(step).querySelector('h2')!);
}
for(const button of document.querySelectorAll<HTMLButtonElement>('nav button')) {
  button.onclick=()=>visit(button.dataset.step!);
}
function reopenReviewed(edited?:Entry[]) {
  for(const record of uminErrors) {
    if(record.state!=='reviewed')continue;
    if(!edited || edited.some(e=>e.form===record.form && Object.hasOwn(record.rejected,e.field.name)))record.state='rejected';
  }
}
function invalidate(rechecking=false,edited?:Entry[]) {
  // Discard every executable approval, but keep the last check for unaffected
  // fields. Clearing a deletion can change more than the edited field.
  reopenReviewed(erasures.size?undefined:edited);
  if(!edited && requiredGaps.length){
    requiredGaps=[];
    requiredChecklist($('required-check'),$('required-count'),[],jumpTo);
  }
  if(!rechecking)erasures.clear();
  decisionsPending=false;
  const reviewed=!!$('review').childElementCount;
  baseline={}; patches={}; $('review').replaceChildren();
  $<HTMLButtonElement>('run').disabled=true;
  return reviewed;
}
function newLockReason() {
  if(mode!=='new' || !newAttempted || correction)return '';
  const stop=$('stop-context');
  return !stop.hidden && stop.hasAttribute('data-unidentified')
    ? 'UMINの入力画面で指摘を確認し、手動で修正してください。基本情報を保存したら「途中再開」で同じ下書きを照合してください。'
    : messages.new_attempted;
}
function updateButtons() {
  const loaded=entries.length>0;
  $('check-counts').hidden=!loaded;
  $<HTMLButtonElement>('word-count').disabled=busy;
  $<HTMLButtonElement>('required-count').disabled=busy;
  if(!busy)showErrors();else $<HTMLButtonElement>('umin-count').disabled=true;
  for (const step of steps.slice(1)) $(step).hidden=!loaded;
  for (const button of document.querySelectorAll<HTMLButtonElement>('nav button')) {
    button.disabled=busy || (button.dataset.step!=='start' && !loaded);
  }
  for (const id of ['file','mode','replace','reset','resume']) $<HTMLButtonElement>(id).disabled=busy;
  $('recovery').hidden=!!correction;
  if(correction){
    $<HTMLSelectElement>('mode').disabled=true;
    $<HTMLButtonElement>('resume').disabled=true;
  }
  const lockedNew=newLockReason();
  document.querySelector<HTMLOptionElement>('#mode option[value=new]')!.disabled=newAttempted;
  $<HTMLButtonElement>('preflight').disabled=busy || !loaded || !!lockedNew;
  if(lockedNew)$('stage-note').textContent=lockedNew;
  if(correction)$('stage-note').textContent='入力エラーの修正中です。「2 確認」で修正し、現在の画面で再照合できます。';
  if(!correction){
    $('compare-note').textContent=lockedNew ? lockedNew :
      mode==='new' ? '新規登録の案内ページか、空の基本情報画面を開いてください。' :
      pendingInstitutions ? '管理情報等の入力画面を開いたまま、差分の確認・再照合へ進んでください。' :
      '対象の下書きで「フォームの選択」画面を開いてください。';
  }
  $<HTMLButtonElement>('stop').disabled=!busy;
  $('stop').hidden=!busy;
  $('next').hidden=busy || !loaded || !!lockedNew;
  $('discard').hidden=!loaded;
  $('file').hidden=loaded;
  document.querySelector<HTMLLabelElement>('label[for=file]')!.hidden=loaded;
  for (const id of ['edit','institutions','review','input-errors','required-check']) $(id).toggleAttribute('inert',busy);
}
function pendingCount() {
  return reviewCount(entries.filter(e=>e.form==='basic'||selectedForms.includes(e.form)));
}
function filterNote(count:number) {
  if(stillBlank().length && pendingOnly && !count){
    $('filter-note').textContent='Wordの要確認はありません。上部の「事前照合」から必須欄を確認できます。';
    return;
  }
  if(activeErrors().length && pendingOnly && !count) {
    $('filter-note').textContent='Wordの要確認はありません。上部の「UMIN」から指摘と修正状況を確認できます。';
    return;
  }
  $('filter-note').textContent=!pendingOnly ? 'すべての転記対象と照合用の基本情報を表示しています。' :
    count ? '表示を絞っても転記対象は変わりません。' : '要確認はありません。「すべて」で内容を見直せます。';
}
function showRequired() {
  const missing=stillBlank();
  const basicOnly=mode==='resume' && missing.some(e=>e.form==='basic');
  requiredChecklist($('required-check'),$('required-count'),missing,jumpTo,basicOnly);
  if(pendingCount())return;
  $('next').textContent=missing.some(needsValue)?'必須欄へ':'再照合';
  if(basicOnly){
    progress('基本情報は照合のみです。UMINで必須欄を保存し、パネルと同じ内容にして再照合してください。');
    return;
  }
  progress(missing.length?`未入力の必須欄が${missing.length}件あります。補ってから再照合してください。`:
    '必須欄を編集しました。再照合して差分を確認してください。');
}
function reviewStatus(invalidated=false) {
  const count=pendingCount();
  $('pending').textContent='Wordの要確認（'+count+'）';
  $('word-count').textContent='Word 要確認 '+count+'件';
  filterNote(count);
  $('next').textContent=!selectedForms.length?'対象を選ぶ':count?'次の要確認':correction?'修正を再照合':'照合へ';
  const note=!selectedForms.length ? messages.no_forms : count ? `Wordの要確認 ${count}件を確定してください。` :
    correction?'パネルで修正後、この画面のまま再照合してください。':
    activeErrors().length?'Wordの要確認 0件。UMINの指摘を確認し、事前照合してください。':'Wordの要確認 0件。事前照合へ進めます。';
  showErrors();
  const lockedNew=newLockReason();
  if(lockedNew){progress(lockedNew);return;}
  if(requiredGaps.length){showRequired();if(!count)return;}
  progress((invalidated?'内容が変わったため、再照合が必要です。':'')+note);
}
function filterFields(only:boolean) {
  pendingOnly=only;
  $('pending').setAttribute('aria-pressed',String(only));
  $('all').setAttribute('aria-pressed',String(!only));
  for (const group of document.querySelectorAll<HTMLDetailsElement>('#editor > details')) {
    group.hidden=only && !group.querySelector('[data-pending]');
    for(const field of group.querySelectorAll<HTMLElement>('.field'))field.hidden=only&&!field.hasAttribute('data-pending');
  }
  filterNote(pendingCount());
}
$('pending').onclick=()=>filterFields(true);
$('all').onclick=()=>{
  filterFields(false);
  if(!document.querySelector('#editor > details[open]'))document.querySelector('#editor > details')?.setAttribute('open','');
};
function showField(element:HTMLElement) {
  const group=element.closest<HTMLDetailsElement>('#editor > details')!;
  group.open=true; group.hidden=false;
  element.closest<HTMLElement>('.field')!.hidden=false;
  visit('edit',false);
  focusAt(element);
}
function jumpTo(name:string) {
  const control=$('field-'+name) || $('field-'+name+'_yyyy');
  if (!control) {visit('edit');return;}
  if (control.closest('#institutions')) {visit('compare');focusAt(control);return;}
  filterFields(false);
  const box=control.closest<HTMLElement>('.field')!;
  showField(control.matches('input:enabled,textarea:enabled,select:enabled')?control:box.querySelector<HTMLElement>('input:enabled,textarea:enabled,select:enabled,button:enabled')!);
  if(box.querySelector('.required-note'))box.scrollIntoView?.({block:'start'});
}
$('required-count').onclick=()=>{
  visit('compare',false);
  focusAt($('required-check').querySelector('h3')!);
};
function activeErrors() {
  return mode==='new'?uminErrors.filter(r=>r.form==='basic'):uminErrors;
}

function showErrors() {
  const box=$('input-errors'), records=activeErrors();
  const count=$<HTMLButtonElement>('umin-count');
  const stop=$('stop-context');
  const unidentified=!records.length && !stop.hidden && stop.hasAttribute('data-unidentified') &&
    (mode==='resume' || stop.dataset.form==='basic');
  const waiting=records.filter(r=>r.state==='reviewed');
  const pending=records.filter(r=>r.state!=='reviewed');
  const ready=waiting.length>0 && !pending.length;
  count.textContent=unidentified?'UMIN 項目未特定':
    pending.some(r=>r.state==='unknown')?'UMIN 保存結果不明':
    ready?'UMIN 保存待ち '+waiting.length+'件':'UMIN 入力エラー '+pending.length+'件';
  count.disabled=busy || (!records.length && !unidentified);
  count.classList.toggle('has-errors',!!pending.length || unidentified);
  count.setAttribute('aria-controls',unidentified?'stop-context':'input-errors');
  box.replaceChildren();box.hidden=!records.length;
  for(const field of document.querySelectorAll<HTMLElement>('[data-umin-error]')){
    delete field.dataset.uminError;field.querySelector('.umin-note')?.remove();
  }
  if(!records.length)return;
  const heading=node('h3',ready?'UMINへの保存待ち '+waiting.length+'件':'UMINの指摘 '+pending.length+'件');
  heading.tabIndex=-1;box.append(heading);
  const canReview=ready && document.querySelector('#review input[type=checkbox]');
  if(ready){
    box.append(node('p',canReview?'修正内容を照合しました。差分を確認し、承認してから保存してください。':'修正した項目はまだ保存していません。「3 照合」で最新の内容を確認してください。','notice'));
  }else if(pending.some(r=>r.state==='unknown')){
    box.append(node('p','保存結果が不明です。再送せず、同じ下書きの保存状態を確認してください。','issue'));
  }else if(correction){
    box.append(node('p','保存前に停止しました。パネルで修正し、再照合してください。「フォームの選択」で戻るとUMINの未保存の入力は破棄されます。','issue'));
  }else{
    box.append(node('p','前回の指摘が残っています。該当フォームを選び、修正後に保存内容を再照合してください。','hint'));
  }
  const reviewed=node('details','','reviewed-errors');
  reviewed.append(node('summary','修正を照合済み・保存待ち '+waiting.length+'件'));
  for(const record of [...pending,...waiting]){
    const {form,issue,state}=record;
    const field=$('field-'+issue.name)?.closest<HTMLElement>('.field');
    if(field && !field.dataset.uminError){
      field.dataset.uminError=state;
      const message=state==='reviewed'?'UMINの指摘を修正済み・保存待ち':state==='unknown'?'UMINの保存結果を確認してください。':
        'UMINの指摘　'+validationMessages[issue.code];
      field.querySelector('.field-head')!.after(node('p',message,(state==='reviewed'?'notice':'issue')+' umin-note'));
    }
    const live=correction?.error;
    const locate=live?.form===form && live.page.inputErrors?.some(i=>i.name===issue.name) ? async()=>{
      if(busy || !transport || !target)return;
      try {
        await transport.request('focus-error',{before:live.page,target,form,name:issue.name});
      } catch {progress('入力画面が変わった場合は、パネルの該当欄で確認してください。');}
    }:undefined;
    const item=errorItem(record,entries,()=>jumpTo(issue.name),locate);
    if(!$('field-'+issue.name) || (correction && correction.error.form!==form)){
      item.querySelector('button')!.replaceWith(node('p',correction?'現在のフォームを修正後に選択できます。':'「今回の転記対象」で'+names[form]+'を選んでください。','hint'));
    }
    (state==='reviewed'?reviewed:box).append(item);
  }
  if(waiting.length)box.append(reviewed);
  if(canReview){
    const changes=node('button','差分を確認する','primary');
    changes.onclick=()=>{visit('compare',false);focusAt($('review').querySelector('h3')!);};
    box.append(changes);
  }else if(correction || records.some(r=>r.form==='basic' || selectedForms.includes(r.form))){
    const recheck=node('button',correction?'修正内容を再照合（保存しません）':'保存内容を再照合（保存しません）','primary');
    recheck.onclick=preflight;
    box.append(recheck);
    if(correction)box.append(node('p',mode==='new'
      ? '科学的試験名を変更する場合はUMINで基本情報を手動保存し、同じタブのフォーム選択画面で再照合してください。'
      : 'フォーム選択に戻った場合も、同じタブで再照合してください。UMINで直接直した場合は、先に個別保存を確認してください。','hint'));
  }
}
$('umin-count').onclick=()=>{
  const target=$('umin-count').getAttribute('aria-controls')!;
  visit(target==='stop-context'?'save':'edit',false);
  focusAt($(target).querySelector('h3')!);
};
$('word-count').onclick=()=>{
  filterFields(true);visit('edit',false);
  if(pendingCount())nextPending();else focusAt($('pending'));
};
function nextPending() {
  filterFields(pendingOnly);
  const fields=[...document.querySelectorAll<HTMLElement>('#editor [data-pending]')];
  const field=fields.find(el=>el.getBoundingClientRect().top>viewport.getBoundingClientRect().top+20) ?? fields[0];
  if (field) {
    const control=field.querySelector<HTMLElement>('[aria-invalid=true]:enabled,input:enabled,textarea:enabled,select:enabled,button:enabled')!;
    showField(control);
    field.scrollIntoView?.({block:'start'});
    if(control.getBoundingClientRect().bottom>viewport.getBoundingClientRect().bottom)control.scrollIntoView?.({block:'center'});
  } else visit('compare');
}
$('next').onclick=()=> {
  if(decisionsPending){void preflight();return;}
  if(requiredGaps.length && !pendingCount()){
    const next=requiredGaps.find(needsValue);
    if(next)jumpTo(next.field.name);else void preflight();
    return;
  }
  if(document.querySelector('#review input:checked'))visit('save');
  else if($('review').childElementCount)focusAt($('review').querySelector('h3')!);
  else if(correction && !pendingCount())void preflight();
  else if(!selectedForms.length)visit('edit');
  else nextPending();
};

function render(invalidated=false) {
  const editor=$('editor'); editor.replaceChildren();
  $('institutions').hidden=!!correction || !selectedForms.includes('management');
  for(const form of mode==='resume'&&!correction?['basic',...selectedForms]:selectedForms) {
    const group=node('details');
    const relevant=entries.filter(e=>e.form===form&&!e.field.readOnly);
    const heading=()=>`${names[form]}${mode==='resume'&&form==='basic'?'（照合のみ）':''}　Word要確認 ${reviewCount(relevant)}件`;
    const summary=node('summary',heading());group.append(summary);
    for(const unit of reviewUnits(relevant)) {
      const field=renderUnit(unit,()=>{
        const stale=invalidate(false,unit);
        summary.textContent=heading();
        visit('edit',false);
        reviewStatus(stale);
      });
      group.append(field);
    }
    group.open=!!reviewCount(relevant);
    editor.append(group);
  }
  filterFields(pendingOnly);
  reviewStatus(invalidated);
}
async function parseFile(file: File): Promise<Converted> {
  if (!/\.docx$/i.test(file.name)) fail('not_docx');
  if (file.size > MAX_FILE) fail('file_size');
  const bytes=await file.arrayBuffer();
  controller.signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const worker = new Worker('parse-worker.js'); parseWorker=worker;
    const timer=setTimeout(()=>finish(new Stop('docx_parse_failed')),15000);
    const finish=(error?:Error,result?:Converted)=>{clearTimeout(timer); worker.terminate(); parseWorker=undefined; error?reject(error):resolve(result!);};
    worker.onmessage=({data})=>data.ok?finish(undefined,data.result):finish(new Stop(data.code));
    worker.onerror=()=>finish(new Stop('docx_parse_failed'));
    controller.signal.addEventListener('abort',()=>finish(new DOMException('Aborted','AbortError')),{once:true});
    worker.postMessage(bytes,[bytes]);
  });
}
const stageText={editing:'入力中',saving:'保存を照合中',saved:'保存確認済み',unchanged:'変更なし'};
function resetErrors(){
  uminErrors=[];
  $('stop-context').hidden=true;$('stop-context').replaceChildren();
}

function recordStop(reason:unknown){
  if(!operation)return;
  const {form,step}=operation;
  const context=$('stop-context');
  if(!form && !context.hidden)return;
  const status=step==='save'?'保存結果不明。再送せず保存状態を確認してください。':
    lastStage==='saved'?'保存確認済み':lastStage==='unchanged'?'変更なし':'保存前に停止';
  if(step==='save')for(const record of uminErrors)if(record.form===form)record.state='unknown';
  displayStop(context,form,step,errorText(reason),status);
  context.dataset.form=form;
  context.dataset.step=step;
  context.toggleAttribute('data-unidentified',reason instanceof Stop && reason.code==='unidentified_input');
}

function reconcile(form:string,saved:Page,patch:Patch,canResolve:boolean){
  const unresolved=[];
  for(const record of uminErrors.filter(r=>r.form===form)){
    const result=recheckError(record,saved,patch);
    if(result==='saved' && canResolve){
      uminErrors=uminErrors.filter(r=>r!==record);
    }else if(result==='rejected'){
      unresolved.push(record.issue);
    }else if(record.state!=='unknown'){
      record.state='reviewed';
    }
  }
  return unresolved;
}
function showStage(form:string,stage:SaveStage) {
  lastStage=stage;
  if(stage==='saved'||stage==='unchanged'){
    uminErrors=uminErrors.filter(r=>r.form!==form);
    if($('stop-context').dataset.form===form)$('stop-context').hidden=true;
  }
  const row=$('result-'+form);
  row.classList.remove('status-error');
  row.dataset.stage=stage;
  row.textContent=stageText[stage];
}
function startRun() {
  if(!correction){
    $('results').replaceChildren();
    for(const form of selectedForms){
      const row=node('dd','未処理');row.id='result-'+form;
      $('results').append(node('dt',names[form]),row);
    }
  }
  $('outcome').hidden=false;
  $<HTMLDetailsElement>('recovery').open=false;
  visit('save',false);
  focusAt($('outcome').querySelector('h3')!);
}
async function job(action:()=>Promise<void>) {
  if (busy) return;
  operation=undefined;lastStage=undefined;
  let focusErrors=false;
  busy=true; controller=new AbortController(); updateButtons();
  try {await action();}
  catch(error) {
    invalidate();
    const reason=controller.signal.aborted? controller.signal.reason : error;
    progress(errorText(reason)); $('status').classList.add('status-error');
    for(const row of document.querySelectorAll<HTMLElement>('#results [data-stage=saving],#results [data-stage=editing]')) {
      row.textContent=row.dataset.stage==='saving'?'結果不明':'保存前に停止';
      row.className='status-error'; delete row.dataset.stage;
    }
    if(reason instanceof InputRejected && correction){
      $('stop-context').hidden=true;
      const rejected=captureErrors(reason);
      uminErrors=uminErrors.filter(r=>r.form!==reason.form || !rejected.some(n=>n.issue.name===r.issue.name)).concat(rejected);
      setStage([reason.form]);
      focusErrors=true;
      progress(names[reason.form]+'のUMIN入力エラー '+rejected.length+'件。保存前に停止しました。');
      $('status').classList.add('status-error');
    }
    if(correction && reason instanceof Stop && ['stale_page','verification_failed','wrong_trial_or_final'].includes(reason.code)){
      progress('再照合できません。修正中のUMIN画面と対象を確認してください。画面の移動や再送信は行いません。');
      focusErrors=true;
    }
    if(!(reason instanceof InputRejected))recordStop(reason);
    if (!correction && entries.length && (!(reason instanceof Stop) || ['server_busy_page','connection_lost','timeout_no_retry','wrong_phase','unidentified_input','new_attempted','start_at_menu','outside_scope','stale_page'].includes(reason.code))) {
      $<HTMLDetailsElement>('recovery').open=true;
      visit('save',false);
      focusAt(!$('stop-context').hidden ? $('stop-context').querySelector('h3')! :
        $('outcome').hidden ? $('recovery').querySelector('summary')! : $('outcome').querySelector('h3')!);
    }
    if (reason instanceof Stop && reason.code==='unresolved') {
      $('next').textContent='次の要確認';nextPending();
    }
    if (reason instanceof Stop && reason.code==='missing_title')jumpTo('titlesj');
  }
  finally {
    busy=false;updateButtons();
    if(focusErrors){visit('edit',false);focusAt($('input-errors').querySelector('h3')!);}
  }
}
$<HTMLInputElement>('file').onchange=()=>{
  const file=$<HTMLInputElement>('file').files?.[0];
  if(!file)return;
  void job(async()=>{
    transport?.disconnect(); transport=undefined; target=undefined; pendingInstitutions=undefined;
    resetErrors();
    entries=[];correction=undefined;resumeTarget=undefined;
    resumeForms=forms.filter(id=>id!=='basic');
    setStage();
    $('previous-outcome').hidden=true;
    $('previous-outcome').querySelector('dl')!.replaceChildren();
    $('editor').replaceChildren();$('outcome').hidden=true;
    $('file-note').textContent='原稿は端末内で解析します。';
    $('results').replaceChildren();visit('start',false);
    $<HTMLDetailsElement>('discard').open=false;
    $<HTMLDetailsElement>('recovery').open=false;
    progress('原稿を端末内で解析しています…');
    try {
      entries=parseConverted(await parseFile(file)); suggestNames(entries);
      for(const id of ['sponsor_nm','fund_nm'])$<HTMLSelectElement>('field-'+id).value='other';
    } finally {$<HTMLInputElement>('file').value='';}
    $('file-note').textContent='読込済み　'+file.name+'。パネルを閉じると作業データを破棄します。';
    pendingOnly=true;render();
  }).then(()=>{if(entries.length)visit('edit');});
};
async function preflight() { await job(async()=>{
  invalidate(true);
  visit('compare',false);
  $('next').textContent='照合へ';
  $<HTMLDetailsElement>('recovery').open=false;
  if(!selectedForms.length){visit('edit');fail('no_forms');}
  if(pendingCount()){render();fail('unresolved');}
  const title=entries.find(e=>e.field.name==='titlesj');
  if(!title || title.keep || typeof title.value!=='string' || !title.value.trim())fail('missing_title');
  if(mode==='new' && newAttempted && !correction)fail('new_attempted');
  // Keep the permission request in the click gesture, after all local checks.
  let allowed=false;
  try {allowed=await chrome.permissions.request({origins:['https://center6.umin.ac.jp/*']});}
  catch {fail('permission_required');}
  controller.signal.throwIfAborted();
  if(!allowed)fail('permission_required');
  // Bind once to the tab selected by the user; later tab switches never change the destination.
  if(!transport) {
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    controller.signal.throwIfAborted();
    if(tab?.id===undefined)fail('outside_scope');
    transport=new Transport(tab.id);
  }
  if(correction) {
    if(!target || target.tabId!==transport.tabId)fail('wrong_trial_or_final');
    track(correction.error.form,'inspect');
    const page=await transport.read();
    controller.signal.throwIfAborted();
    if(mode==='new' && page.phase==='menu' && page.identity.receipt){
      // Manual save after a rejection. Verify the identified menu here. The next
      // normal preflight also checks every basic field before enabling approval.
      const bound={tabId:target.tabId,scientificTitle:title.value,receipt:page.identity.receipt};
      assertTarget(page,bound);
      target=resumeTarget=bound;
      correction=undefined;
      archiveOutcome();mode='resume';$<HTMLSelectElement>('mode').value='resume';
      setStage();visit('edit');
      progress('途中再開に切り替えました。対象を確認し、保存済みの基本情報と原稿を事前照合してください。');
      return;
    }
    if(target.scientificTitle!==title.value)fail(mode==='new'?'new_title_changed':'wrong_trial_or_final');
    if(mode==='resume' && page.phase==='menu'){
      assertTarget(page,target);
      const remaining=[correction.error.form,...correction.remaining];
      correction=undefined;
      archiveOutcome();setStage(remaining);visit('edit');
      progress('フォーム選択画面を確認しました。指摘された項目を確認し、事前照合で保存済みの値と比較してください。');
      return;
    }
    checkCorrection(correction,page,target);
    baseline={[correction.error.form]:page};
  } else if (mode==='new') {
    if(pendingInstitutions && pendingInstitutions.target.tabId===transport.tabId) {
      const current=await transport.read();
      controller.signal.throwIfAborted();
      if(current.documentId===pendingInstitutions.baseline.management.documentId) {
        visit('start');fail('resume_pending');
      }
    }
    target={newBasic:true,tabId:transport.tabId,scientificTitle:title.value};
    baseline={basic:await inspectNew(transport,target,controller.signal,track)};
  } else {
    track(pendingInstitutions?'management':'','inspect');
    const page=await transport.read();
    controller.signal.throwIfAborted();
    let inspected:Baselines;
    if(pendingInstitutions && page.phase==='menu') {
      assertTarget(page,pendingInstitutions.target);
      pendingInstitutions=undefined; // A deliberate return discarded unsaved selections; inspect again.
    }
    if(pendingInstitutions) {
      target=pendingInstitutions.target;
      if(target.scientificTitle!==title.value)fail('wrong_trial_or_final');
      assertTarget(page,target);assertInput(page,'management');
      if(transport.tabId!==target.tabId || page.documentId!==pendingInstitutions.baseline.management.documentId)fail('stale_page');
      const original=pendingInstitutions.baseline;
      if(!selectedForms.includes('management') || selectedForms.some(id=>!original[id]))fail('management_pending');
      if(original.management.fields.some(f=>!f.readOnly &&
        !sameValue(f.value,page.fields.find(current=>current.name===f.name)?.value)))fail('stale_page');
      inspected={...original,management:page};
    } else {
      if(page.phase!=='menu' || !page.identity.receipt)fail('start_at_menu');
      if(target && ('newBasic' in target || target.receipt!==page.identity.receipt || target.scientificTitle!==title.value))fail('wrong_trial_or_final');
      target={tabId:transport.tabId,receipt:page.identity.receipt,scientificTitle:title.value};
      inspected=await inspectAll(transport,target,['basic'],controller.signal,progress,false,track);
    }
    // Existing basic information is inspected, never overwritten during resume.
    track('basic','inspect');
    for(const field of inspected.basic.fields) {
      if(isRequiredField(inspected.basic,'basic',field) && blank(field.value)){
        requiredGaps.push(entries.find(e=>e.form==='basic' && e.field.name===field.name)!);
      }
    }
    if(requiredGaps.length){
      showRequired();filterNote(pendingCount());
      focusAt($('required-check').querySelector('h3')!);
      return;
    }
    for(const field of inspected.basic.fields) {
      const source=entries.find(e=>e.form==='basic'&&e.field.name===field.name);
      if(!source?.resolved || !sameValue(source.value,field.value)){
        jumpTo(field.name);
        fail('basic_mismatch');
      }
    }
    reconcile('basic',inspected.basic,{},true);
    if($('stop-context').dataset.form==='basic')$('stop-context').hidden=true;
    if(!pendingInstitutions){
      Object.assign(inspected,await inspectAll(transport,target,selectedForms,controller.signal,progress,true,track));
      if(inspected.management)pendingInstitutions={target,baseline:{...inspected}};
    }
    if(inspected.management){
      for(const [name,kind] of [['sponsor_nm','sponsors'],['fund_nm','funds']] as const){
        const select=$<HTMLSelectElement>('field-'+name);
        if(select.value!=='other')continue;
        const field=select.labels[0].textContent!;
        operation={form:'management',step:'institution',field};
        progress(`${field}の「その他」を選択・照合中`);
        inspected.management=await selectOtherInstitution(transport,target,inspected.management,kind,controller.signal);
      }
      track('management','inspect');
      const stop=$('stop-context');
      if(stop.dataset.step==='institution' && inspected.management.fields.every(f=>!f.readOnly || String(f.value).trim()))stop.hidden=true;
    }
    baseline=inspected;
  }
  controller.signal.throwIfAborted();
  // A fresh inspection supersedes an earlier access/open failure for this
  // form only. Reading an input screen cannot settle an uncertain save.
  const stop=$('stop-context');
  if((stop.dataset.step==='inspect' || stop.dataset.step==='open') &&
      (!stop.dataset.form || baseline[stop.dataset.form]))stop.hidden=true;
  const review=$('review'), heading=node('h3',correction?'修正後の保存内容を確認':'一括入力前の確認');
  heading.tabIndex=-1;
  review.replaceChildren(heading,node('p',`${ENVIRONMENT_LABEL} ／ ${target.receipt || '新規作成（保存後に受付番号発行）'}`,'hint'),node('strong',target.scientificTitle));
  if(correction)review.append(node('p','エラー前の保存済みの値と比較しています。修正したフォームだけが対象です。','notice'));
  const changes:ReturnType<typeof changesFor>=[];
  const warnings=node('details','','help');
  let errors=0;
  for (const form of selectedForms) {
    const saved=correction?.saved ?? (form==='management'?pendingInstitutions?.baseline.management:undefined);
    const {patch,choices}=draftPatch(entries.filter(e=>e.form===form),saved??baseline[form],erasures);
    patches[form]=correction ? correctionPatch(correction,patch) : patch;
    const plan=planPatch(baseline[form],form,patches[form]);
    const rejected=reconcile(form,saved??baseline[form],patch,!correction && !plan.issues.length);
    for (const issue of [...plan.issues,...rejected]) {
      if(issue.code==='missing_required'){
        // The same missing value can already be in UMIN's rejection history.
        if(!rejected.some(r=>r.name===issue.name))requiredGaps.push(entries.find(e=>e.form===form && e.field.name===issue.name)!);
        continue;
      }
      errors++;
      review.append(node('p',validationText(form,issue),'issue'));
      if ('name' in issue && typeof issue.name==='string') {
        const name=issue.name.split(',')[0];
        const button=node('button','該当する入力欄へ');button.onclick=()=>jumpTo(name);
        review.append(button);
      }
    }
    for (const warning of plan.warnings || [])warnings.append(node('p',validationText(form,warning),'hint'));
    for(const field of baseline[form].fields) {
      if(field.readOnly&&!String(field.value).trim()){
        errors++;
        review.append(node('p',`${fieldLabel(field)}。開いている管理情報画面で機関を選び、移動せずに再照合してください。`,'issue'));
      }
    }
    changes.push(...changesFor(form,baseline[form],patch,saved,choices));
  }
  if(warnings.childElementCount) {
    warnings.prepend(node('summary',`入力上の注意 ${warnings.childElementCount}件`));
    review.append(warnings);
  }
  const notice=node('p','','notice');
  notice.hidden=true;review.append(notice);
  const recheck=node('button','選択を反映して再照合（保存しません）','primary');
  recheck.hidden=true;recheck.onclick=preflight;
  const {erased,changed}=renderChanges(review,changes,(name,eraseKey)=>{
    const unit=reviewUnits(entries).find(group=>group.some(e=>e.field.name===name))!;
    reopenReviewed(unit);
    if(eraseKey)erasures.add(eraseKey);
    else {
      for(const e of unit)e.keep=true;
    }
    // Invalidate the executable plan immediately, leaving the list in place for more choices.
    decisionsPending=true;baseline={};patches={};
    review.querySelector(':scope > label')?.remove();
    $<HTMLButtonElement>('run').disabled=true;
    render(true);visit('compare',false);
    notice.textContent='再照合前の差分です。続けてほかの項目も選べます。';
    recheck.hidden=notice.hidden=false;
    $('next').textContent='再照合';
    progress('選択を変更しました。まとめて再照合してください。');
  });
  review.append(recheck);
  $('next').textContent='差分へ';
  if(requiredGaps.length){
    showRequired();filterNote(pendingCount());
    focusAt($('required-check').querySelector('h3')!);
    return;
  }
  focusAt(heading);
  if(errors){progress(`${errors}件の問題があります。該当欄を確認してください。`);return;}
  filterNote(pendingCount());
  const label=node('label'), approved=node('input');approved.type='checkbox';
  const scope=erased?`変更${changed}件（消去${erased}件を含む）`:`変更${changed}件`;
  label.append(approved,document.createTextNode(`対象試験と${scope}を確認しました`));review.append(label);
  approved.onchange=()=>{
    $<HTMLButtonElement>('run').disabled=!approved.checked;
    visit(approved.checked?'save':'compare',false);
    $('next').textContent=approved.checked?'保存へ':'差分へ';
    progress(approved.checked?'保存内容を確認済みです。実行するには保存ボタンを押してください。':'差分を確認してください。');
  };
  progress(erased?`消去予定が${erased}件あります。差分を確認してください。`:'差分を照合しました。まだ保存していません。内容を確認してください。');
});}
$('preflight').onclick=preflight;
$('run').onclick=()=>void job(async()=>{
  if(decisionsPending||!transport||!target||!Object.keys(baseline).length||!document.querySelector('#review input:checked'))fail('preflight_required');
  $('run').setAttribute('disabled','');
  // A reviewed date can expire between approval and execution.
  if(pendingCount()){render();fail('unresolved');}
  startRun();$('next').textContent='照合へ';
  erasures.clear();
  const retry=correction;
  const savedOpenForm=retry?.saved ?? pendingInstitutions?.baseline.management;
  const before=baseline, patch=patches; baseline={};patches={};pendingInstitutions=undefined;$('review').replaceChildren();
  // Only an explicit rejection before save may arm another correction.
  correction=undefined;
  try {
    if(mode==='new') {
      if((newAttempted && !retry) || !('newBasic' in target))fail('new_attempted');
      if(!retry)resetErrors();
      newAttempted=true; // Consume even if navigation/save outcome is ambiguous.
      resumeTarget=undefined;pendingInstitutions=undefined;
      progress('基本情報を新規保存し、受付番号を確認しています…');
      target=await createNew(transport,target,before.basic,patch.basic,controller.signal,showStage,track);
      resumeTarget=target;
      archiveOutcome();
      mode='resume'; $<HTMLSelectElement>('mode').value='resume'; setStage();visit('edit');
      progress(`基本情報を保存しました（${target.receipt}）。同じ原稿の目的以降を確認し、事前照合してください。`);
    } else {
      if('newBasic' in target)fail('preflight_required');
      await runAll(transport,target,before,patch,controller.signal,progress,savedOpenForm,showStage,track);
      if(retry){
        setStage(retry.remaining);
        visit(retry.remaining.length?'compare':'save');
        progress(retry.remaining.length?'修正したフォームの処理が完了しました。未処理のフォームを事前照合してください。':'修正したフォームの処理が完了しました。保存状況を確認してください。');
      }
    }
  } catch(error) {
    if(error instanceof InputRejected && !controller.signal.aborted) {
      const saved=retry?.saved ?? (error.form==='management' && savedOpenForm ? savedOpenForm : before[error.form]);
      const remaining=retry?.remaining ?? selectedForms.filter(id=>id!==error.form && !$('result-'+id).dataset.stage);
      correction={error,saved,remaining};
    } else if(retry) setStage([retry.error.form,...retry.remaining]);
    throw error;
  }
});
$('stop').onclick=()=>{controller.abort();parseWorker?.terminate();transport?.disconnect();};
$('replace').onclick=()=>$('file').click();
$('reset').onclick=()=>{controller.abort();parseWorker?.terminate();transport?.disconnect();location.reload();};
window.addEventListener('pagehide',()=>{controller.abort();parseWorker?.terminate();transport?.disconnect();});
$('environment').classList.toggle('production',PRODUCTION);
$('scope').classList.toggle('issue',PRODUCTION);
$('scope').textContent=PRODUCTION?'本番の下書きに保存します。正式登録・公開は行いません。':'練習用の下書きに保存します。正式登録は行いません。';
$('destination').textContent=`${ENVIRONMENT_LABEL}専用　${BASE}　登録済み試験の更新には対応していません。`;

function setStage(selection?:string[]) {
  const available=mode==='new'?['basic']:forms.filter(id=>id!=='basic');
  selectedForms=selection??(mode==='resume'?resumeForms:available);
  if(mode==='resume'&&!correction)resumeForms=selectedForms;
  $('form-scope').replaceChildren(node('legend','今回の転記対象'));
  for(const form of available) {
    const label=node('label'), check=node('input');check.type='checkbox';check.checked=selectedForms.includes(form);check.disabled=mode==='new'||!!correction;
    check.onchange=()=>{
      selectedForms=forms.filter(id=>id!=='basic'&&(id===form?check.checked:selectedForms.includes(id)));
      resumeForms=selectedForms;
      const stale=invalidate();if(entries.length)render(stale);
    };
    label.append(check,document.createTextNode(names[form]));$('form-scope').append(label);
  }
  $('run').textContent=mode==='new'?'基本情報を新規保存':'目的以降を一括入力';
  $('stage-note').textContent=mode==='new'?'最初に基本情報を保存し、同じ原稿で目的以降に進みます。':'保存済みの基本情報と原稿を照合し、目的以降を入力します。';
  $('scope-note').textContent=mode==='new'?'保存後に受付番号が発行されます。':'基本情報は照合のみです。空欄はUMINの値を維持します。消去するときは差分で「維持」の項目を開いて選びます。';
  $('preflight').textContent=correction?'修正内容を再照合（保存しません）':'事前照合（保存しません）';
  if(correction) {
    $('compare-note').textContent='UMINの入力画面を開いたまま、パネルで修正してから再照合してください。';
    $('scope-note').textContent='修正中は転記対象と開始位置を固定しています。残りのフォームは修正後に再開できます。';
    $('run').textContent=names[correction.error.form]+'の修正を保存';
  }
  const stale=invalidate(); if(entries.length)render(stale);
}
function archiveOutcome() {
  $<HTMLDetailsElement>('recovery').open=false;
  if($('outcome').hidden)return;
  const previous=$<HTMLDetailsElement>('previous-outcome');
  previous.hidden=false;previous.open=false;
  for(const row of $('results').querySelectorAll('dd'))row.removeAttribute('id');
  previous.querySelector('dl')!.replaceChildren(...$('results').childNodes);
  $('outcome').hidden=true;
}
$<HTMLSelectElement>('mode').onchange=()=>{
  const control=$<HTMLSelectElement>('mode');
  const next=control.value==='new'?'new':'resume';
  if(busy || correction || mode===next || (next==='new' && newAttempted)){
    control.value=mode;
    return;
  }
  if(mode==='resume')resumeTarget=target && !('newBasic' in target)?target:undefined;
  mode=next;
  transport?.disconnect();transport=undefined;
  target=mode==='resume'?resumeTarget:undefined;
  archiveOutcome();
  setStage();updateButtons();visit('start',false);
  if(entries.length){
    const note=mode==='new'?'基本情報のみを新規作成します。':'保存済みの基本情報を照合します。';
    $('stage-note').textContent=note+' 原稿と編集内容は保持しています。転記対象を確認して再照合してください。';
    if(mode==='resume' && pendingInstitutions)$('stage-note').textContent+=' 管理情報等のタブはそのままにしてください。';
    if(mode==='resume' && newAttempted)progress('重複作成を防ぐため新規作成を停止中です。保存状況と対象の下書きを確認してください。');
  } else progress('Word原稿を選んでください。');
};
for(const id of ['sponsor_nm','fund_nm'])$('field-'+id).onchange=()=>reviewStatus(invalidate());
$('resume').onclick=()=>{
  // Rebinding is explicit. Keep a known draft identity for the next menu check.
  archiveOutcome();
  transport?.disconnect();transport=undefined;
  if (mode==='new') {
    mode='resume';$<HTMLSelectElement>('mode').value=mode;
    target=resumeTarget;
    setStage();
  }
  invalidate();reviewStatus();updateButtons();
  visit(pendingCount()?'edit':'compare');
  progress('同じ下書きのフォーム選択画面を開き、事前照合をやり直してください。');
};
setStage();updateButtons();
