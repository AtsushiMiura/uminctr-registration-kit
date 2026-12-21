import { readFileSync } from 'node:fs';
import { validateFormText, suggestAscii } from '../../fill-umin-registration-draft/scripts/umin_text.mjs';
import catalog from '../../fill-umin-registration-draft/references/form-catalog.json' with { type: 'json' };

const entries = JSON.parse(readFileSync(0, 'utf8'));
const fields = Object.values(catalog.forms).flatMap(form => form.fields);
const texts = [];
const selected = new Set();
const compact = text => text.replace(/\s/g, '');
for (const entry of entries) {
  const {field, value, choices, cell} = entry;
  if (entry.parts) {
    if (choices || !entry.parts.length || compact(entry.parts.map(p => p.value).join('')) !== compact(value)) {
      throw Error('Check composite field');
    }
    for (const part of entry.parts) entries.push({...part, cell, bilingual: entry.bilingual});
    continue;
  }
  const matches = fields.filter(f => f.name === field);
  if (matches.length !== 1) throw Error(`Unknown or ambiguous field: ${field}`);
  const f = matches[0];
  if (choices) {
    for (const choice of choices) {
      if (!choice || !f.options?.some(([code, label]) => code && compact(label) === compact(choice))) {
        throw Error(`Check option in catalog: ${field}`);
      }
      if (selected.has(field) && f.kind !== 'checkbox') throw Error(`Multiple selections: ${field}`);
      selected.add(field);
    }
  } else {
    if (f.datePart === 'yyyy') {
      const date = value.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
      if (!date) throw Error(`Check date format: ${field}`);
      const [, year, month, day] = date.map(Number);
      const parsed = new Date(Date.UTC(year, month - 1, day));
      if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
        throw Error(`Check date: ${field}`);
      }
      continue;
    }
    if (f.kind !== 'text') throw Error(`Expected text: ${field}`);
    if (entry.bilingual && ['日本語', '英語'].includes(f.language) &&
        f.language !== ['','日本語','英語'][cell[2]]) throw Error(`Wrong language column: ${field}`);
    const age = /^(agelow|ageup)$/.test(field) && value.match(/^(\d+)(歳|ヶ月|週|日)(以上|より上|以下|未満)$/);
    if (age && (field === 'agelow') !== ['以上', 'より上'].includes(age[3])) {
      throw Error(`Check age boundary: ${field}`);
    }
    texts.push({...f, value: age ? age[1] : value});
  }
}
const report = validateFormText(texts);
for (const issue of report.issues) {
  if (issue.code === 'ascii_required') {
    const {replacements, unresolved} = suggestAscii(texts.find(f => f.name === issue.name).value);
    Object.assign(issue, {replacements, unresolved});
  }
}
console.log(JSON.stringify(report, null, 2));
