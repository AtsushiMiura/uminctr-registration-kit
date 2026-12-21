---
name: create-umin-registration-draft
description: 明示指定時に研究計画書のWordから日英のUMIN-CTR登録用ドラフトWordと出典・確認事項を作成する。ブラウザへの転記は行わない。
---

# UMIN登録原稿の作成

`$create-umin-registration-draft` またはスキル名の明示指定時だけ使う。成果物は編集可能なWordと別紙の確認事項。UMINは開かない。

## 資料を準備する

- 今回の試験についてユーザーが指定した計画書と補足資料だけを使い、版・日付を確認する。原本は変更しない。資料や作業内容、連絡先、画面画像をGitHub、配布物、外部の変換・翻訳・検証サービスに送らない。作業はリポジトリ外かGit対象外の work/、検証結果は outputs/ に置く。
- 同じリポジトリの [転記スキル](../fill-umin-registration-draft/SKILL.md) の資産を参照する。スクリプトはリポジトリ内のものを使い、転記は起動しない。ローカルの未記入 templates/UMIN-CTR_Prep.docx を優先する。なければ未記入の同名 .doc をWord等でローカル変換し、表と見出しを確認する。記入済みファイルの使い回しは禁止。
- 以下はリポジトリ直下で実行する例。Python 3.9以上と python-docx、Node.js 22.12以上を使う。作業ごとに新しいディレクトリを用意する。計画書が .doc の場合もローカルでコピーを .docx に変換する。

```sh
reader=skills/fill-umin-registration-draft/scripts/extract_umin_docx.py
template=templates/UMIN-CTR_Prep.docx
python3 "$reader" work/plan.docx --output work/plan.json
python3 "$reader" "$template" --output work/template.json
```

## ローカル定型設定

- `~/.config/umin-ctr/profile.yaml` がある場合、新規原稿はこの設定を優先する。別組織の依頼や定型設定なしの指定には適用しない。定型設定を指定されたのに設定がない場合は停止する。設定ファイルをリポジトリや配布物へコピーしない。必要な追加依存は PyYAML と python-docx 1.2 以上。設定例は[README](../../README.md#ローカル設定任意)を参照する。
- `python3 skills/create-umin-registration-draft/scripts/local_profile.py` の要約だけを読む。fixed と options の欄は entries から除外する。選択肢はフォーム定義または照合済みの option_catalog の日英表記を使い、再翻訳しない。空コードは未選択。計画書との矛盾は別紙に記載し、固定値を無断変更しない。Word雛形の記入例や選択記号を既定値として採用しない。
- 依頼者の記入済みWordは雛形にしない。上の要約コマンドに `--compare "受領したWordのパス"` を追加し、review に出た項目（相違・空欄・強調表示等）を原稿と照合して別紙に記載する。選択肢一覧の変更や特殊な記号も目視する。依頼者の回答と定型設定の衝突は決着するまで保留する。受領原稿の修正・転記時に定型設定を再適用しない。
- 下記の書き込みコマンドの出力パス直後に `--profile` を付ける。担当者は `--inquiry 候補キー` と `--sender 候補キー` を独立に指定できる。今回の指定、計画書の該当役割、defaults の順で氏名だけを決める。候補にない明示された氏名は entries に直接記載する。未確定なら空欄で確認し、連絡先は固定する。
- 依頼者向けの設定済みコメントは見出しに付け、転記本文に含めない。投稿者名には `comment_author` だけを使い、未設定なら空欄のままにする。

## スケジュールを確認する

- 本登録希望日や試験進捗の日付は、今回の依頼で指定された日付または参照先を使う。指定がなければ「今回の試験日程は、計画書の記載を使いますか。別の資料を使う場合は参照先を、直接指定する場合は項目名と日付を教えてください」とまとめて尋ねる。過去の参照先や雛形の日付は流用しない。
- 指定資料からは対象試験の日程だけを読み、予定日と実施日を区別して計画書と照合する。回答待ち、参照不能、日付の不足・矛盾がある欄は空欄にし、候補日と出典を分かる範囲で別紙に残す。ほかの欄は作成を進める。

## 原稿を作る

1. 計画書本文・表・脚注を読み、抽出警告、図、変更履歴、複雑な番号はWordで確認する。[項目対応](../fill-umin-registration-draft/references/form-mapping.md) と [フォーム定義](../fill-umin-registration-draft/references/form-catalog.json) を参照し、雛形の全項目について該当性と出典を確認する。対応表に実値を保存しない。
2. [原稿作成ガイド](references/drafting-guide.md) に従い日本語を整え、英訳し、原文と照合する。未記載・矛盾・選択肢の不一致は空欄にして別紙に記録する。雛形にない現行項目も別紙に残す。「なし」と未記入を区別する。
3. ガイドの形式で work/entries.json を作る。記入内容と出典の対応を保つ。スクリプトはセル指定と文字制限を検査する。項目の意味と出典は自分で照合する。

```sh
python3 skills/create-umin-registration-draft/scripts/write_umin_docx.py \
  "$template" work/entries.json work/draft.docx > work/check.json
python3 "$reader" work/draft.docx --output work/readback.json
```

## 照合して渡す

- 実行失敗時は原因を確認する。選択肢や欄が一致しなければ当該項目を保留し、残りで再実行する。既存ファイルを上書きしない。成功時も check.json の issues と warnings を読み、上限・超過量・文字と置換候補・未解決点を別紙に記す。自動短縮・切り捨て・置換はしない。
- 再抽出した各セルを入力と突き合わせ、番号、改行、日英列、選択記号、未記入欄を確認する。Wordで全ページを目視し、文字切れや改ページを確認する。確認できない箇所は明記する。
- 別紙「確認事項.md」の冒頭に計画書の版を記載し、判断が必要な項目を先にまとめる。項目名、節・表番号、矛盾する両記述や不足情報、確認したい点を示す。続いて記入済み項目の出典一覧を載せる。原稿内に注記を入れない。
- Wordと別紙を渡して終了する。ユーザーが修正・確定したWordだけが後日の転記原本になる。転記は別途明示依頼された場合に限る。
