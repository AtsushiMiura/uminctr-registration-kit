import test from 'node:test';
import assert from 'node:assert/strict';
import {readDom} from '../../skills/fill-umin-registration-draft/scripts/umin_forms.mjs';
import {captureErrors,recheckError} from '../src/umin-errors';
import {InputRejected,type Page} from '../src/model';
import {dom,input} from './helpers';

const error='<font color="#FF0000">過去の日付が入力されています。</font>';
const date=['yyyy','mm','dd'].map(part=>`<select name="discldt_${part}"></select>`).join('');

test('the repeated mandatory group marker is independent of a UMIN rejection',t=>{
  const {window}=dom();
  t.after(()=>window.close());
  window.document.body.innerHTML=`
    <div id="Input_vew_Mandatory"><h3>郵便番号/Zip code</h3><p><input name="i_zip"></p></div>
    <div id="Input_vew_any"><h3>ホームページ</h3><p><input name="w_url"></p></div>
    <div id="Input_vew_Mandatory"><h3>住所/Address</h3>
      <p>日本語<textarea name="irb_adddj"></textarea></p><p>英語<textarea name="irb_addd"></textarea></p></div>`;
  const page=readDom();
  assert.deepEqual(page.fields.filter(f=>f.mandatoryGroup).map(f=>f.name),['i_zip','irb_adddj','irb_addd']);
  assert.equal(page.inputErrors,undefined);
});

test('the required notices in a UMIN language paragraph identify only the rejected language',t=>{
  const {window}=dom();
  t.after(()=>window.close());
  window.document.body.innerHTML=`
    <h1>UMIN-CTR 基本情報－入力</h1><h2>基本情報/Basic information</h2>
    <div><h3>一般向け試験名/Public title</h3>
      <p>日本語<br><font color="#FF0000">必須項目ですが、データが入力されていません。(一般向け試験名)</font><textarea name="titlej"></textarea></p>
      <hr><p>英語<br><textarea name="title">Example</textarea></p></div>
    <div><h3>一般向け試験名略称/Acronym</h3>
      <p>日本語<br><textarea name="titlebj">架空</textarea></p>
      <hr><p>英語<br><font color="#FF0000">必須項目ですが、データが入力されていません。(一般向け試験名略称)</font><textarea name="titleb"></textarea></p></div>`;
  assert.deepEqual(readDom().inputErrors,[
    {name:'titlej',code:'missing_input'},
    {name:'titleb',code:'missing_input'},
  ]);
});

test('two required language notices stay separate and a region group counts once',t=>{
  const {window}=dom();
  t.after(()=>window.close());
  window.document.body.innerHTML=`
    <div><h3>科学的試験名/Scientific Title</h3>
      <p>日本語<br><font color="#FF0000">必須項目ですが、データが入力されていません。(科学的試験名)</font><textarea name="titlesj"></textarea></p>
      <hr><p>英語<br><font color="#FF0000">必須項目ですが、データが入力されていません。(科学的試験名)</font><textarea name="titles"></textarea></p></div>
    <div><h3>試験実施地域/Region</h3><p><font color="#0000FF">＊複数選択可能</font>
      <font color="#FF0000">必須項目ですが、データが入力されていません。(試験実施地域)</font>
      <input type="checkbox" name="region" value="01"><input type="checkbox" name="region" value="02"></p></div>`;
  assert.deepEqual(readDom().inputErrors,[
    {name:'titlesj',code:'missing_input'},
    {name:'titles',code:'missing_input'},
    {name:'region',code:'missing_input'},
  ]);
});

test('management errors distinguish two postal codes and only the public IRB English fields',t=>{
  const {window}=dom();
  t.after(()=>window.close());
  window.document.body.innerHTML=`
    <h1>UMIN-CTR 管理情報等－入力</h1>
    <h2>責任研究者/Research contact person</h2>
    <div><h3>郵便番号/Zip code</h3><p><font color="#FF0000">必須項目ですが、データが入力されていません。(郵便番号)</font><input name="i_zip"></p></div>
    <h2>試験問い合わせ窓口/Public contact</h2>
    <div><h3>郵便番号/Zip code</h3><p><font color="#FF0000">必須項目ですが、データが入力されていません。(郵便番号)</font><input name="w_zip"></p></div>
    <div><h3>組織名/Organization</h3><p>英語<br><input name="w_org"></p></div>
    <h2>IRB等連絡先（公開）/IRB Contact (For public release)</h2>
    <div><h3>組織名/Organization</h3><p>日本語<br><input name="irb_orgdj" value="架空"></p>
      <hr><p>英語<br><font color="#FF0000">必須項目ですが、データが入力されていません。(組織名)</font><input name="irb_orgd"></p></div>
    <div><h3>住所/Address</h3><p>日本語<br><input name="irb_adddj" value="架空"></p>
      <hr><p>英語<br><font color="#FF0000">必須項目ですが、データが入力されていません。(住所)</font><input name="irb_addd"></p></div>`;
  assert.deepEqual(readDom().inputErrors,[
    {name:'i_zip',code:'missing_input'}, {name:'w_zip',code:'missing_input'},
    {name:'irb_orgd',code:'missing_input'}, {name:'irb_addd',code:'missing_input'},
  ]);
});

test('an inline UMIN rejection preserves the input page and identifies the correction fields',()=>{
  const {window}=dom();
  window.document.body.innerHTML=`
    <h1>UMIN-CTR 管理情報等－入力</h1><h2>その他の管理情報</h2>
    <div><h3>一般公開日（本登録希望日）</h3>
      ${error}<br><p>${date}</p></div>
    <div><h3>郵便番号</h3><font color="#ff0000">必須項目ですが、データが入力されていません。(郵便番号)</font>
      <p><input type="hidden" name="ignored"><input name="i_zip"></p></div>`;
  const page=readDom();
  assert.equal(page.phase,'input');
  assert.equal(page.fields.length,4);
  assert.deepEqual(page.inputErrors,[
    {name:'discldt_yyyy',code:'past_disclosure_date'},
    {name:'i_zip',code:'missing_input'},
  ]);
  window.close();
});

test('selection and invalid value errors retain their distinct reasons after navigating away',()=>{
  const {window}=dom();
  window.document.body.innerHTML=`
    <h2>項目</h2>
    <div><h3>選択欄</h3><font color="red">選択されていません。</font><p><select name="choice"></select></p></div>
    <div><h3>数値欄</h3><font color="red">入力された値が不正です。</font><p><input name="amount" value="-1"></p></div>`;
  const page={...input(),...readDom()} as Page;
  const [selection,invalid]=captureErrors(new InputRejected('basic',page));
  assert.equal(selection.issue.code,'missing_selection');
  assert.equal(invalid.issue.code,'invalid_value');
  const saved=structuredClone(page);
  delete saved.inputErrors;
  assert.equal(recheckError(invalid,saved,{}),'rejected','the absence of a notice is insufficient');
  assert.equal(recheckError(invalid,saved,{amount:'2'}),'reviewed');
  saved.fields.find(f=>f.name==='amount')!.value='2';
  assert.equal(recheckError(invalid,saved,{amount:'2'}),'saved');
  assert.equal(recheckError(invalid,saved,{amount:'-1'}),'rejected');
  assert.equal(recheckError(selection,saved,{}),'rejected');
  window.close();
});

test('red instructions, ordinary data and unrelated or hidden notices are not rejection signals',()=>{
  const {window}=dom();
  const zip='<font color="red">必須項目ですが、データが入力されていません。(郵便番号)</font>';
  window.document.body.innerHTML=`
    <div><h3>郵便番号</h3><p><input name="after">${zip}</p></div>
    <div><h3>住所</h3><p>${zip}<input name="mismatched"></p></div>
    <div><h3>郵便番号</h3><p hidden>${zip}<input name="hidden"></p></div>
    <div><h3>郵便番号</h3><p><textarea name="free">${zip}</textarea></p></div>
    <div><h3>郵便番号</h3><p>${zip}<input name="filled" value="1234567"></p></div>
    <div><h3>一般公開日</h3><font color="#FF0000">日付を入力してください。</font><p>${date}</p>${error}</div>
    <div><h3>備考</h3><p><textarea name="note">過去の日付が入力されています。</textarea></p></div>
    <div><h3>その他</h3>${error}<p><input name="another"></p></div>
    <div><h3>非表示</h3><font color="red" hidden>入力されていません。</font><p><input name="other"></p></div>
    <div><h3>表示のみ</h3><font color="#ff0000">入力されていません。</font></div>`;
  assert.deepEqual(readDom().inputErrors ?? [],[]);
  window.close();
});

test('a required notice for a shared group does not claim which empty part is at fault',t=>{
  const {window}=dom();
  t.after(()=>window.close());
  window.document.body.innerHTML=`
    <div><h3>責任研究者/Name of lead principal investigator</h3>
      <p>日本語<br><font color="#FF0000">必須項目ですが、データが入力されていません。(責任研究者)</font>
        <input name="i_fnamej"><input name="i_mnamej"><input name="i_namej"></p>
      <p>英語<br><input name="i_fname"><input name="i_mname"><input name="i_name"></p></div>`;
  const page={...input('management'),...readDom()} as Page;
  const [record]=captureErrors(new InputRejected('management',page));
  assert.equal(record.issue.sectionGroup,true);
  assert.deepEqual(Object.keys(record.rejected),['i_fnamej','i_mnamej','i_namej']);
  assert.equal(recheckError(record,page,{i_fname:'Example'}),'rejected');
});

test('a shared rejection points to the sole empty language, or accepts edits under the same heading',()=>{
  const {window}=dom();
  const check=(message:string,english:string)=>{
    window.document.body.innerHTML=`
      <h2>基本情報</h2><div><h3>一般向け試験名</h3><font color="red">${message}</font>
        <p>日本語<input name="titlej" value="架空"></p><p>英語<input name="title" value="${english}"></p></div>
      <div><h3>略称</h3><p><input name="titlebj"></p></div>
      <h2>別の区分</h2><div><h3>一般向け試験名</h3><p><input name="other"></p></div>`;
    const page={...input(),...readDom()} as Page;
    const [record]=captureErrors(new InputRejected('basic',page));
    return {record,page};
  };
  const missing=check('入力されていません。','');
  assert.deepEqual(missing.page.inputErrors,[{name:'title',code:'missing_input'}]);
  assert.equal(recheckError(missing.record,missing.page,{titlej:'変更'}),'rejected');
  assert.equal(recheckError(missing.record,missing.page,{title:'　 '}),'rejected');
  assert.equal(recheckError(missing.record,missing.page,{title:'Sample'}),'reviewed');
  const generic=check('入力内容に誤りがあります。','Example');
  assert.equal(recheckError(generic.record,generic.page,{title:'Sample'}),'reviewed');
  assert.equal(recheckError(generic.record,generic.page,{titlebj:'別見出し',other:'別区分'}),'rejected');
  window.close();
});
