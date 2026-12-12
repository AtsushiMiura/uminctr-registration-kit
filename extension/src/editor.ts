import {constraints,uminBytes} from '../../skills/fill-umin-registration-draft/scripts/umin_text.mjs';
import {blank,type Entry,type Field,type Value} from './model';
import {MANUAL_ISSUE,needsReview,personName,unitIssues} from './review';
import {renderPerson} from './person-editor';

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {const n = document.createElement(tag); n.textContent = text; n.className = className; return n;}

export const validationMessages: Record<string,string> = {
 wrong_form_or_phase:'想定した入力画面ではありません。',
 duplicate_field:'同じ名前の入力項目が複数あります。',
 missing_field:'必要な入力欄が見つかりません。',
 structure_changed:'入力欄の構造が想定と異なります。',
 options_changed:'選択肢が想定と異なります。',
 new_field:'未対応の入力欄があります。',
 patch_must_be_object:'転記データの形式が正しくありません。',
 unknown_field:'転記先の入力欄が見つかりません。',
 wrong_value_type:'入力値の形式が正しくありません。',
 unknown_option:'選択肢にない値が指定されています。',
 disabled_field:'この入力欄は操作できない状態です。',
 use_institution_picker:'UMIN画面で機関を選択してください。',
 specify_all_date_parts_including_blanks:'日付は年・月・日をまとめて指定してください。空欄にする部分も対象に含めてください。',
 incomplete_date:'年・月・日をすべて入力してください。元の日付を残す場合は「年月日をまとめて維持する」を選んでください。',
 invalid_calendar_date:'存在しない日付です。年・月・日を確認してください。',
 past_disclosure_date:'過去の日付が入力されています。一般公開の予定日を確認し、本日（日本時間）以降の日付を指定してください。',
 missing_input:'入力されていません。原稿を確認して入力してください。',
 missing_selection:'選択されていません。該当する選択肢を確認してください。',
 invalid_value:'入力された値が不正です。値と書式を確認してください。',
 invalid_input:'入力内容に誤りがあります。該当欄の内容と画面の案内を確認してください。',
 ascii_required:'使用できない文字が含まれています。半角英数字・半角記号を使ってください。',
 control_character:'タブなどの制御文字が含まれています。',
 single_line_field:'改行できない入力欄に改行が含まれています。',
 half_width_kana_not_allowed:'半角カナは使用できません。',
 character_requires_review:'使用できるか確認が必要な文字が含まれています。',
 ascii_digits_required:'半角数字で入力してください。',
 html_entity_not_allowed:'文字をHTMLの文字参照で表した記載は使用できません。',
 html_not_allowed_in_outcome_measures:'評価項目にHTMLタグは使用できません。',
 markup_requires_visual_verification:'HTMLタグのような記載があります。原稿と照合してください。',
 byte_limit_exceeded:'入力できる文字量の上限を超えています。',
 dom_maxlength_exceeded:'入力欄の文字数上限を超えています。',
 combined_name_byte_limit_exceeded:'姓・名・ミドルネームを合わせた文字量が上限を超えています。',
 byte_limit_not_documented:'この項目の文字量の上限は資料に記載されていません。',
};

const dateLabels:Record<string,string> = {yyyy:'年',mm:'月',dd:'日'};
export function fieldLabel(field:Field) {
  const {name,language,rowLabel} = field;
  const datePart=field.datePart ?? /_(yyyy|mm|dd)$/.exec(name)?.[1];
  const age = /^age(low|up)([ul]?)$/.exec(name);
  const part = age ? (age[2]==='u'?'単位':age[2]==='l'?'範囲':'数値') :
    datePart ? dateLabels[datePart] : field.readOnly ? 'UMINでの選択' : '';
  const labels = [field.section.split('/')[0],field.heading.split('/')[0],language,rowLabel,part];
  return [...new Set(labels.filter(Boolean))].join(' ・ ');
}

export function valueText(field:Field,value:Value) {
  const values = Array.isArray(value) ? value : [value];
  return values.map(v=>field.options?.find(([code])=>v===code)?.[1] ?? v).join('、') || '（空欄）';
}

function choice(entry:Entry,changed:()=>void) {
  const {field,value} = entry;
  if (Array.isArray(value)) {
    const list = node('fieldset','','choice-list');
    list.setAttribute('aria-label',fieldLabel(field));
    for (const [code,label] of field.options!) {
      const row = node('label'), check = node('input');
      check.type='checkbox'; check.checked=value.includes(code); check.value=code;
      check.onchange=()=>{
        entry.value=[...list.querySelectorAll<HTMLInputElement>('input:checked')].map(el=>el.value).sort();
        changed();
      };
      row.append(check,document.createTextNode(label)); list.append(row);
    }
    return list;
  }
  const select=node('select');
  const placeholder=node('option','選択してください');
  placeholder.value='__unresolved'; placeholder.disabled=true; select.append(placeholder);
  for(const [code,label] of field.options!) {
    const option=node('option',label); option.value=code; select.append(option);
  }
  select.value=entry.resolved || value!=='' ? value : '__unresolved';
  select.onchange=()=>{entry.value=select.value; changed();};
  return select;
}

function dateFields(unit:Entry[],changed:()=>void) {
  const group=node('fieldset','','date-parts');
  group.setAttribute('aria-label',unit[0].field.heading.split('/')[0]);
  for (const [part,label] of Object.entries(dateLabels)) {
    const entry=unit.find(e=>e.field.datePart===part)!;
    const wrap=node('label',label), input=node('input');
    input.id='field-'+entry.field.name; input.inputMode='numeric';
    input.setAttribute('aria-label',fieldLabel(entry.field)); input.value=String(entry.value);
    input.oninput=()=>{entry.value=input.value;changed();};
    input.onblur=()=>{
      if (part!=='yyyy' && /^\d$/.test(input.value)) {
        entry.value=input.value=input.value.padStart(2,'0'); changed();
      }
    };
    wrap.append(input); group.append(wrap);
  }
  return group;
}

export function renderUnit(unit:Entry[],onChange:()=>void) {
  const entry=unit[0], {field}=entry, person=personName.test(field.name);
  const box=person ? renderPerson(unit,field.name[0],updated) : node('section','','field');
  const heading=box.querySelector('h3') ?? node('h3',field.datePart ? field.heading.split('/')[0] : fieldLabel(field));
  const head=node('div','','field-head'), state=node('span','','badge');
  head.append(heading,state); box.prepend(head);
  const feedback=node('p','','error'), count=node('p','','hint counter');
  feedback.id='feedback-'+field.name;
  const limit=(constraints.maxBytes as Record<string,number>)[field.name];
  const zip=field.name==='i_zip' || field.name==='w_zip';
  const issue=node('p',zip && entry.issue===MANUAL_ISSUE
    ? 'Wordに郵便番号の専用欄はありません。住所や補足を確認し、半角で入力してください。空欄で確定すると、保存済みの値があれば維持します。'
    : entry.issue,'issue');
  issue.id='issue-'+field.name;
  const blankNote=!person && entry.form!=='basic' && entry.issue
    ? node('p','空欄は現在の値を維持します。「3 照合」の差分で消去できる項目を選べます。','hint blank-note') : undefined;
  let confirm:HTMLButtonElement|undefined;
  function refresh() {
    const issues=unitIssues(unit);
    const pending=needsReview(unit,issues);
    box.toggleAttribute('data-pending',pending);
    const empty=entry.form!=='basic' && unit.every(e=>blank(e.value));
    state.textContent=pending?'要確認':entry.keep?'維持':empty?'空欄・維持':entry.issue?'確定済み':'読込済み';
    state.classList.toggle('warn',pending);
    issue.hidden=entry.keep || entry.resolved || !entry.issue;
    if(blankNote)blankNote.hidden=pending || entry.keep || !empty;
    feedback.textContent=[...new Set(issues.map(i=>validationMessages[i.code]||'入力内容を確認してください。'))].join(' ');
    for (const e of unit) {
      const control=box.querySelector('#field-'+e.field.name);
      const invalid=issues.some(i=>!!field.datePart || i.name.split(',').includes(e.field.name));
      control?.setAttribute('aria-invalid',String(invalid));
      if (invalid) control?.setAttribute('aria-describedby',feedback.id);
      else if (!issue.hidden && !person) control?.setAttribute('aria-describedby',issue.id);
      else control?.removeAttribute('aria-describedby');
    }
    if (limit && !person) {
      const bytes=uminBytes(String(entry.value));
      count.hidden=entry.keep;
      count.textContent=`${bytes} / ${limit} バイト`+(bytes>limit?`（${bytes-limit} バイト超過）`:'');
      count.classList.toggle('status-error',bytes>limit);
    }
    if (confirm) {
      confirm.disabled=entry.keep || entry.resolved || issues.length>0;
      if(field.datePart)confirm.hidden=entry.resolved;
      confirm.textContent=entry.resolved?'確定済み':empty?'空欄のまま確定（既存値を維持）':field.datePart?'この年月日で確定':'この内容で確定';
    }
  }
  function updated() {refresh();onChange();}
  function changed() {for (const e of unit) e.resolved=true;updated();}
  if (!person) {
    const source=node('details','','source');
    source.open=zip && !entry.resolved && !entry.keep;
    source.append(node('summary',zip?'原稿の住所を見る':'原稿を見る'),node('pre',entry.source || '（空欄）'));
    box.append(issue,source);
    let control:HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement|HTMLFieldSetElement;
    if (field.datePart) {
      control=dateFields(unit,()=>{for(const e of unit)e.resolved=false;updated();});
    } else {
      if (field.options) control=choice(entry,changed);
      else {
        const input=field.tag==='textarea' || String(entry.value).includes('\n') ? node('textarea') : node('input');
        input.value=String(entry.value);
        input.oninput=()=>{entry.value=input.value;changed();};
        control=input;
      }
      control.id='field-'+field.name;
      control.setAttribute('aria-label',fieldLabel(field));
    }
    control.disabled=entry.keep;
    box.append(control);
    if (limit) box.append(count);
    box.append(feedback);
    if (entry.form!=='basic') {
      if(blankNote)box.append(blankNote);
      const label=node('label'),keep=node('input');
      keep.type='checkbox'; keep.checked=entry.keep;
      keep.onchange=()=>{for(const e of unit)e.keep=keep.checked;control.disabled=keep.checked;updated();};
      label.append(keep,document.createTextNode(field.datePart?'年月日をまとめて維持する':'現在のUMINの値を維持する'));
      box.append(label);
    }
    if (field.datePart || (!entry.resolved && (!field.options || Array.isArray(entry.value) || entry.value!==''))) {
      confirm=node('button');
      confirm.onclick=changed; box.append(confirm);
    }
  } else {
    box.append(feedback);
  }
  refresh();
  return box;
}
