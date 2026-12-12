import test from 'node:test';
import assert from 'node:assert/strict';
import {readDom} from '../../skills/fill-umin-registration-draft/scripts/umin_forms.mjs';
import {dom} from './helpers';

const error='<font color="#FF0000">過去の日付が入力されています。</font>';
const date=['yyyy','mm','dd'].map(part=>`<select name="discldt_${part}"></select>`).join('');

test('an inline UMIN rejection preserves the input page and identifies the correction fields',()=>{
  const {window}=dom();
  window.document.body.innerHTML=`
    <h1>UMIN-CTR 管理情報等－入力</h1><h2>その他の管理情報</h2>
    <div><h3>一般公開日（本登録希望日）</h3>
      ${error}<br><p>${date}</p></div>
    <div><h3>郵便番号</h3><font color="#ff0000">入力されていません。</font>
      <p><input type="hidden" name="ignored"><input name="i_zip"></p></div>`;
  const page=readDom();
  assert.equal(page.phase,'input');
  assert.equal(page.fields.length,4);
  assert.deepEqual(page.inputErrors,[
    {name:'discldt_yyyy',code:'past_disclosure_date'},
    {name:'i_zip',code:'invalid_input'},
  ]);
  window.close();
});

test('red instructions, ordinary data and unrelated or hidden notices are not rejection signals',()=>{
  const {window}=dom();
  window.document.body.innerHTML=`
    <div><h3>一般公開日</h3><font color="#FF0000">日付を入力してください。</font><p>${date}</p>${error}</div>
    <div><h3>備考</h3><p><textarea name="note">過去の日付が入力されています。</textarea></p></div>
    <div><h3>その他</h3>${error}<p><input name="another"></p></div>
    <div><h3>非表示</h3><font color="red" hidden>入力されていません。</font><p><input name="other"></p></div>
    <div><h3>表示のみ</h3><font color="#ff0000">入力されていません。</font></div>`;
  assert.deepEqual(readDom().inputErrors ?? [],[]);
  window.close();
});
