import {validateFormText} from '../../skills/fill-umin-registration-draft/scripts/umin_text.mjs';
import type {Entry} from './model';
export const MANUAL_ISSUE = '原稿を確認して入力してください（自動分割・補完はしません）';
export function ageParts(source: string, bound: 'low' | 'up') {
  const match = source.match(/^\s*([0-9]+)[ \u3000]*(歳|ヶ月|か月|月|週|日)[ \u3000]*(以上|より上|以下|未満)\s*$/u);
  if (!match) return;
  const [,number,unit,limit] = match;
  const limits = bound === 'low' ? {'以上':'01','より上':'02'} : {'以下':'01','未満':'02'};
  if (!(limit in limits)) return;
  return {number,unit:({'歳':'01','ヶ月':'02','か月':'02','月':'02','週':'03','日':'05'} as Record<string,string>)[unit],limit:limits[limit as keyof typeof limits]!};
}
// Candidates are displayed for human confirmation; these rules never resolve a name.
export function nameCandidate(source: string, language: 'ja' | 'en') {
  const pattern = language === 'ja'
    ? /^([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+)[ \u3000]+([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+)$/u
    : /^([A-Za-z]+(?:[-'][A-Za-z]+)*)[ ]+([A-Za-z]+(?:[-'][A-Za-z]+)*)$/;
  const match = source.trim().match(pattern);
  if (!match) return;
  return language==='ja'?{family:match[1],given:match[2]}:{family:match[2],given:match[1]};
}
export function suggestNames(entries: Entry[]) {
  for (const prefix of ['i','w']) for (const suffix of ['j','']) {
    const group=['fname','mname','name'].map(part=>entries.find(e=>e.field.name===`${prefix}_${part}${suffix}`));
    if(group.some(e=>!e || e.resolved || e.issue!==MANUAL_ISSUE || e.value!==''))continue;
    const candidate=nameCandidate(group[0]!.source,suffix?'ja':'en');
    if(!candidate)continue;
    group[0]!.value=candidate.given;group[2]!.value=candidate.family;
    // resolved remains false for all three parts, including the empty middle name.
  }
}

export const personName = /^[iw]_(?:fname|mname|name)j?$/;

// Live UMIN fields have names but no catalog datePart metadata.
export function reviewKey(name:string) {
  return personName.test(name) ? name[0]+'_person' : name.replace(/_(yyyy|mm|dd)$/,'');
}

// One confirmation per person or date, without changing the underlying patch keys.
export function reviewUnits(entries: Entry[]) {
  const units = new Map<string,Entry[]>();
  for (const entry of entries) {
    const key = reviewKey(entry.field.name);
    const unit = units.get(key) ?? [];
    unit.push(entry);
    units.set(key,unit);
  }
  return [...units.values()];
}

export function unitIssues(unit: Entry[]): {name:string;code:string}[] {
  if (unit.every(e=>e.keep)) return [];
  const first = unit[0].field;
  if (first.datePart) {
    const [y,m,d] = ['yyyy','mm','dd'].map(part=>String(unit.find(e=>e.field.datePart===part)?.value ?? ''));
    const date = new Date(Date.UTC(+y,+m-1,+d));
    if ([y,m,d].some(Boolean) && ![y,m,d].every(Boolean))return [{name:first.name,code:'incomplete_date'}];
    if ((y && !/^[1-9]\d{3}$/.test(y)) || (m && !/^(0[1-9]|1[012])$/.test(m)) ||
        (d && !/^(0[1-9]|[12]\d|3[01])$/.test(d)) ||
        (y && m && d && (date.getUTCMonth()!==+m-1 || date.getUTCDate()!==+d))) {
      return [{name:first.name,code:'invalid_calendar_date'}];
    }
    if (first.name.startsWith('discldt_') && y && m && d) {
      const todayJst = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0,10);
      if (`${y}-${m}-${d}` < todayJst) return [{name:first.name,code:'past_disclosure_date'}];
    }
    return [];
  }
  if (first.kind !== 'text') return [];
  return validateFormText(unit.map(e=>({...e.field,value:e.value}))).issues;
}

export function needsReview(unit: Entry[],issues=unitIssues(unit)) {
  return unit.some(e=>!e.resolved && (!e.keep || personName.test(e.field.name))) || issues.length>0;
}

export function reviewCount(entries: Entry[]) {
  return reviewUnits(entries).filter(unit=>needsReview(unit)).length;
}
