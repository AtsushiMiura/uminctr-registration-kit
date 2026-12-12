import {correctionPlan,checkCorrection,type Correction} from './correction';
import {parseConverted, forms} from './parser';
import {suggestNames,reviewCount,reviewUnits} from './review';
import {renderUnit,node,fieldLabel,validationMessages} from './editor';
import {changesFor,draftPatch,renderChanges} from './changes';
import type {Converted} from './docx';
const MAX_FILE = 10 * 1024 * 1024;
import {Stop, InputRejected, fail, formNames as names, type Entry, type Patch, type Target, type NewTarget} from './model';
import {Transport} from './transport';
import {inspectAll, runAll, inspectNew, createNew, type Baselines, type SaveStage} from './runner';
import {planPatch,sameValue} from '../../skills/fill-umin-registration-draft/scripts/umin_forms.mjs';
import {BASE,ENVIRONMENT_LABEL,PRODUCTION,assertTarget,assertInput} from './policy';
import {selectOtherInstitution,type InstitutionKind} from './institution';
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
 wrong_trial_or_final:'対象試験が一致しないか、操作対象外の画面です。操作を停止しました。',
 start_at_menu:'UMINのフォーム選択画面から開始してください。',verification_failed:'入力制約・画面構造・値の照合に失敗しました。再送せず、画面の状態を確認してください。',
 stale_page:'事前照合後に画面が変わりました。もう一度事前照合してください。',wrong_phase:'想定した画面へ進みませんでした。画面上のエラーと保存状態を確認してください。',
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
function errorText(error: unknown) {return error instanceof DOMException && error.name === 'AbortError' ? '停止しました。保存済みの内容は取り消されません。' : messages[error instanceof Stop ? error.code : 'operation_failed'] || messages.operation_failed;}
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
function invalidate(rechecking=false) {
  if(!rechecking)erasures.clear();
  decisionsPending=false;
  const reviewed=!!$('review').childElementCount;
  if(correction)$('input-errors').hidden=false;
  baseline={}; patches={}; $('review').replaceChildren();
  $<HTMLButtonElement>('run').disabled=true;
  return reviewed;
}
function updateButtons() {
  const loaded=entries.length>0;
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
  const lockedNew=mode==='new' && newAttempted && !correction;
  document.querySelector<HTMLOptionElement>('#mode option[value=new]')!.disabled=newAttempted;
  $<HTMLButtonElement>('preflight').disabled=busy || !loaded || lockedNew;
  if(lockedNew)$('stage-note').textContent=messages.new_attempted;
  if(correction)$('stage-note').textContent='入力エラーの修正中です。「2 確認」で修正し、現在の画面で再照合できます。';
  if(!correction){
    $('compare-note').textContent=lockedNew ? messages.new_attempted :
      mode==='new' ? '新規登録の案内ページか、空の基本情報画面を開いてください。' :
      pendingInstitutions ? '管理情報等の入力画面を開いたまま、差分の確認・再照合へ進んでください。' :
      '対象の下書きで「フォームの選択」画面を開いてください。';
  }
  $<HTMLButtonElement>('stop').disabled=!busy;
  $('stop').hidden=!busy;
  $('next').hidden=busy || !loaded || lockedNew;
  $('discard').hidden=!loaded;
  $('file').hidden=loaded;
  document.querySelector<HTMLLabelElement>('label[for=file]')!.hidden=loaded;
  for (const id of ['edit','institutions','review','input-errors']) $(id).toggleAttribute('inert',busy);
}
function pendingCount() {
  return reviewCount(entries.filter(e=>e.form==='basic'||selectedForms.includes(e.form)));
}
function filterNote(count:number) {
  if(correction && pendingOnly && !count) {
    $('filter-note').textContent=$('review').childElementCount?'照合結果を「3 照合」で確認してください。':'UMINの指摘は上の「パネルの該当欄へ」から修正できます。';
    return;
  }
  $('filter-note').textContent=!pendingOnly ? 'すべての転記対象と照合用の基本情報を表示しています。' :
    count ? '表示を絞っても転記対象は変わりません。' : '要確認はありません。「すべて」で内容を見直せます。';
}
function reviewStatus(invalidated=false) {
  const count=pendingCount();
  $('pending').textContent=(correction?'原稿の':'')+`要確認のみ（${count}）`;
  filterNote(count);
  $('next').textContent=!selectedForms.length?'対象を選ぶ':count?'次の要確認':correction?'修正を再照合':'照合へ';
  const note=!selectedForms.length ? messages.no_forms : count ? `要確認 ${count}件を確定してください。` : correction?'パネルで修正後、この画面のまま再照合してください。':'要確認 0件。事前照合へ進めます。';
  progress(invalidated?'内容が変わったため、再照合が必要です。'+note:note);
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
  showField(box.querySelector<HTMLElement>('input:enabled,textarea:enabled,select:enabled,button:enabled')!);
}
function showInputErrors(error:InputRejected) {
  const box=$('input-errors'), problems=error.page.inputErrors!;
  const heading=node('h3',names[error.form]+'の入力エラー '+problems.length+'件');
  heading.tabIndex=-1;
  box.replaceChildren(heading,node('p','このフォームは未保存です。「フォームの選択」で戻ると入力が破棄されます。'));
  box.append(node('p','UMINの画面はそのままで、パネルの該当欄を修正してください。修正したフォームだけを再照合します。'));
  for(const problem of problems) {
    const edit=node('button','パネルの該当欄へ');
    edit.onclick=()=>jumpTo(problem.name);
    const locate=node('button','UMINの該当欄を見る');
    locate.onclick=async()=>{
      if(busy || !transport || !target)return;
      try {
        await transport.request('focus-error',{before:error.page,target,form:error.form,name:problem.name});
      } catch {progress('UMINの該当欄を表示できません。開いている画面を確認してください。');}
    };
    box.append(node('p',validationText(error.form,problem)),edit,locate);
  }
  const recheck=node('button','修正内容を再照合（保存しません）','primary');
  recheck.onclick=preflight;box.append(recheck);
  box.append(node('p',mode==='new'
    ? '科学的試験名を変更する場合はUMINで基本情報を修正し、手動で保存を完了してください。同じタブでフォーム選択画面を開いて再照合すると、途中再開に切り替わります。'
    : 'UMIN側で直接修正した場合は、個別に保存完了を確認してから同じ下書きのフォーム選択画面で再照合してください。'));
  box.hidden=false;
  $<HTMLDetailsElement>('recovery').open=false;
  visit('edit',false);focusAt(heading);
  progress(heading.textContent+'。保存前に停止しました。');
  $('status').classList.add('status-error');
}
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
    const heading=()=>`${names[form]}${mode==='resume'&&form==='basic'?'（照合のみ）':''}　要確認 ${reviewCount(relevant)}件`;
    const summary=node('summary',heading());group.append(summary);
    for(const unit of reviewUnits(relevant)) {
      const field=renderUnit(unit,()=>{
        const stale=invalidate();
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
function showStage(form:string,stage:SaveStage) {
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
      setStage([reason.form]);
      showInputErrors(reason);
    }
    if(correction && reason instanceof Stop && ['stale_page','verification_failed','wrong_trial_or_final'].includes(reason.code)){
      progress('再照合できません。修正中のUMIN画面と対象を確認してください。画面の移動や再送信は行いません。');
      focusAt($('input-errors').querySelector('h3')!);
    }
    if (!correction && entries.length && (!(reason instanceof Stop) || ['server_busy_page','connection_lost','timeout_no_retry','wrong_phase','new_attempted','start_at_menu','outside_scope','stale_page'].includes(reason.code))) {
      $<HTMLDetailsElement>('recovery').open=true;
      visit('save',false);
      focusAt($('outcome').hidden ? $('recovery').querySelector('summary')! : $('outcome').querySelector('h3')!);
    }
    if (reason instanceof Stop && reason.code==='unresolved') {
      $('next').textContent='次の要確認';nextPending();
    }
    if (reason instanceof Stop && reason.code==='missing_title')jumpTo('titlesj');
  }
  finally {busy=false;updateButtons();}
}
$<HTMLInputElement>('file').onchange=()=>{
  const file=$<HTMLInputElement>('file').files?.[0];
  if(!file)return;
  void job(async()=>{
    transport?.disconnect(); transport=undefined; target=undefined; pendingInstitutions=undefined;
    $('input-errors').replaceChildren();$('input-errors').hidden=true;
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
    const page=await transport.read();
    controller.signal.throwIfAborted();
    if(mode==='new' && page.phase==='menu' && page.identity.receipt){
      // Manual save after a rejection. Verify the identified menu here. The next
      // normal preflight also checks every basic field before enabling approval.
      const bound={tabId:target.tabId,scientificTitle:title.value,receipt:page.identity.receipt};
      assertTarget(page,bound);
      target=resumeTarget=bound;
      correction=undefined;
      $('input-errors').replaceChildren();$('input-errors').hidden=true;
      archiveOutcome();mode='resume';$<HTMLSelectElement>('mode').value='resume';
      setStage();visit('edit');
      progress('途中再開に切り替えました。対象を確認し、保存済みの基本情報と原稿を事前照合してください。');
      return;
    }
    if(target.scientificTitle!==title.value)fail(mode==='new'?'new_title_changed':'wrong_trial_or_final');
    if(mode==='resume' && page.phase==='menu'){
      assertTarget(page,target);
      const remaining=correction.remaining;
      correction=undefined;
      $('input-errors').replaceChildren();$('input-errors').hidden=true;
      setStage(remaining);visit('edit');
      progress('手動での保存結果を確認してください。未処理のフォームを選択しています。必要な対象を選び直し、事前照合してください。');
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
    baseline={basic:await inspectNew(transport,target,controller.signal)};
  } else {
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
      inspected=await inspectAll(transport,target,['basic',...selectedForms],controller.signal,progress,true);
      if(inspected.management)pendingInstitutions={target,baseline:{...inspected}};
    }
    // Existing basic information is inspected, never overwritten during resume.
    for(const field of inspected.basic.fields) {
      const source=entries.find(e=>e.form==='basic'&&e.field.name===field.name);
      if(!source?.resolved || !sameValue(source.value,field.value)){
        jumpTo(field.name);
        fail('basic_mismatch');
      }
    }
    if(inspected.management){
      for(const [name,kind] of [['sponsor_nm','sponsors'],['fund_nm','funds']] as const){
        if($<HTMLSelectElement>('field-'+name).value!=='other')continue;
        progress('管理情報等：機関の「その他」を選択・照合中');
        inspected.management=await selectOtherInstitution(transport,target,inspected.management,kind as InstitutionKind,controller.signal);
      }
    }
    baseline=inspected;
  }
  controller.signal.throwIfAborted();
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
    const repair=correction && correctionPlan(correction,patch);
    patches[form]=repair?.patch ?? patch;
    const plan=planPatch(baseline[form],form,patches[form]);
    for (const issue of [...plan.issues,...(repair?.unresolved??[])]) {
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
    if(eraseKey)erasures.add(eraseKey);
    else {
      const unit=reviewUnits(entries).find(group=>group.some(e=>e.field.name===name))!;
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
  focusAt(heading);
  if(errors){progress(`${errors}件の問題があります。該当欄を確認してください。`);return;}
  if(correction){$('input-errors').hidden=true;filterNote(pendingCount());}
  const label=node('label'), approved=node('input');approved.type='checkbox';
  const scope=erased?`変更${changed}件（消去${erased}件を含む）`:`変更${changed}件`;
  label.append(approved,document.createTextNode(`対象試験と${scope}を確認しました`));review.append(label);
  approved.onchange=()=>{
    $<HTMLButtonElement>('run').disabled=!approved.checked;
    visit(approved.checked?'save':'compare',false);
    $('next').textContent=approved.checked?'保存へ':'差分へ';
    progress(approved.checked?'保存内容を確認済みです。実行するには保存ボタンを押してください。':'差分を確認してください。');
  };
  progress(erased?`消去予定が${erased}件あります。差分を確認してください。`:'事前照合が完了しました。差分を確認してください。');
});}
$('preflight').onclick=preflight;
$('run').onclick=()=>void job(async()=>{
  if(decisionsPending||!transport||!target||!Object.keys(baseline).length||!document.querySelector('#review input:checked'))fail('preflight_required');
  $('run').setAttribute('disabled','');
  // A reviewed date can expire between approval and execution.
  if(pendingCount()){render();fail('unresolved');}
  $('input-errors').hidden=true;$('input-errors').replaceChildren();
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
      newAttempted=true; // Consume even if navigation/save outcome is ambiguous.
      resumeTarget=undefined;pendingInstitutions=undefined;
      progress('基本情報を新規保存し、受付番号を確認しています…');
      target=await createNew(transport,target,before.basic,patch.basic,controller.signal,showStage);
      resumeTarget=target;
      archiveOutcome();
      mode='resume'; $<HTMLSelectElement>('mode').value='resume'; setStage();visit('edit');
      progress(`基本情報を保存しました（${target.receipt}）。同じ原稿の目的以降を確認し、事前照合してください。`);
    } else {
      if('newBasic' in target)fail('preflight_required');
      await runAll(transport,target,before,patch,controller.signal,progress,savedOpenForm,showStage);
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
    if(target && 'newBasic' in target)target=undefined;
    setStage();
  }
  invalidate();reviewStatus();updateButtons();
  visit(pendingCount()?'edit':'compare');
  progress('同じ下書きのフォーム選択画面を開き、事前照合をやり直してください。');
};
setStage();updateButtons();
