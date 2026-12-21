# uminctr-registration-kit

研究計画書から日英の登録原稿を作成し、確認・修正したWordをUMIN-CTRに転記するためのツールです。各スキルは明示指定で個別に起動します。

## 研究計画書から原稿を作る

[原稿作成スキル](skills/create-umin-registration-draft/SKILL.md) は、同じリポジトリの転記スキルの定義と検査処理を使います。リポジトリをローカルで開き、Python 3.9以上、python-docx、Node.js 22.12以上を用意してください。未記入の `templates/UMIN-CTR_Prep.docx` を優先します。手元にない場合は同梱の .doc をWordで .docx として保存できます。

```text
$create-umin-registration-draft
「/path/to/研究計画書.docx」から登録用のWordと、出典・確認事項をまとめた別紙を作成してください。
```

不明点や矛盾は別紙で確認し、Wordを修正・確定してください。原稿作成だけではUMINにアクセスしません。

## 確定したWordを転記する

[転記スキル](skills/fill-umin-registration-draft/SKILL.md) は確定したWordを原本として各フォームに入力・照合・保存します。再翻訳や計画書からの上書きは行いません。フォーム一覧の「入力内容確認」の前で止めます。

Codexにスキルを配置したうえで、ブラウザで対象のUMINフォームを開き、Word原稿のパスと対象画面を指定します。

```text
$fill-umin-registration-draft
「/path/to/UMIN登録案.docx」を、Chromeで開いている対象試験のフォームへ入力してください。
各フォームを保存し、フォーム選択画面で止めてください。
```

部分修正では対象項目と変更内容も指定してください。練習画面で試す場合は「ダミー入力でテスト」と明記します。原稿や入力済みデータはリポジトリに保存しないでください。

## Chrome拡張「UMIN-CTR 転記補助 1.1」

定型DOCXを端末内で読み取り、確認が必要な項目を確定してからUMINへ一括転記する拡張も同梱しています。外部AIは使わず、練習環境と本番の登録前下書きに対応し、最終確認画面へ進む手前で停止します。導入方法・対応書式・検証範囲は[拡張のREADME](extension/README.md)を参照してください。

[リリース v1.1.0](https://github.com/AtsushiMiura/uminctr-registration-kit/releases/tag/v1.1.0) から練習用または本番の登録前下書き用のZIPをダウンロードし、[インストール・更新手順](extension/README.md#zipから使い始める)に沿って設定してください。CodexやNode.jsのインストールは不要です。

### 配布用ZIPの作成

[開発環境を準備](extension/README.md#開発者向けのビルド手順)し、リポジトリ直下で `npm --prefix extension run package` を実行します。毎回、次の2ファイルを同じ名前で上書きします。

| 用途 | 出力先 |
| --- | --- |
| 練習用 | `dist/umin-ctr-practice.zip` |
| 本番の登録前下書き用 | `dist/umin-ctr-production-draft.zip` |

Chromeに直接読み込むフォルダーは `extension/dist/` と `extension/dist-production/` です。作業用の資料は `work/`、検証結果は `outputs/` で管理します。これらのディレクトリと配布用の `dist/` はGitの追跡対象外です。

## 免責事項

本ツールはUMIN-CTRへの転記を補助するものであり、入力内容の正確性・完全性、動作の継続、特定の目的への適合性を保証しません。原稿、転記結果、保存状態を利用者の責任で確認し、最終確認・正式登録の判断と操作を行ってください。

本ツールは現状のまま提供します。法令で認められる範囲で、作者・配布者は、本ツールの利用または利用不能により生じた誤登録、データの消失、業務の中断その他の損害について責任を負いません。

## ライセンス

本リポジトリの自作コードと文書は[MIT License](LICENSE)で提供します。著作権者はAtsushiMiuraです。利用・改変・再配布の際は、著作権表示とライセンス本文を保持してください。

同梱ライブラリには各ライブラリのライセンスが適用されます。配布ZIP内の `THIRD_PARTY_NOTICES.txt` を参照してください。MammothはBSD-2-Clause、JSZipは選択可能なライセンスのうちMITを使用します。

UMIN提供の `templates/UMIN-CTR_Prep.doc` とUMIN由来のフォーム項目名・選択肢などは、本プロジェクトのMITライセンスの対象外です。これらの権利は原権利者に帰属し、利用・再配布にあたっては原提供元の条件を確認してください。
