import {planPatch, valueDifferences, formId} from '../../skills/fill-umin-registration-draft/scripts/umin_forms.mjs';
import {assertTarget, assertInput, assertConfirmation, assertUnchanged, clean, entryLink, validReceipt, assertUrl} from './policy';
import {fail, formNames, InputRejected, type Page, type Patch, type Target} from './model';
export interface BrowserPort {
 read(): Promise<Page>;
 request(action: string, data?: object, signal?: AbortSignal): Promise<any>;
 navigate(action: string, data: {before: Page} & Record<string, unknown>, signal: AbortSignal): Promise<Page>;
}
export type SaveStage = 'editing'|'saving'|'saved'|'unchanged';
type OnStage = (form:string,stage:SaveStage)=>void;
export type Operation = 'open'|'fill'|'confirm'|'save'|'menu'|'back'|'inspect';
type OnOperation = (form:string,operation:Operation)=>void;
export type Baselines = Record<string, Page>;

// An inline rejection is recoverable only before a save request, on the same form.
function checkConfirmation(form:string, expected:Page, page:Page) {
  if(page.phase==='input') {
    assertInput(page,form);
    if(!page.inputErrors?.length)fail('unidentified_input');
    throw new InputRejected(form,page);
  }
  assertConfirmation(expected,page);
}
export async function inspectAll(port: BrowserPort, target: Target, ids: string[], signal: AbortSignal, progress: (text: string) => void, keepManagementOpen = false, onOperation?: OnOperation): Promise<Baselines> {
  onOperation?.('','inspect');
  let page = await port.read(); assertTarget(page, target);
  if (page.phase !== 'menu') fail('start_at_menu');
  const baseline: Baselines = {};
  const ordered=keepManagementOpen?[...ids.filter(id=>id!=='management'),...ids.filter(id=>id==='management')]:ids;
  for (const form of ordered) {
    signal.throwIfAborted(); progress(`${formNames[form]}：入力前の状態を照合中`);
    onOperation?.(form,'open');
    page = await port.navigate('open', {before:page, target, form}, signal);
    assertTarget(page, target); assertInput(page, form); baseline[form] = page;
    if(keepManagementOpen && form==='management')continue;
    onOperation?.(form,'menu');
    page = await port.navigate('menu', {before:page, target, form}, signal);
    assertTarget(page, target); if (page.phase !== 'menu') fail('wrong_phase');
  }
  return baseline;
}
export function validatePlans(baselines: Baselines, patches: Record<string, Patch>) {
  for (const [form, patch] of Object.entries(patches)) {
    if (!baselines[form]) fail('preflight_required');
    clean(planPatch(baselines[form], form, patch).issues);
  }
}
// A rejected input page is a different document from the last saved version.
// Bind execution to the reviewed document, but compare changes against the saved version.
function checkedOpenForm(page:Page, target:Target, baseline:Baselines, patches:Record<string,Patch>, saved?:Page) {
  if (page.phase==='menu') {
    if(saved)fail('stale_page');
    return;
  }
  const form=page.phase==='input' && formId(page);
  if(!form || !patches[form])fail('start_at_menu');
  const reviewed=baseline[form];
  assertTarget(reviewed,target); assertInput(reviewed,form); assertUnchanged(reviewed,page);
  if(saved){assertTarget(saved,target);assertInput(saved,form);}
  if(page.inputErrors?.length) {
    if(!saved || Object.keys(patches).length!==1)fail('stale_page');
  } else {
    if(form!=='management')fail('start_at_menu');
    if(saved && saved.documentId!==page.documentId)fail('stale_page');
  }
  return form;
}
export async function runAll(port: BrowserPort, target: Target, baseline: Baselines, patches: Record<string, Patch>, signal: AbortSignal, progress: (text: string) => void, savedOpenForm?: Page, onStage?: OnStage, onOperation?: OnOperation) {
  validatePlans(baseline, patches);
  onOperation?.(savedOpenForm ? formId(savedOpenForm) ?? '' : '','inspect');
  let page = await port.read(); assertTarget(page, target);
  const openForm=checkedOpenForm(page,target,baseline,patches,savedOpenForm);
  const ordered=Object.entries(patches).sort(([a],[b])=>a===openForm?-1:b===openForm?1:0);
  for (const [form, patch] of ordered) {
    signal.throwIfAborted(); onStage?.(form,'editing'); progress(`${formNames[form]}：転記中`);
    if(form!==openForm) {
      onOperation?.(form,'open');
      page = await port.navigate('open', {before:page, target, form}, signal);
    }
    assertTarget(page, target); assertInput(page, form);
    clean(valueDifferences(baseline[form], page)); // A changed baseline needs a new review.
    const plan = planPatch(page, form, patch); clean(plan.issues);
    const saved = form === openForm && savedOpenForm ? savedOpenForm : baseline[form];
    if (!plan.changes.length && !valueDifferences(saved, page).length) {
      onStage?.(form,'unchanged');
      onOperation?.(form,'menu');
      page = await port.navigate('menu', {before:page, target, form}, signal);
    } else {
      signal.throwIfAborted();
      // An unsaved correction or institution selection may already match the patch.
      if(plan.changes.length) {
        onOperation?.(form,'fill');
        page = (await port.request('fill', {before:page, target, form, patch}, signal)).page;
      }
      assertTarget(page, target); assertInput(page, form);
      const expected = page;
      onOperation?.(form,'confirm');
      page = await port.navigate('confirm', {before:page, target, form, expected}, signal);
      assertTarget(page, target);
      if (page.phase === 'unchanged' && formId(page) === form) {
        clean(valueDifferences(saved, expected));
        onOperation?.(form,'back');
        page = await port.navigate('back', {before:page, target, form}, signal);
        assertTarget(page, target); assertInput(page, form); clean(valueDifferences(expected, page));
        onStage?.(form,'unchanged');
        onOperation?.(form,'menu');
        page = await port.navigate('menu', {before:page, target, form}, signal);
      } else {
        checkConfirmation(form,expected,page);
        signal.throwIfAborted(); onStage?.(form,'saving');
        progress(`${formNames[form]}：保存し、保存結果を照合中`);
        onOperation?.(form,'save');
        page = await port.navigate('save', {before:page, target, form, expected}, signal);
        assertTarget(page, target); assertConfirmation(expected, page, 'saved');
        onStage?.(form,'saved');
        onOperation?.(form,'menu');
        page = await port.navigate('menu', {before:page, target, form, expected}, signal);
      }
    }
    assertTarget(page, target); if (page.phase !== 'menu') fail('wrong_phase');
    progress(`${formNames[form]}：照合済み`);
  }
  progress('対象フォームの照合が完了しました。フォーム選択画面で停止しています。');
}

// Receipt-less operations are confined to the new basic-information form.
export async function inspectNew(port: BrowserPort, target: import('./model').NewTarget, signal: AbortSignal, onOperation?: OnOperation): Promise<Page> {
  onOperation?.('basic','inspect');
  let page = await port.read();
  const visited=new Set<string>();
  while(entryLink(page.url)) {
    signal.throwIfAborted();assertUrl(page.url);
    if(visited.has(page.url))fail('wrong_phase');visited.add(page.url);
    onOperation?.('basic','open');
    page=await port.navigate('open-new',{before:page,target,form:'basic'},signal);
  }
  assertTarget(page,target); assertInput(page,'basic');
  // Never take over an already populated new form: it may be a previous attempt.
  if (page.fields.some(f => Array.isArray(f.value) ? f.value.length : String(f.value).trim())) fail('new_form_not_empty');
  return page;
}
export async function createNew(port: BrowserPort, target: import('./model').NewTarget, baseline: Page, patch: Patch, signal: AbortSignal, onStage?: OnStage, onOperation?: OnOperation): Promise<Target> {
  signal.throwIfAborted(); onStage?.('basic','editing');
  onOperation?.('basic','inspect');
  let page = await port.read(); assertTarget(page,target); assertInput(page,'basic');
  assertUnchanged(baseline,page); clean(planPatch(page,'basic',patch).issues);
  if (String(patch.titlesj ?? '').replace(/\s+/g,' ').trim() !== target.scientificTitle.replace(/\s+/g,' ').trim()) fail('wrong_trial_or_final');
  signal.throwIfAborted();
  onOperation?.('basic','fill');
  page = (await port.request('fill',{before:page,target,form:'basic',patch},signal)).page;
  assertTarget(page,target); assertInput(page,'basic');
  const expected = page;
  onOperation?.('basic','confirm');
  page = await port.navigate('confirm',{before:page,target,form:'basic',expected},signal);
  assertTarget(page,target); checkConfirmation('basic',expected,page);
  signal.throwIfAborted(); onStage?.('basic','saving');
  onOperation?.('basic','save');
  page = await port.navigate('save',{before:page,target,form:'basic',expected},signal);
  assertTarget(page,target); assertConfirmation(expected,page,'saved');
  onStage?.('basic','saved');
  onOperation?.('basic','menu');
  page = await port.navigate('menu',{before:page,target,form:'basic',expected},signal);
  if (page.phase !== 'menu' || !validReceipt(page.identity.receipt || '')) fail('wrong_trial_or_final');
  const bound = {tabId:target.tabId, scientificTitle:target.scientificTitle, receipt:page.identity.receipt!};
  assertTarget(page,bound);
  return bound;
}
